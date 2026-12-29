// MEMÓRIA: não remover este import. Use npm test -- scripts/comparacao-estudio-estado.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { criarDadosComparacao } from '../../src/lib/blocos/comparacao/modelo.ts';
import { paraNDJSON } from '../../src/lib/deck/ndjson.ts';

async function montar() {
  const server = await createServer({
    configFile: false,
    root: process.cwd(),
    plugins: [svelte()],
    resolve: { alias: { $lib: `${process.cwd()}/src/lib` } },
    server: { host: '127.0.0.1', port: 0, hmr: false },
    logLevel: 'error',
  });
  const [ui, sessao, estado, editor, autossave] = await Promise.all([
    server.ssrLoadModule('/src/lib/block-studio/comparacao/ui.svelte.ts'),
    server.ssrLoadModule('/src/lib/block-studio/sessao.svelte.ts'),
    server.ssrLoadModule('/src/lib/state/editorStudio.svelte.ts'),
    server.ssrLoadModule('/src/lib/state/editor.svelte.ts'),
    server.ssrLoadModule('/src/lib/projetos/autossave.svelte.ts'),
  ]);
  return {
    server,
    ui: ui.uiComparacao,
    sessao: sessao.sessaoEstudio,
    estado: estado.estadoEstudio,
    editor: editor.editor,
    autossave: autossave.autossave,
  };
}

function textoDeck() {
  const data = criarDadosComparacao();
  return paraNDJSON({
    titulo: 'Demo',
    slides: [
      {
        id: 1,
        layout: 'coluna',
        category: 'TESTE',
        number: '01',
        footer: '',
        square: false,
        blocks: [{ id: 'cmp', type: 'comparacao', data }],
        grid: { colunas: [1], linhas: [1], areas: [['cmp']] },
      },
    ],
  });
}

async function prepararSessao(t) {
  const { server, ui, sessao, estado, editor, autossave } = t.context;
  assert.equal(editor.abrirNDJSON(textoDeck()).ok, true);
  editor.title = 'Demo';
  autossave.nome = 'demo';
  estado.abrir(1, 'cmp');
  ui.iniciar('demo', { slideId: 1, blockId: 'cmp' });
  return { server, ui, sessao, estado, editor, autossave };
}

test('comparação: restaurar descarta preview, mantém sessão e repõe os dados base', async (t) => {
  t.context = await montar();
  t.after(() => t.context.server.close());
  const { ui, sessao } = await prepararSessao(t);
  const anteriorBitmap = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
  try {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4xkAAAAASUVORK5CYII=',
      'base64',
    );
    assert.equal(await ui.selecionarArquivo('inicial', new File([png], 'foto.png', { type: 'image/png' })), true);
    const url = ui.previas.inicial;
    const imagem = ui.pendentes.inicial;
    assert.ok(url?.startsWith('blob:'));
    assert.equal(
      await ui.selecionarArquivo('inicial', new File(['not an image'], 'bad.png', { type: 'image/png' })),
      false,
    );
    assert.equal(ui.previas.inicial, url, 'a falha ao preparar a troca mantém a prévia válida anterior');
    assert.equal(ui.pendentes.inicial, imagem, 'a falha não descarta os bytes preparados anteriormente');
    ui.alterarCamada({ nome: 'Rascunho' });
    ui.posicao = 24;
    ui.restaurar();
    assert.equal(sessao.rascunho.data.inicial.nome, 'Exterior');
    assert.equal(ui.previas.inicial, undefined);
    assert.deepEqual(ui.pendentes, {});
    assert.equal(ui.posicao, undefined);
    assert.equal(sessao.endereco.blockId, 'cmp');
  } finally {
    globalThis.createImageBitmap = anteriorBitmap;
    ui.limpar();
  }
});

test('comparação: preparação antiga não reaparece depois de cancelar a sessão', async (t) => {
  t.context = await montar();
  t.after(() => t.context.server.close());
  const { ui } = await prepararSessao(t);
  const anteriorBitmap = globalThis.createImageBitmap;
  let concluir;
  globalThis.createImageBitmap = () =>
    new Promise((resolve) => {
      concluir = resolve;
    });
  try {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4xkAAAAASUVORK5CYII=',
      'base64',
    );
    const selecionando = ui.selecionarArquivo('revelada', new File([png], 'foto.png', { type: 'image/png' }));
    while (!concluir) await new Promise((resolve) => setTimeout(resolve, 0));
    ui.limpar();
    concluir({ width: 1, height: 1, close() {} });
    assert.equal(await selecionando, false);
    assert.deepEqual(ui.pendentes, {});
    assert.deepEqual(ui.previas, {});
  } finally {
    globalThis.createImageBitmap = anteriorBitmap;
    ui.limpar();
  }
});

test('comparação: conflito preserva o rascunho e não substitui a referência', async (t) => {
  t.context = await montar();
  t.after(() => t.context.server.close());
  const { ui, sessao, editor } = await prepararSessao(t);
  ui.alterarCamada({ nome: 'Meu nome no rascunho' });
  const antes = sessao.rascunho.data.inicial.imagem;
  editor.slide.blocks[0].data.inicial.nome = 'Mudou no palco';
  const resultado = await ui.aplicar();
  assert.equal(resultado.ok, false);
  assert.match(resultado.erro, /alterado durante esta edição/);
  assert.equal(sessao.rascunho.data.inicial.nome, 'Meu nome no rascunho');
  assert.equal(sessao.rascunho.data.inicial.imagem, antes);
  assert.equal(editor.slide.blocks[0].data.inicial.nome, 'Mudou no palco');
  ui.limpar();
});
