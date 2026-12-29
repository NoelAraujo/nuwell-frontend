// MEMÓRIA: não remover este import. Use npm test -- scripts/annotations-render.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import katex from 'katex';
import { analisarEstruturaEquacao } from '../../src/lib/math/annotations/structure.ts';
import { stripMathDelimiters } from '../../src/lib/math/equationLatex.ts';
import {
  anotacoesDoElemento,
  codificarIdAnotacao,
  decodificarIdAnotacao,
  geometriaAlvos,
  geometriaNos,
  renderizarEquacaoAnotada,
} from '../../src/lib/math/annotations/render.ts';

const documento = (...alvos) => ({ estilo: 'proximos', alvos, comentarios: [] });
const renderSemAnotacoes = (latex) =>
  katex.renderToString(stripMathDelimiters(latex), {
    displayMode: true,
    throwOnError: false,
    strict: 'ignore',
    output: 'html',
  });
const semInvisiveis = (texto) => texto.replace(/\u200b/g, '');

/** Alvo por trecho; os offsets contam pontos de código, como o resto do módulo. */
function alvoTrecho(id, latex, trecho, ocorrencia = 0, tipo = 'trecho') {
  let indice = -1;
  for (let n = 0; n <= ocorrencia; n++) indice = latex.indexOf(trecho, indice + 1);
  assert.ok(indice >= 0, `trecho ${trecho} não encontrado`);
  const inicio = Array.from(latex.slice(0, indice)).length;
  return { id, seletor: { tipo, inicio, fim: inicio + Array.from(trecho).length, latex: trecho } };
}

const TAGS = /<(\/?)([A-Za-z][A-Za-z0-9]*)([^>]*?)(\/?)>|([^<]+)/g;
/** Percorre o HTML do KaTeX: texto, spans anotados (com texto interno) e o HTML sem os wrappers de anotação. */
function inspecionar(html) {
  const pilha = [];
  const spans = [];
  let texto = '',
    limpo = '';
  for (const achado of html.matchAll(TAGS)) {
    if (achado[5] !== undefined) {
      texto += achado[5];
      limpo += achado[5];
      continue;
    }
    const [bruto, fecha, nome, atributos] = achado;
    if (nome !== 'span') {
      limpo += bruto;
      continue;
    }
    if (fecha) {
      const topo = pilha.pop();
      if (topo.span) topo.span.texto = semInvisiveis(texto.slice(topo.span.inicio));
      if (!topo.wrapper) limpo += bruto;
      continue;
    }
    const anotados = [...atributos.matchAll(/data-annotation-(node|target)="([^"]*)"/g)];
    const wrapper = /data-annotation-wrapper="true"/.test(atributos);
    const span = anotados.length
      ? { atributos: Object.fromEntries(anotados.map((item) => [item[1], item[2]])), inicio: texto.length, texto: '' }
      : null;
    if (span) spans.push(span);
    if (!wrapper) limpo += bruto.replace(/\sdata-annotation-(?:node|target)="[^"]*"/g, '');
    pilha.push({ span, wrapper });
  }
  return { texto, limpo, spans };
}

const textosDe = (info, tipo, id) =>
  info.spans
    .filter((span) => (span.atributos[tipo] ?? '').split(/\s+/).includes(codificarIdAnotacao(id)))
    .map((span) => span.texto);

/** Renderiza, exige ausência de katex-error e que o texto visível seja o da fórmula sem anotações. */
function renderizar(latex, doc = documento(), { identico = false } = {}) {
  const html = renderizarEquacaoAnotada(latex, doc);
  assert.ok(!html.includes('katex-error'), `katex-error em ${latex}`);
  const plano = renderSemAnotacoes(latex);
  const info = inspecionar(html);
  assert.equal(semInvisiveis(info.texto), semInvisiveis(inspecionar(plano).texto));
  if (identico) assert.equal(info.limpo, plano, 'a fórmula visível mudou ao anotar');
  return info;
}

