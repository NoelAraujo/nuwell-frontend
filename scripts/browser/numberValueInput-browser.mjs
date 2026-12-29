// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';
const root = new URL('../../', import.meta.url).pathname;
const fixture = `.number-value-${process.pid}`;
let server, browser;
try {
  const links = (await readFile(root + 'index.html', 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
  await writeFile(
    root + fixture + '.svelte',
    `<script lang="ts">
import NumberValueInput from '/src/lib/components/NumberValueInput.svelte';
import '/src/lib/blocos/titulo/titulo.css';
import '/src/lib/block-studio/estilos/controles.css';
let values = $state({auto:-2, required:20, decimal:0.06});
window.values = values;
</script>
<div class="titulo-editor" style="max-width:360px;padding:24px;margin:auto"><div class="studio-controls studio-control-stack">
<div class="studio-control-field"><label for="auto">x mínimo</label><NumberValueInput id="auto" label="x mínimo" value={values.auto} allowEmpty oninput={v=>values.auto=v}/></div>
<div class="studio-control-field"><label for="required">Máximo de iterações</label><NumberValueInput id="required" label="Máximo de iterações" value={values.required} min={1} max={100} resetValue={20} oninput={v=>values.required=v}/></div>
<div class="studio-control-field"><label for="decimal">Passo decimal</label><NumberValueInput id="decimal" label="Passo decimal" value={values.decimal} step={0.01} resetValue={0.06} oninput={v=>values.decimal=v}/></div>
</div></div>`,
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
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  await page.getByRole('spinbutton', { name: 'x mínimo', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Usar automático para x mínimo', exact: true }).click();
  assert.equal(await page.evaluate(() => window.values.auto), '');
  await page.getByRole('button', { name: 'Aumentar x mínimo', exact: true }).click();
  assert.equal(await page.evaluate(() => window.values.auto), 1);
  const required = page.getByRole('spinbutton', { name: 'Máximo de iterações', exact: true });
  await required.fill('');
  await required.press('Tab');
  assert.equal(await page.evaluate(() => window.values.required), 20, 'required field never emits empty');
  await required.fill('7');
  await required.press('Tab');
  await page.getByRole('button', { name: 'Restaurar padrão de Máximo de iterações: 20', exact: true }).click();
  assert.equal(await page.evaluate(() => window.values.required), 20);
  await required.fill('100');
  await required.press('Tab');
  assert.equal(
    await page.getByRole('button', { name: 'Aumentar Máximo de iterações', exact: true }).isDisabled(),
    true,
  );
  const decimal = page.getByRole('spinbutton', { name: 'Passo decimal', exact: true });
  await page.getByRole('button', { name: 'Aumentar Passo decimal', exact: true }).click();
  assert.equal(await page.evaluate(() => window.values.decimal), 0.07);
  await decimal.fill('0,29');
  await decimal.press('ArrowUp');
  await decimal.press('Tab');
  assert.equal(await page.evaluate(() => window.values.decimal), 0.3);
  await decimal.fill('-');
  await decimal.press('Tab');
  assert.equal(
    await page.evaluate(() => window.values.decimal),
    0.3,
    'incomplete numeric input cannot reach the motor',
  );
  assert.equal(
    await decimal.evaluate((el) => getComputedStyle(el).borderTopWidth),
    '0px',
    'compound field has one outer border',
  );
  await page.screenshot({ path: '/tmp/number-value-desktop.png' });
  await page.setViewportSize({ width: 390, height: 700 });
  await page.screenshot({ path: '/tmp/number-value-mobile.png' });
  assert.deepEqual(errors, []);
  console.log(
    'PASS: contextual auto/default reset, required values, decimal steps, keyboard and numeric input styling',
  );
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(root + fixture + ext).catch(() => {})));
}
