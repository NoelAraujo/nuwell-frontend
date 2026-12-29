// MEMÓRIA: não remover este import. Execute via npm test -- scripts/abrir-texto-do-disco.test.mjs.
import '../exigir-limite-memoria.mjs';
import '../lib/registrar-runas.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { abrir } from '../../src/lib/deck/ndjson.ts';
import { internalizarImagens } from '../../src/lib/projetos/imagensExternas.ts';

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

test('vazado mantém imagens/x ao ler da pasta; figura ainda vira data:', async () => {
  const bytes = new Uint8Array(600).map((_, i) => i % 251);
  const lerAsset = async () => new Blob([bytes], { type: 'image/png' });
  const doDisco = wire('imagens/abc123.png');
  const lido = await internalizarImagens('p', doDisco, lerAsset);
  assert.equal(lido, doDisco);
  const r = abrir(lido);
  assert.equal(r.ok, true, r.erro);
  const figura = '{"i":"f","T":"figura","d":{"imagem":"imagens/abc123.png"}}';
  assert.match(await internalizarImagens('p', figura, lerAsset), /data:image\/png;base64,/);
  assert.match(
    await internalizarImagens('p', doDisco + figura, lerAsset, true),
    /"T":"figura".*blob:|"imagem":"imagens\/abc123.png".*"T":"figura"/s,
  );
});

test('referência arbitrária continua recusada', () => {
  assert.equal(abrir(wire('https://exemplo.com/a.png')).ok, false);
  assert.equal(abrir(wire('data:image/png;base64,AAAA')).ok, false);
});
