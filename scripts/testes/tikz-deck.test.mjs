// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-deck.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrir, paraNDJSON, FORMATO, VERSAO } from '../../src/lib/deck/ndjson.ts';
import { parsear, validar } from '../../src/lib/deck/ndjson.ts';
import { transacao } from '../../src/lib/deck/operacoes.ts';

const figuraModelo = {
  versao: 1,
  unidade: 'cm',
  dimensao: 3,
  camera: { posicao: [4, 3, 12], alvo: [1, 2, 0], cima: [0, 1, 0] },
  elementos: [
    {
      id: 'sphere-1',
      tipo: 'esfera',
      papel: 'azul',
      cor: '#123abc',
      centro: [2, -1, 3],
      desloc: [0.5, 0, -0.25],
      raio: 1.5,
      opacidade: 0.7,
    },
  ],
};
const figure = (extra = {}) => ({
  tipo: 'imagem',
  imagem: 'assets/figuras/cidade.svg',
  alt: 'Cidade',
  legenda: 'Cidade',
  tikz: '\\draw (0,0) -- (1,1);',
  tikzBibliotecas: ['arrows.meta'],
  opcoesLatex: 'scale=1',
  tikzMotor: 'proprio',
  figuraModelo,
  ...extra,
});
function source(data = figure(), header = { f: FORMATO, v: VERSAO, t: 'Deck' }) {
  return (
    [
      header,
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'X', rodape: '', cantosRetos: false },
        g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['fig']] },
      },
      { i: 'fig', T: 'figura', d: data },
    ]
      .map((x) => JSON.stringify(x))
      .join('\n') + '\n'
  );
}

test('preserva modelo, motor, fonte TikZ e opções ao abrir e serializar', () => {
  const input = source(figure({ tikzMotor: 'tex' }));
  const opened = abrir(input);
  assert.equal(opened.ok, true, opened.erro);
  const serialized = JSON.parse(paraNDJSON(opened.deck).split('\n')[2]);
  assert.equal(serialized.d.tikz, '\\draw (0,0) -- (1,1);');
  assert.deepEqual(serialized.d.tikzBibliotecas, ['arrows.meta']);
  assert.equal(serialized.d.opcoesLatex, 'scale=1');
  assert.equal(serialized.d.tikzMotor, 'tex');
  assert.deepEqual(serialized.d.figuraModelo, figuraModelo);
});

test('figuras legadas sem modelo e motor continuam legíveis', () => {
  const opened = abrir(
    source({ tipo: 'imagem', imagem: 'old.png', alt: '', legenda: '', tikz: '\\draw (0,0)--(1,1);' }),
  );
  assert.equal(opened.ok, true, opened.erro);
  const data = JSON.parse(paraNDJSON(opened.deck).split('\n')[2]).d;
  assert.equal('figuraModelo' in data, false);
  assert.equal('tikzMotor' in data, false);
  assert.equal(data.tikz, '\\draw (0,0)--(1,1);');
});

test('motor inválido e modelo inválido retornam erro explícito sem normalizar a fonte', () => {
  for (const tikzMotor of ['future-engine', null, ['tex'], {}, 7]) {
    const badMotor = abrir(source(figure({ tikzMotor })));
    assert.equal(badMotor.ok, false, `motor ${JSON.stringify(tikzMotor)} deveria ser recusado`);
    assert.match(badMotor.erro, /tikzMotor inválido/);
  }
  const badModel = abrir(source(figure({ figuraModelo: { ...figuraModelo, versao: 2 } })));
  assert.equal(badModel.ok, false);
  assert.match(badModel.erro, /Versão de figura não suportada/);
  const conflict = figure({ imagem: 'old.png', tikz: 'source A', figuraModelo: { ...figuraModelo, elementos: [] } });
  const opened = abrir(source(conflict));
  assert.equal(opened.ok, true);
  const data = JSON.parse(paraNDJSON(opened.deck).split('\n')[2]).d;
  assert.equal(data.imagem, 'old.png');
  assert.equal(data.tikz, 'source A');
  assert.deepEqual(data.figuraModelo, conflict.figuraModelo);
});

test('validação de deck e transações recusam modelo malformado sem descartá-lo', () => {
  const opened = abrir(source());
  assert.equal(opened.ok, true, opened.erro);
  const bad = structuredClone(opened.deck);
  bad.slides[0].blocks[0].data.figuraModelo.elementos[0].desloc[0] = Number.NaN;
  assert.equal(validar(bad).ok, false);
  const viaParse = parsear(source(figure({ figuraModelo: null })));
  assert.equal(viaParse.ok, false);
  assert.match(viaParse.erro, /figuraModelo/);
  const transaction = transacao(opened.deck, [{ op: 'set', s: 's0000001', i: 'fig', d: { figuraModelo: null } }]);
  assert.equal(transaction.ok, false);
  assert.match(transaction.erro, /figuraModelo/);
});

test('preserva receitas raster existentes em figuras com geometria vetorial', () => {
  const recipe = {
    imagemOriginal: 'assets/orig.png',
    pixels: 'assets/pixels.png',
    referencia: 'assets/ref.png',
    modelo: { crop: [1, 2] },
  };
  const data = figure({ edicaoFigura: recipe });
  const opened = abrir(source(data));
  assert.equal(opened.ok, true, opened.erro);
  const serialized = JSON.parse(paraNDJSON(opened.deck).split('\n')[2]).d;
  assert.deepEqual(serialized.edicaoFigura, recipe);
  assert.deepEqual(serialized.figuraModelo, figuraModelo);
});
