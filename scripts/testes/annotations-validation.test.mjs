// MEMÓRIA: não remover este import. Use npm test -- scripts/annotations-validation.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarDocumentoAnotacoes } from '../../src/lib/math/annotations/document.ts';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { analisarEstruturaEquacao } from '../../src/lib/math/annotations/structure.ts';

const pendente = (id, motivo = 'revisar') => ({ id, seletor: { tipo: 'pendente', motivo } });
const doc = (overrides = {}) => ({ estilo: 'proximos', alvos: [pendente('a')], comentarios: [], ...overrides });
const alvoTrecho = (id, source = 'x', inicio = 0) => ({
  id,
  seletor: { tipo: 'trecho', inicio, fim: inicio + Array.from(source).length, latex: source },
});
const sourceMatriz = String.raw`\begin{matrix}a&b\\c&d\end{matrix}`;
const matrizDoc = (source = sourceMatriz) => {
  const matrix = analisarEstruturaEquacao(source).matrizes[0];
  const alvos = [
    { id: 'mat', seletor: { tipo: 'matriz', inicio: matrix.inicio, fim: matrix.fim, latex: matrix.latex } },
  ];
  return { source, matrix, alvos };
};

function deckWithAnnotation(document, latex) {
  return {
    titulo: 'Validação',
    slides: [
      {
        id: 1,
        layout: 'coluna',
        square: false,
        category: 'Teste',
        number: '1',
        footer: '',
        blocks: [{ id: 'eq', type: 'equacao', data: { latex, legenda: '', anotacoesEquacao: document } }],
        grid: { colunas: [1], linhas: [1], areas: [['eq']] },
      },
    ],
  };
}

test('aceita limites máximos, Unicode, todos os estilos e posições manuais nos extremos', () => {
  const source = 'x'.repeat(20000);
  const alvos = Array.from({ length: 64 }, (_, i) => pendente(`a${i}`));
  const comentarios = Array.from({ length: 6 }, (_, i) => ({
    id: `c${i}`,
    alvo: `a${i}`,
    titulo: '😀'.repeat(40),
    texto: '🧠'.repeat(120),
    preferencia: 'auto',
    posicoes: { chamadas: { x: 0, y: 1 }, chaves: { x: 1, y: 0 }, margem: { x: 0, y: 0 }, proximos: { x: 1, y: 1 } },
  }));
  const marcas = Array.from({ length: 64 }, (_, i) => ({ id: `m${i}`, alvo: 'a0', tipo: 'cor', cor: '#aBc123' }));
  for (const estilo of ['chamadas', 'chaves', 'margem', 'proximos']) {
    assert.equal(validarDocumentoAnotacoes({ estilo, alvos, comentarios, marcas }, source), null);
  }
  assert.equal(validarDocumentoAnotacoes({ estilo: 'proximos', alvos: [], comentarios: [] }, ''), null);
});

test('aceita intervalos de código Unicode exatos e seletores pendentes serializáveis', () => {
  const source = '😀x+α';
  const annotation = {
    estilo: 'chamadas',
    alvos: [
      alvoTrecho('a', 'x', 1),
      {
        id: 'p',
        seletor: { tipo: 'pendente', motivo: 'revisar', anterior: { tipo: 'trecho', inicio: 2, fim: 3, latex: '+' } },
      },
    ],
    comentarios: [{ id: 'c', alvo: 'p', titulo: 'Pendência' }],
  };
  assert.equal(validarDocumentoAnotacoes(annotation, source), null);
  const deck = deckWithAnnotation(annotation, source);
  const reopened = abrir(paraNDJSON(deck));
  assert.equal(reopened.ok, true, reopened.ok ? '' : reopened.erro);
  assert.deepEqual(reopened.deck.slides[0].blocks[0].data.anotacoesEquacao, annotation);
});

test('aceita alvos de matrizes aninhadas ou duplicadas e região inteira dentro das dimensões', () => {
  const nestedSource = String.raw`\begin{matrix}a&\begin{matrix}b&c\\d&e\end{matrix}\\f&g\end{matrix}`;
  const nested = analisarEstruturaEquacao(nestedSource).matrizes;
  assert.ok(nested.length >= 2);
  const duplicate = `${sourceMatriz}+${sourceMatriz}`;
  const matrices = analisarEstruturaEquacao(duplicate).matrizes;
  assert.equal(matrices.length, 2);
  const targets = matrices.map((matrix, i) => ({
    id: `m${i}`,
    seletor: { tipo: 'matriz', inicio: matrix.inicio, fim: matrix.fim, latex: matrix.latex },
  }));
  targets.push({ id: 'reg', seletor: { tipo: 'regiaoMatriz', matriz: 'm1', linhas: [0, 2], colunas: [0, 2] } });
  assert.equal(validarDocumentoAnotacoes({ estilo: 'margem', alvos: targets, comentarios: [] }, duplicate), null);
  const region = {
    estilo: 'chaves',
    alvos: [
      {
        id: 'm',
        seletor: { tipo: 'matriz', inicio: matrices[0].inicio, fim: matrices[0].fim, latex: matrices[0].latex },
      },
      { id: 'r', seletor: { tipo: 'regiaoMatriz', matriz: 'm', linhas: [0, 1], colunas: [0, 1] } },
    ],
    comentarios: [],
  };
  assert.equal(validarDocumentoAnotacoes(region, duplicate), null);
});

