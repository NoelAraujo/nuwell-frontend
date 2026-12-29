// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { writeTikzProject } from '../lib/tikz-test-fixture.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const projectRoot = await mkdtemp(join(tmpdir(), 'nuwell-tikz-production-'));
const projectName = await writeTikzProject(projectRoot, undefined, undefined, 'tex');
let server;
let browser;

function runBuild() {
  return new Promise((resolve, reject) => {
    const build = spawn('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
    build.once('error', reject);
    build.once('exit', (code) =>
      code === 0 ? resolve() : reject(new Error('npm run build failed with code ' + code)),
    );
  });
}

function startProductionServer() {
  return new Promise((resolve, reject) => {
    server = spawn(process.execPath, ['scripts/ferramentas/servir.mts'], {
      cwd: root,
      env: { ...process.env, PORT: '0', NUWELL_ROOT: root, NUWELL_PROJECT_ROOT: projectRoot },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    let errors = '';
    server.stdout.on('data', (chunk) => {
      output += chunk;
      const match = /http:\/\/127\.0\.0\.1:\d+/.exec(output);
      if (match) resolve(match[0]);
    });
    server.stderr.on('data', (chunk) => {
      errors += chunk;
    });
    server.once('error', reject);
    server.once('exit', (code) => reject(new Error('Production server exited (' + code + '): ' + errors)));
    setTimeout(() => reject(new Error('Production server startup timed out: ' + errors)), 10_000).unref();
  });
}

try {
  await runBuild();
  const origin = await startProductionServer();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage();
  const externalRequests = [];
  const pageErrors = [];
  const runtimeResponses = new Map();
  page.on('request', (request) => {
    if (!request.url().startsWith(origin) && !request.url().startsWith('blob:' + origin)) {
      externalRequests.push(request.url());
    }
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (path.endsWith('tex.wasm.gz') || path.endsWith('core.dump.gz')) {
      runtimeResponses.set(path, {
        status: response.status(),
        encoding: response.headers()['content-encoding'] ?? null,
      });
    }
  });

  const started = Date.now();
  await page.goto(origin + '/?projeto=' + projectName);
  const rendered = page.locator('.tikz-figure[data-state="ready"] svg').first();
  await rendered.waitFor({ timeout: 30_000 });

  assert.equal(await rendered.count(), 1);
  assert.equal(externalRequests.length, 0, 'external requests: ' + externalRequests.join(', '));
  assert.deepEqual(pageErrors, []);
  assert.equal(runtimeResponses.get('/vendor/tikzjax/tex.wasm.gz')?.status, 200);
  assert.equal(runtimeResponses.get('/vendor/tikzjax/core.dump.gz')?.status, 200);
  assert.equal(runtimeResponses.get('/vendor/tikzjax/tex.wasm.gz')?.encoding, null);
  assert.equal(runtimeResponses.get('/vendor/tikzjax/core.dump.gz')?.encoding, null);
  console.log(
    'Produção TikZ: build + scripts/servir.mts + Chrome + TeX→SVG PASS (' +
      (Date.now() - started) +
      ' ms; sem rede externa; Content-Encoding wasm=' +
      runtimeResponses.get('/vendor/tikzjax/tex.wasm.gz')?.encoding +
      ', core=' +
      runtimeResponses.get('/vendor/tikzjax/core.dump.gz')?.encoding +
      ').',
  );
} finally {
  await browser?.close();
  if (server?.exitCode === null) {
    server.kill('SIGTERM');
    await new Promise((resolve) => server.once('exit', resolve));
  }
  await rm(projectRoot, { recursive: true, force: true });
}