test('frac: marca o alvo, os nós da estrutura e preserva o HTML da fórmula', () => {
  const latex = '\\frac{a+b}{c}+x';
  const info = renderizar(latex, documento(alvoTrecho('t', latex, 'a+b')), { identico: true });
  assert.deepEqual(textosDe(info, 'target', 't'), ['a+b']);
  const { nos } = analisarEstruturaEquacao(latex);
  for (const tipo of ['fracao', 'numerador', 'denominador']) {
    const no = nos.find((item) => item.tipo === tipo);
    assert.equal(textosDe(info, 'node', no.id).length, 1, tipo);
  }
});

test('binom e fração com alvo no argumento', () => {
  const latex = '\\binom{n}{k}+\\dfrac{1}{2}';
  const info = renderizar(latex, documento(alvoTrecho('b', latex, '\\binom{n}{k}'), alvoTrecho('k', latex, 'k')), {
    identico: true,
  });
  assert.equal(textosDe(info, 'target', 'b').length, 1);
  assert.deepEqual(textosDe(info, 'target', 'k'), ['k']);
});

test('radical com scripts sem chaves: sqrt{x_1^2+x_2^2}', () => {
  const latex = '\\sqrt{x_1^2+x_2^2}';
  const info = renderizar(latex);
  for (const no of analisarEstruturaEquacao(latex).nos.filter(
    (item) => item.tipo === 'simbolo' && ['x', '1', '2'].includes(item.latex),
  )) {
    assert.deepEqual(textosDe(info, 'node', no.id), [no.latex], no.id);
  }
  renderizar('\\sqrt[3]{x_1}', documento(alvoTrecho('i', '\\sqrt[3]{x_1}', '1')));
});

test('scripts com e sem chaves, e operador com limites', () => {
  const latex = 'x_{ab}^2+y_c+\\sum_{i=1}^{n}a_i';
  const info = renderizar(
    latex,
    documento(alvoTrecho('c', latex, 'c'), alvoTrecho('ab', latex, 'ab'), alvoTrecho('soma', latex, '\\sum_{i=1}^{n}')),
  );
  assert.deepEqual(textosDe(info, 'target', 'c'), ['c']);
  assert.deepEqual(textosDe(info, 'target', 'ab'), ['ab']);
  assert.equal(textosDe(info, 'target', 'soma').length, 1);
  assert.ok(textosDe(info, 'target', 'soma')[0].includes('∑'));
});

test('limite conhecido: a base de um operador não é marcada sem os scripts, mas nada quebra', () => {
  const latex = '\\sum_{i=1}^{n}a_i';
  const info = renderizar(latex, documento(alvoTrecho('so-base', latex, '\\sum')));
  assert.deepEqual(textosDe(info, 'target', 'so-base'), []);
});

test('pmatrix: linha, coluna e região unem as células sem atravessar &', () => {
  const latex = '\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}';
  const doc = documento(
    alvoTrecho('m', latex, latex, 0, 'matriz'),
    { id: 'linha1', seletor: { tipo: 'regiaoMatriz', matriz: 'm', linhas: [0, 1], colunas: [0, 2] } },
    { id: 'coluna2', seletor: { tipo: 'regiaoMatriz', matriz: 'm', linhas: [0, 2], colunas: [1, 2] } },
  );
  const info = renderizar(latex, doc, { identico: true });
  assert.deepEqual(textosDe(info, 'target', 'linha1'), ['a', 'b']);
  assert.deepEqual(textosDe(info, 'target', 'coluna2'), ['b', 'd']);
  const { nos } = analisarEstruturaEquacao(latex);
  assert.deepEqual(textosDe(info, 'node', nos.find((no) => no.tipo === 'linha' && no.linha === 1).id), ['c', 'd']);
  assert.deepEqual(textosDe(info, 'node', nos.find((no) => no.tipo === 'coluna' && no.coluna === 0).id), ['a', 'c']);
  assert.deepEqual(
    textosDe(info, 'node', nos.find((no) => no.tipo === 'celula' && no.linha === 1 && no.coluna === 1).id),
    ['d'],
  );
});

