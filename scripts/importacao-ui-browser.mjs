// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
/** Smoke isolado da UI: requer Vite em execução e Playwright/Chrome locais.
 * Não monta App, não inicia autosave e intercepta todas as requisições de importação.
 */
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const root = fileURLToPath(new URL('../', import.meta.url));
const name = `.importacao-ui-${process.pid}.html`;
const path = `${root}${name}`;
const links = (await readFile(`${root}index.html`, 'utf8')).match(/<link[^>]+>/g).join('\n');
await writeFile(
  path,
  `${links}<button id="open">Importar</button><div id="target"></div><script type="module">
import {mount} from 'svelte';
import Dialog from '/src/lib/components/ImportBeamerDialog.svelte';
import {autossave} from '/src/lib/projetos/autossave.svelte.ts';
autossave.adotarImportacao = project => { window.adopted = project; };
const dialog = mount(Dialog,{target:document.querySelector('#target')});
document.querySelector('#open').onclick = () => dialog.open();window.ready=true;
</script>`,
);
let browser;
try {
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  });
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/importar/beamer**', async (route) => {
    const url = route.request().url();
    if (route.request().method() === 'DELETE') return route.fulfill({ status: 204 });
    const commit = /\/beamer\/teste$/.test(url);
    if (commit) await new Promise((resolve) => setTimeout(resolve, 300));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        commit
          ? { nome: 'importacao-ui-isolada', texto: 'mock: never persisted', revisao: '1' }
          : {
              token: 'teste',
              titulo: 'Apresentação de teste',
              nome: 'importacao-ui-isolada',
              slides: 2,
              diagnosticos: [{ mensagem: 'TikZ preservado como fonte.' }],
            },
      ),
    });
  });
  await page.goto(`${process.env.VITE_URL || 'http://127.0.0.1:5190'}/${name}`);
  await page.waitForFunction(() => window.ready);
  await page.locator('#open').click();
  await page.getByRole('button', { name: 'Converter e revisar' }).click();
  assert.match(await page.getByRole('alert').textContent(), /Selecione/);
  assert.equal(await page.locator('#beamer-files').evaluate((node) => node === document.activeElement), true);
  await page.locator('#beamer-files').setInputFiles({
    name: 'main.tex',
    mimeType: 'text/plain',
    buffer: Buffer.from('\\begin{frame}Teste\\end{frame}'),
  });
  await page.getByRole('button', { name: 'Converter e revisar' }).click();
  await page.getByRole('heading', { name: 'Apresentação de teste' }).waitFor();
  await page.getByText('TikZ preservado como fonte.').waitFor();
  await page.getByRole('button', { name: 'Importar e abrir' }).click();
  assert.equal(await page.getByRole('button', { name: 'Cancelar', exact: true }).isDisabled(), true);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('dialog').evaluate((node) => node.open), true);
  await page.waitForFunction(() => window.adopted);
  assert.equal(await page.locator('dialog').evaluate((node) => node.open), false);
  assert.equal(await page.locator('#open').evaluate((node) => node === document.activeElement), true);
  assert.deepEqual(errors, []);
  console.log('Importação UI: validação, conversão, avisos, commit protegido e foco passaram (rede simulada).');
} finally {
  await browser?.close();
  await unlink(path);
}
