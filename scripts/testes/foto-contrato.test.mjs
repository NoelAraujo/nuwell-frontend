// MEMÓRIA: não remover este import. Use npm test -- scripts/foto-contrato.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Contrato da figura: legenda sobre a foto e tela cheia.
// Referência: docs/PROTOCOLO-DECK.md. Rodar: npm test -- scripts/foto-contrato.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blocoNovo } from '../../src/lib/deck/catalogo.ts';
import { fundos, limparPadroesFigura, posicoes, validarOpcoesFigura } from '../../src/lib/deck/figuras.ts';
import { ESQUEMA_REGISTROS } from '../../src/lib/deck/esquema.ts';
import {
  FORMATO,
  VERSAO,
  abrir,
  idDeSlide,
  paraNDJSON,
  parsear,
  tirarPadroes,
  validar,
} from '../../src/lib/deck/ndjson.ts';

const base = { tipo: 'imagem', imagem: 'a.png', alt: '', legenda: 'x' };

function deckCom(dados) {
  const bloco = { ...blocoNovo('figura', 'photo'), data: { ...base, ...dados } };
  return {
    titulo: 'T',
    slides: [
      {
        id: 1,
        layout: 'coluna',
        square: false,
        category: 'X',
        number: '01',
        footer: '',
        blocks: [bloco],
        grid: { colunas: [1], linhas: [1], areas: [['photo']], rolagem: true },
      },
    ],
  };
}
const dadosDoBloco = (texto) => JSON.parse(texto.trimEnd().split('\n')[2]).d;
const lerDados = (texto) => {
  const r = parsear(texto);
  assert.equal(r.ok, true, r.erro);
  return r.deck.slides[0].blocks[0].data;
};

test('as listas exportadas têm os valores do contrato', () => {
  assert.deepEqual(
    [...posicoes],
    ['faixa', 'inferior-esquerda', 'inferior-direita', 'superior-esquerda', 'superior-direita'],
  );
  assert.deepEqual([...fundos], ['padrao', 'vidro', 'solido', 'sombra']);
});

test('validarOpcoesFigura: ausentes e valores válidos passam', () => {
  assert.equal(validarOpcoesFigura(base), null);
  assert.equal(
    validarOpcoesFigura({
      ...base,
      posicaoLegenda: 'superior-direita',
      fundoLegenda: 'vidro',
      contrasteAutomaticoLegenda: false,
      veuLegenda: 0.4,
      rotuloLegenda: true,
      sangria: true,
      rotulosSangria: true,
      focoImagem: { x: 0, y: 1 },
      ampliacaoImagem: 3,
    }),
    null,
  );
  assert.notEqual(validarOpcoesFigura(null), null);
});

test('validarOpcoesFigura: enums inválidos', () => {
  assert.match(validarOpcoesFigura({ posicaoLegenda: 'centro' }), /posicaoLegenda/);
  assert.match(validarOpcoesFigura({ fundoLegenda: 'neon' }), /fundoLegenda/);
});

test('validarOpcoesFigura: limites do véu, do foco e da ampliação', () => {
  for (const veu of [0, 0.95]) assert.equal(validarOpcoesFigura({ veuLegenda: veu }), null, `véu ${veu}`);
  for (const veu of [-0.01, 0.96, 1, NaN, Infinity, '0.5'])
    assert.match(validarOpcoesFigura({ veuLegenda: veu }), /veuLegenda/, `véu ${String(veu)}`);
  for (const foco of [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
    { x: 0.5, y: 0.5 },
  ])
    assert.equal(validarOpcoesFigura({ focoImagem: foco }), null);
  for (const foco of [
    { x: -0.1, y: 0.5 },
    { x: 0.5, y: 1.01 },
    { x: 0.5 },
    { x: NaN, y: 0 },
    [0.5, 0.5],
    'centro',
    { x: 0.5, y: 0.5, z: 1 },
  ]) {
    assert.match(validarOpcoesFigura({ focoImagem: foco }), /focoImagem/, JSON.stringify(foco));
  }
  for (const zoom of [1, 3]) assert.equal(validarOpcoesFigura({ ampliacaoImagem: zoom }), null);
  for (const zoom of [0.99, 3.01, NaN, '2'])
    assert.match(validarOpcoesFigura({ ampliacaoImagem: zoom }), /ampliacaoImagem/);
});

