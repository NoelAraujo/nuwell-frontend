// Opções de build compartilhadas pelo editor, pela CLI e pelas verificações.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));

/** No navegador o Three.js vem de vendor/offline.js: a cena e o renderizador precisam ser da mesma cópia. */
const threeOffline = {
  name: 'three-offline',
  setup(b) {
    b.onResolve({ filter: /^three(\/|$)/ }, ({ path }) => ({ path, namespace: 'three-offline' }));
    b.onLoad({ filter: /.*/, namespace: 'three-offline' }, ({ path }) => ({
      contents: `module.exports = ${path === 'three' ? 'window.lib3.THREE' : 'window.lib3'};`,
    }));
  },
};

/** Editor em um único script clássico, para abrir via file://. */
const empacotarEditor = ({ plugins = [], ...opcoes } = {}) =>
  build({
    absWorkingDir: here,
    entryPoints: ['src/main.js'],
    bundle: true,
    format: 'iife',
    globalName: 'Formas3D',
    plugins: [...plugins, threeOffline],
    ...opcoes,
  });

/** Catálogo, validação e traçador para Node, com o Three.js do node_modules. */
async function carregarCatalogo({ plugins = [] } = {}) {
  const { outputFiles } = await build({
    absWorkingDir: here,
    entryPoints: ['../../src/lib/cenas3d/catalog/cli.js'],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    logLevel: 'silent',
    plugins,
  });
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));
}

export { carregarCatalogo, empacotarEditor };
