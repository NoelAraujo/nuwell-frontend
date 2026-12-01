// MEMÓRIA: não remover este import. Use npm test -- scripts/sobre-versao-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const versao = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8')).version;

test('Configurações → Sobre mostra a versão do package.json e leva ao changelog', { timeout: 90000 }, async () => {
  const projetos = await mkdtemp(join(tmpdir(), 'nuwell-sobre-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = projetos;
  let server, browser;
  try {
    await mkdir(join(projetos, 'projetos', 'demo'), { recursive: true });
    await writeFile(
      join(projetos, 'projetos', 'demo', 'deck.ndjson'),
      [
        { f: 'nuwell/deck/1', v: 3, t: 'Sobre' },
        {
          i: 's0000001',
          T: 'slide',
          d: { categoria: 'A' },
          g: { base: 'center', colunas: [1], linhas: [1], areas: [['t']] },
        },
        { i: 't', T: 'titulo', d: { titulo: 'Olá' } },
      ]
        .map((r) => JSON.stringify(r))
        .join('\n') + '\n',
    );
    server = await createServer({ root: raiz, logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page.locator('#main-preview h1').waitFor();
    await page.locator('.settings-button').click();
    await page.locator('[data-global-section="about"]').click();
    assert.equal((await page.locator('[data-about-version]').innerText()).trim(), versao);
    assert.match(await page.locator('#global-about-changelog').getAttribute('href'), /CHANGELOG\.md$/);
    assert.deepEqual(erros, []);
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(projetos, { recursive: true, force: true });
  }
});
