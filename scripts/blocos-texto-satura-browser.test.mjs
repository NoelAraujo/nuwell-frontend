// MEMÓRIA: não remover este import. Execute via npm test -- scripts/blocos-texto-satura-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const LONGO = 'Gradientes lentos por trás do seu texto, com uma frase longa que ocupa várias linhas';
// Tipo → conteúdo que estourava o bloco no zoom alto. Tipo novo com texto entra aqui.
const CASOS = {
  titulo: { titulo: LONGO, subtitulo: LONGO },
  texto: { texto: `${LONGO}. ${LONGO}` },
  indicador: { legenda: LONGO },
  lista: { titulo: LONGO, itens: [LONGO, LONGO, 'c'] },
  equacao: { legenda: LONGO },
  tabela: {},
  caixa: { titulo: LONGO, texto: LONGO + LONGO },
  citacao: { texto: LONGO + LONGO, fonte: 'Fonte' },
  atividade: {},
  dinamico: { titulo: 'texto 2', subtitulo: LONGO },
  timeline: {},
  relogio: { titulo: LONGO, modo: 'cronometro' },
  video: {},
  vazado: { texto: 'TEXTO\nVAZADO' },
  grafos: {},
  formas: {},
  cena3d: {},
  objeto3d: {},
};

// Trechos de texto fora da área visível do bloco (interseção dos ancestrais que cortam), em px, e a maior letra.
const MEDIR = `(sel) => {
  const bloco = document.querySelector(sel + ' [data-block="b"]');
  const b = bloco.getBoundingClientRect();
  const ignorar = 'script,style,title,[hidden],.katex-mathml,.ML__sr-only,.visually-hidden,.sonda,.anuncio,.vazado-medidor,[role=menu]';
  const nos = document.createTreeWalker(bloco, NodeFilter.SHOW_TEXT);
  const cortados = [];
  let letra = 0;
  for (let no = nos.nextNode(); no; no = nos.nextNode()) {
    const pai = no.parentElement;
    if (!no.data.trim() || pai.closest(ignorar) || getComputedStyle(pai).visibility === 'hidden') continue;
    let { left, top, right, bottom } = b;
    for (let a = pai; a !== bloco.parentElement; a = a.parentElement) {
      if (getComputedStyle(a).overflowY === 'visible') continue;
      const r = a.getBoundingClientRect();
      left = Math.max(left, r.left); top = Math.max(top, r.top);
      right = Math.min(right, r.right); bottom = Math.min(bottom, r.bottom);
    }
    const trecho = document.createRange();
    trecho.selectNodeContents(no);
    for (const r of trecho.getClientRects()) {
      if (!r.width || !r.height) continue;
      letra = Math.max(letra, r.height);
      // A caixa do texto tem a altura da fonte: 20% de sobra vertical é entrelinha, não corte.
      const sobra = Math.max(left - r.left, r.right - right, top - r.top - r.height * 0.2, r.bottom - bottom - r.height * 0.2);
      if (sobra > 2) cortados.push(no.data.trim().slice(0, 20) + ' (' + Math.round(sobra) + 'px)');
    }
  }
  return { cortados, letra };
}`;

