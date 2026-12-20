import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

// Um único script clássico mantém o editor disponível via file://.
await build({
  absWorkingDir: fileURLToPath(new URL('.', import.meta.url)),
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  globalName: 'Formas3D',
  outfile: 'dist/editor.js',
});
