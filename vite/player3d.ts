import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { DISCIPLINAS } from '../src/lib/cenas3d/tipos.ts';

const id = 'virtual:nuwell-player-3d';
const raiz = new URL('../', import.meta.url);
const PLAYER = 'src/lib/exportacao/player';
const comum = {
  absWorkingDir: fileURLToPath(raiz),
  bundle: true,
  platform: 'browser',
  target: 'es2022',
  minify: true,
  metafile: true,
  write: false,
} as const;

type Saida = Awaited<ReturnType<typeof build>>;

/** Leitores de malhas e texturas comprimidas: no HTML offline vão embutidos, só quando há Objeto 3D. */
async function lerDecoders(): Promise<Record<string, string>> {
  const caminhos = [
    'draco/draco_decoder.js',
    'draco/draco_decoder.wasm',
    'draco/draco_wasm_wrapper.js',
    'basis/basis_transcoder.js',
    'basis/basis_transcoder.wasm',
  ];
  const entradas = caminhos.map(async (caminho) => {
    const bytes = await readFile(new URL(`public/decoders/${caminho}`, raiz));
    const tipo = caminho.endsWith('.wasm') ? 'application/wasm' : 'text/javascript';
    return [caminho, `data:${tipo};base64,${bytes.toString('base64')}`] as const;
  });
  return Object.fromEntries(await Promise.all(entradas));
}

/** Arquivos que um módulo precisa para rodar: ele mesmo e tudo o que importa, sem repetir. */
function fechamento(saida: Saida, nome: string, vistos = new Set<string>()): Set<string> {
  if (vistos.has(nome)) return vistos;
  vistos.add(nome);
  const alvo = Object.entries(saida.metafile!.outputs).find(([caminho]) => basename(caminho) === nome);
  for (const { path } of alvo?.[1].imports ?? []) fechamento(saida, basename(path), vistos);
  return vistos;
}

/**
 * Pacote dos blocos 3D (Objeto 3D e Cena 3D) para o HTML exportado, em arquivos ES separados: o Three.js uma vez, o
 * leitor de modelos, o motor das cenas e uma peça por disciplina. O HTML só leva o que o deck usa; o player abre cada
 * arquivo por blob: quando o bloco aparece.
 */
export function player3d(): Plugin {
  return {
    name: 'nuwell:player-3d',
    resolveId: (fonte) => (fonte === id ? `\0${id}` : null),
    async load(fonte) {
      if (fonte !== `\0${id}`) return null;
      const iniciar = (arquivo: string) =>
        build({ ...comum, entryPoints: [`${PLAYER}/${arquivo}`], format: 'iife', outfile: 'inicio.js' });
      const [inicioObjeto, inicioCena, modulos] = await Promise.all([
        iniciar('objeto3dInicio.ts'),
        iniciar('cena3dInicio.ts'),
        build({
          ...comum,
          entryPoints: {
            objeto3d: `${PLAYER}/objeto3d.ts`,
            motor: `${PLAYER}/cena3d.ts`,
            ...Object.fromEntries(DISCIPLINAS.map((d) => [d, `src/lib/cenas3d/catalog/${d}.js`])),
          },
          format: 'esm',
          splitting: true,
          outdir: 'modulos',
          entryNames: '[name]',
          chunkNames: 'chunk-[hash]',
          define: {
            'import.meta.url': 'location.href',
            'import.meta.env.BASE_URL': '"/"',
            __NW_DECODERS__: JSON.stringify(await lerDecoders()),
          },
        }),
      ]);
      for (const caminho of [inicioObjeto, inicioCena, modulos].flatMap((s) => Object.keys(s.metafile!.inputs))) {
        if (!caminho.startsWith('<')) this.addWatchFile(fileURLToPath(new URL(caminho, raiz)));
      }
      const arquivos = Object.fromEntries(
        modulos.outputFiles!.filter((f) => f.path.endsWith('.js')).map((f) => [basename(f.path), f.text]),
      );
      const pacote = {
        inicioObjeto: inicioObjeto.outputFiles![0]!.text,
        inicioCena: inicioCena.outputFiles![0]!.text,
        // Os pins do motor trazem CSS próprio (marcas.css): esbuild o separa do JS e ele vai em <style>.
        css: modulos
          .outputFiles!.filter((f) => f.path.endsWith('.css'))
          .map((f) => f.text)
          .join('\n'),
        arquivos,
        // Cada entrada e tudo de que ela depende. `motor` e `objeto3d` dividem o Three.js.
        dependencias: Object.fromEntries(
          ['objeto3d', 'motor', ...DISCIPLINAS].map((nome) => [nome, [...fechamento(modulos, `${nome}.js`)]]),
        ),
      };
      return `export default ${JSON.stringify(pacote)};`;
    },
  };
}
