// MEMÓRIA: não remover este import. Use npm test -- scripts/annotations-properties.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Geradores construtivos e determinísticos: sem rejeição de amostras nem dependência PBT.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import {
  analisarEstruturaEquacao,
  offsetUnicodeParaUtf16,
  offsetUtf16ParaUnicode,
} from '../../src/lib/math/annotations/structure.ts';
import { canonizarDocumentoAnotacoes, validarDocumentoAnotacoes } from '../../src/lib/math/annotations/document.ts';
import { reconciliarDocumentoAnotacoes, resolverRegiaoMatriz } from '../../src/lib/math/annotations/reconcile.ts';

let seed = 0x51a7e;
function rand(max) {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed % max;
}
const styles = ['chamadas', 'chaves', 'margem', 'proximos'];
const fragments = ['x', 'α', '😀', String.raw`\frac{1}{2}`, 'x', 'β', String.raw`\sqrt{2}`, '1/2'];
const manual = [0, 0.25, 0.5, 0.75, 1];
const snapshots = (value) => JSON.parse(JSON.stringify(value));

function escolherNos(source, count) {
  const selectable = analisarEstruturaEquacao(source).nos.filter(
    (node) => node.tipo !== 'equacao' && node.tipo !== 'celula' && node.tipo !== 'linha' && node.tipo !== 'coluna',
  );
  assert.ok(selectable.length >= count, `gerador precisa de ${count} nós selecionáveis: ${source}`);
  return Array.from({ length: count }, (_, i) => selectable[(i * 7 + rand(selectable.length)) % selectable.length]);
}

function gerarDocumento(index) {
  const parts = Array.from({ length: 3 + rand(5) }, () => fragments[rand(fragments.length)]);
  const source = parts.join('+');
  const nodes = escolherNos(source, 1 + rand(4));
  const alvos = nodes.map((node, i) => ({
    id: `a${index}-${i}`,
    seletor: { tipo: 'trecho', inicio: node.inicio, fim: node.fim, latex: node.latex },
  }));
  const commentsCount = rand(7);
  const comentarios = Array.from({ length: commentsCount }, (_, i) => ({
    id: `c${index}-${i}`,
    alvo: alvos[i % alvos.length].id,
    titulo: `Nota ${index} ${i}${i % 2 ? '😀' : 'α'}`,
    ...(i % 2 ? { texto: `Texto Unicode ${i} 🧠` } : {}),
    ...(i % 3 ? { preferencia: 'auto' } : { preferencia: 'abaixo' }),
    ...(i % 2
      ? {
          posicoes: {
            [styles[(index + i) % styles.length]]: {
              x: manual[(index + i) % manual.length],
              y: manual[(index + 2 * i) % manual.length],
            },
          },
        }
      : {}),
  }));
  return { source, document: { estilo: styles[index % styles.length], alvos, comentarios } };
}

function deckFor(source, annotation, index = 0) {
  const id = `eq${index}`;
  return {
    titulo: `Propiedades ${index}`,
    slides: [
      {
        id: 1,
        layout: 'coluna',
        square: false,
        category: 'Teste',
        number: '1',
        footer: '',
        blocks: [{ id, type: 'equacao', data: { latex: source, legenda: '', anotacoesEquacao: annotation } }],
        grid: { colunas: [1], linhas: [1], areas: [[id]] },
      },
    ],
  };
}

test('240 documentos gerados fazem roundtrip semântico estável no codec NDJSON v3', () => {
  seed = 0x51a7e;
  for (let i = 0; i < 240; i++) {
    const { source, document } = gerarDocumento(i);
    assert.equal(validarDocumentoAnotacoes(document, source), null, `documento gerado ${i}`);
    const input = deckFor(source, document, i);
    const before = snapshots(input);
    const encoded = paraNDJSON(input);
    const result = abrir(encoded);
    assert.equal(result.ok, true, result.ok ? '' : `documento ${i}: ${result.erro}`);
    const restored = result.deck.slides[0].blocks[0].data.anotacoesEquacao;
    assert.deepEqual(canonizarDocumentoAnotacoes(restored), canonizarDocumentoAnotacoes(document), `roundtrip ${i}`);
    assert.equal(result.deck.slides[0].blocks[0].data.latex, source);
    const stable = paraNDJSON(result.deck);
    assert.equal(paraNDJSON(abrir(stable).deck), stable, `codec estabiliza no documento ${i}`);
    assert.deepEqual(input, before, `codec não muta entrada ${i}`);
  }
});

