// MEMÓRIA: não remover este import. Execute via npm test -- scripts/aparencia-blocos-browser.test.mjs;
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

// Cantos retos por padrão; curvatura e espaço entre blocos são ajustes globais salvos no deck.
const records = [
  { f: 'nuwell/deck/1', v: 3, t: 'Aparência dos blocos' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Blocos' },
    g: { base: 'coluna', areas: [['a', 'b']], linhas: [1], colunas: [1, 1] },
  },
  { i: 'a', T: 'texto', d: { texto: 'Bloco A' } },
  { i: 'b', T: 'texto', d: { texto: 'Bloco B' } },
];

test('cantos retos por padrão e controles globais de curvatura e espaçamento', { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-aparencia-'));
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
    const blocoA = page.locator('.main-preview .deck-content > section').first();
    await blocoA.waitFor();
    const estilo = () =>
      blocoA.evaluate((no) => ({
        raio: parseFloat(getComputedStyle(no).borderTopLeftRadius),
        gap: parseFloat(getComputedStyle(no.parentElement).columnGap),
      }));
    const folga = () =>
      blocoA.evaluate((no) => no.getBoundingClientRect().left - no.closest('.deck-slide').getBoundingClientRect().left);
    const margemInicial = await folga();
    // O bloco ocupa só a altura do conteúdo (fica no topo), então a margem vertical
    // observável é a de cima; a distância até a base do slide é espaço vazio.
    const topo = () =>
      blocoA.evaluate((no) => no.getBoundingClientRect().top - no.closest('.deck-slide').getBoundingClientRect().top);
    const topoInicial = await topo();
    const inicial = await estilo();
    assert.equal(inicial.raio, 0, 'sem curvatura por padrão');
    assert.ok(inicial.gap > 0, 'espaço padrão entre blocos');

    await page
      .getByRole('button', { name: /Configurações/ })
      .first()
      .click();
    const dialog = page.locator('dialog[data-janela]').first();
    await dialog.locator('[data-global-section=dimensions]').click();
    await dialog.locator('#global-block-radius').fill('2');
    await dialog.locator('#global-block-spacing').fill('0');
    await dialog.locator('#global-slide-margin').fill('1');
    await aguardarCondicao(
      page,
      () => {
        const bloco = document.querySelector('.main-preview .deck-content > section');
        if (!bloco) return false;
        const estilo = getComputedStyle(bloco);
        return (
          parseFloat(estilo.borderTopLeftRadius) > 5 &&
          parseFloat(getComputedStyle(bloco.parentElement).columnGap) === 0
        );
      },
      undefined,
      { mensagem: 'as configurações globais de curvatura/espaçamento não foram aplicadas' },
    );
    const depois = await estilo();
    assert.ok(depois.raio > 5, `a curvatura deveria aparecer (${depois.raio}px)`);
    assert.equal(depois.gap, 0, 'espaço removido');

    const margemDepois = await folga();
    assert.ok(
      margemDepois < margemInicial / 2,
      `a margem lateral deveria diminuir (${margemInicial} → ${margemDepois})`,
    );
    const topoDepois = await topo();
    assert.ok(
      topoDepois < topoInicial - 8, // o cabeçalho fixo do slide impede cair pela metade
      `a margem superior também deveria diminuir (${topoInicial} → ${topoDepois})`,
    );
    // Em proporções que não são 16:9 também não sobra faixa em branco embaixo.
    for (const [largura, altura] of [
      [1545, 960],
      [1024, 768],
      [1080, 1080],
    ]) {
      await page.evaluate(
        async ([w, h]) => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          editor.slideWidthPx = w;
          editor.slideHeightPx = h;
          editor.margemSlide = 0;
        },
        [largura, altura],
      );
      await aguardarCondicao(
        page,
        ([w, h]) => {
          const slide = document.querySelector('.main-preview .deck-content > section')?.closest('.deck-slide');
          if (!slide) return false;
          const r = slide.getBoundingClientRect();
          return Math.abs(r.width / r.height - w / h) < 0.02;
        },
        [largura, altura],
        { mensagem: `o slide não assumiu a proporção ${largura}x${altura}` },
      );
      const proporcao = await blocoA.evaluate((no) => {
        const r = no.closest('.deck-slide').getBoundingClientRect();
        return r.width / r.height;
      });
      assert.ok(
        Math.abs(proporcao - largura / altura) < 0.02,
        `o slide perdeu a proporção em ${largura}x${altura}: ${proporcao.toFixed(3)}`,
      );
    }
    await page.evaluate(async () => {
      (await import('/src/lib/state/editor.svelte.ts')).editor.margemSlide = 1;
    });
    const ndjson = await page.evaluate(async () =>
      (await import('/src/lib/state/editor.svelte.ts')).editor.paraNDJSON(),
    );
    assert.match(ndjson.split('\n')[0], /"ap":\{"raio":2,"espaco":0,"margem":1\}/);
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
