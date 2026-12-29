// Caso do grupo app (veio de scripts/abrir-espaco-browser.test.mjs).
// MEMÓRIA: não remover este import. Use npm test -- scripts/abrir-espaco-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { aguardarAssentar } from '../lib/aguardar.mjs';
import { subirEditor, abrirNavegador, raizDaSessao } from '../lib/sessao-de-teste.mjs';

// Três listas de tamanhos e alturas diferentes, como as desenhadas em "Meu Rascunho".
const LIVRES = [
  [4.2, 32.7, 23.6, 51.8],
  [39.8, 6.1, 18, 89.4],
  [77.1, 58.4, 18.5, 35.4],
];
const deck = (livre, tipo = 'lista') =>
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Abrir espaço', cfg: { alturaAcompanha: false } },
    {
      i: 's0000001',
      T: 'slide',
      d: {},
      g: {
        base: 'stack',
        colunas: [1.13, 0.87],
        linhas: [1.78, 1.53],
        areas: [
          ['a', 'b'],
          ['c', 'c'],
        ],
      },
    },
    ...['a', 'b', 'c'].map((i, n) => ({
      i,
      T: tipo,
      d: tipo === 'lista' ? { titulo: 'Uma lista', itens: ['Primeiro item', 'Segundo item'] } : { alt: 'Figura' },
      ...(livre && { pos: LIVRES[n] }),
    })),
  ]
    .map((registro) => JSON.stringify(registro))
    .join('\n') + '\n';

async function escolherNoSlide(page) {
  await page.locator('#slide-settings-trigger').click();
  const painel = page.locator('dialog[data-janela="slide-settings"]');
  await painel.locator('[data-slide-section="animation"]').click();
  await painel.locator('#slide-motion-mode').selectOption('grow');
  await page.keyboard.press('Escape');
  await painel.waitFor({ state: 'hidden' });
}

async function escolherNoGlobal(page) {
  await page.locator('#settings-trigger').click();
  const painel = page.locator('dialog[data-janela="global-settings"]');
  await painel.locator('[data-global-section="animation"]').click();
  await painel.locator('#global-animation-options select').selectOption('grow');
  await page.keyboard.press('Escape');
  await painel.waitFor({ state: 'hidden' });
}

const medir = (page) =>
  page.evaluate(() => {
    const grade = document.querySelector('#presentation-dialog .present-rendered-slide .deck-content');
    const g = grade.getBoundingClientRect();
    const blocos = {};
    for (const b of grade.querySelectorAll(':scope > [data-block]')) {
      if (getComputedStyle(b).visibility === 'hidden') continue;
      // Na lista, quem carrega o estado são os itens; na figura, o próprio bloco.
      const partes = b.dataset.fragmentState ? [b] : [...b.querySelectorAll('[data-fragment-state]')];
      if (!partes.some((p) => p.dataset.fragmentState !== 'future')) continue;
      const r = b.getBoundingClientRect();
      blocos[b.dataset.block] = [r.x - g.x, r.y - g.y, r.width, r.height].map(
        (v, i) => Math.round((v / (i % 2 ? g.height : g.width)) * 1000) / 10,
      );
    }
    return blocos;
  });

/** Avança (ou volta) até mudar o número de blocos na tela. */
async function irAte(page, tecla, quantos) {
  for (let i = 0; i < 12; i++) {
    await aguardarAssentar(page, { alvo: '#presentation-dialog .present-rendered-slide' });
    const blocos = await medir(page);
    if (Object.keys(blocos).length === quantos) return blocos;
    await page.keyboard.press(tecla);
  }
  assert.fail(`não chegou a ${quantos} blocos na tela: ${JSON.stringify(await medir(page))}`);
}