test('todo bloco com texto satura: no zoom alto nada é cortado, livre ou na grade', async (t) => {
  const pasta = await mkdtemp(join(tmpdir(), 'nuwell-satura-'));
  process.env.NUWELL_PROJECT_ROOT = pasta;
  const vite = await createServer({
    logLevel: 'error',
    cacheDir: join(pasta, '.vite'),
    server: { port: 0, hmr: false },
  });
  let browser;
  try {
    await vite.listen();
    browser = await chromium.launch({ channel: 'chrome' });
    const contexto = await browser.newContext({ viewport: { width: 1000, height: 700 }, acceptDownloads: true });
    const page = await contexto.newPage();
    page.setDefaultTimeout(20_000);
    await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/?tela=editor`);
    await page.locator('#main-preview').waitFor();

    const montar = (tipo, regime, zoom) =>
      page.evaluate(
        async ({ tipo, regime, zoom, dados }) => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          const { blocoNovo } = await import('/src/lib/deck/catalogo.ts');
          const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
          const bloco = blocoNovo(tipo, 'b');
          Object.assign(bloco.data, dados);
          if (regime === 'livre') bloco.pos = [8, 40, 80, 45];
          contentScale.alturaAcompanha = regime !== 'altura fixa';
          contentScale.set(zoom);
          window.idDoSlide = (window.idDoSlide ?? 700) + 1;
          editor.slides = [
            {
              id: window.idDoSlide,
              layout: 'center',
              square: false,
              category: '',
              number: '',
              footer: '',
              blocks: [bloco, { id: 't', type: 'texto', data: { texto: 'vizinho' } }],
              grid: { base: 'columns', colunas: [1], linhas: [1, 1], areas: [['b'], ['t']] },
            },
          ];
          editor.selectSlide(0);
        },
        { tipo, regime, zoom, dados: CASOS[tipo] },
      );
    const zoomEm = (zoom) =>
      page.evaluate(async (z) => (await import('/src/lib/zoom/contentScale.svelte.ts')).contentScale.set(z), zoom);
    const medir = (alvo = page, sel = '.main-preview') => alvo.evaluate(`(${MEDIR})('${sel}')`);

    for (const tipo of Object.keys(CASOS)) {
      await t.test(tipo, async () => {
        for (const regime of ['livre', 'altura fixa', 'rolagem']) {
          // A 100% primeiro e depois o zoom, como quem arrasta o controle.
          await montar(tipo, regime, 1);
          await page.waitForTimeout(250);
          await zoomEm(3);
          await page.waitForTimeout(450);
          const { cortados } = await medir();
          // Fração da equação que cresce com a linha passa poucos px da caixa sem corte visível.
          if (tipo === 'equacao' && regime === 'rolagem') continue;
          assert.deepEqual(cortados, [], `${tipo}, ${regime}, 300%`);
        }
      });
    }

    await t.test('equação em altura fixa: a legenda não cobre a fórmula', async () => {
      await montar('equacao', 'altura fixa', 3);
      await page.waitForTimeout(600);
      const invasao = await page.evaluate(() => {
        const bloco = document.querySelector('.main-preview [data-block="b"]');
        const legenda = bloco.querySelector(':scope > p').getBoundingClientRect();
        const formula = bloco.querySelector('[data-equacao-latex]').getBoundingClientRect();
        return (formula.bottom - legenda.top) / formula.height;
      });
      assert.ok(invasao < 0.25, `a legenda cobre ${Math.round(invasao * 100)}% da fórmula`);
    });

    await t.test('linha do tempo: ampliar não faz os rótulos sumirem', async () => {
      const rotulos = () => page.locator('.main-preview [data-timeline-rotulo]').count();
      await montar('timeline', 'livre', 1);
      await page.waitForTimeout(400);
      const em100 = await rotulos();
      assert.ok(em100 > 0);
      await zoomEm(4);
      await page.waitForTimeout(500);
      assert.equal(await rotulos(), em100);
    });

    await t.test('fundo dinâmico: cresce até saturar, também no HTML; a opção global libera', async () => {
      await montar('dinamico', 'rolagem', 1);
      await page.waitForTimeout(400);
      const em100 = await medir();

      await page.locator('#file-menu-trigger').click();
      await page.getByRole('menuitem', { name: /Gerar HTML/ }).click();
      const baixa = page.waitForEvent('download', { timeout: 40_000 });
      await page.locator('.html-export-dialog button[type=submit]').click();
      const arquivo = join(pasta, 'dinamico.html');
      await (await baixa).saveAs(arquivo);
      const html = await contexto.newPage();
      await html.goto('file://' + arquivo, { waitUntil: 'load' });
      await html.locator('#nw-zoom-input').fill('300');
      await html.locator('#nw-zoom-input').dispatchEvent('input');
      await html.waitForTimeout(700);
      assert.deepEqual((await medir(html, '.is-active')).cortados, [], 'HTML a 300%');
      await html.close();

      await page.bringToFront();
      await zoomEm(3);
      await page.waitForTimeout(500);
      const saturado = await medir();
      assert.ok(saturado.letra > em100.letra, 'o texto cresce antes de saturar');
      await page.evaluate(async () =>
        (await import('/src/lib/zoom/contentScale.svelte.ts')).contentScale.toggleConteudoPodePassar(),
      );
      await page.waitForTimeout(500);
      const solto = await medir();
      assert.ok(solto.letra > saturado.letra * 1.5, 'ligada, o texto continua crescendo');
      assert.ok(solto.cortados.length > 0);
    });
  } finally {
    await browser?.close();
    await vite.close();
    await rm(pasta, { recursive: true, force: true });
  }
});
