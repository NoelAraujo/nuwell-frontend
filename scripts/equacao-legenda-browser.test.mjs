// MEMÓRIA: não remover este import. Use npm test -- scripts/equacao-legenda-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

// `aguardarAssentar` nunca veria zero animações no editor: a entrada da estrutura
// (`fill: both`) e os esqueletos das miniaturas ficam em document.getAnimations().
// Esperamos só a caixa do alvo ficar parada por alguns quadros.
async function aguardarLayout(page, seletor, timeout = 8000) {
  // Zera a medição anterior: chamadas seguidas com o mesmo seletor precisam
  // esperar quadros novos, não reaproveitar a estabilidade da chamada passada.
  await page.evaluate(() => {
    window.__assentarLayout = null;
  });
  await page.waitForFunction(
    (sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const atual = `${r.x}|${r.y}|${r.width}|${r.height}|${el.scrollHeight}|${el.scrollWidth}|${el.scrollTop}`;
      const estado = (window.__assentarLayout ??= { sel, anterior: null, estaveis: 0 });
      if (estado.sel !== sel) Object.assign(estado, { sel, anterior: null, estaveis: 0 });
      estado.estaveis = atual === estado.anterior ? estado.estaveis + 1 : 0;
      estado.anterior = atual;
      return estado.estaveis >= 3;
    },
    seletor,
    { polling: 'raf', timeout },
  );
}

// Uma equação NOVA vem com a legenda padrão, e a legenda é `position:absolute; bottom:1cqw`: ela mora na caixa de
// PADDING do bloco. O `limitarConteudo` media tudo contra a caixa de CONTEÚDO, então a legenda estava "sempre fora"
// e o encaixe levava a equação a ~2% (bloco em branco) em 21 de 24 composições.
const records = [
  { f: 'nuwell/deck/1', v: 3, t: 'Equação nova' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'a', rodape: '' },
    g: { base: 'coluna', areas: [['e']], linhas: [1], colunas: [1] },
  },
  { i: 'e', T: 'equacao', d: { latex: 'x^2 + y^2 = 1', legenda: 'Legenda da equação.' } },
];

test('uma equação nova, com a legenda padrão, continua visível em toda composição', { timeout: 180000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-equacao-legenda-'));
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
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page.locator('.filmstrip .deck-slide').first().waitFor();
    await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
    const layouts = await page.evaluate(async () => {
      const { LAYOUTS } = await import('/src/lib/data/layouts.ts');
      return LAYOUTS.map((l) => l.key).filter((k) => k !== 'coluna');
    });
    assert.ok(layouts.length >= 20, 'o catálogo tem as composições esperadas');
    for (const layout of layouts) {
      await page.evaluate(async (l) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        editor.setKeepSlots(true);
        editor.applyLayout(l);
        window.__novo = editor.addBlock('equacao'); // o bloco novo, com a legenda padrão
      }, layout);
      // O bloco novo precisa existir e o encaixe (zoom da equação) precisa assentar antes de medir.
      await page.waitForFunction(() => {
        const novo = window.__novo;
        return (
          typeof novo === 'string' &&
          Boolean(document.querySelector(`#main-preview [data-block="${novo}"] .latex-math`))
        );
      });
      const idNovo = await page.evaluate(() => window.__novo);
      await page.locator(`#main-preview [data-block="${idNovo}"] .latex-math`).waitFor();
      await aguardarLayout(page, `#main-preview [data-block="${idNovo}"] .latex-math`);
      const r = await page
        .locator('.main-preview .deck-slide')
        .first()
        .evaluate((slide) => {
          const blocos = slide.querySelectorAll('[data-block-type="equacao"]');
          const bloco = blocos[blocos.length - 1];
          const ml = bloco.querySelector('.latex-math');
          let zoom = 1;
          for (let n = ml; n && n !== slide; n = n.parentElement) zoom *= Number(getComputedStyle(n).zoom) || 1;
          const rb = bloco.getBoundingClientRect();
          return {
            largura: rb.width,
            altura: rb.height,
            zoom,
            fonte: parseFloat(getComputedStyle(ml).fontSize) * zoom,
            legenda: !!bloco.querySelector(':scope > p'),
          };
        });
      assert.ok(r.legenda, `${layout}: o bloco novo tem a legenda padrão`);
      assert.ok(
        r.zoom >= 0.5,
        `${layout}: a equação nova foi reduzida a ${(r.zoom * 100).toFixed(1)}% (${r.fonte.toFixed(1)}px) num bloco de ${Math.round(r.largura)}×${Math.round(r.altura)}`,
      );
      await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        editor.removeBlock(window.__novo);
      });
    }
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