test('matrizes aninhadas em aligned', () => {
  const latex = '\\begin{aligned}u&=\\begin{bmatrix}q&q\\\\q&r\\end{bmatrix}\\\\v&=0\\end{aligned}';
  const { matrizes, nos } = analisarEstruturaEquacao(latex);
  const interna = matrizes.find((matriz) => matriz.latex.startsWith('\\begin{bmatrix}'));
  const doc = documento(
    { id: 'interna', seletor: { tipo: 'matriz', inicio: interna.inicio, fim: interna.fim, latex: interna.latex } },
    { id: 'topo', seletor: { tipo: 'regiaoMatriz', matriz: 'interna', linhas: [0, 1], colunas: [0, 2] } },
  );
  const info = renderizar(latex, doc);
  assert.deepEqual(textosDe(info, 'target', 'topo'), ['q', 'q']);
  assert.deepEqual(
    textosDe(
      info,
      'node',
      nos.find((no) => no.tipo === 'coluna' && no.matriz === matrizes[0].id && no.coluna === 0).id,
    ),
    ['u', 'v'],
  );
});

test('duas matrizes na mesma equação', () => {
  const latex = 'A=\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}\\begin{pmatrix}5&6\\\\7&8\\end{pmatrix}';
  const alvosMatriz = analisarEstruturaEquacao(latex).matrizes.map((m, i) => ({
    id: `m${i}`,
    seletor: { tipo: 'matriz', inicio: m.inicio, fim: m.fim, latex: m.latex },
  }));
  const info = renderizar(
    latex,
    documento(
      ...alvosMatriz,
      { id: 'a', seletor: { tipo: 'regiaoMatriz', matriz: 'm0', linhas: [0, 1], colunas: [0, 1] } },
      { id: 'b', seletor: { tipo: 'regiaoMatriz', matriz: 'm1', linhas: [1, 2], colunas: [0, 2] } },
    ),
    { identico: true },
  );
  assert.deepEqual(textosDe(info, 'target', 'a'), ['1']);
  assert.deepEqual(textosDe(info, 'target', 'b'), ['7', '8']);
});

test('\\\\[2pt] continua sendo separador de linha', () => {
  const latex = '\\begin{matrix}a\\\\[2pt]b\\end{matrix}';
  const info = renderizar(latex, documento(), { identico: true });
  const { nos } = analisarEstruturaEquacao(latex);
  assert.deepEqual(textosDe(info, 'node', nos.find((no) => no.tipo === 'celula' && no.linha === 1).id), ['b']);
});

test('Unicode: offsets em pontos de código com emoji antes do alvo', () => {
  const latex = '% 😀\nα+\\frac{α}{β}';
  const info = renderizar(latex, documento(alvoTrecho('segundo', latex, 'α', 1)));
  assert.deepEqual(textosDe(info, 'target', 'segundo'), ['α']);
});

test('delimitadores externos e espaços mantêm offsets da fonte crua', () => {
  for (const latex of ['$x+x$', '\\(x+x\\)', '\\[x+x\\]', '  $$ 😀+x $$  ']) {
    const target = alvoTrecho(`id-${latex.length}`, latex, 'x', latex.includes('😀') ? 0 : 1);
    const info = renderizar(latex, documento(target), { identico: true });
    assert.equal(textosDe(info, 'target', target.id).length, 1);
    assert.equal(Array.from(latex).slice(target.seletor.inicio, target.seletor.fim).join(''), 'x');
  }
});

test('vários IDs no mesmo elemento usam atributos de tokens separados', () => {
  const latex = 'x+x';
  const first = alvoTrecho('a:id', latex, 'x', 0),
    second = alvoTrecho('b:id', latex, 'x', 0);
  const info = renderizar(latex, documento(first, second), { identico: true });
  assert.deepEqual(textosDe(info, 'target', first.id), ['x']);
  assert.deepEqual(textosDe(info, 'target', second.id), ['x']);
  assert.ok(
    info.spans.some(
      (span) => span.atributos.target === `${codificarIdAnotacao(first.id)} ${codificarIdAnotacao(second.id)}`,
    ),
  );
});

