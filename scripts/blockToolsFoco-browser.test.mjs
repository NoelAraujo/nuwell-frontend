// MEMÓRIA: não remover este import. Use npm test -- scripts/blockToolsFoco-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

// Fechar um menu da barra do bloco (Esc) devolve o foco ao botão que o abriu.
test('barra do bloco: Esc no menu "Unir equações" devolve o foco ao botão', { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-foco-menu-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    await writeFile(
      join(root, 'projetos', 'demo', 'deck.ndjson'),
      [
        { f: 'nuwell/deck/1', v: 3, t: 'Foco do menu' },
        {
          i: 's0000001',
          T: 'slide',
          d: { categoria: 'TESTE', rodape: '', cantosRetos: false },
          g: { base: 'coluna', colunas: [1], linhas: [1, 1], areas: [['eq-a'], ['eq-b']], rolagem: true },
        },
        { i: 'eq-a', T: 'equacao', d: { latex: 'y=1/x', legenda: 'Primeira' } },
        { i: 'eq-b', T: 'equacao', d: { latex: 'z=x+1', legenda: 'Segunda' } },
      ]
        .map(JSON.stringify)
        .join('\n') + '\n',
    );
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({
      headless: true,
      executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    if ((await page.locator('#slide-estrutura-trigger').getAttribute('aria-pressed')) === 'true')
      await page.locator('#slide-estrutura-trigger').click();
    await page.locator('#main-preview [data-block="eq-a"]').click({ position: { x: 40, y: 30 } });
    const unir = page.getByRole('button', { name: 'Unir equações', exact: true });
    await unir.click();
    await page.locator('.block-tools-menu[role="menu"]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.block-tools-menu[role="menu"]').waitFor({ state: 'detached' });
    await assert.doesNotReject(
      () =>
        page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Unir equações', null, {
          timeout: 3000,
        }),
      'o foco deveria voltar ao botão "Unir equações"',
    );
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server?.close();
    await rm(root, { recursive: true, force: true });
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
  }
});
