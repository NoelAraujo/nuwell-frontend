import './exigir-limite-memoria.mjs';
// MEMÓRIA: systemd-run limita a árvore a 4 GiB. Ver docs/TESTES-E-MEMORIA.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, copyFile, rm } from 'node:fs/promises';
import { globSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

test('Ctrl+V no palco preserva sete blocos do exemplo de Bhaskara', { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-colagem-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    await copyFile('scripts/fixtures/fisica-passo-a-passo.deck.ndjson', join(root, 'projetos', 'demo', 'deck.ndjson'));
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({
      headless: true,
      executablePath: process.env.CHROME_PATH ?? globSync(join(homedir(), '.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell')).at(-1),
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page.locator('#main-preview .deck-content').waitFor({ timeout: 10000 });
    const palco = page.locator('#main-preview .deck-content');
    const anteriores = await palco.locator(':scope > [data-block]').count();
    const exemplo = String.raw`# Equação do segundo grau

Uma equação do segundo grau possui a forma geral:

$$ax^2 + bx + c = 0$$

O discriminante é dado por:

$$\Delta = b^2 - 4ac$$

As raízes são calculadas pela fórmula de Bhaskara:

$$x = \frac{-b \pm \sqrt{\Delta}}{2a}$$`;
    const partes = exemplo.split('O discriminante');
    const casos = [
      [partes[0], '', 3, 1],
      ['O discriminante' + partes[1], '', 4, 2],
      [exemplo, ''],
      [exemplo, '<pre><code>' + exemplo + '</code></pre>'],
      ['```markdown\n' + exemplo + '\n```', ''],
    ];
    let total = anteriores;
    let equacoes = 0;
    for (const [texto, html, quantidade = 7, formulas = 3] of casos) {
      await page.locator('#main-preview').click({ position: { x: 5, y: 5 } });
      await page.evaluate(async ({ texto, html }) => {
        if (!html) return navigator.clipboard.writeText(texto);
        await navigator.clipboard.write([new ClipboardItem({
          'text/plain': new Blob([texto], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' }),
        })]);
      }, { texto, html });
      await page.keyboard.press('Control+v');
      const blocos = palco.locator(':scope > [data-block]');
      total += quantidade;
      equacoes += formulas;
      await blocos.nth(total - 1).waitFor({ state: 'visible', timeout: 4000 });
      assert.equal(await blocos.count(), total, JSON.stringify(errors));
      assert.equal(await blocos.locator('[data-equacao-latex]:visible').count(), equacoes);
      await page.evaluate(() => document.fonts.ready);
      const caixas = await blocos.evaluateAll((els) => els.map((el) => {
        const { x, y, right, bottom } = el.getBoundingClientRect();
        return { id: el.dataset.block, x, y, right, bottom };
      }));
      for (const [k, a] of caixas.entries()) {
        for (const b of caixas.slice(k + 1)) {
          const largura = Math.min(a.right, b.right) - Math.max(a.x, b.x);
          const altura = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
          assert.ok(largura <= 1 || altura <= 1, 'Sobreposição: ' + a.id + ' e ' + b.id);
        }
      }
    }
  } finally {
    await browser?.close();
    await server?.close();
    await rm(root, { recursive: true, force: true });
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
  }
});
