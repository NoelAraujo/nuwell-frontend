// MEMÓRIA: não remover este import. Execute via npm test -- scripts/codigo-arquivo-browser.test.mjs.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

test('bloco de código: carregar arquivo pelo botão e arrastando', { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-codigo-arquivo-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  const registros = [
    { f: 'nuwell/deck/1', v: 3, t: 'Código' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'Código', rodape: '' },
      g: { base: 'coluna', areas: [['c']], linhas: [1], colunas: [1], rolagem: true },
    },
    { i: 'c', T: 'codigo', d: { codigo: 'x = 0\n', linguagem: 'javascript' } },
  ];
  let server, browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    await writeFile(
      join(root, 'projetos', 'demo', 'deck.ndjson'),
      registros.map((r) => JSON.stringify(r)).join('\n') + '\n',
    );
    server = await createServer({ logLevel: 'error', server: { hmr: false, port: 0, host: '127.0.0.1' } });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.stack || e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page.locator('#main-preview [data-block="c"] .deck-code-frame').waitFor();
    await page.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(1, 'c');
      estadoEstudio.modo = 'todas';
      estadoEstudio.ferramentaAtiva = 'editCode';
    });
    const dialog = page.locator('dialog.generic-studio[open]');
    const campo = dialog.locator('textarea[data-k="codigo"]');
    await campo.waitFor();

    // Botão: o arquivo vira o código, a linguagem vem da extensão e o título do nome.
    await dialog.locator('[data-entrada-arquivo-codigo]').setInputFiles({
      name: 'busca.py',
      mimeType: 'text/x-python',
      buffer: Buffer.from('def f():\r\n\treturn "ação"\r\n'),
    });
    await page.waitForFunction(() => document.querySelector('textarea[data-k="codigo"]').value.includes('ação'));
    assert.equal(await campo.inputValue(), 'def f():\n\treturn "ação"\n');
    assert.equal(await dialog.locator('input[data-k="titulo"]').inputValue(), 'busca.py');
    await page.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.ferramentaAtiva = 'language';
    });
    await dialog.locator('select[data-k="linguagem"]').waitFor();
    assert.equal(await dialog.locator('select[data-k="linguagem"]').inputValue(), 'python');
    await page.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.ferramentaAtiva = 'editCode';
    });
    await campo.waitFor();

    // Arrastar: solta um .js sobre o campo; título já preenchido é preservado.
    await campo.evaluate((el) => {
      const dt = new DataTransfer();
      dt.items.add(new File(['console.log(1);\n'], 'ola.js', { type: 'text/javascript' }));
      el.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    });
    await page.waitForFunction(() => document.querySelector('textarea[data-k="codigo"]').value === 'console.log(1);\n');
    assert.equal(await dialog.locator('input[data-k="titulo"]').inputValue(), 'busca.py');

    // Binário é recusado e o código não muda.
    await dialog
      .locator('[data-entrada-arquivo-codigo]')
      .setInputFiles({ name: 'x.bin', mimeType: 'application/octet-stream', buffer: Buffer.from([65, 0, 66]) });
    await page.waitForTimeout(500);
    assert.equal(await campo.inputValue(), 'console.log(1);\n');
    assert.deepEqual(erros, []);
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
