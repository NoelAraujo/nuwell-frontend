// MEMÓRIA: não remover este import. Use npm test -- scripts/morphReentrada-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
// Suspeita 1 do pente fino: MorphEngine.morphTo sem proteção contra reentrada.
// Rodar: node --test scripts/morphReentrada-browser.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

test('duas morphTo seguidas sem await deixam o DOM limpo e no último passo', { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-morph-'));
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
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`, { waitUntil: 'networkidle' });
    const r = await page.evaluate(async () => {
      const { MorphEngine } = await import('/src/lib/slides/equationMorph/morphEngine.ts');
      const mk = () => {
        const stage = document.createElement('div');
        const current = document.createElement('div');
        const hidden = document.createElement('div');
        stage.append(current, hidden);
        document.body.append(stage);
        return { current, hidden };
      };
      const norm = (h) => h.replace(/ style=""/g, '').replace(/<span class="katex-mathml">.*?<\/span>/, '');
      const A = '\\frac{a+b}{c}=d+e',
        B = 'a+b=cd+e',
        C = 'a=cd+e-b';
      const out = [];
      for (const delay of [0, 30, 150, 400, 700]) {
        const { current, hidden } = mk();
        const e = new MorphEngine({ current, hidden });
        e.renderInitial(A, true);
        const p1 = e.morphTo(B, true);
        await new Promise((r) => setTimeout(r, delay));
        const p2 = e.morphTo(C, true);
        await p1;
        const midLast = e.getLastLatex(); // p1 acabou, p2 ainda voando?
        await p2;
        await new Promise((r) => setTimeout(r, 200));
        const rc = mk();
        const re = new MorphEngine({ current: rc.current, hidden: rc.hidden });
        re.renderInitial(C, true);
        out.push({
          delay,
          midLast,
          ghosts: current.querySelectorAll('.tm-ghost').length,
          stuck: [...current.querySelectorAll('[class*="tm-"]')].map((n) => n.className),
          html: norm(current.innerHTML) === norm(rc.current.innerHTML),
          last: e.getLastLatex(),
          tokensAttached: e.getLastTokens().every((t) => current.contains(t.el)),
          hiddenKids: hidden.children.length,
        });
      }
      return out;
    });
    console.log(
      'RES ' +
        JSON.stringify(
          r.map(({ delay, midLast, ghosts, stuck, html, last, tokensAttached }) => ({
            delay,
            midLast,
            ghosts,
            stuck,
            html,
            last,
            tokensAttached,
          })),
        ),
    );
    for (const x of r) {
      assert.equal(x.ghosts, 0, 'fantasmas presos ' + x.delay);
      assert.deepEqual(x.stuck, [], 'classes tm-* presas ' + x.delay);
      assert.ok(x.html, 'DOM final difere do render limpo ' + x.delay);
      assert.equal(x.last, 'a=cd+e-b');
      assert.ok(x.tokensAttached, 'tokens fora do DOM ' + x.delay);
      assert.equal(x.hiddenKids, 0);
      assert.equal(x.midLast, 'a=cd+e-b', 'lastLatex regrediu quando a 1a morphTo terminou (delay ' + x.delay + ')');
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server?.close();
    await rm(root, { recursive: true, force: true });
  }
});
