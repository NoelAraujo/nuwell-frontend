// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';
const root = new URL('../../', import.meta.url).pathname;
const fixture = `.mathlive-colors-${process.pid}`;
let server, browser;
try {
  const links = (await readFile(root + 'index.html', 'utf8')).match(/<link[^>]+>/g).join('\n');
  await writeFile(
    root + fixture + '.svelte',
    `<script lang="ts">
import SlideStage from '/src/lib/components/SlideStage.svelte';
import {editor} from '/src/lib/state/editor.svelte';
const slide = {id:1,layout:'bento',square:false,category:'Teste',number:'01',footer:'',blocks:[{id:'eq',type:'equacao',data:{latex:'x^2+1',legenda:'Equação'}}],grid:{colunas:[1],linhas:[1],areas:[['eq']]}};
editor.replaceSlides([slide]);
editor.active=0;
window.fixtureEditor=editor;
function save(slide,id,field,value) { const block=editor.slide.blocks.find(b=>b.id===id); const result=editor.updateBlockContent(slide,id,{...block.data,[field]:value}); if(!result.ok) throw new Error(result.erro); }
</script>
<div class="composition" style="height:100vh"><SlideStage onsettings={()=>{}} onlegibility={()=>{}} onswap={()=>{}} onestrutura={()=>{}} oninserir={()=>{}} onselectblock={()=>{}} oninlineedit={save} /></div>`,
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
  const page = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  await page.locator('#slide-edit-trigger').click();
  const math = page.locator('#main-preview math-field');
  await math.waitFor();
  await math.focus();
  // Opening the MathLive menu blurs the field before applying the chosen style.
  await page.locator('#slide-edit-trigger').focus();
  await math.evaluate((mf) => {
    mf.select();
    mf.applyStyle({ color: '#e11d48', backgroundColor: '#fef08a' }, { silenceNotifications: true });
  });
  const styled = await math.evaluate((mf) => mf.value);
  assert.match(styled, /color/);
  await page.locator('#slide-edit-trigger').click();
  await page.locator('#main-preview .latex-math .ML__base').waitFor();
  assert.equal(
    await page.evaluate(() => window.fixtureEditor.slide.blocks[0].data.latex),
    styled,
    'finishing editing preserves menu styles',
  );
  const colors = await page
    .locator('#main-preview .latex-math [style]')
    .evaluateAll((elements) => elements.map((el) => ({ color: el.style.color, background: el.style.backgroundColor })));
  assert.ok(
    colors.some((style) => style.color === 'rgb(225, 29, 72)'),
    JSON.stringify(colors),
  );
  assert.ok(
    colors.some((style) => style.background === 'rgb(254, 240, 138)'),
    JSON.stringify(colors),
  );
  await page.locator('#slide-edit-trigger').click();
  await math.waitFor();
  assert.equal(await math.evaluate((mf) => mf.value), styled, 'reopening preserves styles');
  assert.deepEqual(errors, []);
  console.log('PASS: MathLive menu foreground/background persist when pencil finishes editing and when reopened');
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(root + fixture + ext).catch(() => {})));
}
