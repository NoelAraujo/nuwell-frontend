// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-integracao-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { ensureTikzCore } from './tikz-test-fixture.mjs';

const repo = process.cwd();
const suffix = `${process.pid}-${Date.now()}`;
const htmlName = `__tikz-integracao-${suffix}.html`;
const svelteName = `__tikz-integracao-${suffix}.svelte`;
const htmlPath = join(repo, htmlName);
const sveltePath = join(repo, svelteName);
const temporary = await mkdtemp(join(tmpdir(), 'nuwell-tikz-export-'));
const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/j3sAAAAASUVORK5CYII=';
const model = {
  versao: 1,
  unidade: 'cm',
  dimensao: 2,
  camera: { posicao: [0, 0, 10], alvo: [0, 0, 0], cima: [0, 1, 0] },
  elementos: [
    {
      id: 'line',
      tipo: 'traco',
      papel: 'azul',
      trechos: [
        {
          pontos: [
            [0, 0, 0],
            [1, 1, 0],
          ],
          fechado: false,
        },
      ],
      traco: true,
      peso: 1,
      tracejado: 'solido',
      setaInicio: false,
      setaFim: false,
      preenchimento: null,
      opacidade: 1,
    },
  ],
};
const model3d = {
  versao: 1,
  unidade: 'cm',
  dimensao: 3,
  camera: { posicao: [4, 3, 12], alvo: [0, 0, 0], cima: [0, 1, 0] },
  elementos: [{ id: 'sphere', tipo: 'esfera', papel: 'azul', centro: [0, 0, 0], raio: 1.5, opacidade: 1 }],
};

const fixture = `<script lang="ts">
  import DeckSlide from './src/lib/components/DeckSlide.svelte';
  import { definirMotorProprioAtivo } from './src/lib/tikz/configuracao.ts';
  import { prepararFigurasParaExportacao } from './src/lib/tikz/exportacao.ts';
  import { contentScale } from './src/lib/zoom/contentScale.svelte.ts';
  const model = ${JSON.stringify(model)};
  const model3d = ${JSON.stringify(model3d)};
  const png = ${JSON.stringify(png)};
  const slide = (id: number, data: Record<string, unknown>) => ({ id, layout: 'center', square: false, category: '', number: '', footer: '', blocks: [{ id: 'fig-' + id, type: 'figura', data: { tipo: 'imagem', imagem: '', alt: 'figura-' + id, legenda: '', ...data } }], grid: { base: 'coluna', colunas: [1], linhas: [1], areas: [['fig-' + id]] } });
  definirMotorProprioAtivo(false);
  let mostrarAutoOn = $state(false);
  let mostrarPresentation3d = $state(false);
  let raceSlide = $state(slide(7, { tikz: '\\\\node {OLD};', tikzMotor: 'tex' }));
  $effect(() => {
    window.__mudarFonteRace = () => { raceSlide = slide(7, { tikz: '\\\\node {FINAL};', tikzMotor: 'tex' }); };
    window.__prepararExportacao = () => prepararFigurasParaExportacao(document);
    window.__prepararRace = () => prepararFigurasParaExportacao(document.querySelector('[data-case="source-race"]'));
    window.__mudarZoom = () => contentScale.set(1.2);
    window.__habilitarAutoOn = () => { definirMotorProprioAtivo(true); mostrarAutoOn = true; };
    window.__mostrarPresentation3d = () => { mostrarPresentation3d = true; };
    window.__prepararPresentation3d = () => prepararFigurasParaExportacao(document.querySelector('[data-case="presentation-3d"]'));
  });
</script>
<main>
  <section class="case" data-case="model-only"><DeckSlide slide={slide(1, { figuraModelo: model })} skeleton={false} showLabels={false} alturaAcompanha={true} /></section>
  <section class="case" data-case="forced-own"><DeckSlide slide={slide(2, { tikz: '\\\\node at (0,0) {$x^2$};', tikzMotor: 'proprio' })} skeleton={false} showLabels={false} /></section>
  <section class="case" data-case="auto-off"><DeckSlide slide={slide(3, { tikz: '\\\\node {TEX};', tikzMotor: 'auto' })} skeleton={false} showLabels={false} /></section>
  {#if mostrarAutoOn}<section class="case" data-case="auto-on"><DeckSlide slide={slide(4, { tikz: '\\\\draw (0,0)--(1,1);', tikzMotor: 'auto' })} skeleton={false} showLabels={false} /></section>{/if}
  <section class="case" data-case="library-fallback"><DeckSlide slide={slide(5, { tikz: '\\\\begin{tikzpicture}\\\\fill[pattern=north east lines] (0,0) rectangle (1,1);\\\\end{tikzpicture}', tikzMotor: 'auto', tikzBibliotecas: ['patterns'] })} skeleton={false} showLabels={false} /></section>
  <section class="case" data-case="raster-conflict"><DeckSlide slide={slide(6, { imagem: png, edicaoFigura: { imagemOriginal: png, pixels: png, referencia: png, modelo: {} }, figuraModelo: model, tikz: '\\\\draw (0,0)--(1,1);' })} skeleton={false} showLabels={false} /></section>
  <section class="case" data-case="source-race"><DeckSlide slide={raceSlide} skeleton={false} showLabels={false} /></section>
  <section class="case" data-case="3d-export"><DeckSlide slide={slide(8, { figuraModelo: model3d })} skeleton={false} showLabels={false} /></section>
  {#if mostrarPresentation3d}<section class="case" data-case="presentation-3d"><DeckSlide slide={slide(9, { figuraModelo: model3d })} skeleton={false} showLabels={false} presentation={{ mode: 'static', step: 0, granularity: { block: 'block', table: 'row', code: 'line', text: 'sentence', list: 'item' } }} /></section>{/if}
</main>`;

