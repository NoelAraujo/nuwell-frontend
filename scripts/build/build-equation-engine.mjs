import { build } from 'esbuild';
import { copyFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const base = path.join(root, 'vendor/equation-engine');
const output = path.join(root, 'src/lib/block-studio/equacao/graficos');
const sourceRoot = path.join(base, 'origem');
const runtime = path.join(sourceRoot, 'src/lib/math/math-engine/runtime');
const mathInstance = path.join(sourceRoot, 'src/lib/math/mathInstance');
const entry = await readFile(path.join(base, 'entry.js'), 'utf8');
const result = await build({
  stdin: {
    contents: entry.replaceAll('./origem/', `${sourceRoot}/`),
    resolveDir: base,
    sourcefile: 'equation-engine-entry.js',
  },
  outfile: path.join(output, 'engine.bundle.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2022'],
  minify: true,
  metafile: true,
  legalComments: 'external',
  loader: { '.css': 'empty' },
  nodePaths: [path.join(root, 'node_modules')],
  plugins: [
    {
      name: 'local-math-runtime',
      setup(context) {
        context.onResolve({ filter: /(?:runtime|mathInstance)(?:\.ts|\.js)?$/ }, (args) => {
          const name = path.resolve(args.resolveDir, args.path).replace(/\.(?:ts|js)$/, '');
          if ([runtime, path.join(base, 'origem/src/lib/math/math-engine/runtime')].includes(name))
            return { path: path.join(base, 'engineRuntime.js') };
          if ([mathInstance, path.join(base, 'origem/src/lib/math/mathInstance')].includes(name))
            return { path: path.join(base, 'engineMath.js') };
          return null;
        });
      },
    },
  ],
});

await copyFile(path.join(root, 'node_modules/plotly.js-dist-min/plotly.min.js'), path.join(output, 'plotly.min.js'));
// Copia também as licenças/avisos das dependências que entram no engine.bundle.js.
for (const [pkg, source, destino] of [
  ['plotly.js-dist-min', 'LICENSE', 'PLOTLY.JS-DIST-MIN-LICENSE.txt'],
  ['mathjs', 'LICENSE', 'MATHJS-LICENSE.txt'],
  ['mathjs', 'NOTICE', 'MATHJS-NOTICE.txt'],
  ['nerdamer', 'license.txt', 'NERDAMER-LICENSE.txt'],
  ['mathjax-full', 'LICENSE', 'MATHJAX-FULL-LICENSE.txt'],
  ['katex', 'LICENSE', 'KATEX-LICENSE.txt'],
  ['mhchemparser', 'LICENSE.txt', 'MHCHEMPARSER-LICENSE.txt'],
]) {
  await copyFile(path.join(root, 'node_modules', pkg, source), path.join(output, destino));
}
console.log(`Motor local compilado com ${Object.keys(result.metafile.inputs).length} módulos.`);