test('rejeita formatos de intervalos malformados e fontes divergentes', () => {
  const cases = [
    { inicio: -1, fim: 1, latex: 'x' },
    { inicio: 0.5, fim: 1.5, latex: 'x' },
    { inicio: NaN, fim: 1, latex: 'x' },
    { inicio: 0, fim: Infinity, latex: 'x' },
    { inicio: 0, fim: 0, latex: '' },
    { inicio: 1, fim: 0, latex: '' },
    { inicio: 0, fim: 1, latex: 'y' },
    { inicio: 0, fim: 2, latex: 'xx' },
  ];
  for (const selector of cases)
    assert.notEqual(
      validarDocumentoAnotacoes(
        { estilo: 'proximos', alvos: [{ id: 'a', seletor: { tipo: 'trecho', ...selector } }], comentarios: [] },
        'x',
      ),
      null,
      JSON.stringify(selector),
    );
  assert.match(
    validarDocumentoAnotacoes({ estilo: 'proximos', alvos: [alvoTrecho('a', 'y')], comentarios: [] }, 'x'),
    /não corresponde/,
  );
  assert.match(validarDocumentoAnotacoes(doc(), 'x'.repeat(20001)), /20000 pontos/);
});

test('rejeita IDs vazios, duplicados, entre namespaces e referências externas', () => {
  const duplicatedTarget = { estilo: 'proximos', alvos: [pendente('a'), pendente('a')], comentarios: [] };
  assert.match(validarDocumentoAnotacoes(duplicatedTarget, 'x'), /repetido/);
  assert.notEqual(validarDocumentoAnotacoes({ estilo: 'proximos', alvos: [pendente('')], comentarios: [] }, 'x'), null);
  for (const same of [
    { alvos: [pendente('same')], comentarios: [{ id: 'same', alvo: 'same', titulo: '' }] },
    { alvos: [pendente('same')], comentarios: [], marcas: [{ id: 'same', alvo: 'same', tipo: 'cor', cor: '#123456' }] },
    { alvos: [pendente('a')], comentarios: [{ id: 'c', alvo: 'elsewhere', titulo: '' }] },
    { alvos: [pendente('a')], comentarios: [], marcas: [{ id: 'm', alvo: 'elsewhere', tipo: 'cor', cor: '#123456' }] },
  ])
    assert.notEqual(validarDocumentoAnotacoes({ estilo: 'proximos', comentarios: [], ...same }, 'x'), null);
});

test('rejeita tipo ou ocorrência incorreta de matriz e dimensões de região inválidas', () => {
  const { matrix } = matrizDoc();
  const source = sourceMatriz;
  const target = { id: 'm', seletor: { tipo: 'matriz', inicio: matrix.inicio, fim: matrix.fim, latex: matrix.latex } };
  const region = (matriz, linhas = [0, 1], colunas = [0, 1]) => ({
    id: 'r',
    seletor: { tipo: 'regiaoMatriz', matriz, linhas, colunas },
  });
  const wrongType = {
    estilo: 'proximos',
    alvos: [alvoTrecho('m', matrix.latex, matrix.inicio), region('m')],
    comentarios: [],
  };
  assert.match(validarDocumentoAnotacoes(wrongType, source), /alvo matriz/);
  const outOfRange = { estilo: 'proximos', alvos: [target, region('m', [0, 3], [0, 1])], comentarios: [] };
  assert.match(validarDocumentoAnotacoes(outOfRange, source), /excede as dimensões/);
  const fractional = { estilo: 'proximos', alvos: [target, region('m', [0, 1.5], [0, 1])], comentarios: [] };
  assert.match(validarDocumentoAnotacoes(fractional, source), /intervalo.*inválido/);
  const differentMatrix = String.raw`\begin{matrix}z\end{matrix}`;
  const duplicated = `${source}+${differentMatrix}`;
  const duplicateMatrices = analisarEstruturaEquacao(duplicated).matrizes;
  const wrongOccurrence = {
    estilo: 'proximos',
    alvos: [
      {
        id: 'm',
        seletor: {
          tipo: 'matriz',
          inicio: duplicateMatrices[0].inicio,
          fim: duplicateMatrices[0].fim,
          latex: duplicateMatrices[1].latex,
        },
      },
    ],
    comentarios: [],
  };
  assert.notEqual(validarDocumentoAnotacoes(wrongOccurrence, duplicated), null);
});