test('validarOpcoesFigura: booleanos recusam outros tipos', () => {
  for (const campo of ['contrasteAutomaticoLegenda', 'rotuloLegenda', 'sangria', 'rotulosSangria']) {
    assert.match(validarOpcoesFigura({ [campo]: 'sim' }), new RegExp(campo));
    assert.match(validarOpcoesFigura({ [campo]: 1 }), new RegExp(campo));
  }
});

test('limparPadroesFigura tira só o que é padrão e não altera a entrada', () => {
  const entrada = {
    ...base,
    posicaoLegenda: 'faixa',
    fundoLegenda: 'padrao',
    contrasteAutomaticoLegenda: true,
    veuLegenda: 0.6,
    rotuloLegenda: false,
    sangria: false,
    rotulosSangria: false,
    focoImagem: { x: 0.5, y: 0.5 },
    ampliacaoImagem: 1,
  };
  const copia = structuredClone(entrada);
  assert.deepEqual(limparPadroesFigura(entrada), base);
  assert.deepEqual(entrada, copia);
});

test('limparPadroesFigura mantém o que foge do padrão; véu só com automático desligado', () => {
  const fora = limparPadroesFigura({
    ...base,
    posicaoLegenda: 'inferior-esquerda',
    fundoLegenda: 'sombra',
    contrasteAutomaticoLegenda: false,
    veuLegenda: 0.3,
    rotuloLegenda: true,
    sangria: true,
    rotulosSangria: true,
    focoImagem: { x: 0.2, y: 0.5 },
    ampliacaoImagem: 1.5,
  });
  assert.deepEqual(fora, {
    ...base,
    posicaoLegenda: 'inferior-esquerda',
    fundoLegenda: 'sombra',
    contrasteAutomaticoLegenda: false,
    veuLegenda: 0.3,
    rotuloLegenda: true,
    sangria: true,
    rotulosSangria: true,
    focoImagem: { x: 0.2, y: 0.5 },
    ampliacaoImagem: 1.5,
  });
  assert.equal(
    'veuLegenda' in limparPadroesFigura({ ...base, veuLegenda: 0.3 }),
    false,
    'automático ausente = ligado: sem véu',
  );
  assert.equal(limparPadroesFigura({ ...base, contrasteAutomaticoLegenda: false }).veuLegenda, undefined);
  assert.deepEqual(limparPadroesFigura({ ...base, focoImagem: { x: 0.5, y: 0.6 } }).focoImagem, { x: 0.5, y: 0.6 });
});

test('tirarPadroes só limpa figura', () => {
  assert.equal('sangria' in tirarPadroes('figura', { ...base, sangria: false }), false);
  assert.equal(tirarPadroes('texto', { texto: 'a', sangria: false }).sangria, false);
});

test('escrita: figura com todos os padrões grava igual à figura antiga', () => {
  const antiga = dadosDoBloco(paraNDJSON(deckCom({})));
  const explicita = dadosDoBloco(
    paraNDJSON(
      deckCom({
        posicaoLegenda: 'faixa',
        fundoLegenda: 'padrao',
        contrasteAutomaticoLegenda: true,
        veuLegenda: 0.5,
        rotuloLegenda: false,
        sangria: false,
        rotulosSangria: false,
        focoImagem: { x: 0.5, y: 0.5 },
        ampliacaoImagem: 1,
      }),
    ),
  );
  assert.deepEqual(explicita, antiga);
});

