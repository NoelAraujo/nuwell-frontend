// MEMÓRIA: não remover este import. Use npm test -- scripts/annotations-document.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canonizarDocumentoAnotacoes,
  criarDocumentoAnotacoes,
  validarDocumentoAnotacoes,
} from '../../src/lib/math/annotations/document.ts';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import {
  analisarEstruturaEquacao,
  offsetUnicodeParaUtf16,
  offsetUtf16ParaUnicode,
} from '../../src/lib/math/annotations/structure.ts';

const nota = (overrides = {}) => ({
  estilo: 'proximos',
  alvos: [{ id: 'a', seletor: { tipo: 'trecho', inicio: 1, fim: 2, latex: 'x' } }],
  comentarios: [{ id: 'c', alvo: 'a', titulo: 'Nota' }],
  ...overrides,
});

test('erro de anotação identifica linha, bloco e caminho no arquivo', () => {
  const document = nota();
  document.comentarios[0].alvo = 'fora-do-bloco';
  const text =
    [
      { f: 'nuwell/deck/1', v: 3, t: 'Diagnóstico' },
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'Teste', rodape: '', cantosRetos: false },
        g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['eq']] },
      },
      { i: 'eq', T: 'equacao', d: { latex: '😀x+1', legenda: '', anotacoesEquacao: document } },
    ]
      .map(JSON.stringify)
      .join('\n') + '\n';
  const result = abrir(text);
  assert.equal(result.ok, false);
  assert.match(result.erro, /Linha 3, bloco "eq", d\.anotacoesEquacao: comentarios\[0\]\.alvo/);
});

test('usa defaults e preserva intervalos Unicode em pontos de código', () => {
  assert.deepEqual(criarDocumentoAnotacoes(), { estilo: 'proximos', alvos: [], comentarios: [] });
  assert.equal(validarDocumentoAnotacoes(nota(), '😀x+1'), null);
});

test('recusa fonte divergente, referências quebradas e propriedades inesperadas', () => {
  const original = nota();
  const snapshot = structuredClone(original);
  assert.match(validarDocumentoAnotacoes(original, '😀y+1'), /não corresponde/);
  assert.deepEqual(original, snapshot);
  assert.match(
    validarDocumentoAnotacoes(nota({ comentarios: [{ id: 'c', alvo: 'missing', titulo: 'x' }] }), '😀x+1'),
    /não referencia/,
  );
  assert.match(validarDocumentoAnotacoes(nota({ extra: true }), '😀x+1'), /desconhecido/);
  assert.match(validarDocumentoAnotacoes(nota({ versao: 1 }), '😀x+1'), /desconhecido/);
  assert.match(validarDocumentoAnotacoes(nota({ anotacoes: [] }), '😀x+1'), /desconhecido/);
  assert.match(validarDocumentoAnotacoes(nota({ atomIds: [] }), '😀x+1'), /desconhecido/);
});

test('rejeita seletores que cortam comandos e preserva fontes UTF-16 por offset Unicode', () => {
  const source = String.raw`\alpha+x`;
  const partialCommand = {
    estilo: 'proximos',
    alvos: [{ id: 'a', seletor: { tipo: 'trecho', inicio: 0, fim: 3, latex: String.raw`\al` } }],
    comentarios: [],
  };
  assert.match(validarDocumentoAnotacoes(partialCommand, source), /nó estrutural selecionável/);
  const partialGroup = {
    estilo: 'proximos',
    alvos: [{ id: 'a', seletor: { tipo: 'trecho', inicio: 5, fim: 8, latex: '{a}' } }],
    comentarios: [],
  };
  assert.match(validarDocumentoAnotacoes(partialGroup, String.raw`\frac{a}{b}`), /nó estrutural selecionável/);
  assert.equal(validarDocumentoAnotacoes(nota(), '😀x+1'), null);
});

