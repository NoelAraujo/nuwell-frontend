// MEMÓRIA: não remover este import. Use npm test -- scripts/aparencia.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Aparência persistida por bloco: codec, transação e gestos puros.
// Rodar: node --test scripts/aparencia.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blocoNovo } from '../../src/lib/deck/catalogo.ts';
import { duplicarBloco } from '../../src/lib/deck/editar.ts';
import { abrir, idDeSlide, paraNDJSON, serializar } from '../../src/lib/deck/ndjson.ts';
import { transacao } from '../../src/lib/deck/operacoes.ts';

function slide(blocks = [], { id = 1, layout = 'coluna', rolagem = true } = {}) {
  return {
    id,
    layout,
    square: false,
    category: 'APARÊNCIA / TESTE',
    number: '01',
    footer: 'Rodapé de teste',
    blocks,
    grid: {
      colunas: [1],
      linhas: blocks.length ? blocks.map(() => 1) : [1],
      areas: blocks.length ? blocks.map((bloco) => [bloco.id]) : [['.']],
      ...(rolagem && { rolagem: true }),
    },
  };
}

const deckCom = (blocks) => ({ titulo: 'Aparência', slides: [slide(blocks)] });
const blocoComAparencia = (tipo, id, aparencia) => ({
  ...blocoNovo(tipo, id),
  aparencia,
});

const linhasDo = (texto) =>
  texto
    .trimEnd()
    .split('\n')
    .map((linha) => JSON.parse(linha));

// --- Codec NDJSON ----------------------------------------------------------

test('round-trip: aparencia vai e volta no nível do bloco; sem ela, a chave não existe', () => {
  const comAparencia = blocoComAparencia('titulo', 'title', {
    corTexto: '#b00020',
    corFundo: '#fff4f4',
    borda: '#b00020',
    alinhamento: 'center',
  });
  const semAparencia = blocoNovo('texto', 'intro');
  const texto = paraNDJSON(deckCom([comAparencia, semAparencia]));
  const linhas = linhasDo(texto);
  const linhaCom = linhas.find((linha) => linha.i === 'title' && linha.T === 'titulo');
  const linhaSem = linhas.find((linha) => linha.i === 'intro' && linha.T === 'texto');

  assert.deepEqual(linhaCom.aparencia, comAparencia.aparencia);
  assert.equal(Object.hasOwn(linhaCom, 'aparencia'), true);
  assert.equal(Object.hasOwn(linhaSem, 'aparencia'), false, 'sem aparência a chave é omitida');
  assert.equal(Object.hasOwn(linhaCom.d, 'aparencia'), false, 'a aparência não entra no data do tipo');

  const lido = abrir(texto);
  assert.equal(lido.ok, true, lido.ok ? '' : lido.erro);
  assert.deepEqual(lido.deck.slides[0].blocks[0].aparencia, comAparencia.aparencia);
  assert.equal(lido.deck.slides[0].blocks[1].aparencia, undefined);
});

test('aparencia vazia é omitida na escrita e apresentações sem aparência abrem normalmente', () => {
  const vazia = blocoComAparencia('texto', 'intro', {});
  const soVazios = blocoComAparencia('texto', 'outro', { corTexto: '', borda: '' });
  const itens = serializar(deckCom([vazia, soVazios]));
  const deBloco = itens.filter((item) => item.T !== 'slide' && item.T !== undefined);
  assert.equal(
    deBloco.some((item) => Object.hasOwn(item, 'aparencia')),
    false,
  );

  const antigo = [
    { f: 'nuwell/deck/1', v: 3, t: 'Sem aparência' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'X', rodape: '', cantosRetos: false },
      g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['intro']], rolagem: true },
    },
    { i: 'intro', T: 'texto', d: { texto: 'sem aparência' } },
  ];
  const lido = abrir(antigo.map((item) => JSON.stringify(item)).join('\n') + '\n');
  assert.equal(lido.ok, true, lido.ok ? '' : lido.erro);
  assert.equal(lido.deck.slides[0].blocks[0].aparencia, undefined);
});

test('leitura recusa aparência inválida (faixa, enum, tipo e campo desconhecido)', () => {
  const limpo = paraNDJSON(deckCom([blocoNovo('texto', 'intro')]));
  const com = (aparencia) => {
    const linhas = linhasDo(limpo);
    for (const linha of linhas) if (linha.T === 'texto') linha.aparencia = aparencia;
    return linhas.map((linha) => JSON.stringify(linha)).join('\n') + '\n';
  };
  for (const [aparencia, trecho] of [
    [{ alinhamento: 'middle' }, /alinhamento/],
    [{ corTexto: '' }, /corTexto/],
    [{ corFundo: 42 }, /corFundo/],
    [{ borda: 3 }, /borda/],
    [{ corTexto: 'red;position:fixed' }, /corTexto/],
    [{ borda: '1px solid #000;position:fixed' }, /borda/],
    [{ sombra: 'x' }, /desconhecido/],
  ]) {
    const lido = abrir(com(aparencia));
    assert.equal(lido.ok, false, `devia recusar ${JSON.stringify(aparencia)}`);
    assert.match(lido.erro, trecho);
  }
});

// --- Transação set-block ---------------------------------------------------

const aparenciaDe = (deck, id = 'intro') => deck.slides[0].blocks.find((bloco) => bloco.id === id)?.aparencia;