test('roundtrip: valores fora do padrão sobrevivem sem perda', () => {
  const extras = {
    estiloLegenda: 'sobreposta',
    posicaoLegenda: 'superior-direita',
    fundoLegenda: 'vidro',
    contrasteAutomaticoLegenda: false,
    veuLegenda: 0.95,
    rotuloLegenda: true,
    sangria: true,
    rotulosSangria: true,
    focoImagem: { x: 0, y: 1 },
    ampliacaoImagem: 3,
  };
  const texto = paraNDJSON(deckCom(extras));
  const gravado = dadosDoBloco(texto);
  for (const [campo, valor] of Object.entries(extras)) assert.deepEqual(gravado[campo], valor, campo);
  const lido = lerDados(texto);
  for (const [campo, valor] of Object.entries(extras)) assert.deepEqual(lido[campo], valor, campo);
  assert.equal(dadosDoBloco(paraNDJSON(deckCom(lido))).veuLegenda, 0.95);
});

test('deck antigo abre sem ganhar campos novos e regrava idêntico', () => {
  const antigo = paraNDJSON(deckCom({ estiloLegenda: 'academica', fonte: 'IBGE' }));
  const lido = lerDados(antigo);
  for (const campo of [
    'posicaoLegenda',
    'fundoLegenda',
    'contrasteAutomaticoLegenda',
    'veuLegenda',
    'rotuloLegenda',
    'sangria',
    'rotulosSangria',
    'focoImagem',
    'ampliacaoImagem',
  ]) {
    assert.equal(campo in lido, false, campo);
  }
  assert.equal(paraNDJSON(deckCom(lido)), antigo);
});

test('leitura recusa valores fora do contrato, com linha e bloco', () => {
  const montar = (d) =>
    [
      { f: FORMATO, v: VERSAO, t: 'T' },
      {
        i: idDeSlide(1),
        T: 'slide',
        d: { categoria: 'X' },
        g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['photo']], rolagem: true },
      },
      { i: 'photo', T: 'figura', d: { ...base, ...d } },
    ]
      .map((i) => JSON.stringify(i))
      .join('\n') + '\n';
  for (const d of [
    { veuLegenda: 0.96 },
    { posicaoLegenda: 'meio' },
    { fundoLegenda: 'x' },
    { sangria: 'sim' },
    { focoImagem: { x: 2, y: 0 } },
    { ampliacaoImagem: 0.5 },
  ]) {
    const r = parsear(montar(d));
    assert.equal(r.ok, false, JSON.stringify(d));
    assert.match(r.erro, /Linha 3.*"photo"/);
  }
  assert.equal(abrir(montar({ veuLegenda: 0.95 })).ok, true);
});

test('validar(deck) aponta cada campo inválido (um erro por vez: a validação devolve o primeiro)', () => {
  const veu = validar(deckCom({ veuLegenda: 2 }));
  assert.equal(veu.ok, false);
  assert.ok(
    veu.erros.some((erro) => /veuLegenda/.test(erro)),
    veu.erros.join('\n'),
  );
  const zoom = validar(deckCom({ ampliacaoImagem: 9 }));
  assert.equal(zoom.ok, false);
  assert.ok(
    zoom.erros.some((erro) => /ampliacaoImagem/.test(erro)),
    zoom.erros.join('\n'),
  );
  const bom = validar(deckCom({ veuLegenda: 0.5, focoImagem: { x: 0.3, y: 0.7 } }));
  assert.equal(bom.ok, true, bom.erros.join('\n'));
});

test('esquema declara os campos novos da figura', () => {
  const figura = ESQUEMA_REGISTROS.oneOf.find((r) => r.properties?.T?.const === 'figura').properties.d.properties;
  assert.deepEqual(figura.posicaoLegenda.enum, [...posicoes]);
  assert.deepEqual(figura.fundoLegenda.enum, [...fundos]);
  assert.deepEqual([figura.veuLegenda.minimum, figura.veuLegenda.maximum], [0, 0.95]);
  assert.deepEqual([figura.ampliacaoImagem.minimum, figura.ampliacaoImagem.maximum], [1, 3]);
  assert.equal(figura.focoImagem.additionalProperties, false);
  for (const campo of ['contrasteAutomaticoLegenda', 'rotuloLegenda', 'sangria', 'rotulosSangria'])
    assert.equal(figura[campo].type, 'boolean', campo);
});
