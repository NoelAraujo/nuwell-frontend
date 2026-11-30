// MEMÓRIA: não remover este import. Use npm test -- scripts/burnMaskCache-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
// Suspeita 4 do pente fino: o cache de máscaras do fogo cresce sem limite por tamanho de palco.
// Rodar: node --test scripts/burnMaskCache-browser.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

test('variantsFor não retém variantes de todos os tamanhos de palco já vistos', { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-mask-'));
  let server, browser;
  try {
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
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`, { waitUntil: 'networkidle' });
    const r = await page.evaluate(async () => {
      const { variantsFor } = await import('/src/lib/slides/engine/burn/mask.ts');
      const first = variantsFor(300, 200)[0];
      if (!first) return { noCanvas: true };
      for (let i = 1; i <= 20; i++) variantsFor(300 + i, 200);
      return { noCanvas: false, retained: variantsFor(300, 200)[0] === first };
    });
    assert.equal(r.noCanvas, false);
    assert.equal(r.retained, false, 'o tamanho mais antigo continua em cache depois de 20 outros tamanhos');
  } finally {
    await browser?.close();
    await server?.close();
    await rm(root, { recursive: true, force: true });
  }
});
