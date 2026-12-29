// MEMÓRIA: não remover este import. Use npm test -- scripts/editar.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Testes dos gestos de edição do deck (src/lib/deck/editar.ts e catalogo.ts).
// Rodar: node --test scripts/editar.test.mjs
//
// O deck dos testes é o de UMA COLUNA (um bloco por linha, e o slide rola), que é
// o recorte combinado do plano. Como os gestos usam o `inserirJunto`/`remover` do
// `deck/grade.ts`, o mesmo código serve às outras grades — o que muda é a forma
// das áreas, não o gesto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VAZIO, ordemDeLeitura, validarGrade } from '../../src/lib/deck/grade.ts';
import { TIPOS, blocoNovo } from '../../src/lib/deck/catalogo.ts';
import {
  apagarBloco,
  apagarSlide,
  criarBloco,
  duplicarBloco,
  duplicarSlide,
  idLivre,
  padNumber,
} from '../../src/lib/deck/editar.ts';

/** O tipo de cada vaga dos presets (o mesmo `TIPO_DA_VAGA` do deck/presets.ts). */
const tipoDaVaga = (id) =>
  ({
    title: 'titulo',
    intro: 'texto',
    percent: 'indicador',
    photo: 'figura',
    list: 'lista',
    equation: 'equacao',
    quote: 'citacao',
  })[id];

/** Um slide de coluna única, como o editor o mantém. */
function slideColuna(ids = ['title', 'intro', 'photo'], id = 1, number = '01') {
  return {
    id,
    layout: 'coluna',
    square: false,
    category: 'TESTE',
    number,
    footer: 'rodapé',
    blocks: ids.map((vaga) => blocoNovo(tipoDaVaga(vaga), vaga, { imagem: 'foto.webp' })),
    grid: { colunas: [1], linhas: ids.map(() => 1), areas: ids.map((vaga) => [vaga]), rolagem: true },
  };
}

const linhas = (slide) => slide.grid.areas.map((linha) => linha.join(' '));

test('cria bloco de cada tipo do catálogo, com grade válida e uma linha por bloco', () => {
  for (const tipo of TIPOS) {
    const base = slideColuna(['title']);
    const { slide, id } = criarBloco(base, tipo, 'title', { imagem: 'foto.webp' });
    assert.equal(slide.blocks.length, 2, `${tipo}: o bloco não entrou na lista`);
    assert.match(id, /^[a-z][a-z0-9-]*$/, `id fora do formato do plano: ${id}`);
    assert.deepEqual(validarGrade(slide.grid), [], `${tipo}: grade inválida`);
    assert.deepEqual(linhas(slide), ['title', id], `${tipo}: devia entrar DEPOIS do vizinho`);
    assert.ok(ordemDeLeitura(slide.grid).includes(id), `${tipo}: bloco fora da grade`);
    assert.equal(base.blocks.length, 1, `${tipo}: o slide de origem foi mutado`);
    assert.equal(base.grid.areas.length, 1, `${tipo}: a grade de origem foi mutada`);
  }
});

test('o segundo bloco do mesmo tipo ganha -2, o terceiro -3', () => {
  let slide = slideColuna(['title']);
  const primeiro = criarBloco(slide, 'texto', 'title');
  slide = primeiro.slide;
  const segundo = criarBloco(slide, 'texto', primeiro.id);
  slide = segundo.slide;
  assert.equal(primeiro.id, 'texto');
  assert.equal(segundo.id, 'texto-2');
  assert.deepEqual(linhas(slide), ['title', 'texto', 'texto-2']);
  assert.deepEqual(validarGrade(slide.grid), []);
});

test('sem "depois", o bloco novo entra no fim', () => {
  const { slide, id } = criarBloco(slideColuna(), 'citacao');
  assert.deepEqual(linhas(slide), ['title', 'intro', 'photo', id]);
  assert.deepEqual(validarGrade(slide.grid), []);
});

test('criar num slide sem blocos monta a grade de uma célula', () => {
  const vazio = {
    ...slideColuna([]),
    blocks: [],
    grid: { colunas: [1], linhas: [1], areas: [[VAZIO]], rolagem: true },
  };
  const { slide, id } = criarBloco(vazio, 'titulo');
  assert.deepEqual(linhas(slide), [id]);
  assert.deepEqual(validarGrade(slide.grid), []);
});

test('duplicar copia o conteúdo com id novo, logo depois do original', () => {
  const base = slideColuna(['title', 'intro']);
  const feito = duplicarBloco(base, 'intro');
  assert.ok(feito);
  assert.equal(feito.id, 'intro-2');
  assert.deepEqual(linhas(feito.slide), ['title', 'intro', 'intro-2']);
  assert.deepEqual(validarGrade(feito.slide.grid), []);
  assert.deepEqual(feito.slide.blocks.find((bloco) => bloco.id === 'intro-2').data, base.blocks[1].data);
  feito.slide.blocks.find((bloco) => bloco.id === 'intro-2').data.texto = 'mudou';
  assert.notEqual(base.blocks[1].data.texto, 'mudou', 'a cópia tem que ser profunda');
  assert.equal(duplicarBloco(base, 'nao-existe'), null);
});

