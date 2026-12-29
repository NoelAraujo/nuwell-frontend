// MEMÓRIA: não remover este import. Execute via npm test -- scripts/mesa-soltar-beamer-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const BEAMER = String.raw`\documentclass{beamer}
\begin{document}
\begin{frame}{Primeiro}Texto.\end{frame}
\begin{frame}{Segundo}\[ x^2 \]\end{frame}
\end{document}`;

test('soltar um .tex na mesa cria os slides', { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-soltar-tex-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    const records = [
      { f: 'nuwell/deck/1', v: 3, t: 'Soltar' },
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'Teste', rodape: '' },
        g: { base: 'coluna', areas: [['t']], linhas: [1], colunas: [1] },
      },
      { i: 't', T: 'texto', d: { texto: 'Início' } },
    ];
    await writeFile(join(root, 'projetos', 'demo', 'deck.ndjson'), records.map(JSON.stringify).join('\n') + '\n');
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    const miniaturas = page.locator('.mesa-thumb-button');
    await miniaturas.first().waitFor({ state: 'attached' });
    const transferencia = await page.evaluateHandle((texto) => {
      const dados = new DataTransfer();
      dados.items.add(new File([texto], 'aula.tex', { type: 'text/x-tex' }));
      return dados;
    }, BEAMER);
    const antes = await miniaturas.count();
    assert.equal(antes, 1);
    await page.locator('.mesa-slides').dispatchEvent('drop', { dataTransfer: transferencia });
    await page.waitForFunction((n) => document.querySelectorAll('.mesa-thumb-button').length === n, antes + 2);
  } finally {
    await browser?.close();
    await server?.close();
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
    await rm(root, { recursive: true, force: true });
  }
});
