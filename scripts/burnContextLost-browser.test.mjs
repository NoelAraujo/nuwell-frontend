// MEMÓRIA: não remover este import. Use npm test -- scripts/burnContextLost-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
// Suspeita 3 do pente fino: o canvas WebGL singleton do fogo não se recupera de `webglcontextlost`.
// Rodar: node --test scripts/burnContextLost-browser.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

test('acquireStage devolve um contexto utilizável depois de webglcontextlost', { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-burn-'));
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
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    });
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`, { waitUntil: 'networkidle' });
    const r = await page.evaluate(async () => {
      const { acquireStage } = await import('/src/lib/slides/engine/burn/stage.ts');
      const layer = document.createElement('div');
      document.body.append(layer);
      const first = acquireStage(layer);
      if (!first) return { noWebgl: true };
      const lose = first.gl.getExtension('WEBGL_lose_context');
      lose.loseContext();
      await new Promise((r) => setTimeout(r, 200));
      const second = acquireStage(layer);
      return { noWebgl: false, lostAfterLoss: second ? second.gl.isContextLost() : null };
    });
    if (r.noWebgl) {
      t_skip();
      return;
    }
    assert.equal(r.lostAfterLoss, false, 'acquireStage continua devolvendo o contexto perdido');
  } finally {
    await browser?.close();
    await server?.close();
    await rm(root, { recursive: true, force: true });
  }
});
function t_skip() {
  console.log('sem WebGL neste ambiente');
}
