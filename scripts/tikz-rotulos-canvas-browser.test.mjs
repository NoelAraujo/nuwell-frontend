// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-rotulos-canvas-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';

test('rótulos KaTeX e texto são compostos em PNG sem contaminação do canvas', { timeout: 60000 }, async () => {
  const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/scripts/tikz-rotulos-canvas-fixture.html`, {
      waitUntil: 'networkidle',
    });
    const result = await page.evaluate(() => ({ png: window.png, svg: window.svg, resultado: window.resultado }));
    assert.match(result.png, /^data:image\/png;base64,/);
    assert.match(result.svg, /<defs><style>[\s\S]*\.katex/);
    const urls = [...result.svg.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/g)].map((m) => m[2]);
    assert.ok(
      urls.every((url) => url.startsWith('data:')),
      'SVG não mantém fontes externas',
    );
    assert.equal(result.resultado.rotulos.length, 2);
    assert.ok(result.resultado.rotulos[0].largura > 20);
    assert.ok(result.resultado.rotulos[0].altura > 20);
    assert.ok(result.resultado.rotulos[0].x < 120, 'x/y de entrada representa o centro do rótulo');
    assert.ok(Math.abs(result.resultado.rotulos[1].x + result.resultado.rotulos[1].largura / 2 - 520) < 1);
    assert.ok(result.resultado.limites.maxX > 500);
    assert.deepEqual(errors, []);
    const pixels = await page.evaluate(() => {
      const c = document.querySelector('canvas'),
        x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let alpha = 0,
        red = 0,
        left = 0,
        right = 0;
      for (let y = 0; y < c.height; y++)
        for (let xx = 0; xx < c.width; xx++) {
          const i = (y * c.width + xx) * 4;
          if (x[i + 3] > 0) {
            alpha++;
            if (xx < 500) left++;
            if (xx > 800) right++;
            if (x[i] > x[i + 1] && x[i] > x[i + 2]) red++;
          }
        }
      return { alpha, red, left, right };
    });
    assert.ok(pixels.alpha > 200, 'PNG contém pixels de glifos');
    assert.ok(pixels.red > 10, 'PNG contém a tinta vermelha do texto');
    assert.ok(pixels.left > 100, 'primeiro rótulo aparece na primeira posição distante');
    assert.ok(pixels.right > 100, 'segundo rótulo aparece na segunda posição distante');
    const screenshot = await page.locator('#out').screenshot();
    assert.ok(screenshot.byteLength > 1000, 'captura renderizada da fórmula complexa e do texto');
  } finally {
    await browser?.close();
    await server.close();
  }
});
