// MEMÓRIA: não remover este import. Execute via npm test -- scripts/estudio-aba.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Estado do estúdio via SSR real de Vite/Svelte, sem DOM/browser.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

let server, editor, estadoEstudio, catalogoDoTipo;

// O armazenamento é lido na carga do módulo: precisa existir antes dela.
const guardado = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (chave) => guardado.get(chave) ?? null,
    setItem: (chave, valor) => guardado.set(chave, String(valor)),
    removeItem: (chave) => guardado.delete(chave),
  },
});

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
  ({ catalogoDoTipo } = await server.ssrLoadModule('/src/lib/block-studio/catalogo.ts'));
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

test('fundo dinâmico: a seção escolhida vale para o outro fundo e fica guardada para depois de recarregar', () => {
  const linhas = [
    { f: 'nuwell/deck/1', v: 3, t: 'Dois fundos' },
    { i: 's0000001', T: 'slide', d: {}, g: { base: 'coluna', colunas: [1], linhas: [1, 1], areas: [['d1'], ['d2']] } },
    { i: 'd1', T: 'dinamico', d: { estilo: 'vetores' } },
    { i: 'd2', T: 'dinamico', d: { estilo: 'vetores' } },
  ];
  assert.equal(editor.abrirNDJSON(linhas.map((l) => JSON.stringify(l)).join('\n') + '\n').ok, true);
  const slideId = editor.slides[0].id;
  estadoEstudio.abrir(slideId, 'd1');
  const primeira = estadoEstudio.ferramentaAtiva;
  const texto = catalogoDoTipo('dinamico')
    .tools.map((t) => t.id)
    .find((id) => id !== primeira);
  estadoEstudio.escolherFerramenta(texto);
  // Guardado já na escolha, sem precisar fechar o estúdio.
  assert.ok([...guardado.values()].some((valor) => valor.includes(texto)));
  estadoEstudio.fechar();
  estadoEstudio.abrir(slideId, 'd2');
  assert.equal(estadoEstudio.ferramentaAtiva, texto);
  estadoEstudio.fechar();
});