test('slices e conversões mantêm offsets exatos em Unicode, grego, emoji e fontes repetidas', () => {
  const corpus = ['😀x+α', 'β+😀+β', String.raw`\frac{1}{2}+x+x`, 'α😀β😀α', '😀+😀+😀'];
  for (const source of corpus) {
    const points = Array.from(source);
    for (let offset = 0; offset <= points.length; offset++) {
      const utf16 = offsetUnicodeParaUtf16(source, offset);
      assert.equal(offsetUtf16ParaUnicode(source, utf16), offset);
      assert.equal(Array.from(source.slice(0, utf16)).length, offset);
    }
    for (const node of analisarEstruturaEquacao(source).nos) {
      assert.equal(points.slice(node.inicio, node.fim).join(''), node.latex);
    }
  }
});

test('matrizes 1×1 a 4×4 resolvem regiões completas sem células fora do retângulo', () => {
  for (let rows = 1; rows <= 4; rows++)
    for (let cols = 1; cols <= 4; cols++) {
      const body = Array.from({ length: rows }, (_, r) =>
        Array.from({ length: cols }, (_, c) => `x_{${r}${c}}`).join('&'),
      ).join(String.raw`\\`);
      const source = String.raw`\begin{matrix}${body}\end{matrix}`;
      const matrix = analisarEstruturaEquacao(source).matrizes[0];
      assert.deepEqual([matrix.linhas, matrix.colunas], [rows, cols]);
      const alvos = [
        {
          id: 'matrix-occurrence-0',
          seletor: { tipo: 'matriz', inicio: matrix.inicio, fim: matrix.fim, latex: matrix.latex },
        },
      ];
      const rowStart = rand(rows),
        colStart = rand(cols);
      const rowEnd = rowStart + 1 + rand(rows - rowStart),
        colEnd = colStart + 1 + rand(cols - colStart);
      const selector = {
        tipo: 'regiaoMatriz',
        matriz: alvos[0].id,
        linhas: [rowStart, rowEnd],
        colunas: [colStart, colEnd],
      };
      alvos.push({ id: 'region', seletor: selector });
      const resolved = resolverRegiaoMatriz(selector, analisarEstruturaEquacao(source), alvos);
      assert.ok(resolved);
      assert.equal(resolved.celulas.length, (rowEnd - rowStart) * (colEnd - colStart));
      assert.ok(
        resolved.celulas.every(
          (cell) => cell.linha >= rowStart && cell.linha < rowEnd && cell.coluna >= colStart && cell.coluna < colEnd,
        ),
      );
      assert.equal(
        validarDocumentoAnotacoes({ estilo: styles[(rows + cols) % styles.length], alvos, comentarios: [] }, source),
        null,
      );
    }
});

test('seletores de ocorrências repetidas mantêm IDs distintos e regiões ligadas ao alvo correto', () => {
  const source = String.raw`\begin{matrix}x&x\\x&x\end{matrix}+\begin{matrix}x&x\end{matrix}`;
  const matrices = analisarEstruturaEquacao(source).matrizes;
  assert.equal(matrices.length, 2);
  const alvos = matrices.map((matrix, i) => ({
    id: `matriz-${i}`,
    seletor: { tipo: 'matriz', inicio: matrix.inicio, fim: matrix.fim, latex: matrix.latex },
  }));
  alvos.push({
    id: 'regiao-0',
    seletor: { tipo: 'regiaoMatriz', matriz: 'matriz-0', linhas: [0, 2], colunas: [0, 2] },
  });
  alvos.push({
    id: 'regiao-1',
    seletor: { tipo: 'regiaoMatriz', matriz: 'matriz-1', linhas: [0, 1], colunas: [0, 2] },
  });
  assert.equal(new Set(alvos.map((target) => target.id)).size, alvos.length);
  assert.equal(validarDocumentoAnotacoes({ estilo: 'chaves', alvos, comentarios: [] }, source), null);
  for (const target of alvos.slice(2)) {
    const resolved = resolverRegiaoMatriz(target.seletor, analisarEstruturaEquacao(source), alvos);
    assert.ok(resolved);
    assert.equal(
      resolved.matriz.id,
      alvos.find((item) => item.id === target.seletor.matriz).seletor.tipo === 'matriz'
        ? matrices[Number(target.seletor.matriz.endsWith('1'))].id
        : '',
    );
  }
});