test('símbolos repetidos: cada alvo cai na ocorrência certa', () => {
  const latex = 'x+x+x';
  const info = renderizar(latex, documento(alvoTrecho('meio', latex, 'x', 1), alvoTrecho('fim', latex, 'x', 2)), {
    identico: true,
  });
  const span = (id) =>
    info.spans.find((item) => (item.atributos.target ?? '').split(/\s+/).includes(codificarIdAnotacao(id)));
  assert.equal(semInvisiveis(info.texto.slice(0, span('meio').inicio)), 'x+');
  assert.equal(semInvisiveis(info.texto.slice(0, span('fim').inicio)), 'x+x+');
});

test('alvos que se cruzam e se aninham', () => {
  const latex = 'a+b+c+d';
  const info = renderizar(
    latex,
    documento(alvoTrecho('A', latex, 'a+b+c'), alvoTrecho('B', latex, 'b+c+d'), alvoTrecho('C', latex, 'b+c')),
    { identico: true },
  );
  assert.equal(textosDe(info, 'target', 'A').join(''), 'a+b+c');
  assert.equal(textosDe(info, 'target', 'B').join(''), 'b+c+d');
  assert.equal(textosDe(info, 'target', 'C').join(''), 'b+c');
});

test('comentário % é preservado e o fechamento do wrapper não cai dentro dele', () => {
  const latex = 'x % nota\n+ y';
  const info = renderizar(latex, documento(alvoTrecho('x', latex, 'x'), alvoTrecho('y', latex, 'y')), {
    identico: true,
  });
  assert.deepEqual(textosDe(info, 'target', 'x'), ['x']);
  assert.deepEqual(textosDe(info, 'target', 'y'), ['y']);
  const escapado = '50\\%+x';
  assert.deepEqual(textosDe(renderizar(escapado, documento(alvoTrecho('x', escapado, 'x'))), 'target', 'x'), ['x']);
});

test('\\left...\\right: alvo interno, alvo inteiro e alvo que corta o delimitador', () => {
  const latex = '\\left(a+b\\right)^2';
  const info = renderizar(
    latex,
    documento(
      alvoTrecho('dentro', latex, 'a+b'),
      alvoTrecho('tudo', latex, '\\left(a+b\\right)'),
      alvoTrecho('corta', latex, '(a+b\\right)'),
    ),
  );
  assert.deepEqual(textosDe(info, 'target', 'dentro'), ['a+b']);
  assert.equal(textosDe(info, 'target', 'tudo').length, 1);
  assert.deepEqual(textosDe(info, 'target', 'corta'), ['a+b']);
});

test('IDs estranhos viram tokens ASCII reversíveis e sem colisão', () => {
  const ids = ['a:b,c=d"}{\\%_é😀', 'simples', 'a_x3a_', 'a:', '', 'fracao:2:15:r0'];
  const tokens = ids.map(codificarIdAnotacao);
  for (const [i, token] of tokens.entries()) {
    assert.match(token, /^[A-Za-z0-9_-]*$/);
    assert.equal(decodificarIdAnotacao(token), ids[i]);
  }
  assert.equal(new Set(tokens).size, ids.length);
  const latex = 'x+y';
  const html = renderizarEquacaoAnotada(
    latex,
    documento(alvoTrecho(ids[0], latex, 'y'), alvoTrecho(ids[2], latex, 'x')),
  );
  assert.ok(!html.includes('katex-error'));
  const info = inspecionar(html);
  assert.deepEqual(textosDe(info, 'target', ids[0]), ['y']);
  assert.deepEqual(textosDe(info, 'target', ids[2]), ['x']);
});

test('\\html... escrito pelo usuário não vira anotação e não derruba a renderização', () => {
  const latex = '\\htmlData{annotation-target=falso}{a}+b';
  const html = renderizarEquacaoAnotada(latex, documento(alvoTrecho('b', latex, 'b')));
  assert.ok(!html.includes('data-annotation'));
});