test('valida limites, cores e coordenadas', () => {
  assert.match(
    validarDocumentoAnotacoes(
      nota({ comentarios: Array.from({ length: 7 }, (_, i) => ({ id: `c${i}`, alvo: 'a', titulo: 'x' })) }),
      '😀x+1',
    ),
    /6 comentários/,
  );
  assert.match(
    validarDocumentoAnotacoes(nota({ comentarios: [{ id: 'c', alvo: 'a', titulo: 'x'.repeat(81) }] }), '😀x+1'),
    /80 caracteres/,
  );
  assert.match(
    validarDocumentoAnotacoes(nota({ comentarios: [{ id: 'c', alvo: 'a', titulo: '😀'.repeat(81) }] }), '😀x+1'),
    /80 caracteres/,
  );
  assert.match(
    validarDocumentoAnotacoes(nota({ comentarios: [{ id: 'c', alvo: 'a', titulo: 'x', cor: 'red' }] }), '😀x+1'),
    /#rrggbb/,
  );
  assert.match(
    validarDocumentoAnotacoes(
      nota({ comentarios: [{ id: 'c', alvo: 'a', titulo: 'x', posicoes: { proximos: { x: 1.1, y: 0 } } }] }),
      '😀x+1',
    ),
    /coordenadas inválidas/,
  );
  assert.match(
    validarDocumentoAnotacoes(
      nota({
        alvos: Array.from({ length: 65 }, (_, i) => ({
          id: `a${i}`,
          seletor: { tipo: 'pendente', motivo: 'reassociar' },
        })),
      }),
      '😀x+1',
    ),
    /64 alvos/,
  );
  assert.match(
    validarDocumentoAnotacoes(
      nota({ alvos: [{ id: 'a id', seletor: { tipo: 'pendente', motivo: 'reassociar' } }] }),
      '😀x+1',
    ),
    /identificador sem espaços/,
  );
  assert.match(
    validarDocumentoAnotacoes(
      nota({ marcas: Array.from({ length: 65 }, (_, i) => ({ id: `m${i}`, alvo: 'a', tipo: 'cor', cor: '#123abc' })) }),
      '😀x+1',
    ),
    /64 marcas/,
  );
  assert.match(
    validarDocumentoAnotacoes(nota({ marcas: [{ id: 'm', alvo: 'a', tipo: 'rotulo', cor: '#123abc' }] }), '😀x+1'),
    /é obrigatório/,
  );
  assert.match(
    validarDocumentoAnotacoes(
      nota({ marcas: [{ id: 'm', alvo: 'a', tipo: 'rotulo', cor: '#123abc', rotulo: 'R'.repeat(81) }] }),
      '😀x+1',
    ),
    /80 caracteres/,
  );
  assert.match(validarDocumentoAnotacoes(nota(), 'x'.repeat(20001)), /20000 pontos/);
  assert.match(
    validarDocumentoAnotacoes(
      nota({ comentarios: [{ id: 'c', alvo: 'a', titulo: 'x', posicoes: { proximos: { x: NaN, y: Infinity } } }] }),
      '😀x+1',
    ),
    /coordenadas inválidas/,
  );
  assert.match(
    validarDocumentoAnotacoes(
      nota({
        alvos: [
          { id: 'a', seletor: { tipo: 'pendente', motivo: 'reassociar' } },
          { id: 'b', seletor: { tipo: 'pendente', motivo: 'reassociar' } },
        ],
        comentarios: [
          { id: 'c', alvo: 'a', titulo: 'x' },
          { id: 'c', alvo: 'b', titulo: 'y' },
        ],
      }),
      '😀x+1',
    ),
    /repetido/,
  );
  assert.match(
    validarDocumentoAnotacoes(
      nota({ alvos: [{ id: 'a', seletor: { tipo: 'trecho', inicio: 2, fim: 1, latex: '' } }] }),
      '😀x+1',
    ),
    /intervalo inválido/,
  );
});

test('documentos gerados determinísticos mantêm forma canônica idempotente', () => {
  for (let count = 1; count <= 6; count++) {
    const source = 'x+x=2';
    const alvos = Array.from({ length: count }, (_, i) => ({
      id: `alvo-${i}`,
      seletor: { tipo: 'trecho', inicio: i % 2 ? 2 : 0, fim: i % 2 ? 3 : 1, latex: 'x' },
    }));
    const comentarios = alvos.map((alvo, i) => ({
      id: `nota-${i}`,
      alvo: alvo.id,
      titulo: `Termo ${i}`,
      ...(i === 0 ? { posicoes: { chamadas: { x: 0, y: 1 } } } : {}),
    }));
    const generated = { estilo: count % 2 ? 'chamadas' : 'margem', alvos, comentarios };
    assert.equal(validarDocumentoAnotacoes(generated, source), null);
    assert.deepEqual(canonizarDocumentoAnotacoes(canonizarDocumentoAnotacoes(generated)), generated);
  }
});

test('valida regiões pelos limites estruturais da matriz e offsets Unicode', () => {
  const source = String.raw`\begin{matrix}a&b\\c&d\end{matrix}`;
  const matrix = analisarEstruturaEquacao(source).matrizes[0];
  assert.deepEqual([matrix.linhas, matrix.colunas], [2, 2]);
  const valid = {
    estilo: 'chaves',
    alvos: [
      { id: 'm', seletor: { tipo: 'matriz', inicio: matrix.inicio, fim: matrix.fim, latex: matrix.latex } },
      { id: 'r', seletor: { tipo: 'regiaoMatriz', matriz: 'm', linhas: [0, 2], colunas: [0, 2] } },
    ],
    comentarios: [{ id: 'c', alvo: 'r', titulo: 'Matriz' }],
  };
  assert.equal(validarDocumentoAnotacoes(valid, source), null);
  const invalid = structuredClone(valid);
  invalid.alvos[1].seletor.linhas = [0, 3];
  assert.match(validarDocumentoAnotacoes(invalid, source), /excede as dimensões/);
  const unicode = '😀x';
  assert.equal(offsetUnicodeParaUtf16(unicode, 1), 2);
  assert.equal(offsetUtf16ParaUnicode(unicode, 2), 1);
});

