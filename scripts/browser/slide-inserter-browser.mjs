// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = new URL('../../', import.meta.url).pathname;
const fixture = `.slide-inserter-${process.pid}`;
let server, browser;
try {
  const links = (await readFile(root + 'index.html', 'utf8')).match(/<link[^>]+>/g).join('\n');
  await writeFile(
    root + fixture + '.svelte',
    `<script lang="ts">
import SlideStage from '/src/lib/components/SlideStage.svelte';
import PainelEstrutura from '/src/lib/estrutura/PainelEstrutura.svelte';
import { editor } from '/src/lib/state/editor.svelte';
let panel;
window.fixtureEditor = editor;
</script>
<div class="composition" style="height:100vh"><SlideStage onsettings={()=>{}} onlegibility={()=>{}} onswap={()=>editor.setSwapMode(!editor.swapActive)} onestrutura={()=>{}} oninserir={(anchor,after)=>panel.abrirPaleta(anchor,after)} onselectblock={()=>{}} oninlineedit={()=>{}} /><PainelEstrutura bind:this={panel} aberta={false} /></div>`,
  );
  await writeFile(
    root + fixture + '.html',
    `<!doctype html><html><head>${links}</head><body><script type="module">import {mount} from 'svelte';import Fixture from './${fixture}.svelte';mount(Fixture,{target:document.body});</script></body></html>`,
  );
  server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
  await server.listen();
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium-browser',
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (error) => {
    errors.push(error.message);
    console.error(error.message);
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  await page.locator('#main-preview .deck-content > [data-block]').first().waitFor();
  const show = async () => {
    const rect = await page.locator('#main-preview .deck-content > [data-block]:not([hidden])').first().boundingBox();
    await page.mouse.move(rect.x + rect.width / 2, Math.max(8, rect.y + Math.min(rect.height / 2, 20)));
    await page.locator('.slide-block-inserter button').waitFor();
  };
  await show();
  await page.mouse.move(5, 5);
  await assert.equal(await page.locator('.slide-block-inserter').count(), 0);
  await show();
  const count = await page.evaluate(() => window.fixtureEditor.slide.blocks.length);
  const after = await page.locator('#main-preview .deck-content > [data-block]').first().getAttribute('data-block');
  await page.locator('.slide-block-inserter button').click();
  await page
    .locator('.estrutura-paleta')
    .getByRole('menuitem', { name: /^Texto/ })
    .first()
    .click();
  await page
    .locator('.estrutura-paleta .estrutura-submenu')
    .getByRole('menuitem', { name: /^Texto/ })
    .first()
    .click();
  await page.waitForFunction((n) => window.fixtureEditor.slide.blocks.length === n + 1, count);
  const order = await page.evaluate(() => window.fixtureEditor.slide.grid.areas.flat());
  const selected = await page.evaluate(() => window.fixtureEditor.selectedBlock.blockId);
  assert.ok(order.indexOf(selected) > order.indexOf(after), 'new block follows indicated block');
  await page.keyboard.press('Escape');
  await page.locator('#slide-edit-trigger').click();
  await page.mouse.move(700, 400);
  assert.equal(await page.locator('.slide-block-inserter').count(), 0);
  await page.locator('#slide-edit-trigger').click();
  await page.evaluate(() => {
    window.fixtureEditor.zoom = 150;
  });
  await show();
  await page.setViewportSize({ width: 800, height: 900 });
  await show();
  await page.screenshot({ path: '/tmp/slide-inserter-verified.png' });
  assert.deepEqual(errors, []);
  console.log('PASS: hover, dismissal, insertion order, edit mode, zoom and narrow viewport');
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(root + fixture + ext).catch(() => {})));
}
