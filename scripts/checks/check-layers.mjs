import { readdir, readFile } from 'node:fs/promises';
import { resolve, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ehArquivoGerado } from '../build/arquivosGerados.mjs';

// Checks literal levels; dynamic slide frames and the window controller use
// validated local levels or the central tokens and are intentionally allowed.
export function findLayerViolations(source) {
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '));
  const patterns = [
    /\bz-index\s*:\s*["']?\s*[+-]?\d+(?:\.\d+)?\b/g,
    /\bzIndex\s*[:=]\s*["']?\s*[+-]?\d+(?:\.\d+)?\b/g,
    /--layer-[\w-]+\s*:\s*[+-]?\d+(?:\.\d+)?\b/g,
    /\.setProperty\(\s*['"]z-index['"]\s*,\s*['"]?\s*[+-]?\d+\b/g,
  ];
  return patterns.flatMap((pattern) =>
    [...clean.matchAll(pattern)].map((match) => ({
      line: clean.slice(0, match.index).split('\n').length,
      declaration: match[0],
    })),
  );
}

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(
    entries.map((entry) => {
      const path = resolve(directory, entry.name);
      return entry.isDirectory() ? sourceFiles(path) : /\.(css|svelte|[cm]?[jt]sx?)$/.test(entry.name) ? [path] : [];
    }),
  );
  return files.flat();
}

async function check() {
  const root = resolve(process.argv[2] ?? 'src');
  const central = resolve('src/styles/layers.css');
  let failures = 0;
  for (const file of await sourceFiles(root)) {
    if (file === central || ehArquivoGerado(file)) continue;
    for (const finding of findLayerViolations(await readFile(file, 'utf8'))) {
      console.error(`${relative(process.cwd(), file)}:${finding.line}: ${finding.declaration}`);
      failures++;
    }
  }
  if (failures) {
    console.error('Use um token de src/styles/layers.css para camadas globais.');
    process.exitCode = 1;
  } else console.log('Camadas: nenhum nível global numérico fora da escala central.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await check();