test('referência inexistente é rejeitada sem mutar a entrada', () => {
  const { source, document } = gerarDocumento(700);
  document.alvos.push({
    id: 'region',
    seletor: { tipo: 'regiaoMatriz', matriz: 'missing', linhas: [0, 1], colunas: [0, 1] },
  });
  const before = snapshots(document);
  assert.notEqual(validarDocumentoAnotacoes(document, source), null);
  assert.deepEqual(document, before);
});

test('edições inequívocas preservam seletores ao prefixar e acrescentar fora dos alvos', () => {
  seed = 0x991;
  for (let i = 0; i < 80; i++) {
    const { source, document } = gerarDocumento(900 + i);
    const withPrefix = `Q+${source}`;
    const prefixResult = reconciliarDocumentoAnotacoes(document, source, withPrefix);
    assert.ok(
      prefixResult.alvos.every((target, j) => {
        const original = document.alvos[j];
        return (
          target.seletor.tipo === 'trecho' &&
          target.seletor.inicio === original.seletor.inicio + 2 &&
          target.seletor.latex === original.seletor.latex
        );
      }),
      `prefixo preserva alvos ${i}`,
    );
    assert.equal(validarDocumentoAnotacoes(prefixResult, withPrefix), null, `prefixo válido ${i}`);
    const withSuffix = `${source}+R`;
    const suffixResult = reconciliarDocumentoAnotacoes(document, source, withSuffix);
    assert.deepEqual(
      suffixResult.alvos.map((target) => target.seletor),
      document.alvos.map((target) => target.seletor),
      `sufixo mantém seletores ${i}`,
    );
    assert.equal(validarDocumentoAnotacoes(suffixResult, withSuffix), null, `sufixo válido ${i}`);
  }
});

