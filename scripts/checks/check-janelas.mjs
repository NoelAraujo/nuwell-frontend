import { readdir, readFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ehArquivoGerado } from '../build/arquivosGerados.mjs';

// A memória das janelas tem UM caminho para o navegador: `lib/windows/armazenamento.ts`
// (docs/JANELAS.md). Este scanner reprova quem mais tocar `localStorage`/`sessionStorage`
// direto — o identificador global ou o nome como texto. Assim a política de falha
// (modo restrito, cota cheia, JSON velho) fica num lugar só.
const ARQUIVO_DO_ADAPTADOR = 'src/lib/windows/armazenamento.ts';

/** Tira comentários para não acusar quem só CITA o armazenamento na documentação. */
function semComentarios(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

export function findStorageViolations(source) {
  const limpo = semComentarios(source);
  const pattern = /\b(?:localStorage|sessionStorage)\b/g;
  return [...limpo.matchAll(pattern)].map((match) => ({
    line: limpo.slice(0, match.index).split('\n').length,
    declaration: match[0],
  }));
}

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(
    entries.map((entry) => {
      const path = resolve(directory, entry.name);
      return entry.isDirectory()
        ? sourceFiles(path)
        : /\.(css|svelte|html|[cm]?[jt]sx?)$/.test(entry.name)
          ? [path]
          : [];
    }),
  );
  return files.flat();
}

async function check() {
  const root = resolve(process.argv[2] ?? 'src');
  const adaptador = resolve(ARQUIVO_DO_ADAPTADOR);
  let failures = 0;
  for (const file of await sourceFiles(root)) {
    if (file === adaptador || ehArquivoGerado(file)) continue;
    for (const finding of findStorageViolations(await readFile(file, 'utf8'))) {
      console.error(`${relative(process.cwd(), file)}:${finding.line}: ${finding.declaration}`);
      failures++;
    }
  }
  if (failures) {
    console.error(
      'Use `lib/windows/armazenamento.ts` (janela(id) e a memória) em vez de falar com o navegador direto. Ver docs/JANELAS.md.',
    );
    process.exitCode = 1;
  } else console.log('Janelas: só o adaptador de armazenamento fala com o navegador.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await check();
