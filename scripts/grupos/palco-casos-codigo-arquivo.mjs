// Caso do grupo palco (veio de scripts/codigo-arquivo-browser.test.mjs).
import assert from 'node:assert/strict';

export const cenarios = {
  codigoArquivo: {
    d: { categoria: 'Código', rodape: '' },
    g: { base: 'coluna', areas: [['arq']], linhas: [1], colunas: [1], rolagem: true },
    blocos: [{ i: 'arq', T: 'codigo', d: { codigo: 'x = 0\n', linguagem: 'javascript' } }],
  },
};

export function registrar(caso, grupo) {
  caso('bloco de código: carregar arquivo pelo botão e arrastando', async ({ carregar }) => {
    const { page, slide } = await carregar('codigoArquivo', { viewport: { width: 1440, height: 960 } });
    const erros = grupo.erros;
    await page.locator('#main-preview [data-block="arq"] .deck-code-frame').waitFor();
    await page.evaluate(async (slide) => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(slide, 'arq');
      estadoEstudio.modo = 'todas';
      estadoEstudio.ferramentaAtiva = 'editCode';
    }, slide);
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
  });
}
