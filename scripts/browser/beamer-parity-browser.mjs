// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
/** Browser coverage of every visual resource in the composed Beamer fixture. */
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { criarImportador } from '../../vite/importacao.ts';
import { abrir } from '../../src/lib/deck/ndjson.ts';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const fixtureZip = join(repo, 'test-fixtures/beamer/composto-zips.zip');
const projectRoot = await mkdtemp(join(tmpdir(), 'nuwell-beamer-parity-'));
const fixture = `.beamer-parity-${process.pid}`;
const sveltePath = join(repo, `${fixture}.svelte`);
const htmlPath = join(repo, `${fixture}.html`);
process.env.NUWELL_PROJECT_ROOT = projectRoot;
let vite;
let browser;
const screenshots = [];

try {
  const zip = await readFile(fixtureZip);
  const importer = criarImportador(projectRoot);
  const preview = await importer.preparar({
    arquivos: [{ nome: 'composto-zips.zip', base64: zip.toString('base64') }],
  });
  const saved = await importer.gravar(preview.token);
  const parsed = abrir(saved.texto);
  assert.equal(parsed.ok, true, 'ZIP fixture must parse into a deck');
  const slides = parsed.deck.slides;
  assert.equal(slides.length, 12, 'composed fixture contains 12 slides');

  const mediaDirectory = join(projectRoot, 'projetos', preview.nome, 'imagens');
  const media = new Map();
  for (const name of await readdir(mediaDirectory)) {
    const type = /\.png$/i.test(name) ? 'image/png' : /\.svg$/i.test(name) ? 'image/svg+xml' : 'image/jpeg';
    media.set(name, { type, bytes: await readFile(join(mediaDirectory, name)) });
  }

  // Small, clean synthetic slides exercise the recursive list and natural-image paths.
  const nestedListSlide = structuredClone(slides[1]);
  const listBlock = nestedListSlide.blocks.find((block) => block.type === 'lista');
  assert.ok(listBlock, 'slide 2 supplies the list type for the synthetic case');
  listBlock.data.titulo = 'Lista mista aninhada';
  listBlock.data.estrutura = [
    {
      texto: 'Primeiro nível',
      ordenadaFilhos: true,
      filhos: [{ texto: 'Subitem ordenado', filhos: [{ texto: 'Terceiro nível' }] }, { texto: 'Outro subitem' }],
    },
  ];
  const nestedListTitle = nestedListSlide.blocks.find((block) => block.type === 'titulo');
  nestedListSlide.blocks = [nestedListTitle, listBlock];
  nestedListSlide.grid = {
    colunas: [1],
    linhas: [1, 3],
    areas: [[nestedListTitle.id], [listBlock.id]],
    rolagem: false,
  };

  const tinyFigure = structuredClone(slides[3]);
  const figure = tinyFigure.blocks.find((block) => block.type === 'figura');
  assert.ok(figure, 'slide 4 supplies a figure cell for the synthetic case');
  figure.data.imagem = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" viewBox="0 0 120 80"><rect width="120" height="80" fill="#147a69"/><circle cx="60" cy="40" r="24" fill="#f2c14e"/></svg>')}`;
  figure.data.alt = 'Imagem sintética pequena';
  delete figure.data.opcoesLatex;
  const figureTitle = tinyFigure.blocks.find((block) => block.type === 'titulo');
  tinyFigure.blocks = [figureTitle, figure];
  tinyFigure.layout = 'coluna';
  tinyFigure.grid = { colunas: [1], linhas: [1, 4], areas: [[figureTitle.id], [figure.id]], rolagem: false };
  const renderSlides = [...slides];
  renderSlides[3] = tinyFigure;

  const links = (await readFile(join(repo, 'index.html'), 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
  const component = `<script lang="ts">
import DeckSlide from '/src/lib/components/DeckSlide.svelte';
const slides:any=${JSON.stringify(renderSlides)};
const selected=[1,7,8,9,10];
const animation={mode:'reveal',step:999,granularity:{block:'block',text:'block',list:'item'},appearStyle:'fade',spotlightStyle:'box',speed:1};
let current:any=$state(1);
</script>
<nav>{#each selected as index}<button onclick={()=>current=index}>{index+1}</button>{/each}<button onclick={()=>current='nested'}>Lista aninhada sintética</button><button onclick={()=>current='figure'}>Figura sem opções</button></nav>
<main>
  <section id="stage"><DeckSlide slide={current==='nested'?${JSON.stringify(nestedListSlide)}:current==='figure'?${JSON.stringify(tinyFigure)}:slides[current]} skeleton={false} /></section>
  <section id="thumbnail"><DeckSlide slide={current==='nested'?${JSON.stringify(nestedListSlide)}:current==='figure'?${JSON.stringify(tinyFigure)}:slides[current]} ariaHidden skeleton={false} /></section>
  <section id="presentation"><DeckSlide slide={current==='nested'?${JSON.stringify(nestedListSlide)}:current==='figure'?${JSON.stringify(tinyFigure)}:slides[current]} presentation={animation} skeleton={false} /></section>
</main>`;
  await writeFile(sveltePath, component);
  await writeFile(
    htmlPath,
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">${links}<style>
body{margin:0;padding:20px;background:#d8dce0;color:#17212b;font:14px/1.4 sans-serif}nav{position:sticky;top:0;z-index:10;display:flex;gap:8px;padding:10px;background:#fff}main{display:grid;gap:20px;justify-items:center;padding:20px}#stage{width:min(900px,95vw)}#thumbnail{width:360px}#presentation{width:min(1120px,95vw)}
</style></head><body><main id="target"></main><script type="module">import{mount,tick}from'svelte';import Fixture from './${fixture}.svelte';mount(Fixture,{target:document.querySelector('#target')});await tick();window.ready=true;</script></body></html>`,
  );

  vite = await createServer({
    root: repo,
    server: { host: '127.0.0.1', port: 0, strictPort: false },
    clearScreen: false,
  });
  await vite.listen();
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  });
  const page = await browser.newPage({ viewport: { width: 1500, height: 1400 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(90_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/projetos/**/imagens/*', (route) => {
    const name = basename(new URL(route.request().url()).pathname);
    const asset = media.get(name);
    return asset ? route.fulfill({ status: 200, contentType: asset.type, body: asset.bytes }) : route.abort();
  });
  await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/${fixture}.html`);
  await page.waitForFunction(() => window.ready);

  async function select(index) {
    const anterior = await page.locator('#stage .deck-slide').innerText();
    await page.getByRole('button', { name: String(index + 1), exact: true }).click();
    // O clique troca o slide nas três superfícies; espera o conteúdo novo aparecer.
    await page.waitForFunction(
      (antes) => (document.querySelector('#stage .deck-slide')?.textContent ?? '') !== antes,
      anterior,
    );
    // A cena de apresentação pode animar os fragmentos; espera só as animações finitas.
    await page.waitForFunction(() => {
      const el = document.querySelector('#presentation .deck-slide');
      return (
        el &&
        el
          .getAnimations({ subtree: true })
          .every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity)
      );
    });
    // highlight.js carrega sob demanda: quando o slide tem código, espera o realce aplicar.
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.deck-code-renderer code')].every(
        (code) => !code.textContent?.trim() || code.querySelector('[class^="hljs-"]'),
      ),
    );
  }
  async function screenshot(slideNumber) {
    const path = `/tmp/beamer-parity-slide-${String(slideNumber).padStart(2, '0')}.png`;
    await page.screenshot({ path, fullPage: true });
    screenshots.push(path);
  }
  async function verifyNestedList(slideNumber) {
    await select(slideNumber - 1);
    for (const surface of ['#stage', '#thumbnail', '#presentation']) {
      const rootList = page.locator(`${surface} .d-list .beamer-list`).first();
      assert.ok(await rootList.count(), `slide ${slideNumber} renders its list on ${surface}`);
      assert.ok((await rootList.locator('li').count()) >= 2, `slide ${slideNumber} has list entries on ${surface}`);
      assert.equal(
        await rootList.locator('li > .beamer-list').count(),
        0,
        `slide ${slideNumber} fixture list is flat on ${surface}`,
      );
    }
  }

  await verifyNestedList(2);
  await screenshot(2);

  await page.getByRole('button', { name: 'Lista aninhada sintética', exact: true }).click();
  for (const surface of ['#stage', '#thumbnail', '#presentation']) {
    assert.ok(
      await page.locator(`${surface} .beamer-list li > ol.beamer-list li > ul.beamer-list li`).count(),
      `synthetic mixed list renders three nested levels on ${surface}`,
    );
  }
  await screenshot(20);

  await select(7);
  for (const surface of ['#stage', '#thumbnail', '#presentation']) {
    const boxes = page.locator(`${surface} .d-box`);
    assert.equal(await boxes.count(), 2, `slide 8 renders both block and exampleblock in ${surface}`);
    assert.equal(
      await page.locator(`${surface} .d-box[data-box-style="exemplo"]`).count(),
      1,
      `slide 8 retains exampleblock styling in ${surface}`,
    );
    assert.equal(
      await page.locator(`${surface} .d-box .box-equation .latex-math[data-latex]`).count(),
      2,
      `slide 8 renders both equations through MathLive in ${surface}`,
    );
  }
  await screenshot(8);

  await select(8);
  for (const surface of ['#stage', '#thumbnail', '#presentation']) {
    const svg = page.locator(`${surface} .tikz-figure__preview svg`);
    await svg.first().waitFor({ state: 'visible', timeout: 90_000 });
    assert.ok(await svg.count(), `slide 9 produces TikZ SVG on ${surface}`);
    assert.ok(
      (await svg.locator('rect, path, line, polygon').count()) >= 3,
      `slide 9 SVG contains diagram geometry in ${surface}`,
    );
    assert.equal(
      await page.locator(`${surface} .tikz-figure__error`).count(),
      0,
      `slide 9 has no TikZ error in ${surface}`,
    );
  }
  await screenshot(9);

  await select(9);
  for (const surface of ['#stage', '#thumbnail', '#presentation']) {
    const code = page.locator(`${surface} .deck-code-renderer code`);
    await page.waitForFunction((s) => {
      const node = document.querySelector(`${s} .deck-code-renderer code`);
      return Boolean(node && node.querySelector('.hljs-keyword'));
    }, surface);
    assert.ok((await code.locator('.hljs-string').count()) > 0, `slide 10 highlights Python strings in ${surface}`);
    assert.ok((await code.innerText()).includes('avg_year'), `slide 10 source stays intact in ${surface}`);
  }
  await screenshot(10);

  await verifyNestedList(11);
  for (const surface of ['#stage', '#thumbnail', '#presentation']) {
    const refs = page.locator(`${surface} .slide-ref-bar .ref-entry`);
    assert.equal(await refs.count(), 3, `slide 11 shows three citation references in ${surface}`);
    const citation = page.locator(`${surface} .d-list`);
    const citationText = await citation.innerText();
    const referencesText = (await refs.allTextContents()).join('\n');
    for (const ref of slides[10].referencias ?? []) {
      assert.ok(referencesText.includes(ref.rotulo), `slide 11 renders citation label ${ref.rotulo} in ${surface}`);
      assert.ok(
        referencesText.includes(ref.texto),
        `slide 11 renders reference details for ${ref.chave} in ${surface}`,
      );
      assert.ok(
        citationText.includes(ref.rotulo),
        `slide 11 citation points to rendered reference ${ref.rotulo} in ${surface}`,
      );
    }
    const footer = await page.locator(`${surface} .deck-footer`).boundingBox();
    const refbar = await page.locator(`${surface} .slide-ref-bar`).boundingBox();
    assert.ok(refbar.y < footer.y, `slide 11 references sit above the footer in ${surface}`);
  }
  await screenshot(11);

  await page.getByRole('button', { name: 'Figura sem opções', exact: true }).click();
  await page.waitForFunction(() =>
    [...document.querySelectorAll('#stage .d-photo img,#thumbnail .d-photo img,#presentation .d-photo img')].every(
      (image) => image.complete && image.naturalWidth === 120,
    ),
  );
  for (const surface of ['#stage', '#thumbnail', '#presentation']) {
    const result = await page.locator(`${surface} .d-photo img`).evaluate((image) => {
      const box = image.getBoundingClientRect();
      const media = image.parentElement.getBoundingClientRect();
      return {
        width: box.width,
        height: box.height,
        mediaWidth: media.width,
        mediaHeight: media.height,
        fit: getComputedStyle(image).objectFit,
        naturalWidth: image.naturalWidth,
        naturalHeight: image.naturalHeight,
      };
    });
    assert.equal(result.fit, 'contain', `${surface} keeps natural image uncropped`);
    assert.ok(
      (Math.abs(result.width - result.mediaWidth) < 1.5 || Math.abs(result.height - result.mediaHeight) < 1.5) &&
        Math.abs(result.width / result.height - 120 / 80) < 0.02,
      `${surface} image box fills its limiting frame dimension while preserving aspect ratio: ${JSON.stringify(result)}`,
    );
    assert.equal(result.naturalWidth, 120);
  }
  await screenshot(4);
  assert.deepEqual(errors, [], 'browser reports no uncaught errors');
  console.log(
    JSON.stringify(
      {
        result: 'PASS',
        fixtureZip,
        slideCount: slides.length,
        importedMedia: media.size,
        testedSlides: [2, 8, 9, 10, 11],
        testedSurfaces: ['thumbnail', 'stage', 'presentation'],
        syntheticFigure: '120x80 SVG, contain, frame-filling',
        screenshots,
        errors,
      },
      null,
      2,
    ),
  );
} catch (error) {
  if (browser) {
    try {
      await browser.contexts()[0]?.pages()[0]?.screenshot({ path: '/tmp/beamer-parity-failure.png', fullPage: true });
      screenshots.push('/tmp/beamer-parity-failure.png');
    } catch {}
  }
  console.error(
    JSON.stringify(
      { result: 'FAIL', error: error instanceof Error ? error.stack : String(error), screenshots },
      null,
      2,
    ),
  );
  process.exitCode = 1;
} finally {
  await browser?.close();
  await vite?.close();
  await rm(projectRoot, { recursive: true, force: true });
  await Promise.all([unlink(sveltePath).catch(() => {}), unlink(htmlPath).catch(() => {})]);
  delete process.env.NUWELL_PROJECT_ROOT;
}
