// Caso do grupo palco (veio de scripts/imagens-externas-browser.test.mjs).
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

export const cenarios = {};

export function registrar(caso, grupo) {
  caso('IndexedDB real: o deck guardado é pequeno e a leitura devolve o texto idêntico', async ({ carregar }) => {
    const { page } = await carregar('zoom');
    await page.goto(new URL('/projetos', page.url()).href, { waitUntil: 'networkidle' });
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
  });
}