const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/src/styles/fonts.css"><link rel="stylesheet" href="/src/styles/tokens.css"><link rel="stylesheet" href="/src/styles/layers.css"><link rel="stylesheet" href="/src/styles/base.css"><link rel="stylesheet" href="/src/styles/composition.css"><link rel="stylesheet" href="/src/styles/presentation-fragments.css"><link rel="stylesheet" href="/src/styles/content-scale.css"><link rel="stylesheet" href="/src/styles/skeleton.css"><style>main{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;padding:16px}.case{width:100%;min-width:0}.deck-slide{width:100%;aspect-ratio:16/9}</style></head><body><div id="app"></div><script type="module">import { mount } from 'svelte'; import Fixture from './${svelteName}'; mount(Fixture, { target: document.getElementById('app') });</script></body></html>`;

let server;
let browser;
try {
  await ensureTikzCore();
  await writeFile(sveltePath, fixture, 'utf8');
  await writeFile(htmlPath, html, 'utf8');
  server = await createServer({
    root: repo,
    server: { host: '127.0.0.1', port: 0, strictPort: false },
    logLevel: 'error',
  });
  await server.listen();
  const address = server.httpServer.address();
  assert.ok(address && typeof address === 'object');
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(`http://127.0.0.1:${address.port}/${htmlName}`);

  const own = (name) => page.locator(`[data-case="${name}"] .tikz-figure`);
  await Promise.all(
    ['model-only', 'forced-own', 'auto-off', 'library-fallback', 'source-race'].map((name) =>
      own(name).waitFor({ state: 'visible', timeout: 20_000 }),
    ),
  );
  await Promise.all(
    ['model-only', 'forced-own', 'auto-off', 'library-fallback'].map((name) =>
      own(name).waitFor({ state: 'attached' }),
    ),
  );
  await page.evaluate(() => window.__prepararExportacao());
  const states = await page.locator('.tikz-figure').evaluateAll((figures) =>
    figures.map((figure) => ({
      label: figure.getAttribute('aria-label'),
      state: figure.getAttribute('data-state'),
      message: figure.querySelector('.tikz-figure__error')?.textContent,
    })),
  );
  assert.ok(
    states.filter((figure) => figure.label !== 'figura-7').every((figure) => figure.state === 'ready'),
    JSON.stringify({ states, pageErrors }),
  );

  assert.equal(
    await own('model-only').locator('.tikz-figure__own-image .tikz-svg-2d').count(),
    1,
    'modelo-only renders with global own engine disabled',
  );
  assert.equal(
    await own('forced-own').locator('.tikz-figure__own-image .tikz-svg-2d').count(),
    1,
    'forced own engine generates SVG, including math labels',
  );
  assert.equal(
    await own('3d-export').locator('.tikz-figure__own-image img').count(),
    1,
    'export preparation mounts and renders a 3D TikZ figure below the viewport',
  );
  assert.equal(await own('auto-off').locator('svg').count(), 1, 'auto uses TeX while own engine is disabled');
  await page.evaluate(() => window.__habilitarAutoOn());
  await own('auto-on').waitFor({ state: 'visible' });
  await page.waitForFunction(
    () => document.querySelector('[data-case="auto-on"] .tikz-figure')?.getAttribute('data-state') === 'ready',
    null,
    { timeout: 60_000 },
  );
  assert.equal(
    await own('auto-on').locator('.tikz-figure__own-image .tikz-svg-2d').count(),
    1,
    'auto uses own SVG after enabling its global flag',
  );
  assert.equal(await own('library-fallback').locator('svg').count(), 1, 'TeX library fallback renders SVG');
  assert.equal(await page.locator('[data-case="raster-conflict"] .figure-media img').getAttribute('src'), png);
  assert.equal(
    await page.locator('[data-case="raster-conflict"] .tikz-figure').count(),
    0,
    'raster edit wins over model/source',
  );
  assert.ok(
    await page
      .locator('[data-case="model-only"] .tikz-figure')
      .evaluate((element) => element.classList.contains('grow')),
  );

  await page.evaluate(() => window.__mostrarPresentation3d());
  const presentationCase = page.locator('[data-case="presentation-3d"]');
  await presentationCase.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.__prepararPresentation3d());
  const presentationSurface = presentationCase.locator('.figura-tikz-propria');
  await presentationSurface.waitFor({ state: 'visible', timeout: 20_000 });
  assert.equal(
    await presentationSurface.getAttribute('role'),
    'group',
    'DeckSlide enables interactive 3D for presentation',
  );
  const initialView = await presentationSurface.locator('img').getAttribute('src');
  const bounds = await presentationSurface.boundingBox();
  assert.ok(bounds);
  // A moldura é aparada ao desenho: numa figura pequena o botão "Restaurar vista"
  // (canto inferior direito) alcança o centro. O arraste começa no quarto superior esquerdo.
  const origem = { x: bounds.x + bounds.width / 4, y: bounds.y + bounds.height / 4 };
  await page.mouse.move(origem.x, origem.y);
  await page.mouse.down();
  await page.mouse.move(origem.x + 70, origem.y + 24, { steps: 4 });
  await page.mouse.up();
  await page.waitForFunction(
    (previous) =>
      document.querySelector('[data-case="presentation-3d"] .figura-tikz-propria img')?.getAttribute('src') !==
      previous,
    initialView,
    { timeout: 15_000 },
  );
  const draggedView = await presentationSurface.locator('img').getAttribute('src');
  await page.evaluate(() => window.__prepararPresentation3d());
  const exportedView = await presentationSurface.locator('img').getAttribute('src');
  const similarity = await page.evaluate(
    async ([before, after]) => {
      const load = (src) =>
        new Promise((resolve, reject) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.onerror = reject;
          image.src = src;
        });
      const [a, b] = await Promise.all([load(before), load(after)]);
      const width = Math.min(a.naturalWidth, b.naturalWidth),
        height = Math.min(a.naturalHeight, b.naturalHeight);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(a, 0, 0, width, height);
      const pixelsA = context.getImageData(0, 0, width, height).data;
      context.clearRect(0, 0, width, height);
      context.drawImage(b, 0, 0, width, height);
      const pixelsB = context.getImageData(0, 0, width, height).data;
      let total = 0;
      for (let i = 0; i < pixelsA.length; i += 4)
        total +=
          Math.abs(pixelsA[i] - pixelsB[i]) +
          Math.abs(pixelsA[i + 1] - pixelsB[i + 1]) +
          Math.abs(pixelsA[i + 2] - pixelsB[i + 2]);
      return total / (width * height * 3);
    },
    [draggedView, exportedView],
  );
  assert.ok(
    similarity < 4,
    `export preserves temporary 3D camera immediately after drag (mean pixel delta ${similarity})`,
  );

  const larguraAnterior = parseFloat(await own('source-race').locator('svg').getAttribute('width'));
  await page.evaluate(() => window.__mudarFonteRace());
  await page.evaluate(() => window.__prepararRace());
  assert.equal(await own('source-race').getAttribute('data-state'), 'ready');
  const raceMarkup = await own('source-race')
    .locator('svg')
    .evaluate((svg) => svg.outerHTML);
  const larguraFinal = parseFloat(await own('source-race').locator('svg').getAttribute('width'));
  assert.ok(
    larguraFinal > larguraAnterior,
    `final source should replace the earlier render (${larguraAnterior} → ${larguraFinal})`,
  );
  assert.ok(raceMarkup.includes('data-tikzjax-theme-normalized="true"'));
  const larguraCaixaAntes = (await page.locator('[data-case="model-only"] .figure-media').boundingBox())?.width;
  await page.evaluate(() => window.__mudarZoom());
  await page.setViewportSize({ width: 900, height: 700 });
  const larguraCaixaDepois = (await page.locator('[data-case="model-only"] .figure-media').boundingBox())?.width;
  assert.ok(
    larguraCaixaAntes && larguraCaixaDepois && larguraCaixaDepois < larguraCaixaAntes,
    `figure geometry responds to viewport resize (${larguraCaixaAntes} → ${larguraCaixaDepois})`,
  );
  assert.ok(await presentationSurface.getAttribute('role'), '3D presentation remains interactive after zoom');
  assert.notEqual(draggedView, initialView, '3D drag changes only the rendered PNG');
  assert.deepEqual(pageErrors, []);
} finally {
  await browser?.close();
  await server?.close();
  await rm(htmlPath, { force: true });
  await rm(sveltePath, { force: true });
  await rm(temporary, { recursive: true, force: true });
}

test('DeckSlide integra TikZ próprio, fallback raster/TeX e preparação para exportar', () => assert.ok(true));
