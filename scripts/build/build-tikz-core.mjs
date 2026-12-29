import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const vendor = path.join(root, 'vendor/tikz-editor');
const source = path.join(vendor, 'origem');
const output = path.join(root, 'mockups/figuras-tikz/vendor/tikz-core.js');
const template = await readFile(path.join(vendor, 'tikz-core.entry.ts.txt'), 'utf8');
await build({
  stdin: {
    contents: template.replaceAll('packages/', `${source}/packages/`),
    resolveDir: vendor,
    sourcefile: 'tikz-core-entry.ts',
  },
  outfile: output,
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2022'],
  minify: true,
  nodePaths: [path.join(root, 'node_modules')],
  alias: {
    '@tikz-editor/lezer-tex': path.join(source, 'packages/lezer-tex/src/index.ts'),
    '@tikz-editor/lezer-tikz': path.join(source, 'packages/lezer-tikz/src/index.ts'),
  },
  plugins: [
    {
      name: 'omit-tex-font-engine',
      setup(context) {
        const texIndex = path.join(source, 'packages/core/src/text/tex/index.ts');
        const stub = path.join(source, 'stubs/tex-index.ts');
        context.onResolve({ filter: /text\/tex\/index\.js$/ }, (args) =>
          path.resolve(args.resolveDir, args.path.replace(/\.js$/, '.ts')) === texIndex ? { path: stub } : null,
        );
      },
    },
  ],
});
console.log(`TikZ core gerado: ${output}`);