test('casos ambíguos e edições internas preservam comentários como pendentes', () => {
  const duplicateSource = 'x+x';
  const duplicate = {
    estilo: 'proximos',
    alvos: [
      { id: 'first', seletor: { tipo: 'trecho', inicio: 0, fim: 1, latex: 'x' } },
      { id: 'second', seletor: { tipo: 'trecho', inicio: 2, fim: 3, latex: 'x' } },
    ],
    comentarios: [
      { id: 'c1', alvo: 'first', titulo: 'Primeiro' },
      { id: 'c2', alvo: 'second', titulo: 'Segundo' },
    ],
  };
  const ambiguous = reconciliarDocumentoAnotacoes(duplicate, duplicateSource, 'x+x+x');
  assert.ok(ambiguous.alvos.every((target) => target.seletor.tipo === 'pendente'));
  assert.equal(ambiguous.comentarios.length, 2);
  assert.equal(validarDocumentoAnotacoes(ambiguous, 'x+x+x'), null);

  const numeric = '12+x';
  const numericDoc = {
    estilo: 'chamadas',
    alvos: [{ id: 'n', seletor: { tipo: 'trecho', inicio: 0, fim: 4, latex: numeric } }],
    comentarios: [{ id: 'c', alvo: 'n', titulo: 'Número' }],
  };
  const changed = reconciliarDocumentoAnotacoes(numericDoc, numeric, '123+x');
  assert.equal(changed.alvos[0].seletor.tipo, 'pendente');
  assert.equal(changed.comentarios[0].titulo, 'Número');
  assert.equal(validarDocumentoAnotacoes(changed, '123+x'), null);

  const structuredSource = String.raw`\frac{a}{b}+\begin{matrix}x&y\\z&w\end{matrix}`;
  const structure = analisarEstruturaEquacao(structuredSource);
  const fraction = structure.nos.find((node) => node.tipo === 'fracao');
  const matrix = structure.matrizes[0];
  const structured = {
    estilo: 'margem',
    alvos: [
      {
        id: 'fraction',
        seletor: { tipo: 'trecho', inicio: fraction.inicio, fim: fraction.fim, latex: fraction.latex },
      },
      { id: 'matrix', seletor: { tipo: 'matriz', inicio: matrix.inicio, fim: matrix.fim, latex: matrix.latex } },
    ],
    comentarios: [
      { id: 'group-note', alvo: 'fraction', titulo: 'Fração' },
      { id: 'matrix-note', alvo: 'matrix', titulo: 'Matriz' },
    ],
  };
  const structuredEdited = reconciliarDocumentoAnotacoes(structured, structuredSource, `Q+${structuredSource}`);
  assert.deepEqual(
    structuredEdited.alvos.map((target) => target.seletor.tipo),
    ['trecho', 'matriz'],
  );
  assert.equal(structuredEdited.alvos[0].seletor.inicio, fraction.inicio + 2);
  assert.equal(structuredEdited.alvos[1].seletor.inicio, matrix.inicio + 2);
  assert.equal(validarDocumentoAnotacoes(structuredEdited, `Q+${structuredSource}`), null);
});

// O estado Svelte é carregado pelo SSR do Vite, sem plugins de API externa.
let server, editor;
before(async () => {
  server = await createServer({
    configFile: false,
    root: process.cwd(),
    logLevel: 'error',
    cacheDir: '/tmp/nuwell-vcache-annotations-properties',
    plugins: [svelte()],
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });
  ({ editor } = await server.ssrLoadModule('/src/lib/state/editor.svelte.ts'));
});
after(async () => {
  await server?.close();
});

function stateDeck(index, source, annotation) {
  return {
    header: { f: 'nuwell/deck/1', v: 3, t: `Histórico ${index}` },
    slide: {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'Equações', rodape: '', cantosRetos: false },
      g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['eq']] },
    },
    equation: { i: 'eq', T: 'equacao', d: { latex: source, legenda: '', anotacoesEquacao: annotation } },
  };
}
function serializeStateDeck(deck) {
  return [deck.header, deck.slide, deck.equation].map(JSON.stringify).join('\n') + '\n';
}

test('undo/redo preservam o estado inteiro de fonte e anotações em corpus de 20 decks', () => {
  seed = 0xe91;
  for (let i = 0; i < 20; i++) {
    const { source, document } = gerarDocumento(1200 + i);
    const original = stateDeck(i, source, document);
    const open = editor.abrirNDJSON(serializeStateDeck(original));
    assert.equal(open.ok, true, open.ok ? '' : open.erro);
    const normalizedOriginal = editor.paraNDJSON();
    const sourceBlock = editor.slides[0].blocks[0];
    const changedSource = `${source}+R`;
    const changedDoc = {
      ...canonizarDocumentoAnotacoes(document),
      comentarios: document.comentarios.map((comment, j) => ({ ...comment, titulo: `Editado ${i}-${j}` })),
    };
    const update = editor.updateBlockContent(1, 'eq', {
      ...sourceBlock.data,
      latex: changedSource,
      anotacoesEquacao: changedDoc,
    });
    assert.equal(update.ok, true, update.ok ? '' : update.erro);
    const afterEdit = editor.paraNDJSON();
    assert.equal(editor.desfazer(), true);
    assert.equal(editor.paraNDJSON(), normalizedOriginal, `undo restaura documento completo ${i}`);
    assert.equal(editor.refazer(), true);
    assert.equal(editor.paraNDJSON(), afterEdit, `redo restaura documento completo ${i}`);
  }
});
