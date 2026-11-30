// MEMÓRIA: não remover este import. Execute via npm test -- scripts/pdf-download-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const executar = promisify(execFile);

test('Gerar PDF baixa o mesmo conteúdo que a impressão Chromium', { timeout: 100_000 }, async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'nuwell-pdf-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = pasta;
  let vite;
  let browser;
  try {
    vite = await createServer({ logLevel: 'error', cacheDir: join(pasta, '.vite'), server: { port: 0, hmr: false } });
    await vite.listen();
    browser = await chromium.launch({ channel: 'chrome' });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => {
      window.print = () => {
        throw new Error('O diálogo de impressão foi chamado');
      };
    });
    await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/?tela=editor`);
    await page.locator('#main-preview').waitFor();
    const total = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.slideWidthPx = 1280;
      editor.slideHeightPx = 800;
      const foto = (await import('/src/assets/img/terra-nasa.webp?url')).default;
      const slide = (id, block, hidden = false) => ({
        id,
        layout: 'center',
        square: false,
        category: '',
        number: '',
        footer: '',
        hidden,
        blocks: [block],
        grid: { base: 'coluna', colunas: [1], linhas: [1], areas: [[block.id]] },
      });
      editor.slides = [
        slide(101, {
          id: 'foto',
          type: 'figura',
          data: { tipo: 'imagem', imagem: foto, alt: 'Vista urbana', legenda: 'Legenda da imagem' },
        }),
        slide(102, {
          id: 'codigo',
          type: 'codigo',
          data: {
            linguagem: 'javascript',
            titulo: 'Exemplo de código',
            numeracao: true,
            quebraDeLinha: true,
            codigo: `const texto = "${'texto '.repeat(42)}FINAL_DA_LINHA";`,
          },
        }),
        slide(103, { id: 'oculto', type: 'texto', data: { texto: 'SLIDE_OCULTO' } }, true),
      ];
      return editor.slides.filter((slide) => !slide.hidden).length;
    });
    assert.ok(total > 1);
    const antigo = join(pasta, 'impressao.pdf');
    const novo = join(pasta, 'download.pdf');
    let referencia;
    await page.route('**/api/pdf', async (route) => {
      referencia = (async () => {
        const style = await page.addStyleTag({ content: '@page { size: 338.67mm 211.67mm; margin: 0; }' });
        try {
          await page.pdf({ path: antigo, preferCSSPageSize: true, printBackground: true });
        } finally {
          await style.evaluate((node) => node.remove());
          await route.continue();
        }
      })();
    });
    await page.locator('#file-menu-trigger').click();
    const downloadPendente = page.waitForEvent('download');
    await page.locator('#export-pdf-trigger').click();
    const download = await downloadPendente;
    await referencia;
    assert.match(download.suggestedFilename(), /\.pdf$/);
    await download.saveAs(novo);
    const { stdout: info } = await executar('pdfinfo', [novo]);
    assert.match(info, new RegExp(`Pages:\\s+${total}\\b`));
    assert.match(info, /Page size:\s+9[56]\d(?:\.\d+)? x 60\d(?:\.\d+)? pts/);
    const texto = async (arquivo) => (await executar('pdftotext', ['-layout', arquivo, '-'])).stdout;
    const textoNovo = await texto(novo);
    assert.equal(textoNovo, await texto(antigo));
    assert.match(textoNovo, /Exemplo de código/);
    const { stdout: imagens } = await executar('pdfimages', ['-list', novo]);
    assert.match(imagens, /^\s*1\s+0\s+image\s/m);
    assert.match(textoNovo, /FINAL_DA_LINHA/, 'a linha longa não é cortada');
    assert.doesNotMatch(textoNovo, /SLIDE_OCULTO/);
    await executar('pdftoppm', ['-r', '96', '-png', antigo, join(pasta, 'antes')]);
    await executar('pdftoppm', ['-r', '96', '-png', novo, join(pasta, 'depois')]);
    for (let numero = 1; numero <= total; numero++) {
      const antes = await readFile(join(pasta, `antes-${numero}.png`));
      const depois = await readFile(join(pasta, `depois-${numero}.png`));
      assert.ok(antes.equals(depois), `renderização da página ${numero} difere da impressão`);
    }
  } finally {
    await browser?.close();
    await vite?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(pasta, { recursive: true, force: true });
  }
});
