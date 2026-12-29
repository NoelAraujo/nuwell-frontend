// MEMÓRIA: não remover este import. Use npm test -- scripts/annotations-editing.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Edição integrada de anotações: SSR real de Vite/Svelte, sem DOM/browser.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { analisarEstruturaEquacao } from '../../src/lib/math/annotations/structure.ts';
import { validarDocumentoAnotacoes } from '../../src/lib/math/annotations/document.ts';
import { reconciliarDocumentoAnotacoes } from '../../src/lib/math/annotations/reconcile.ts';

let server, editor, sessaoEstudio;
before(async () => {
  server = await createServer({
    configFile: false,
    root: process.cwd(),
    logLevel: 'error',
    cacheDir: '/tmp/nuwell-vcache-annotations-editing',
    plugins: [svelte()],
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });
  ({ editor } = await server.ssrLoadModule('/src/lib/state/editor.svelte.ts'));
  ({ sessaoEstudio } = await server.ssrLoadModule('/src/lib/block-studio/sessao.svelte.ts'));
});
after(async () => {
  sessaoEstudio?.fechar();
  await server?.close();
});

const clone = (value) => JSON.parse(JSON.stringify(value));
const noteDoc = (source, id = 'a') => {
  const node = analisarEstruturaEquacao(source).nos.find((n) => n.tipo === 'simbolo');
  return {
    estilo: 'chaves',
    alvos: [{ id, seletor: { tipo: 'trecho', inicio: node.inicio, fim: node.fim, latex: node.latex } }],
    comentarios: [{ id: `c-${id}`, alvo: id, titulo: `Nota ${id}`, texto: 'Contexto' }],
  };
};
const stateDeck = (equations, id = 's0000001') =>
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Edição de anotações' },
    {
      i: id,
      T: 'slide',
      d: { categoria: 'Teste', rodape: '', cantosRetos: false },
      g: {
        base: 'coluna',
        colunas: equations.length === 2 ? [1, 1] : [1],
        linhas: [1],
        areas: [equations.map((eq) => eq.id)],
      },
    },
    ...equations.map((eq) => ({
      i: eq.id,
      T: 'equacao',
      d: { latex: eq.latex, legenda: '', anotacoesEquacao: eq.document },
    })),
  ]
    .map(JSON.stringify)
    .join('\n') + '\n';
const open = (equations) => {
  const result = editor.abrirNDJSON(stateDeck(equations));
  assert.equal(result.ok, true, result.ok ? '' : result.erro);
  return editor.slides[0];
};
const data = (id) => editor.slides[0].blocks.find((block) => block.id === id)?.data;
const valid = (id) => assert.equal(validarDocumentoAnotacoes(data(id).anotacoesEquacao, data(id).latex), null);

test('duplicar bloco isola clone profundo, mantém ids internos locais e edição da cópia não toca origem', () => {
  const source = '😀x+x';
  const doc = noteDoc(source);
  open([{ id: 'eq', latex: source, document: doc }]);
  const original = clone(data('eq'));
  const copyId = editor.duplicateBlock('eq');
  assert.ok(copyId);
  assert.notEqual(copyId, 'eq');
  assert.deepEqual(data(copyId), original);
  assert.notEqual(data(copyId), data('eq'));
  assert.notEqual(data(copyId).anotacoesEquacao, data('eq').anotacoesEquacao);
  assert.equal(
    data(copyId).anotacoesEquacao.alvos[0].id,
    data('eq').anotacoesEquacao.alvos[0].id,
    'IDs internos podem repetir entre documentos locais',
  );
  const patch = clone(data(copyId));
  patch.anotacoesEquacao.comentarios[0].titulo = 'Só na cópia';
  const result = editor.updateBlockContent(1, copyId, patch);
  assert.equal(result.ok, true, result.ok ? '' : result.erro);
  assert.equal(data(copyId).anotacoesEquacao.comentarios[0].titulo, 'Só na cópia');
  assert.deepEqual(data('eq'), original);
  valid('eq');
  valid(copyId);
});

