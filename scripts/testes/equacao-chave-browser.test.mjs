// MEMÓRIA: não remover este import. Execute via npm test -- scripts/equacao-chave-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { firefox } from 'playwright';

test('chaves do MathLive ocupam a largura toda no slide', { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-chave-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    const records = [
      { f: 'nuwell/deck/1', v: 3, t: 'Chaves' },
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'Teste', rodape: '' },
        g: { base: 'coluna', areas: [['e']], linhas: [1], colunas: [1] },
      },
      { i: 'e', T: 'equacao', d: { latex: String.raw`\underbrace{\int_0^{2\pi}d\theta}_{2\pi}\xrightarrow{abcdef}` } },
    ];
    await writeFile(join(root, 'projetos', 'demo', 'deck.ndjson'), records.map(JSON.stringify).join('\n') + '\n');
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await firefox.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    const partes = page.locator('#main-preview [data-block="e"] [class^="slice-"] > svg');
    await partes.first().waitFor();
    const larguras = await partes.evaluateAll((svgs) =>
      svgs.map((svg) => [svg.getBoundingClientRect().width, svg.parentElement.getBoundingClientRect().width]),
    );
    assert.ok(larguras.length >= 3);
    for (const [svg, trecho] of larguras)
      assert.ok(Math.abs(svg - trecho) < 1, `svg ${svg}px em trecho de ${trecho}px`);
  } finally {
    await browser?.close();
    await server?.close();
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
    await rm(root, { recursive: true, force: true });
  }
});
