// MEMÓRIA: não remover este import. Execute via npm test -- scripts/estudio-aba.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Estado do estúdio via SSR real de Vite/Svelte, sem DOM/browser.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

let server, editor, estadoEstudio;

before(async () => {
  server = await createServer({
    configFile: false,
    root: process.cwd(),
    logLevel: 'error',
    cacheDir: '/tmp/nuwell-vcache-estudio-aba',
    plugins: [svelte()],
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });
  ({ editor } = await server.ssrLoadModule('/src/lib/state/editor.svelte.ts'));
  ({ estadoEstudio } = await server.ssrLoadModule('/src/lib/state/editorStudio.svelte.ts'));
});

after(async () => {
  estadoEstudio?.fechar();
  await server?.close();
});

/** Deck mínimo com de dois blocos 3D e um de texto, para comparar a memória por bloco. */
function abrirDeck() {
  const linhas = [
    { f: 'nuwell/deck/1', v: 3, t: 'Memória de aba' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'Teste', rodape: '', cantosRetos: false },
      g: { base: 'coluna', colunas: [1], linhas: [1, 1, 1], areas: [['a'], ['b'], ['c']] },
    },
    { i: 'a', T: 'objeto3d', d: {} },
    { i: 'b', T: 'objeto3d', d: {} },
    { i: 'c', T: 'texto', d: { texto: 'Oi' } },
  ];
  const resultado = editor.abrirNDJSON(linhas.map((linha) => JSON.stringify(linha)).join('\n') + '\n');
  assert.equal(resultado.ok, true, resultado.ok ? '' : resultado.erro);
  return editor.slides[0].id;
}

test('estúdio reabre no bloco certo na última aba usada', () => {
  const slideId = abrirDeck();

  // Primeira abertura de um bloco 3D: a tarefa principal (Modelo).
  assert.equal(estadoEstudio.abrir(slideId, 'a'), true);
  assert.equal(estadoEstudio.ferramentaAtiva, 'object3dModel');

  // A pessoa vai para Animação e fecha.
  estadoEstudio.ferramentaAtiva = 'object3dAnimation';
  estadoEstudio.fechar();

  // Reabrir o mesmo bloco volta para Animação, não para Modelo.
  assert.equal(estadoEstudio.abrir(slideId, 'a'), true);
  assert.equal(estadoEstudio.ferramentaAtiva, 'object3dAnimation', 'voltou para a primeira aba em vez da última');

  // Outro bloco do mesmo tipo não herda a aba do primeiro.
  assert.equal(estadoEstudio.abrir(slideId, 'b'), true);
  assert.equal(estadoEstudio.ferramentaAtiva, 'object3dModel');
  estadoEstudio.fechar();

  // Bloco de outro tipo também começa na própria tarefa principal.
  assert.equal(estadoEstudio.abrir(slideId, 'c'), true);
  assert.equal(estadoEstudio.ferramentaAtiva, 'edit');

  // E o primeiro bloco continua lembrando a aba dele.
  assert.equal(estadoEstudio.abrir(slideId, 'a'), true);
  assert.equal(estadoEstudio.ferramentaAtiva, 'object3dAnimation');
});
