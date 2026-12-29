// AVISO DE MEMÓRIA: rode via `npm test -- scripts/pacote-nuwell.test.mjs` (limitador cgroup de 4 GiB).
import '../exigir-limite-memoria.mjs';
import '../lib/registrar-runas.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { blocoNovo } from '../../src/lib/deck/catalogo.ts';
import { paraNDJSON } from '../../src/lib/deck/ndjson.ts';

const {
  criarPacoteNuwellBytes,
  exportarPacoteNuwellBlob,
  extrairAssetsDoNDJSON,
  FORMATO_PACOTE_NUWELL,
  lerPacoteNuwellBytes,
  reescreverUrlsAssetsNDJSON,
} = await import('../../src/lib/projetos/pacoteNuwell.ts');

function deckDeExemploComAssets() {
  return paraNDJSON({
    titulo: 'Aula de Teste',
    slides: [
      {
        id: 1,
        name: 'Slide 1',
        layout: 'split',
        grid: {
          colunas: [1, 1],
          linhas: [1, 3],
          areas: [
            ['b0000001', 'b0000001'],
            ['b0000002', 'b0000003'],
          ],
        },
        blocks: [
          blocoNovo('titulo', 'b0000001'),
          blocoNovo('figura', 'b0000002', { imagem: '/api/projetos/aula-origem/imagens/grafico.png' }),
          blocoNovo('texto', 'b0000003'),
        ],
      },
    ],
  });
}

test('extrairAssetsDoNDJSON coleta e deduplica imagens e modelos validos', () => {
  const ndjson = [
    deckDeExemploComAssets(),
    '{"extra":"/api/projetos/aula-origem/imagens/grafico.png"}',
    '{"modelo":"/api/projetos/aula-origem/modelos/cubo.glb"}',
    '{"invalido":"/api/projetos/aula-origem/imagens/../../etc/passwd"}',
  ].join('\n');

  const assets = extrairAssetsDoNDJSON(ndjson);
  assert.equal(assets.length, 2);
  assert.deepEqual(assets.map((a) => `${a.pasta}/${a.arquivo}`).sort(), ['imagens/grafico.png', 'modelos/cubo.glb']);
});

test('round-trip completo criarPacoteNuwellBytes -> lerPacoteNuwellBytes preserva deck e binarios', () => {
  const ndjson = deckDeExemploComAssets();
  const imgBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
  const glbBytes = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 5, 6, 7, 8]);

  const zipBytes = criarPacoteNuwellBytes({
    ndjson,
    titulo: 'Aula de Teste',
    projeto: 'aula-origem',
    assets: [
      { pasta: 'imagens', arquivo: 'grafico.png', bytes: imgBytes },
      { pasta: 'modelos', arquivo: 'cubo.glb', bytes: glbBytes },
    ],
    exportadoEm: '2026-11-24T20:00:00.000Z',
  });

  const lido = lerPacoteNuwellBytes(zipBytes);
  assert.equal(lido.ok, true, lido.ok ? '' : lido.erro);
  if (!lido.ok) return;

  assert.equal(lido.titulo, 'Aula de Teste');
  assert.equal(lido.projetoOrigem, 'aula-origem');
  assert.equal(lido.ndjson, ndjson);
  assert.equal(lido.manifesto?.formato, FORMATO_PACOTE_NUWELL);
  assert.equal(lido.assets.length, 2);

  const img = lido.assets.find((a) => a.arquivo === 'grafico.png');
  const glb = lido.assets.find((a) => a.arquivo === 'cubo.glb');
  assert.ok(img && Buffer.from(img.bytes).equals(Buffer.from(imgBytes)));
  assert.ok(glb && Buffer.from(glb.bytes).equals(Buffer.from(glbBytes)));

  const reescrito = reescreverUrlsAssetsNDJSON(lido.ndjson, 'aula-destino', lido.assets);
  assert.ok(reescrito.includes('/api/projetos/aula-destino/imagens/grafico.png'));
  assert.ok(!reescrito.includes('/api/projetos/aula-origem/imagens/grafico.png'));
});

test('lerPacoteNuwellBytes rejeita zip sem deck.ndjson, zip invalido e deck corrompido', () => {
  const semDeck = zipSync({ 'readme.txt': strToU8('vazio') });
  assert.equal(lerPacoteNuwellBytes(semDeck).ok, false);

  const invalido = lerPacoteNuwellBytes(new Uint8Array([1, 2, 3, 4]));
  assert.equal(invalido.ok, false);

  const deckRuim = zipSync({ 'deck.ndjson': strToU8('nao-eh-json') });
  const lido = lerPacoteNuwellBytes(deckRuim);
  assert.equal(lido.ok, false);
});

test('imagem embutida sai como arquivo no pacote e volta ao deck na leitura', async () => {
  const imagem = `data:image/png;base64,${Buffer.alloc(600, 7).toString('base64')}`;
  const ndjson = deckDeExemploComAssets().replace('/api/projetos/aula-origem/imagens/grafico.png', imagem);
  const { blob } = await exportarPacoteNuwellBlob({ ndjson, titulo: 'Aula', projeto: 'aula-origem' });
  const lido = lerPacoteNuwellBytes(new Uint8Array(await blob.arrayBuffer()));
  assert.equal(lido.ok, true, lido.ok ? '' : lido.erro);
  if (!lido.ok) return;
  assert.equal(lido.ndjson, ndjson);
  assert.equal(lido.assets.length, 1);
});
