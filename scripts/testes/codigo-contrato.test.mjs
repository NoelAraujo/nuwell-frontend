// MEMÓRIA: não remover este import. Execute via npm test -- scripts/codigo-contrato.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PADROES_ATIVIDADES_CODIGO,
  PADROES_CODIGO,
  tirarPadroesCodigo,
  validarDadosCodigo,
} from '../../src/lib/blocos/codigo/modelo.ts';
import { parsear, paraNDJSON, validar } from '../../src/lib/deck/ndjson.ts';
import { transacao, diferenciarDecks } from '../../src/lib/deck/operacoes.ts';
import { ESQUEMA_REGISTROS } from '../../src/lib/deck/esquema.ts';

const wire = (d) =>
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Código' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'CÓDIGO' },
      g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['codigo']] },
    },
    { i: 'codigo', T: 'codigo', d },
  ]
    .map((item) => JSON.stringify(item))
    .join('\n') + '\n';
function ler(d) {
  const resultado = parsear(wire(d));
  assert.equal(resultado.ok, true, resultado.erro);
  return resultado.deck;
}
const dadosGravados = (deck) => JSON.parse(paraNDJSON(deck).trimEnd().split('\n')[2]).d;

test('codigo: fonte literal e opções fazem roundtrip sem perda', () => {
  for (const codigo of ['\tconst ação = "<>&😀";  \r\n\r\n// fim\r\n', 'um\ndois\n', 'sem newline final']) {
    const dados = {
      codigo,
      linguagem: 'linguagem-desconhecida',
      titulo: 'Exemplo <literal>',
      numeracao: true,
      quebraDeLinha: true,
      compacto: true,
      executar: false,
      linhasDestacadas: [1, codigo.split('\n').length],
      atividades: { typing: false, durationSeconds: 300, maxStudents: 20 },
    };
    dados.linhasDestacadas = [...new Set(dados.linhasDestacadas)];
    const deck = ler(dados);
    assert.equal(validar(deck).ok, true);
    assert.deepEqual(dadosGravados(deck), dados);
    const reaberto = parsear(paraNDJSON(deck));
    assert.equal(reaberto.ok, true, reaberto.erro);
    assert.deepEqual(reaberto.deck, deck);
  }
});

test('codigo: decks antigos não recebem campos opcionais e padrões são omitidos sem mutação', () => {
  const antigo = { codigo: 'print("Olá")', linguagem: 'python' };
  assert.deepEqual(ler(antigo).slides[0].blocks[0].data, antigo);
  assert.deepEqual(dadosGravados(ler(antigo)), antigo);
  assert.deepEqual(ler({}).slides[0].blocks[0].data, { codigo: '', linguagem: '' });
  const completos = {
    codigo: '',
    linguagem: '',
    ...PADROES_CODIGO,
    linhasDestacadas: [],
    atividades: { ...PADROES_ATIVIDADES_CODIGO },
  };
  const antes = structuredClone(completos);
  assert.deepEqual(tirarPadroesCodigo(completos), {});
  assert.deepEqual(completos, antes);
  assert.deepEqual(dadosGravados(ler(completos)), {});
});

test('codigo: validação recusa opções inválidas antes da leitura, transação e escrita', () => {
  const base = { codigo: 'um\ndois', linguagem: 'js' };
  for (const [campo, valor] of [
    ['titulo', null],
    ['titulo', 3],
    ['codigo', []],
    ['linguagem', null],
    ['numeracao', 'true'],
    ['quebraDeLinha', 1],
    ['compacto', null],
    ['executar', 'sim'],
    ['atividades', null],
    ['atividades', { durationSeconds: 10 }],
    ['atividades', { durationSeconds: 8000 }],
    ['atividades', { maxStudents: 0 }],
    ['atividades', { typing: 'sim' }],
    ['linhasDestacadas', null],
    ['linhasDestacadas', '1'],
    ['linhasDestacadas', [0]],
    ['linhasDestacadas', [3]],
    ['linhasDestacadas', [1.5]],
    ['linhasDestacadas', ['1']],
    ['linhasDestacadas', [1, 1]],
  ]) {
    const dados = { ...base, [campo]: valor };
    assert.match(validarDadosCodigo(dados), new RegExp(campo));
    const lido = parsear(wire(dados));
    assert.equal(lido.ok, false, JSON.stringify(dados));
    assert.match(lido.erro, new RegExp(campo));
    const deck = ler(base);
    deck.slides[0].blocks[0].data = dados;
    assert.equal(validar(deck).ok, false);
    assert.throws(() => paraNDJSON(deck), new RegExp(campo));
    assert.equal(transacao(ler(base), [{ op: 'set', s: 's0000001', i: 'codigo', d: { [campo]: valor } }]).ok, false);
  }
  for (const linha of [NaN, Infinity, -Infinity])
    assert.match(validarDadosCodigo({ ...base, linhasDestacadas: [linha] }), /linhasDestacadas/);
});

test('codigo: set/unset e diff preservam e removem opções de forma atômica', () => {
  const original = ler({ codigo: 'um\ndois', linguagem: 'text' });
  const alterado = transacao(original, [
    {
      op: 'set',
      s: 's0000001',
      i: 'codigo',
      d: { titulo: 'Trecho', numeracao: true, quebraDeLinha: true, compacto: true, linhasDestacadas: [2] },
    },
  ]);
  assert.equal(alterado.ok, true, alterado.erro);
  const aplicado = transacao(original, diferenciarDecks(original, alterado.deck));
  assert.equal(aplicado.ok, true, aplicado.erro);
  assert.deepEqual(aplicado.deck, alterado.deck);
  assert.equal(original.slides[0].blocks[0].data.titulo, undefined);
  const invalido = transacao(alterado.deck, [{ op: 'set', s: 's0000001', i: 'codigo', d: { codigo: 'uma linha' } }]);
  assert.equal(invalido.ok, false);
  assert.equal(alterado.deck.slides[0].blocks[0].data.codigo, 'um\ndois');
  const restaurado = transacao(alterado.deck, [
    {
      op: 'set',
      s: 's0000001',
      i: 'codigo',
      d: {},
      unset: ['titulo', 'numeracao', 'quebraDeLinha', 'compacto', 'linhasDestacadas'],
    },
  ]);
  assert.equal(restaurado.ok, true, restaurado.erro);
  assert.deepEqual(restaurado.deck, original);
});

test('codigo: schema descreve opções e codec preserva extensões legadas desconhecidas', () => {
  const schema = ESQUEMA_REGISTROS.oneOf.find((item) => item.properties?.T?.const === 'codigo').properties.d;
  assert.equal(schema.properties.titulo.type, 'string');
  for (const campo of ['numeracao', 'quebraDeLinha', 'compacto', 'executar'])
    assert.equal(schema.properties[campo].type, 'boolean');
  assert.equal(schema.properties.atividades.type, 'object');
  assert.equal(schema.properties.atividades.properties.durationSeconds.minimum, 30);
  assert.equal(schema.properties.atividades.properties.maxStudents.maximum, 1000);
  assert.equal(schema.properties.linhasDestacadas.uniqueItems, true);
  assert.deepEqual(schema.properties.linhasDestacadas.items, { type: 'integer', minimum: 1 });
  const dados = { codigo: 'x', linguagem: 'text', extensaoLegada: { preservar: true } };
  assert.deepEqual(dadosGravados(ler(dados)), dados);
});
