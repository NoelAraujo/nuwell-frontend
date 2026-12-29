// MEMÓRIA: não remover este import. Execute via npm test -- scripts/codigo-edicao.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { reconciliarLinhasDestacadasCodigo } from '../../src/lib/blocos/codigo/modelo.ts';

let server, editor, cacheDir;
before(async () => {
  cacheDir = await mkdtemp(join(tmpdir(), 'nuwell-vcache-codigo-edicao-'));
  server = await createServer({
    configFile: false,
    root: process.cwd(),
    logLevel: 'error',
    cacheDir,
    plugins: [svelte()],
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });
  ({ editor } = await server.ssrLoadModule('/src/lib/state/editor.svelte.ts'));
});
after(async () => {
  await server?.close();
  if (cacheDir) await rm(cacheDir, { recursive: true, force: true });
});
const clone = (value) => JSON.parse(JSON.stringify(value));
function abrir() {
  const texto =
    [
      { f: 'nuwell/deck/1', v: 3, t: 'Edição de código' },
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'CÓDIGO' },
        g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['codigo']] },
      },
      { i: 'codigo', T: 'codigo', d: { codigo: 'um\ndois\ntres', linguagem: 'text', linhasDestacadas: [1, 3] } },
    ]
      .map(JSON.stringify)
      .join('\n') + '\n';
  const resultado = editor.abrirNDJSON(texto);
  assert.equal(resultado.ok, true, resultado.erro);
  return clone(editor.slide.blocks[0].data);
}

test('codigo: edição local reduz fonte, anuncia destaques removidos e desfaz como um único gesto', () => {
  const antes = abrir();
  const arquivoAntes = editor.paraNDJSON();
  const resultado = editor.updateBlockContent(1, 'codigo', { ...antes, codigo: '\túnica linha  ' });
  assert.equal(resultado.ok, true, resultado.erro);
  assert.equal(editor.slide.blocks[0].data.codigo, '\túnica linha  ');
  assert.deepEqual(clone(editor.slide.blocks[0].data.linhasDestacadas), [1]);
  assert.match(editor.announcement, /3/);
  const arquivoDepois = editor.paraNDJSON();
  assert.equal(editor.desfazer(), true);
  assert.equal(editor.paraNDJSON(), arquivoAntes);
  assert.equal(editor.refazer(), true);
  assert.equal(editor.paraNDJSON(), arquivoDepois);
});

test('codigo: edição explícita inválida continua recusada e operação remota não corrige arquivo', () => {
  const antes = abrir();
  const arquivoAntes = editor.paraNDJSON();
  const resultado = editor.updateBlockContent(1, 'codigo', { ...antes, codigo: 'uma linha', linhasDestacadas: [2] });
  assert.equal(resultado.ok, false);
  assert.equal(editor.paraNDJSON(), arquivoAntes);
  const remoto = editor.aplicarOperacoes([{ op: 'set', s: 's0000001', i: 'codigo', d: { codigo: 'uma linha' } }]);
  assert.equal(remoto.ok, false);
  assert.equal(editor.paraNDJSON(), arquivoAntes);
});

test('codigo: reconciliação não normaliza fonte, não muda array explicitamente editado nem dados anteriores', () => {
  const antes = { codigo: 'a\nb\nc', linguagem: 'text', linhasDestacadas: [1, 3] };
  const snapshot = clone(antes);
  const novaFonte = '\t😀  \r\n';
  const novo = { ...antes, codigo: novaFonte };
  const resultado = reconciliarLinhasDestacadasCodigo(antes, novo);
  assert.equal(resultado.dados.codigo, novaFonte);
  assert.deepEqual(resultado.dados.linhasDestacadas, [1]);
  assert.deepEqual(resultado.removidas, [3]);
  assert.deepEqual(antes, snapshot);
  assert.deepEqual(novo.linhasDestacadas, [1, 3]);
  const explicito = { ...novo, linhasDestacadas: [3] };
  assert.equal(reconciliarLinhasDestacadasCodigo(antes, explicito).dados, explicito);
  const metadados = { ...antes, titulo: 'Título' };
  assert.equal(reconciliarLinhasDestacadasCodigo(antes, metadados).dados, metadados);
});