test('apagar e undo/redo restaura fonte e documento completos', () => {
  const source = String.raw`\frac{😀x}{y}+1`;
  const doc = noteDoc(source);
  open([{ id: 'eq', latex: source, document: doc }]);
  const before = editor.paraNDJSON();
  editor.removeBlock('eq');
  const deleted = editor.paraNDJSON();
  assert.notEqual(deleted, before);
  assert.equal(editor.desfazer(), true);
  assert.equal(editor.paraNDJSON(), before);
  assert.equal(editor.refazer(), true);
  assert.equal(editor.paraNDJSON(), deleted);
});

test('unir equações com ids internos iguais e desfazer/refazer conserva ambos os documentos; teto seis recusa atomicamente', () => {
  const left = 'x+1',
    right = 'y+2';
  open([
    { id: 'eq-a', latex: left, document: noteDoc(left) },
    { id: 'eq-b', latex: right, document: noteDoc(right) },
  ]);
  const before = editor.paraNDJSON();
  assert.equal(editor.mergeEquations('eq-a', 'eq-b'), true);
  const merged = editor.paraNDJSON();
  assert.notEqual(merged, before);
  const resultBlock = editor.slides[0].blocks.find((block) => block.id === 'eq-a');
  assert.equal(resultBlock.data.anotacoesEquacao.alvos.length, 2);
  assert.equal(new Set(resultBlock.data.anotacoesEquacao.alvos.map((target) => target.id)).size, 2);
  assert.equal(editor.desfazer(), true);
  assert.equal(editor.paraNDJSON(), before);
  assert.equal(editor.refazer(), true);
  assert.equal(editor.paraNDJSON(), merged);

  const sixComments = {
    ...noteDoc(left),
    comentarios: Array.from({ length: 6 }, (_, i) => ({ id: `c${i}`, alvo: 'a', titulo: `C${i}` })),
  };
  open([
    { id: 'eq-a', latex: left, document: sixComments },
    { id: 'eq-b', latex: right, document: noteDoc(right) },
  ]);
  const cappedBefore = editor.paraNDJSON();
  assert.equal(editor.mergeEquations('eq-a', 'eq-b'), false);
  assert.equal(editor.paraNDJSON(), cappedBefore, 'rejeição pelo limite não altera estado nem histórico serializado');
});

test('edições estruturais de matriz preservam regiões ainda válidas e pendem regiões fora dos novos limites', () => {
  const source = String.raw`\begin{bmatrix}a&b\\c&d\end{bmatrix}`;
  const matrix = analisarEstruturaEquacao(source).matrizes[0];
  const doc = {
    estilo: 'margem',
    alvos: [
      { id: 'matrix-target', seletor: { tipo: 'matriz', inicio: matrix.inicio, fim: matrix.fim, latex: matrix.latex } },
      {
        id: 'region-valid',
        seletor: { tipo: 'regiaoMatriz', matriz: 'matrix-target', linhas: [0, 1], colunas: [0, 2] },
      },
      {
        id: 'region-tail',
        seletor: { tipo: 'regiaoMatriz', matriz: 'matrix-target', linhas: [1, 2], colunas: [1, 2] },
      },
    ],
    comentarios: [
      { id: 'c-valid', alvo: 'region-valid', titulo: 'Cabeçalho' },
      { id: 'c-tail', alvo: 'region-tail', titulo: 'Última célula' },
    ],
  };
  const inserted = String.raw`\begin{bmatrix}a&b\\c&d\\e&f\end{bmatrix}`;
  const afterInsert = reconciliarDocumentoAnotacoes(doc, source, inserted);
  assert.deepEqual(
    afterInsert.alvos.map((a) => a.seletor.tipo),
    ['pendente', 'pendente', 'pendente'],
    'mudar estrutura da matriz mantém todos os comentários, mas marca os seletores como pendentes',
  );
  assert.equal(validarDocumentoAnotacoes(afterInsert, inserted), null);
  const removed = String.raw`\begin{bmatrix}a&b\end{bmatrix}`;
  const afterRemove = reconciliarDocumentoAnotacoes(doc, source, removed);
  assert.ok(afterRemove.alvos.every((a) => a.seletor.tipo === 'pendente'));
  assert.equal(afterRemove.comentarios.length, 2);
  assert.equal(validarDocumentoAnotacoes(afterRemove, removed), null);
  const insertedColumn = String.raw`\begin{bmatrix}a&b&g\\c&d&h\end{bmatrix}`;
  const afterColumn = reconciliarDocumentoAnotacoes(doc, source, insertedColumn);
  assert.equal(validarDocumentoAnotacoes(afterColumn, insertedColumn), null);
  const removedColumn = String.raw`\begin{bmatrix}a\\c\end{bmatrix}`;
  const afterColumnRemoval = reconciliarDocumentoAnotacoes(doc, source, removedColumn);
  assert.ok(afterColumnRemoval.alvos.every((a) => a.seletor.tipo === 'pendente'));
  assert.equal(validarDocumentoAnotacoes(afterColumnRemoval, removedColumn), null);
});

