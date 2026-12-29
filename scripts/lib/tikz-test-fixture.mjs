import { execFile } from 'node:child_process';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const raiz = new URL('../..', import.meta.url).pathname;

/**
 * `mockups/` é gitignored e o motor próprio importa o bundle daqui. Gera-o a
 * partir do vendor versionado para o teste não depender de arquivo local.
 */
export async function ensureTikzCore() {
  const core = join(raiz, 'mockups/figuras-tikz/vendor/tikz-core.js');
  try {
    await access(core);
    return;
  } catch {}
  await execFileAsync(process.execPath, [join(raiz, 'scripts/build/build-tikz-core.mjs')], { cwd: raiz });
}

export const tikzSource = [
  '\\usetikzlibrary{positioning,arrows.meta}',
  '\\begin{tikzpicture}',
  '\\node (a) {A};',
  '\\node[right=1cm of a] (b) {B};',
  '\\draw[-{Stealth}] (a) -- (b);',
  '\\end{tikzpicture}',
].join('\n');

/** Sem `motor`, a figura exercita o padrão do aplicativo; testes TeX→SVG devem pedir 'tex'. */
export function tikzProjectText(source = tikzSource, motor = undefined) {
  return (
    [
      JSON.stringify({ f: 'nuwell/deck/1', v: 3, t: 'TikZ local', sw: 1600, sh: 900 }),
      JSON.stringify({
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'TikZ / TESTE LOCAL', rodape: '', semRotulos: true, cantosRetos: false },
        g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['diagram']], rolagem: true },
      }),
      JSON.stringify({
        i: 'diagram',
        T: 'figura',
        d: {
          tipo: 'imagem',
          imagem: '',
          alt: 'Diagrama TikZ de teste',
          legenda: '',
          tikz: source,
          ...(motor ? { tikzMotor: motor } : {}),
        },
      }),
    ].join('\n') + '\n'
  );
}

export async function writeTikzProject(
  projectRoot,
  name = 'tikz-runtime-test',
  source = tikzSource,
  motor = undefined,
) {
  const directory = join(projectRoot, 'projetos', name);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'deck.ndjson'), tikzProjectText(source, motor), 'utf8');
  return name;
}
