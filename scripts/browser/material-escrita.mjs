// MEMÓRIA: executar via bash scripts/teste-memoria-limitada.sh node scripts/browser/material-escrita.mjs
import '../exigir-limite-memoria.mjs';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const root = await mkdtemp(join(tmpdir(), 'material-'));
process.env.NUWELL_PROJECT_ROOT = root;
let server, browser, page;
try {
  server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium-browser' });
  page = await browser.newPage();
  page.setDefaultTimeout(6500);
  page.on('pageerror', (e) => console.error(e.message));
  await page.goto(server.resolvedUrls.local[0] + 'editor');
  await page.getByText('Material do aluno', { exact: true }).first().click();
  const quick = page.locator('[data-quick-slide]').first();
  await quick.click();
  await page.keyboard.type('vamos dizer q $x=4$ e ae?', { delay: 35 });
  const linha = page
    .locator('[contenteditable=true]')
    .filter({ has: page.locator('[data-fonte="$x=4$"]') })
    .first();
  await linha.locator('.latex-math').waitFor();
  assert.match(await linha.innerText(), /e ae\?$/);
  await linha.screenshot({ path: '/tmp/material-linha.png' });
  await linha.locator('[data-fonte]').click();
  const mf = page.locator('.material-math-editor math-field');
  await page.waitForFunction(() => document.activeElement.tagName === 'MATH-FIELD');
  await page.keyboard.press('Control+a');
  await page.keyboard.type('y=7');
  await page.getByText('Concluir', { exact: true }).last().click();
  await page.locator('[data-fonte="$y=7$"]').first().waitFor();
  await page.getByRole('tab', { name: 'Por slide' }).click();
  const next = page.getByLabel('Próximo slide', { exact: true }).last();
  if (await next.isEnabled()) await next.click();
  const id = await quick.getAttribute('data-quick-slide');
  await page.reload();
  await page.locator('.material-split').waitFor();
  await page.waitForSelector('[data-quick-slide="' + id + '"]');
  await page.getByRole('tab', { name: 'Documento' }).click();
  const doc = page.locator('.material-doc-scroll');
  await doc.evaluate((el) => (el.scrollTop = 320));
  await page.waitForFunction(() => document.querySelector('.material-doc-scroll').scrollTop === 320);
  await page.waitForTimeout(150);
  await page.reload();
  await page.waitForFunction(() => document.querySelector('.material-doc-scroll')?.scrollTop === 320);
  console.log('OK fórmula, edição, aba, slide e rolagem');
} catch (e) {
  console.error((await page?.locator('body').innerText())?.slice(0, 300));
  throw e;
} finally {
  await browser?.close();
  await server?.close();
  await rm(root, { recursive: true, force: true });
}