test(
  'Revelar abrindo espaço: menu do slide e configurações globais, na grade e com posição livre',
  { timeout: 240000 },
  async () => {
    const root = await raizDaSessao();
    const anterior = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server;
    let browser;
    try {
      server = await subirEditor({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();
      browser = await abrirNavegador({ channel: 'chrome', headless: true });
      const erros = [];

      const percorrer = async (nome, livre, escolher, { tipo, trocarLayout } = {}) => {
        await mkdir(join(root, 'projetos', nome), { recursive: true });
        await writeFile(join(root, 'projetos', nome, 'deck.ndjson'), deck(livre, tipo));
        const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
        page.setDefaultTimeout(15000);
        page.on('pageerror', (e) => erros.push(e.message));
        await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=${nome}`, {
          waitUntil: 'networkidle',
        });
        await page.locator('.mesa-thumb-button').first().waitFor({ state: 'attached' });
        await escolher(page);
        const apresentar = async () => {
          await page
            .getByRole('button', { name: /^Apresentar/ })
            .first()
            .click();
          await page.locator('#presentation-dialog .present-rendered-slide').waitFor();
        };
        await apresentar();
        if (trocarLayout) {
          // O professor muda o layout depois de já ter apresentado: a animação tem de acompanhar.
          await irAte(page, 'ArrowRight', 3);
          await page.keyboard.press('Escape');
          await page.locator('#presentation-dialog .present-rendered-slide').waitFor({ state: 'hidden' });
          await page.evaluate(async () => {
            const { editor } = await import('/src/lib/state/editor.svelte.ts');
            editor.applyLayout('three-columns');
          });
          await apresentar();
        }
        const passos = [];
        for (const n of [1, 2, 3]) {
          // O movimento, e não só o destino: grava a largura do primeiro bloco quadro a quadro.
          if (n === 2)
            await page.evaluate(() => {
              window.__larguras = [];
              const gravar = () => {
                const a = document.querySelector('#presentation-dialog .present-rendered-slide [data-block="a"]');
                if (a) window.__larguras.push(a.getBoundingClientRect().width);
                if (window.__larguras.length < 600) requestAnimationFrame(gravar);
              };
              gravar();
            });
          passos.push(await irAte(page, 'ArrowRight', n));
          if (n === 2) {
            const larguras = await page.evaluate(() => window.__larguras);
            const [cheia, final] = [larguras[0], larguras.at(-1)];
            const meio = larguras.filter((l) => l < cheia - 8 && l > final + 8);
            assert.ok(
              meio.length >= 3,
              `${nome}: transição suave (${Math.round(cheia)} → ${Math.round(final)}, ${meio.length} quadros no meio)`,
            );
          }
          if (process.env.FOTOS) await page.screenshot({ path: join(process.env.FOTOS, `${nome}-${n}.png`) });
        }
        const volta = [await irAte(page, 'ArrowLeft', 2), await irAte(page, 'ArrowLeft', 1)];
        assert.deepEqual(volta, [passos[1], passos[0]], `${nome}: voltar refaz os mesmos passos`);
        await page.close();
        return passos;
      };

      for (const livre of [false, true]) {
        const forma = livre ? 'livre' : 'grade';
        const peloSlide = await percorrer(`${forma}-slide`, livre, escolherNoSlide);
        const peloGlobal = await percorrer(`${forma}-global`, livre, escolherNoGlobal);
        assert.deepEqual(peloSlide, peloGlobal, `${forma}: os dois menus dão a mesma animação`);

        const [um, dois, tres] = peloSlide;
        assert.ok(um.a[2] > 85 && um.a[3] > 85, `${forma}: o primeiro ocupa o slide inteiro (${JSON.stringify(um)})`);
        assert.ok(
          dois.a[2] < um.a[2] - 20,
          `${forma}: o primeiro encolhe para o segundo entrar (${JSON.stringify(dois)})`,
        );
        assert.ok(dois.b[0] >= dois.a[0] + dois.a[2], `${forma}: os blocos não se cobrem (${JSON.stringify(dois)})`);
        if (livre)
          ['a', 'b', 'c'].forEach((id, n) =>
            LIVRES[n].forEach((v, k) =>
              assert.ok(Math.abs(tres[id][k] - v) < 1, `${id} termina onde o professor pôs (${JSON.stringify(tres)})`),
            ),
          );
      }
      // Figuras: o próprio bloco é o fragmento, e a medição de encaixe não pode cortar a transição.
      const figuras = await percorrer('figuras', true, escolherNoSlide, { tipo: 'figura', trocarLayout: true });
      const colunas = Object.values(figuras[2]);
      assert.ok(
        colunas.every((c) => Math.abs(c[2] - colunas[0][2]) < 1 && Math.abs(c[1] - colunas[0][1]) < 1),
        `termina no layout novo, em três colunas iguais (${JSON.stringify(figuras[2])})`,
      );
      assert.deepEqual(erros, []);
    } finally {
      await browser?.close();
      await server?.close();
      if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = anterior;
      await rm(root, { recursive: true, force: true });
    }
  },
);