test('rejeita campos inesperados, formas DOM e campos legados', () => {
  const malformed = [
    { extra: true },
    { versao: 3 },
    { atomIds: [] },
    { anotacoes: [] },
    { alvos: [{ id: 'a', seletor: { tipo: 'pendente', motivo: 'x', extra: true } }] },
    { alvos: [{ id: 'a', seletor: { tipo: 'pendente', motivo: 'x', anterior: { nodeType: 1 } } }] },
    { comentarios: [{ id: 'c', alvo: 'a', titulo: '', nodeType: 1 }] },
    { comentarios: [{ id: 'c', alvo: 'a', titulo: '', cor: 'red' }] },
    { comentarios: [{ id: 'c', alvo: 'a', titulo: '', posicoes: { proximos: { x: -0.01, y: 0 } } }] },
    { comentarios: [{ id: 'c', alvo: 'a', titulo: '', posicoes: { proximos: { x: 1.01, y: 0 } } }] },
    { comentarios: [{ id: 'c', alvo: 'a', titulo: '', posicoes: { proximos: { x: NaN, y: 0 } } }] },
    { comentarios: [{ id: 'c', alvo: 'a', titulo: '', posicoes: { proximos: { x: 0, y: Infinity } } }] },
    { comentarios: [{ id: 'c', alvo: 'a', titulo: '', posicoes: { proximos: { x: '0', y: 0 } } }] },
  ];
  for (const patch of malformed) assert.notEqual(validarDocumentoAnotacoes(doc(patch), 'x'), null);
});

test('rejeita um acima de cada limite de coleção, título e corpo', () => {
  const alvos = Array.from({ length: 65 }, (_, i) => pendente(`a${i}`));
  assert.match(validarDocumentoAnotacoes({ estilo: 'proximos', alvos, comentarios: [] }, 'x'), /64 alvos/);
  const marks = Array.from({ length: 65 }, (_, i) => ({ id: `m${i}`, alvo: 'a', tipo: 'cor', cor: '#123456' }));
  assert.match(validarDocumentoAnotacoes(doc({ marcas: marks }), 'x'), /64 marcas/);
  const comments = Array.from({ length: 7 }, (_, i) => ({ id: `c${i}`, alvo: 'a', titulo: '' }));
  assert.match(validarDocumentoAnotacoes(doc({ comentarios: comments }), 'x'), /6 comentários/);
  assert.notEqual(
    validarDocumentoAnotacoes(doc({ comentarios: [{ id: 'c', alvo: 'a', titulo: '😀'.repeat(81) }] }), 'x'),
    null,
  );
  assert.notEqual(
    validarDocumentoAnotacoes(doc({ comentarios: [{ id: 'c', alvo: 'a', titulo: '', texto: '😀'.repeat(241) }] }), 'x'),
    null,
  );
});

test('codec v3 rejeita JSON inválido, linhas em branco e cabeçalhos antigos ou incompatíveis', () => {
  const goodHeader = { f: 'nuwell/deck/1', v: 3, t: 'Teste' };
  assert.equal(abrir('{malformed\n').ok, false);
  const slide = {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Teste', rodape: '', cantosRetos: false },
    g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['eq']] },
  };
  const eq = { i: 'eq', T: 'equacao', d: { latex: 'x', legenda: '', anotacoesEquacao: doc() } };
  assert.equal(abrir([goodHeader, slide, eq].map(JSON.stringify).join('\n') + '\n').ok, true);
  assert.equal(abrir([goodHeader, slide, eq].map(JSON.stringify).join('\n') + '\n\n').ok, true); // newline terminal é permitido
  assert.equal(abrir([goodHeader, '', slide].map(JSON.stringify).join('\n') + '\n').ok, false);
  for (const version of [1, 2, 4]) assert.equal(abrir(`${JSON.stringify({ ...goodHeader, v: version })}\n`).ok, false);
});

test('entradas JSON malformadas não lançam e permanecem intactas', () => {
  let seed = 0x5eed1234;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed;
  };
  const atoms = [
    null,
    false,
    true,
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    '',
    '😀',
    [],
    {},
    { x: 1 },
    { tipo: 'regiaoMatriz', matriz: null, linhas: [0, 1], colunas: [0, 1] },
  ];
  const snapshot = (value) => {
    try {
      return structuredClone(value);
    } catch {
      return value;
    }
  };
  for (let i = 0; i < 500; i++) {
    const pick = () => atoms[rand() % atoms.length];
    const candidate =
      rand() % 2
        ? {
            estilo: pick(),
            alvos: Array.from({ length: rand() % 5 }, () => pick()),
            comentarios: Array.from({ length: rand() % 5 }, () => pick()),
            ...(rand() % 2 ? { marcas: Array.from({ length: rand() % 5 }, () => pick()) } : {}),
          }
        : pick();
    const before = snapshot(candidate);
    assert.doesNotThrow(() => validarDocumentoAnotacoes(candidate, String(rand() % 3 ? 'x😀+1' : '')));
    assert.deepEqual(candidate, before);
  }
});