test('sessão real retoma anotações da origem após editar e restaurar fonte; Aplicar grava e Cancelar descarta', () => {
  const source = 'x+x=2';
  const doc = noteDoc(source);
  open([{ id: 'eq', latex: source, document: doc }]);
  assert.equal(sessaoEstudio.abrir(1, 'eq'), true);
  const original = clone(sessaoEstudio.rascunho.data.anotacoesEquacao);
  sessaoEstudio.atualizarDados({ latex: 'z+x=2' });
  assert.equal(sessaoEstudio.rascunho.data.anotacoesEquacao.alvos[0].seletor.tipo, 'pendente');
  sessaoEstudio.atualizarDados({ latex: source });
  assert.deepEqual(sessaoEstudio.rascunho.data.anotacoesEquacao, original);
  sessaoEstudio.atualizarDados({ latex: 'a+x+x=2' });
  const applied = sessaoEstudio.aplicar();
  assert.equal(applied.ok, true, applied.ok ? '' : applied.erro);
  assert.equal(data('eq').latex, 'a+x+x=2');
  valid('eq');
  const committed = editor.paraNDJSON();
  sessaoEstudio.atualizarDados({ latex: 'different' });
  sessaoEstudio.fechar();
  assert.equal(editor.paraNDJSON(), committed, 'cancelar/fechar rascunho não grava alterações posteriores');
});

test('conflito durante o modal preserva a nota remota e o rascunho local sem alterar histórico', () => {
  const source = 'x+y';
  open([{ id: 'eq', latex: source, document: noteDoc(source) }]);
  const beforeRemote = editor.paraNDJSON();
  sessaoEstudio.abrir(1, 'eq');
  const local = clone(sessaoEstudio.rascunho.data.anotacoesEquacao);
  local.comentarios[0].titulo = 'Edição local';
  sessaoEstudio.atualizarDados({ anotacoesEquacao: local });
  const remote = clone(data('eq'));
  remote.anotacoesEquacao.comentarios.push({ id: 'remote', alvo: 'a', titulo: 'Nota remota' });
  assert.equal(editor.updateBlockContent(1, 'eq', remote).ok, true);
  const committed = editor.paraNDJSON();
  const result = sessaoEstudio.aplicar();
  assert.equal(result.ok, false);
  assert.match(result.erro, /alterado durante esta edição/);
  assert.equal(editor.paraNDJSON(), committed);
  assert.deepEqual(clone(sessaoEstudio.rascunho.data.anotacoesEquacao), local);
  editor.desfazer();
  assert.equal(editor.paraNDJSON(), beforeRemote);
  editor.refazer();
  assert.equal(editor.paraNDJSON(), committed);
  sessaoEstudio.fechar();
});

test('campos remotos independentes são preservados ao aplicar e renovar a base do estúdio', () => {
  const source = 'x+y';
  open([{ id: 'eq', latex: source, document: noteDoc(source) }]);
  sessaoEstudio.abrir(1, 'eq');
  const local = clone(sessaoEstudio.rascunho.data.anotacoesEquacao);
  local.comentarios[0].titulo = 'Título local';
  sessaoEstudio.atualizarDados({ anotacoesEquacao: local });
  assert.equal(editor.updateBlockContent(1, 'eq', { ...clone(data('eq')), legenda: 'Legenda remota' }).ok, true);
  assert.equal(sessaoEstudio.aplicar().ok, true);
  assert.equal(data('eq').legenda, 'Legenda remota');
  assert.equal(data('eq').anotacoesEquacao.comentarios[0].titulo, 'Título local');
  assert.deepEqual(clone(sessaoEstudio.base.data), clone(data('eq')));
  sessaoEstudio.fechar();
});