test('seletor desatualizado em relação à fonte não marca outro trecho', () => {
  const latex = 'a+b';
  const doc = documento(
    { id: 'velho', seletor: { tipo: 'trecho', inicio: 0, fim: 2, latex: 'zz' } },
    { id: 'p', seletor: { tipo: 'pendente', motivo: 'x' } },
  );
  assert.deepEqual(textosDe(renderizar(latex, doc), 'target', 'velho'), []);
});

// ─────────────────────────── geometria (DOM simulado) ───────────────────────────

const retangulo = (left, top, width, height) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});
const elemento = (atributos, caixa, descendentes = [], pai = null) => ({
  getAttribute: (nome) => atributos[nome] ?? null,
  getBoundingClientRect: () => caixa,
  querySelectorAll: () => descendentes,
  parentElement: pai,
});
const quase = (real, esperado) => assert.ok(Math.abs(real - esperado) < 1e-9, `${real} != ${esperado}`);

test('geometria: une wrappers e descendentes, normaliza pela caixa da raiz e ignora vazios', () => {
  const alto = elemento({}, retangulo(150, 55, 20, 30));
  const vazio = elemento({}, retangulo(0, 0, 0, 0));
  const celulaA = elemento({ 'data-annotation-target': 'linha' }, retangulo(110, 60, 20, 10));
  const celulaB = elemento({ 'data-annotation-target': 'linha' }, retangulo(150, 60, 20, 10), [alto, vazio]);
  const outro = elemento({ 'data-annotation-target': codificarIdAnotacao('id:estranho') }, retangulo(100, 50, 100, 50));
  const no = elemento({ 'data-annotation-node': codificarIdAnotacao('celula:1:2:r0') }, retangulo(120, 70, 40, 20));
  const raiz = {
    getBoundingClientRect: () => retangulo(100, 50, 200, 100),
    querySelectorAll: (seletor) => (seletor === '[data-annotation-node]' ? [no] : [celulaA, celulaB, outro]),
  };
  const doc = documento(
    { id: 'linha', seletor: { tipo: 'trecho', inicio: 0, fim: 1, latex: 'a' } },
    { id: 'id:estranho', seletor: { tipo: 'trecho', inicio: 0, fim: 1, latex: 'a' } },
    { id: 'ausente', seletor: { tipo: 'trecho', inicio: 0, fim: 1, latex: 'a' } },
    { id: 'pendente', seletor: { tipo: 'pendente', motivo: 'x' } },
  );
  const caixas = geometriaAlvos(raiz, doc);
  assert.deepEqual(Object.keys(caixas).sort(), ['id:estranho', 'linha']);
  quase(caixas.linha.x, 0.05);
  quase(caixas.linha.y, 0.05);
  quase(caixas.linha.largura, 0.3);
  quase(caixas.linha.altura, 0.3);
  quase(caixas['id:estranho'].largura, 0.5);
  quase(caixas['id:estranho'].altura, 0.5);
  const nos = geometriaNos(raiz);
  assert.deepEqual(Object.keys(nos), ['celula:1:2:r0']);
  quase(nos['celula:1:2:r0'].x, 0.1);
  assert.deepEqual(geometriaAlvos({ ...raiz, getBoundingClientRect: () => retangulo(0, 0, 0, 0) }, doc), {});
});

test('anotacoesDoElemento lista nós e alvos do mais interno ao mais externo', () => {
  const raiz = elemento({}, retangulo(0, 0, 1, 1));
  const externo = elemento({ 'data-annotation-target': codificarIdAnotacao('t:1') }, retangulo(0, 0, 1, 1), [], raiz);
  const meio = elemento(
    { 'data-annotation-node': codificarIdAnotacao('grupo:0:3') },
    retangulo(0, 0, 1, 1),
    [],
    externo,
  );
  const folha = elemento(
    { 'data-annotation-node': codificarIdAnotacao('simbolo:0:1') },
    retangulo(0, 0, 1, 1),
    [],
    meio,
  );
  assert.deepEqual(anotacoesDoElemento(raiz, folha), { nos: ['simbolo:0:1', 'grupo:0:3'], alvos: ['t:1'] });
  assert.deepEqual(anotacoesDoElemento(raiz, null), { nos: [], alvos: [] });
});
