import { readdir, readFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Skeleton tem um só caminho: data-skeleton + src/styles/skeleton.css + src/lib/actions/skeleton.ts.
// Este scanner reprova as implementações paralelas mais comuns.
export function findSkeletonViolations(source) {
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '));
  const patterns = [
    /@keyframes\s+[\w-]*(?:skeleton|shimmer)[\w-]*/gi,
    /\.skeleton(?![\w-]*\s*\()(?:\.(?!dispose\b)|(?=[\s,:{>+~[)]|$))/g,
    /class(?:Name)?\s*=\s*["'{][^"'}]*\bskeleton\b/g,
    /class:skeleton\b/g,
  ];
  return patterns.flatMap((pattern) =>
    [...clean.matchAll(pattern)].map((match) => ({
      line: clean.slice(0, match.index).split('\n').length,
      declaration: match[0].trim(),
    })),
  );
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
  const central = new Set([resolve('src/styles/skeleton.css'), resolve('src/lib/actions/skeleton.ts')]);
  let failures = 0;
  for (const file of await sourceFiles(root)) {
    if (central.has(file)) continue;
    for (const finding of findSkeletonViolations(await readFile(file, 'utf8'))) {
      console.error(`${relative(process.cwd(), file)}:${finding.line}: ${finding.declaration}`);
      failures++;
    }
  }
  if (failures) {
    console.error('Skeleton só por data-skeleton (setSkeleton / use:skeleton / withSkeleton). Ver docs/SKELETON.md.');
    process.exitCode = 1;
  } else console.log('Skeleton: nenhuma implementação fora do padrão.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await check();