test('região com alvo base nulo ou incompleto retorna erro sem exceção', () => {
  const malformed = {
    estilo: 'chaves',
    alvos: [{ id: 'r', seletor: { tipo: 'regiaoMatriz', matriz: 'm', linhas: [0, 1], colunas: [0, 1] } }, null],
    comentarios: [],
  };
  assert.match(validarDocumentoAnotacoes(malformed, 'x'), /referenciar um alvo matriz/);
  malformed.alvos[1] = { id: 'm' };
  assert.match(validarDocumentoAnotacoes(malformed, 'x'), /referenciar um alvo matriz/);
});

test('NDJSON antigo é recusado com orientação para a ferramenta de migração', () => {
  const old = JSON.stringify({ f: 'nuwell/deck/1', v: 2, t: 'Antigo' });
  const result = abrir(`${old}\n`);
  assert.equal(result.ok, false);
  assert.match(result.erro, /converta o arquivo offline/);
});

test('pendência preserva anterior JSON limitado e rejeita profundidade excessiva', () => {
  const valid = nota({
    alvos: [
      {
        id: 'a',
        seletor: {
          tipo: 'pendente',
          motivo: 'Reassociar',
          anterior: { tipo: 'trecho', inicio: 1, fim: 2, latex: 'x' },
        },
      },
    ],
  });
  assert.equal(validarDocumentoAnotacoes(valid, '😀x+1'), null);
  let anterior = 'fim';
  for (let i = 0; i < 10; i++) anterior = { proximo: anterior };
  const deep = nota({ alvos: [{ id: 'a', seletor: { tipo: 'pendente', motivo: 'Reassociar', anterior } }] });
  assert.match(validarDocumentoAnotacoes(deep, '😀x+1'), /profundidade máxima 8/);
  const mismatched = nota({
    alvos: [
      {
        id: 'a',
        seletor: {
          tipo: 'pendente',
          motivo: 'Reassociar',
          anterior: { tipo: 'trecho', inicio: 1, fim: 5, latex: 'x' },
        },
      },
    ],
  });
  assert.match(validarDocumentoAnotacoes(mismatched, '😀x+1'), /seletor resolvido JSON seguro/);
});

test('canonicaliza sem mutar e faz roundtrip pelo codec NDJSON v3', () => {
  const document = nota({
    marcas: [{ id: 'm1', alvo: 'a', tipo: 'seta', cor: '#123abc', rotulo: 'x' }],
    comentarios: [
      { id: 'c', alvo: 'a', titulo: 'Nota', preferencia: 'abaixo', posicoes: { chamadas: { x: 0.25, y: 0.75 } } },
    ],
  });
  const canonical = canonizarDocumentoAnotacoes(document);
  assert.deepEqual(canonical, document);
  assert.notEqual(canonical, document);
  const deck = {
    titulo: 'Teste',
    slides: [
      {
        id: 1,
        layout: 'coluna',
        square: false,
        category: 'Teste',
        number: '1',
        footer: '',
        blocks: [{ id: 'eq', type: 'equacao', data: { latex: '😀x+1', legenda: '', anotacoesEquacao: document } }],
        grid: { colunas: [1], linhas: [1], areas: [['eq']] },
      },
    ],
  };
  const reopened = abrir(paraNDJSON(deck));
  assert.equal(reopened.ok, true, reopened.ok ? '' : reopened.erro);
  assert.deepEqual(reopened.deck.slides[0].blocks[0].data.anotacoesEquacao, document);
});

test('canonicalização aceita proxies reativos e remove defaults explícitos', () => {
  const document = nota({
    marcas: [],
    comentarios: [{ id: 'c', alvo: 'a', titulo: 'Nota', texto: '', preferencia: 'auto', posicoes: {} }],
  });
  const reactiveProxy = new Proxy(document, {
    get: (target, property, receiver) => Reflect.get(target, property, receiver),
  });
  assert.deepEqual(canonizarDocumentoAnotacoes(reactiveProxy), nota());
});

test('codec recusa documento inválido sem alterar o objeto de entrada', () => {
  const annotations = nota({ alvos: [{ id: 'a', seletor: { tipo: 'trecho', inicio: 1, fim: 2, latex: 'z' } }] });
  const block = { id: 'eq', type: 'equacao', data: { latex: '😀x+1', legenda: '', anotacoesEquacao: annotations } };
  const deck = {
    titulo: 'Teste',
    slides: [
      {
        id: 1,
        layout: 'coluna',
        square: false,
        category: 'Teste',
        number: '1',
        footer: '',
        blocks: [block],
        grid: { colunas: [1], linhas: [1], areas: [['eq']] },
      },
    ],
  };
  const snapshot = structuredClone(deck);
  assert.equal(abrir(paraNDJSON(deck)).ok, false);
  assert.deepEqual(deck, snapshot);
});
