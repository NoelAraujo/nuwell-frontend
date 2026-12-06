// MEMÓRIA: não remover este import. Execute via npm test -- scripts/abrir-texto-do-disco.test.mjs.
import './exigir-limite-memoria.mjs';
import './registrar-runas.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { abrir } from '../src/lib/deck/ndjson.ts';
import { internalizarImagens, externalizarImagens } from '../src/lib/projetos/imagensExternas.ts';

const wire = (imagem) =>
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Texto vazado' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'ABERTURA' },
      g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['abertura']] },
    },
    { i: 'abertura', T: 'vazado', d: { fundo: { tipo: 'imagem', imagem } } },
  ]
    .map((r) => JSON.stringify(r))
    .join('\n') + '\n';

test('arquivo da pasta (imagens/x) vira data: ao ler; só valida após externalizar', async () => {
  const bytes = new Uint8Array(600).map((_, i) => i % 251);
  const doDisco = wire('imagens/abc123.png');
  assert.equal(abrir(doDisco).ok, true);
  const lido = await internalizarImagens('p', doDisco, async () => new Blob([bytes], { type: 'image/png' }));
  assert.match(lido, /data:image\/png;base64,/);
  assert.equal(abrir(lido).ok, false); // o bug
  const { texto } = await externalizarImagens(lido, () => true);
  const r = abrir(texto);
  assert.equal(r.ok, true, r.erro); // a correção
});
