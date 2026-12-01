// MEMÓRIA: não remover este import. Execute via npm test -- scripts/caixa-visual-browser.test.mjs;
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao } from './aguardar.mjs';

// Moldura é o padrão; sublinhado e sombra dura são escolhas do estúdio, gravadas em `visual`.
const records = [
  { f: 'nuwell/deck/1', v: 3, t: 'Caixas' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Caixas' },
    g: { base: 'coluna', areas: [['a', 'b', 'c']], linhas: [1], colunas: [1, 1, 1] },
  },
  { i: 'a', T: 'caixa', d: { titulo: 'Definição', texto: 'Texto da definição.' } },
  { i: 'b', T: 'caixa', d: { titulo: 'Atenção', texto: 'Cuidado.', estilo: 'alerta', visual: 'sublinhado' } },
  { i: 'c', T: 'caixa', d: { titulo: 'Exemplo', texto: 'Um exemplo.', estilo: 'exemplo', visual: 'sombra' } },
];

test(
  'caixa: moldura por padrão, sublinhado e sombra dura, e escolha do visual no estúdio',
  { timeout: 120000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-caixa-'));
    const anterior = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server;
    let browser;
    try {
      await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
      await writeFile(
        join(root, 'projetos', 'demo', 'deck.ndjson'),
        records.map((r) => JSON.stringify(r)).join('\n') + '\n',
      );
      server = await createServer({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();
      browser = await chromium.launch({ channel: 'chrome', headless: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });
      const caixa = (id) => page.locator(`.main-preview [data-block=${id}]`);
      await caixa('a').waitFor();
      const estilo = async (id, seletor, pseudo) =>
        caixa(id)
          .locator(seletor)
          .first()
          .evaluate((no, p) => {
            const c = getComputedStyle(no, p || null);
            return {
              borda: c.borderTopWidth + ' ' + c.borderTopStyle,
              baixo: c.borderBottomWidth,
              sombra: c.boxShadow,
              posicao: c.position,
              display: c.display,
            };
          }, pseudo);

      assert.equal(await caixa('a').getAttribute('data-box-visual'), 'moldura', 'padrão: moldura');
      const moldura = await estilo('a', '.caixa-corpo');
      assert.notEqual(moldura.borda, '0px none', 'a moldura desenha o filete');
      assert.equal((await estilo('a', 'h2')).posicao, 'relative', 'o título fica sobre o filete');
      const sublinhado = await estilo('b', 'h2');
      assert.notEqual(sublinhado.baixo, '0px', 'o título tem o traço embaixo');
      assert.equal((await estilo('b', 'xpath=.')).borda, '0px none', 'sublinhado não tem caixa');
      assert.notEqual((await estilo('c', 'xpath=.')).sombra, 'none', 'a sombra dura aparece');

      // Moldura em qualquer zoom: o título fica sobre o filete e o texto abaixo dele (o filete recebe o mesmo zoom do encaixe).
      for (const zoom of [1, 2.5, 5]) {
        await page.evaluate(async (z) => {
          // Zera a amostra anterior para não confundir a estabilidade de um zoom com a do seguinte.
          window.__caixaAnterior = undefined;
          window.__caixaEstavel = 0;
          (await import('/src/lib/zoom/contentScale.svelte.ts')).contentScale.set(z);
        }, zoom);
        // O zoom redimensiona o bloco: espera a geometria medida estabilizar (a caixa
        // tem animações decorativas, então `aguardarAssentar` não se aplica).
        await aguardarCondicao(page, () => {
          const no = document.querySelector('#main-preview [data-block="a"]');
          if (!no) return false;
          const h2 = no.querySelector('h2').getBoundingClientRect();
          const corpo = no.querySelector('.caixa-corpo').getBoundingClientRect();
          const p = no.querySelector('.caixa-corpo p').getBoundingClientRect();
          const medida = `${h2.top}|${h2.bottom}|${corpo.top}|${p.top}|${no.style.zoom}`;
          const anterior = window.__caixaAnterior;
          window.__caixaAnterior = medida;
          window.__caixaEstavel = anterior === medida ? (window.__caixaEstavel ?? 0) + 1 : 0;
          return window.__caixaEstavel >= 2;
        });
        const g = await caixa('a').evaluate((no) => {
          const h2 = no.querySelector('h2').getBoundingClientRect(),
            corpo = no.querySelector('.caixa-corpo').getBoundingClientRect(),
            p = no.querySelector('.caixa-corpo p').getBoundingClientRect();
          return {
            meioTitulo: (h2.top + h2.bottom) / 2,
            filete: corpo.top,
            tituloBase: h2.bottom,
            textoTopo: p.top,
            h2h: h2.height,
          };
        });
        assert.ok(
          Math.abs(g.meioTitulo - g.filete) <= Math.max(2, g.h2h * 0.12),
          `zoom ${zoom}: o título deveria ficar sobre o filete (${g.meioTitulo} × ${g.filete})`,
        );
        for (const id of ['a', 'b', 'c']) {
          const fatores = await caixa(id).evaluate((no) =>
            [...no.children].map((filho) => Number(filho.style.zoom) || 1),
          );
          assert.ok(
            fatores.every((f) => f > 0.05),
            `zoom ${zoom}: o conteúdo da caixa ${id} não pode encolher até sumir (${fatores})`,
          );
        }
        assert.ok(
          g.textoTopo >= g.tituloBase - 1,
          `zoom ${zoom}: o texto não pode invadir o título (${g.textoTopo} < ${g.tituloBase})`,
        );
      }
      await page.evaluate(async () => {
        (await import('/src/lib/zoom/contentScale.svelte.ts')).contentScale.set(1);
      });

      // Estúdio: escolher outro visual grava `visual` no arquivo.
      await page.evaluate(async () => {
        const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
        estadoEstudio.abrir(1, 'a');
      });
      const dialog = page.locator('dialog.block-studio-reference[open]');
      await dialog.waitFor();
      await dialog.locator('[data-module-tool="boxStyle"], [data-options-open="boxStyle"]').click();
      const escolhas = dialog.locator('button[data-choice=visual]');
      assert.equal(await escolhas.count(), 3, 'três visuais para escolher');
      assert.equal(
        await dialog.locator('button[data-choice=visual][aria-pressed=true]').getAttribute('data-v'),
        'moldura',
      );
      await dialog.locator('button[data-choice=visual][data-v=sombra]').click();
      await dialog.getByRole('button', { name: 'Aplicar', exact: true }).click();
      // Aplicar não fecha mais o estúdio (ajustes em série): fechar por Cancelar, que não desfaz o aplicado.
      await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      assert.equal(await caixa('a').getAttribute('data-box-visual'), 'sombra');
      const ndjson = await page.evaluate(async () =>
        (await import('/src/lib/state/editor.svelte.ts')).editor.paraNDJSON(),
      );
      assert.match(ndjson, /"T":"caixa","d":\{[^}]*"visual":"sombra"/);
    } finally {
      await browser?.close();
      await server?.close();
      if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = anterior;
      await rm(root, { recursive: true, force: true });
    }
  },
);
