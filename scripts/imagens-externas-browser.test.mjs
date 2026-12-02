// MEMÓRIA: não remover este import. Execute via npm test -- scripts/imagens-externas-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

test('IndexedDB real: o deck guardado é pequeno e a leitura devolve o texto idêntico', { timeout: 90000 }, async () => {
  const raiz = await mkdtemp(join(tmpdir(), 'nuwell-idb-imagens-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = raiz;
  let server, browser;
  try {
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(raiz, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/projetos`, { waitUntil: 'networkidle' });
    const imagem = `data:image/png;base64,${randomBytes(400_000).toString('base64')}`;
    const r = await page.evaluate(async (img) => {
      const { BancoNavegador } = await import('/src/lib/projetos/bancoNavegador.ts');
      const banco = new BancoNavegador();
      const texto =
        [
          { f: 'nuwell/deck/1', v: 3, t: 'IDB' },
          {
            i: 's0000001',
            T: 'slide',
            d: { categoria: 'T' },
            g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['f']] },
          },
          { i: 'f', T: 'figura', d: { imagem: img, alt: 'a' } },
        ]
          .map((x) => JSON.stringify(x))
          .join('\n') + '\n';
      const salvo = await banco.salvarProjeto('idb-teste', texto, null);
      const lido = await banco.lerProjeto('idb-teste');
      // O que de fato está guardado: lê o IndexedDB direto, sem passar pelo banco.
      const bruto = await new Promise((resolver, rejeitar) => {
        const req = indexedDB.open('nuwell-workspace-db');
        req.onerror = () => rejeitar(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(['decks', 'assets'], 'readonly');
          const decks = tx.objectStore('decks').getAll();
          const assets = tx.objectStore('assets').getAll();
          tx.oncomplete = () => {
            db.close();
            resolver({
              decks: decks.result.map((d) => ({ nome: d.nome, tamanho: d.texto.length })),
              assets: assets.result.map((a) => ({ chave: a.chave, bytes: a.blob.size, tipo: a.tipo })),
            });
          };
          tx.onerror = () => rejeitar(tx.error);
        };
      });
      return { ok: salvo.ok, igual: lido.texto === texto, original: texto.length, bruto };
    }, imagem);
    assert.equal(r.ok, true);
    assert.equal(r.igual, true, 'a leitura devolve o texto idêntico');
    const deck = r.bruto.decks.find((d) => d.nome === 'idb-teste');
    assert.ok(deck.tamanho < 2000, `o deck guardado tem ${deck.tamanho} caracteres, não ${r.original}`);
    const asset = r.bruto.assets.find((a) => a.chave.startsWith('idb-teste/imagens/'));
    assert.ok(asset, 'a imagem foi guardada como asset');
    assert.equal(asset.bytes, 400_000);
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
  }
});
