// MEMÓRIA: não remover este import. Execute via npm test -- scripts/dinamico-edicao-inline-browser.test.mjs;
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

// Duplo clique no fundo dinâmico libera o título e o subtítulo para edição direta no palco.
const records = [
  { f: 'nuwell/deck/1', v: 3, t: 'Fundo dinâmico editável' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Fundo' },
    g: { base: 'coluna', areas: [['d']], linhas: [1], colunas: [1] },
  },
  { i: 'd', T: 'dinamico', d: { titulo: 'Título antigo', subtitulo: '' } },
];

test('o fundo dinâmico aceita editar título e subtítulo no palco', { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-dinamico-edicao-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server;
  let browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    const deck = join(root, 'projetos', 'demo', 'deck.ndjson');
    await writeFile(deck, records.map((r) => JSON.stringify(r)).join('\n') + '\n');
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    const bloco = page.locator('.main-preview [data-block=d]').first();
    await bloco.waitFor();
    await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
    await bloco.dblclick({ position: { x: 200, y: 200 } });

    const titulo = page.locator('.main-preview [data-inline-field=titulo]');
    const subtitulo = page.locator('.main-preview [data-inline-field=subtitulo]');
    await titulo.waitFor({ timeout: 5000 });
    await subtitulo.waitFor({ timeout: 5000 });
    await titulo.click();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('Título novo');
    await subtitulo.click();
    await page.keyboard.type('Com subtítulo');
    await page.locator('#slide-edit-trigger').click();

    await page.locator('.main-preview h1').filter({ hasText: 'Título novo' }).waitFor();
    const fim = Date.now() + 10000;
    let salvo = '';
    while (Date.now() < fim) {
      salvo = await readFile(deck, 'utf8');
      if (salvo.includes('Título novo') && salvo.includes('Com subtítulo')) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    assert.ok(
      salvo.includes('Título novo') && salvo.includes('Com subtítulo'),
      `o deck deveria guardar os dois textos:\n${salvo}`,
    );
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
