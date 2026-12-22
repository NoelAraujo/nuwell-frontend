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
    // Reproduz a seleção da coluna de fórmulas sem incluir as explicações à esquerda.
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.clearSlides();
      editor.removeBlock('title');
    });
    await page.evaluate((texto) => navigator.clipboard.writeText(texto), exemplo);
    await page.keyboard.press('Control+v');
    await palco.locator('[data-block-type="equacao"]').nth(2).waitFor({ timeout: 4000 });
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.applyLayout('columns');
    });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#main-preview .pilula-colagem'));
    await page.evaluate(async () => {
      await Promise.allSettled(document.querySelector('#main-preview').getAnimations({ subtree: true })
        .filter((a) => a.effect.getTiming().iterations === 1).map((a) => a.finished));
    });
    const formulas = palco.locator('[data-equacao-latex] .latex-math');
    const a = await formulas.first().boundingBox();
    const b = await formulas.last().boundingBox();
    const x = a.x + a.width / 2;
    await page.mouse.move(x, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 - 24, b.y + b.height / 2, { steps: 12 });
    await page.mouse.up();
    const selecionados = palco.locator('.selecionado-no-palco');
    assert.deepEqual(await selecionados.evaluateAll((els) => els.map((e) => e.dataset.blockType)),
      ['equacao', 'equacao', 'equacao']);
    assert.equal(await page.evaluate(() => getSelection().toString()), '');
    await formulas.last().click({ modifiers: ['Control'], timeout: 3000 });
    assert.equal(await selecionados.count(), 2);
  } finally {
    await browser?.close();
    await server?.close();
    await rm(root, { recursive: true, force: true });
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
  }
});
