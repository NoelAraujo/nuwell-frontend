// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';
const root = new URL('../../', import.meta.url).pathname;
const fixture = `.mathlive-editor-${process.pid}`;
let server, browser;
try {
  const links = (await readFile(root + 'index.html', 'utf8')).match(/<link[^>]+>/g).join('\n');
  await writeFile(
    root + fixture + '.svelte',
    `<script lang="ts">
import DeckSlide from '/src/lib/components/DeckSlide.svelte';
const equation = {id:'eq',type:'equacao',data:{latex:'x^2+1',legenda:'Exemplo'}};
const legacy = {id:'legacy',type:'equacao',data:{numerador:'x²',denominador:'2',resultado:'=1',legenda:''}};
const box = {id:'box',type:'caixa',data:{titulo:'Caixa',estilo:'normal',conteudo:[{tipo:'equacao',latex:'a+b'}]}};
const slide = {id:1,layout:'coluna',square:false,category:'Teste',number:'01',footer:'',blocks:[equation,legacy,box],grid:{colunas:[1],linhas:[1,1,1],areas:[['eq'],['legacy'],['box']],rolagem:true}};
</script>
<div style="width:700px"><DeckSlide {slide} editMode alturaAcompanha skeleton={false} oninlineedit={(slide,id,field,value)=>{window.committed={slide,id,field,value};}} /></div>`,
  );
  await writeFile(
    root + fixture + '.html',
    `<!doctype html><html><head>${links}</head><body><script type="module">import {mount} from 'svelte';import Fixture from './${fixture}.svelte';mount(Fixture,{target:document.body});</script></body></html>`,
  );
  server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
  await server.listen();
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/google-chrome',
  });
  const page = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  const edit = async (locator, value) => {
    await locator.waitFor();
    await locator.evaluate((mf, latex) => {
      mf.value = latex;
      mf.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    }, value);
  };
  const equation = page.locator('[data-block="eq"] math-field');
  await edit(equation, 'z^3');
  await equation.evaluate((mf) => mf.dispatchEvent(new Event('change')));
  assert.equal(await page.evaluate(() => window.committed.value), 'z^3');
  await equation.focus();
  await equation.evaluate(() => window.mathVirtualKeyboard.show());
  assert.equal(
    await page.evaluate(() => window.mathVirtualKeyboard.container === document.body),
    true,
    'inline editor uses the page keyboard',
  );
  await equation.evaluate(() => window.mathVirtualKeyboard.hide());
  await edit(equation, '\\frac{a}{b}');
  await equation.evaluate((mf) => mf.dispatchEvent(new Event('change')));
  assert.equal(await page.evaluate(() => window.committed.value), '\\frac{a}{b}');
  await page.screenshot({ path: '/tmp/mathlive-equation-editor.png' });
  const legacy = page.locator('[data-block="legacy"] math-field');
  await legacy.waitFor();
  assert.equal(await legacy.evaluate((mf) => mf.value), '\\frac{x^{2}}{2}=1');
  await edit(legacy, 'x+1');
  await legacy.evaluate((mf) => mf.dispatchEvent(new Event('change')));
  assert.equal(await page.evaluate(() => window.committed.id), 'legacy');
  const box = page.locator('[data-block="box"] math-field');
  await edit(box, '\\sqrt{x}');
  await box.evaluate((mf) => mf.dispatchEvent(new Event('change')));
  assert.equal(await page.evaluate(() => window.committed.value), '\\sqrt{x}');
  assert.equal(await page.evaluate(() => window.committed.field), 'conteudo.0.latex');
  assert.equal(await page.locator('dialog').count(), 0, 'inline content editing creates no modal');
  assert.deepEqual(errors, []);
  console.log(
    'PASS: inline MathLive, page keyboard, commits, legacy equations and box equations without content modals',
  );
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(root + fixture + ext).catch(() => {})));
}
