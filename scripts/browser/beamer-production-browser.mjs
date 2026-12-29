// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
/** Build pronto + serviço standalone, mídia e projetos temporários. */
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const isolated = await mkdtemp(join(tmpdir(), 'nuwell-production-'));
let child, browser;
try {
  child = spawn(process.execPath, ['scripts/ferramentas/servir.mts'], {
    env: { ...process.env, PORT: '0', NUWELL_PROJECT_ROOT: isolated },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let errors = '';
  child.stderr.on('data', (chunk) => (errors += chunk));
  const origin = await new Promise((resolve, reject) => {
    let text = '';
    child.stdout.on('data', (chunk) => {
      text += chunk;
      const m = /http:\/\/127\.0\.0\.1:\d+/.exec(text);
      if (m) resolve(m[0]);
    });
    child.once('exit', () => reject(Error(errors)));
    setTimeout(() => reject(Error('Timeout serviço: ' + errors)), 8000).unref();
  });
  const source = String.raw`\documentclass{beamer}\title{Produção Beamer}\begin{document}\begin{frame}{Slide persistido}Conteúdo do build final.\[a^2+b^2=c^2\]\end{frame}\end{document}`;
  const preview = await (
    await fetch(`${origin}/api/importar/beamer`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ arquivos: [{ nome: 'main.tex', base64: Buffer.from(source).toString('base64') }] }),
    })
  ).json();
  assert.ok(preview.token, JSON.stringify(preview));
  const project = await (await fetch(`${origin}/api/importar/beamer/${preview.token}`, { method: 'POST' })).json();
  assert.ok(project.nome);
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  });
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(`${origin}/?projeto=${project.nome}`);
  await page.getByText('Conteúdo do build final.', { exact: true }).first().waitFor();
  await page.locator('#present-trigger').click();
  await page.locator('dialog[open] .present-rendered-slide').first().waitFor();
  assert.deepEqual(pageErrors, []);
  assert.match(await readFile(join(isolated, 'projetos', project.nome, 'deck.ndjson'), 'utf8'), /Produção Beamer/);
  console.log('Produção: serviço Node standalone + build + importação + abertura + apresentação PASS (sem HMR).');
} finally {
  await browser?.close();
  if (child?.exitCode === null) {
    child.kill('SIGTERM');
    await once(child, 'exit');
  }
  await rm(isolated, { recursive: true, force: true });
}