test('apagar tira a linha do bloco e mantém a grade válida', () => {
  const feito = apagarBloco(slideColuna(), 'intro');
  assert.deepEqual(linhas(feito.slide), ['title', 'photo']);
  assert.equal(feito.ficouSemBlocos, false);
  assert.deepEqual(validarGrade(feito.slide.grid), []);
});

test('apagar o último bloco é permitido: o slide fica com a célula vazia', () => {
  const feito = apagarBloco(slideColuna(['title']), 'title');
  assert.deepEqual(feito.slide.blocks, []);
  assert.equal(feito.ficouSemBlocos, true);
  assert.deepEqual(linhas(feito.slide), [VAZIO]);
  assert.deepEqual(validarGrade(feito.slide.grid), []);
});

test('idLivre e padNumber', () => {
  assert.equal(idLivre([], 'a'), 'a');
  assert.equal(idLivre(['a'], 'a'), 'a-2');
  assert.equal(idLivre(['a', 'a-2'], 'a'), 'a-3');
  assert.equal(idLivre(['a-2'], 'a-2'), 'a-3');
  assert.equal(padNumber(3), '03');
});

// Regressão do bug que SÓ o navegador pegou (2026-10-11): o `$state` do Svelte
// entrega um PROXY, e `structuredClone` não clona proxy (`DataCloneError`) — o
// "duplicar" morria no clique e o teste puro passava, porque usava objeto cru.
const comoProxy = (valor) => new Proxy(valor, {});

test('os gestos funcionam com o objeto PROXY que o $state do Svelte entrega', () => {
  const base = comoProxy(slideColuna(['title', 'intro']));
  const bloco = duplicarBloco(base, 'intro');
  assert.ok(bloco, 'duplicarBloco devolveu null num objeto proxy');
  assert.equal(bloco.id, 'intro-2');
  assert.deepEqual(linhas(bloco.slide), ['title', 'intro', 'intro-2']);

  const deck = comoProxy([slideColuna(), slideColuna(['title'], 2, '02')]);
  const slide = duplicarSlide(deck, 0);
  assert.ok(slide, 'duplicarSlide devolveu null num array proxy');
  assert.equal(slide.slides.length, 3);
  assert.deepEqual(
    slide.slides.map((item) => item.number),
    ['01', '02', '03'],
  );
});

test('structuredClone de fato NÃO clona proxy (a razão da cópia por JSON)', () => {
  assert.throws(() => structuredClone(comoProxy({ a: 1 })), /could not be cloned|DataCloneError/);
});

test('duplicar slide põe a cópia logo depois, renumera e não compartilha bloco', () => {
  const deck = [slideColuna(), slideColuna(['title'], 2, '02')];
  const feito = duplicarSlide(deck, 0);
  assert.ok(feito);
  assert.equal(feito.slides.length, 3);
  assert.equal(feito.indice, 1);
  assert.deepEqual(
    feito.slides.map((slide) => slide.id),
    [1, 3, 2],
  );
  assert.deepEqual(
    feito.slides.map((slide) => slide.number),
    ['01', '02', '03'],
  );
  feito.slides[1].blocks[0].data.titulo = 'mudou';
  assert.notEqual(deck[0].blocks[0].data.titulo, 'mudou', 'a cópia tem que ser profunda');
  assert.equal(duplicarSlide([], 0), null);
});

test('apagar slide renumera e clampa o índice; com um slide só, não apaga', () => {
  const deck = [slideColuna(), slideColuna(['title'], 2, '02'), slideColuna(['title'], 3, '03')];
  const meio = apagarSlide(deck, 1);
  assert.ok(meio);
  assert.deepEqual(
    meio.slides.map((slide) => slide.id),
    [1, 3],
  );
  assert.deepEqual(
    meio.slides.map((slide) => slide.number),
    ['01', '02'],
  );
  assert.equal(meio.indice, 1);
  const fim = apagarSlide(deck, 2);
  assert.equal(fim.indice, 1);
  assert.equal(apagarSlide([slideColuna()], 0), null);
});

test('apagar o único bloco visível de um slide com bloco oculto mantém a grade válida', () => {
  const base = slideColuna(['title']);
  const oculto = blocoNovo(tipoDaVaga('intro'), 'intro', {});
  const slide = { ...base, blocks: [...base.blocks, oculto] }; // `intro` existe mas não está na grade
  const feito = apagarBloco(slide, 'title');
  assert.equal(feito.ficouSemBlocos, false);
  assert.deepEqual(
    feito.slide.blocks.map((b) => b.id),
    ['intro'],
  );
  assert.deepEqual(validarGrade(feito.slide.grid), []);
  assert.deepEqual(linhas(feito.slide), [VAZIO]);
});
