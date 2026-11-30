// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { ensureTikzCore, writeTikzProject } from './tikz-test-fixture.mjs';

const root = new URL('..', import.meta.url).pathname;

test('TikZ compiles locally in Chrome, including package diagrams, cache and errors', async (t) => {
  await ensureTikzCore();
  const port = 4700 + Math.floor(Math.random() * 500);
  const origin = 'http://127.0.0.1:' + port;
  const projectRoot = await mkdtemp(join(tmpdir(), 'nuwell-tikz-vite-'));
  const projectName = await writeTikzProject(projectRoot);
  const server = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      cwd: root,
      env: { ...process.env, NUWELL_PROJECT_ROOT: projectRoot, PORT: String(port) },
      stdio: 'ignore',
    },
  );
  let browser;

  try {
    let ready = false;
    for (let attempt = 0; attempt < 80; attempt += 1) {
      if (server.exitCode !== null) throw new Error('Vite exited with code ' + server.exitCode);
      try {
        const response = await fetch(origin);
        if (response.ok) {
          ready = true;
          break;
        }
      } catch {}
      await delay(125);
    }
    assert.ok(ready, 'Vite did not start in time');

    try {
      browser = await chromium.launch({ channel: 'chrome', headless: true });
    } catch {
      t.skip('Chrome is not installed in this environment');
      return;
    }

    const page = await browser.newPage();
    const externalRequests = [];
    page.on('request', (request) => {
      if (!request.url().startsWith(origin) && !request.url().startsWith('blob:' + origin)) {
        externalRequests.push(request.url());
      }
    });
    await page.goto(origin + '/?projeto=' + projectName);
    // Sem preferência nem motor explícito, o renderizador próprio (SVG vetorial) assume;
    // o SVG do TeX só entra quando o motor é escolhido ou o próprio não está disponível.
    const figuraPropria = page.locator('.tikz-figure__own-image .tikz-svg-2d').first();
    await figuraPropria.waitFor({ timeout: 20_000 });
    assert.equal(await figuraPropria.getAttribute('role'), 'img', 'o renderizador próprio entrega um SVG acessível');
    // A parte seguinte exercita especificamente o runtime TeX→SVG, por escolha explícita.
    const troca = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const slide = editor.slides[0],
        bloco = slide.blocks.find((b) => b.id === 'diagram');
      return editor.updateBlockContent(slide.id, 'diagram', { ...bloco.data, tikzMotor: 'tex' });
    });
    assert.equal(troca.ok, true);
    await page.locator('.tikz-figure svg').first().waitFor({ timeout: 20_000 });
    const compactFigure = page.locator('.tikz-figure.compact svg').first();
    await compactFigure.waitFor({ timeout: 10_000 });
    const skeletonCleared = await page
      .locator('.tikz-figure.compact .tikz-figure__preview')
      .first()
      .evaluate((el) => ({
        skeleton: el.getAttribute('data-skeleton'),
        busy: el.getAttribute('aria-busy'),
      }));
    assert.equal(skeletonCleared.skeleton, null, 'skeleton attribute must clear once TikZ SVG is ready');
    assert.equal(skeletonCleared.busy, null, 'aria-busy must clear once TikZ SVG is ready');
    const initialFigureWidth = await compactFigure.evaluate((element) => element.getBoundingClientRect().width);
    await page.locator('.content-scale-slider').evaluate((slider) => {
      slider.value = '150';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForFunction(
      (width) => {
        const graphic = document.querySelector('.tikz-figure.compact svg');
        return graphic && graphic.getBoundingClientRect().width > width + 1;
      },
      initialFigureWidth,
      { timeout: 5_000 },
    );

    const result = await page.evaluate(async () => {
      const { compileTikz, getCachedTikz } = await import('/src/lib/tikz/compiler.ts');
      const source = [
        '\\usetikzlibrary{positioning,arrows.meta}',
        '\\begin{tikzpicture}',
        '\\node (a) {A};',
        '\\node[right=1cm of a] (b) {B};',
        '\\draw[-{Stealth}] (a) -- (b);',
        '\\end{tikzpicture}',
      ].join('\n');
      const svg = await compileTikz(source);
      const syncCached = getCachedTikz(source);
      const started = performance.now();
      const cached = await compileTikz(source);
      const cacheMs = Math.round(performance.now() - started);
      const plot = await compileTikz(
        '\\begin{tikzpicture}\\begin{axis}[width=4cm,height=3cm]\\addplot[blue,domain=-2:2,samples=10] {x^2};\\end{axis}\\end{tikzpicture}',
      );
      const circuit = await compileTikz(
        '\\begin{circuitikz}\\draw (0,0) to[R,l=$R$] (2,0) to[battery] (2,2) -- (0,2) -- (0,0);\\end{circuitikz}',
      );
      let error = '';
      try {
        await compileTikz('\\begin{tikzpicture}\\draw (0,0) -- ;\\end{tikzpicture}');
      } catch (cause) {
        error = cause instanceof Error ? cause.message : String(cause);
      }
      let emptyError = '';
      try {
        await compileTikz('');
      } catch (cause) {
        emptyError = cause instanceof Error ? cause.message : String(cause);
      }
      return { svg, syncCached, cached, cacheMs, plot, circuit, error, emptyError };
    });

    assert.match(result.svg, /^<svg/);
    assert.equal(result.syncCached, result.svg);
    assert.equal(result.cached, result.svg);
    assert.ok(result.cacheMs < 20, 'in-memory SVG cache should return immediately');
    assert.match(result.plot, /^<svg/, 'PGFPlots source should compile in the browser');
    assert.match(result.circuit, /^<svg/, 'Circuitikz source should compile in the browser');
    assert.match(result.error, /TikZ não compilou/);
    assert.match(result.emptyError, /Adicione código TikZ/);
    assert.deepEqual(externalRequests, [], 'runtime assets must stay on the same origin');
  } finally {
    await browser?.close();
    if (server.exitCode === null) {
      server.kill('SIGTERM');
      await new Promise((resolve) => server.once('exit', resolve));
    }
    await rm(projectRoot, { recursive: true, force: true });
  }
});
