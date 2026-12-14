import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const id = 'virtual:nuwell-player-3d';
const raiz = new URL('../', import.meta.url);

export function player3d(): Plugin {
  return {
    name: 'nuwell:player-3d',
    resolveId: (fonte) => fonte === id ? `\0${id}` : null,
    async load(fonte) {
      if (fonte !== `\0${id}`) return null;
      const caminhos = [
        'draco/draco_decoder.js', 'draco/draco_decoder.wasm', 'draco/draco_wasm_wrapper.js',
        'basis/basis_transcoder.js', 'basis/basis_transcoder.wasm',
      ];
      const decoders = Object.fromEntries(await Promise.all(caminhos.map(async (caminho) => {
        const bytes = await readFile(new URL(`public/decoders/${caminho}`, raiz));
        const tipo = caminho.endsWith('.wasm') ? 'application/wasm' : 'text/javascript';
        return [caminho, `data:${tipo};base64,${bytes.toString('base64')}`];
      })));
      const resultado = await build({
        absWorkingDir: fileURLToPath(raiz),
        entryPoints: ['src/lib/exportacao/player/objeto3d.ts'],
        bundle: true,
        format: 'iife',
        platform: 'browser',
        target: 'es2022',
        minify: true,
        metafile: true,
        write: false,
        define: { 'import.meta.url': 'location.href', 'import.meta.env.BASE_URL': '"/"', __NW_DECODERS__: JSON.stringify(decoders) },
      });
      for (const caminho of Object.keys(resultado.metafile!.inputs)) {
        if (!caminho.startsWith("<")) this.addWatchFile(fileURLToPath(new URL(caminho, raiz)));
      }
      return `export default ${JSON.stringify(resultado.outputFiles[0]!.text)};`;
    },
  };
}