test('set-block aplica, mescla e remove com null ou unset', () => {
  const base = deckCom([blocoNovo('texto', 'intro')]);
  const s = idDeSlide(1);

  const aplicado = transacao(base, [{ op: 'set-block', s, i: 'intro', d: { aparencia: { corTexto: '#123456' } } }]);
  assert.equal(aplicado.ok, true, aplicado.ok ? '' : aplicado.erro);
  assert.deepEqual(aparenciaDe(aplicado.deck), { corTexto: '#123456' });

  const mesclado = transacao(aplicado.deck, [
    { op: 'set-block', s, i: 'intro', d: { aparencia: { corFundo: '#fef3c7', alinhamento: 'right' } } },
  ]);
  assert.equal(mesclado.ok, true, mesclado.ok ? '' : mesclado.erro);
  assert.deepEqual(aparenciaDe(mesclado.deck), { corTexto: '#123456', corFundo: '#fef3c7', alinhamento: 'right' });

  const removido = transacao(mesclado.deck, [{ op: 'set-block', s, i: 'intro', d: { aparencia: null } }]);
  assert.equal(removido.ok, true, removido.ok ? '' : removido.erro);
  assert.equal(Object.hasOwn(removido.deck.slides[0].blocks[0], 'aparencia'), false);

  const comUnset = transacao(aplicado.deck, [{ op: 'set-block', s, i: 'intro', d: {}, unset: ['aparencia'] }]);
  assert.equal(comUnset.ok, true, comUnset.ok ? '' : comUnset.erro);
  assert.equal(Object.hasOwn(comUnset.deck.slides[0].blocks[0], 'aparencia'), false);

  const semData = transacao(base, [
    { op: 'set-block', s, i: 'intro', d: { aparencia: { corTexto: '#000' } }, unset: ['aparencia'] },
  ]);
  assert.equal(semData.ok, true, semData.ok ? '' : semData.erro);
  assert.equal(Object.hasOwn(semData.deck.slides[0].blocks[0], 'aparencia'), false);
});

test('set-block rejeita cor inválida, alinhamento inválido e campo desconhecido', () => {
  const base = deckCom([blocoNovo('texto', 'intro')]);
  const s = idDeSlide(1);
  const recusa = (d, trecho, unset) => {
    const saida = transacao(base, [{ op: 'set-block', s, i: 'intro', d, ...(unset && { unset }) }]);
    assert.equal(saida.ok, false, `devia recusar ${JSON.stringify({ d, unset })}`);
    assert.match(saida.erro, trecho);
  };
  recusa({ aparencia: { alinhamento: 'middle' } }, /alinhamento/);
  recusa({ aparencia: { sombra: 'x' } }, /desconhecido/);
  recusa({ corTexto: '#000' }, /não editável/);
  recusa({}, /não editável/, ['corTexto']);
  recusa({ aparencia: null }, /não editável/, ['outro']);
  recusa({ aparencia: 'vermelho' }, /objeto/);
});

test('set-block no bloco do data não é confundido com set de conteúdo', () => {
  const base = deckCom([blocoComAparencia('texto', 'intro', { corTexto: '#123456' })]);
  const s = idDeSlide(1);
  const saida = transacao(base, [{ op: 'set', s, i: 'intro', d: { texto: 'novo texto' }, unset: [] }]);
  assert.equal(saida.ok, true, saida.ok ? '' : saida.erro);
  assert.equal(saida.deck.slides[0].blocks[0].data.texto, 'novo texto');
  assert.deepEqual(aparenciaDe(saida.deck), { corTexto: '#123456' }, 'updateBlockContent não apaga aparência');
});

// --- Duplicar --------------------------------------------------------------

test('duplicar bloco preserva a aparência, com cópia independente', () => {
  const original = blocoComAparencia('texto', 'intro', {
    corFundo: '#fef3c7',
    borda: '#b45309',
    alinhamento: 'justify',
  });
  const entrada = slide([original]);
  const feito = duplicarBloco(entrada, 'intro');
  assert.ok(feito);
  const copia = feito.slide.blocks.find((bloco) => bloco.id === feito.id);
  assert.deepEqual(copia.aparencia, original.aparencia);
  assert.notEqual(copia.aparencia, original.aparencia);

  const texto = paraNDJSON({ titulo: 'Duplicado', slides: [feito.slide] });
  const linhas = linhasDo(texto).filter((linha) => linha.T === 'texto');
  assert.equal(linhas.length, 2);
  for (const linha of linhas) assert.deepEqual(linha.aparencia, original.aparencia);

  const lido = abrir(texto);
  assert.equal(lido.ok, true, lido.ok ? '' : lido.erro);
  assert.deepEqual(
    lido.deck.slides[0].blocks.map((bloco) => bloco.aparencia),
    [original.aparencia, original.aparencia],
  );
});

test('duplicar preserva a aparência depois de uma transação set-block', () => {
  const s = idDeSlide(1);
  const aplicado = transacao(deckCom([blocoNovo('texto', 'intro')]), [
    { op: 'set-block', s, i: 'intro', d: { aparencia: { corFundo: '#fef3c7' } } },
  ]);
  assert.equal(aplicado.ok, true, aplicado.ok ? '' : aplicado.erro);
  const feito = duplicarBloco(aplicado.deck.slides[0], 'intro');
  assert.ok(feito);
  const ids = feito.slide.blocks.map((bloco) => bloco.id);
  const copia = feito.slide.blocks[ids.indexOf(feito.id)];
  assert.deepEqual(copia.aparencia, { corFundo: '#fef3c7' });
});
