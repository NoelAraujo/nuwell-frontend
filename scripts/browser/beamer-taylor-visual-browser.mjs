// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
/** Renderiza os slides reais de imagem/tabela em DeckSlide sem montar o App/autosave. */
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { criarImportador } from '../../vite/importacao.ts';
import { abrir } from '../../src/lib/deck/ndjson.ts';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const isolated = await mkdtemp(join(tmpdir(), 'nuwell-taylor-visual-'));
const fixture = '.beamer-taylor-visual';
const sveltePath = join(repo, `${fixture}.svelte`);
const htmlPath = join(repo, `${fixture}.html`);
process.env.NUWELL_PROJECT_ROOT = isolated;
let vite;
let browser;
try {
  const zipPath = 'test-fixtures/beamer/composto-zips.zip';
  const zip = await readFile(zipPath);
  const importer = criarImportador(isolated);
  const preview = await importer.preparar({ arquivos: [{ nome: 'taylor.zip', base64: zip.toString('base64') }] });
  const saved = await importer.gravar(preview.token);
  const parsed = abrir(saved.texto);
  assert.equal(parsed.ok, true);
  const mediaFiles = {};
  const deck = parsed.deck;
  for (const slide of deck.slides)
    for (const block of slide.blocks) {
      if (block.type !== 'figura' || block.data.tikz !== undefined) continue;
      const file = basename(decodeURIComponent(block.data.imagem));
      const bytes = await readFile(join(isolated, 'projetos', preview.nome, 'imagens', file));
      mediaFiles[file] = bytes.toString('base64');
      block.data.imagem = `https://fixture.invalid/${file}`;
    }
  const titles = [3, 4, 5, 6];
  const links = (await readFile(join(repo, 'index.html'), 'utf8')).match(/<link[^>]+>/g).join('\n');
  await writeFile(
    sveltePath,
    `<script lang="ts">
import DeckSlide from '/src/lib/components/DeckSlide.svelte';
const slides:any=${JSON.stringify(deck.slides)};
let active=$state(3);
</script>
<nav>{#each [3,4,5,6] as index}<button onclick={()=>active=index}>{index+1}</button>{/each}</nav>
<div class="surfaces"><section id="stage"><DeckSlide slide={slides[active]} skeleton={false} /></section><section id="thumbnail"><DeckSlide slide={slides[active]} ariaHidden skeleton={false} /></section></div>`,
  );
  await writeFile(
    htmlPath,
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">${links}<style>body{padding:20px;background:#ddd}.surfaces{display:flex;flex-direction:column;gap:18px;align-items:center}#stage{width:900px}#thumbnail{width:320px}</style></head><body><main id="target"></main><script type="module">import{mount}from'svelte';import Fixture from './${fixture}.svelte';mount(Fixture,{target:document.querySelector('#target')});window.ready=true;</script></body></html>`,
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 1500 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://fixture.invalid/*', (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    const encoded = mediaFiles[name];
    if (!encoded) return route.abort();
    const mime = name.endsWith('.png') ? 'image/png' : name.endsWith('.jpeg') ? 'image/jpeg' : 'image/jpeg';
    return route.fulfill({ status: 200, contentType: mime, body: Buffer.from(encoded, 'base64') });
  });
  await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/${fixture}.html`);
  await page.waitForFunction(() => window.ready);
  for (const index of titles) {
    await page.getByRole('button', { name: String(index + 1), exact: true }).click();
    await page.waitForFunction(() =>
      [...document.querySelectorAll('#stage .d-photo img,#thumbnail .d-photo img')].every(
        (image) => image.complete && image.naturalWidth > 0,
      ),
    );
    if (index === 3) assert.equal(await page.locator('#stage .d-photo img').count(), 4);
    if (index === 4) {
      const stageWidth = await page
        .locator('#stage .deck-slide')
        .evaluate((element) => element.getBoundingClientRect().width);
      const scaleWidth = await page
        .locator('#stage .d-photo img')
        .first()
        .evaluate((element) => element.getBoundingClientRect().width);
      const thumbnailSlideWidth = await page
        .locator('#thumbnail .deck-slide')
        .evaluate((element) => element.getBoundingClientRect().width);
      const thumbnailScaleWidth = await page
        .locator('#thumbnail .d-photo img')
        .first()
        .evaluate((element) => element.getBoundingClientRect().width);
      const imageStyles = await page
        .locator('#thumbnail .d-photo img')
        .first()
        .evaluate((element) => ({
          inlineWidth: element.style.width,
          inlineHeight: element.style.height,
          computedWidth: getComputedStyle(element).width,
          naturalWidth: element.naturalWidth,
          naturalHeight: element.naturalHeight,
        }));
      const stageRatio = scaleWidth / stageWidth;
      const thumbnailRatio = thumbnailScaleWidth / thumbnailSlideWidth;
      assert.ok(
        Math.abs(stageRatio - thumbnailRatio) < 0.025,
        `scale must stay proportional: ${stageRatio} vs ${thumbnailRatio}; ${JSON.stringify(imageStyles)}`,
      );
      assert.equal(await page.locator('#stage .d-photo figcaption').count(), 0);
      await page.locator('#stage').screenshot({ path: '/tmp/nuwell-taylor-slide5-visual.png' });
    }
    if (index === 5) {
      assert.equal(await page.locator('#stage .d-photo img').count(), 2);
      const image = page.locator('#stage .d-photo img').first();
      await image.evaluate((img) => img.decode());
      const geometry = await image.evaluate((img) => ({
        width: img.getBoundingClientRect().width,
        height: img.getBoundingClientRect().height,
        frame: img.parentElement.getBoundingClientRect().toJSON(),
        overflow: getComputedStyle(img.parentElement).overflow,
        left: Number.parseFloat(img.style.left),
        top: Number.parseFloat(img.style.top),
      }));
      assert.equal(geometry.overflow, 'hidden', 'trim + clip usa um viewport de recorte');
      assert.ok(
        geometry.left < 0 && geometry.top < 0,
        `recorte é posicionado antes de redimensionar: ${JSON.stringify(geometry)}`,
      );
      assert.ok(
        geometry.width > geometry.frame.width && geometry.height > geometry.frame.height,
        `recorte ampliado preenche a área da coluna: ${JSON.stringify(geometry)}`,
      );
      await page.locator('#stage').screenshot({ path: '/tmp/nuwell-taylor-slide6-visual.png' });
    }
    if (index === 6) {
      assert.equal(await page.locator('#stage .d-table thead th').count(), 3);
      assert.equal(await page.locator('#stage .d-table tbody tr').count(), 4);
      await page.locator('#stage').screenshot({ path: '/tmp/nuwell-taylor-slide7-visual.png' });
    }
  }
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify(
      {
        result: 'PASS',
        slidesRendered: titles.map((index) => index + 1),
        browserImageLoads: Object.keys(mediaFiles).length,
        screenshots: [
          '/tmp/nuwell-taylor-slide5-visual.png',
          '/tmp/nuwell-taylor-slide6-visual.png',
          '/tmp/nuwell-taylor-slide7-visual.png',
        ],
        errors,
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  await vite?.close();
  await rm(isolated, { recursive: true, force: true });
  await Promise.all([unlink(sveltePath).catch(() => {}), unlink(htmlPath).catch(() => {})]);
  delete process.env.NUWELL_PROJECT_ROOT;
}
