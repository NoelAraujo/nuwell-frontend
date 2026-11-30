#!/usr/bin/env node
// Prova que um refactor foi só MOVIMENTO de código: toda linha removida reaparece adicionada em
// outro lugar (e vice-versa), ignorando espaços, linhas em branco, comentários e as linhas de
// import/export que mudam ao dividir módulos. Sobra o que NÃO foi mero movimento.
//
//   node scripts/verificar-movimento.mjs [--repo .] [--base HEAD] [--path src] [--max 40]
//
// Sai com código 1 se sobrar linha de lógica sem par (uma mudança de comportamento em potencial).
import { execFileSync } from 'node:child_process';

const arg = (nome, padrao) => {
  const i = process.argv.indexOf(`--${nome}`);
  return i > -1 ? process.argv[i + 1] : padrao;
};
const repo = arg('repo', '.');
const base = arg('base', 'HEAD');
const caminho = arg('path', 'src');
const maximo = Number(arg('max', '40'));

// CSS movido para um .css importado remove o escopo do `<style>` do Svelte (vira global) e muda a
// especificidade. As linhas "reaparecem" e parecem movimento, então detectamos arquivos .css novos à parte.
const novosCss = execFileSync(
  'git',
  ['-C', repo, 'diff', '--no-color', '--name-only', '--diff-filter=A', base, '--', caminho],
  {
    encoding: 'utf8',
  },
)
  .split('\n')
  .filter((nome) => nome.endsWith('.css'));

const diff = execFileSync('git', ['-C', repo, 'diff', '--no-color', '-U0', '--no-ext-diff', base, '--', caminho], {
  encoding: 'utf8',
  maxBuffer: 256 * 1024 * 1024,
});

// Linhas que mudam legitimamente ao dividir módulos ou reformatar: não contam como lógica.
const ruido = [
  /^$/,
  /^\/\//,
  /^\*/,
  /^\/\*/,
  /^import\b/,
  /^export\s*\{/,
  /^export\s+\*\s+from/,
  /^\}\s*from\b/,
  /^[\])}{,;]+$/,
  /^'[^']*',?$/,
  /^[A-Za-z_$][\w$]*,?$/, // item solto de lista de import/export
  /^type\s+[A-Za-z_$][\w$]*,?$/,
];
const normaliza = (linha) =>
  linha
    .replace(/^\s*export\s+(default\s+)?/, '')
    .replace(/\s+/g, ' ')
    .replace(/,\s*([)\]}])/g, '$1')
    .trim();

const removidas = new Map();
const adicionadas = new Map();
let arquivo = '';
const soma = (mapa, linha, onde) => {
  const lista = mapa.get(linha) ?? [];
  lista.push(onde);
  mapa.set(linha, lista);
};
for (const bruta of diff.split('\n')) {
  if (bruta.startsWith('+++ b/')) arquivo = bruta.slice(6);
  else if (bruta.startsWith('--- a/')) arquivo = bruta.slice(6);
  else if (bruta.startsWith('-') && !bruta.startsWith('---')) {
    const crua = bruta.slice(1).trim();
    const n = normaliza(bruta.slice(1));
    if (!ruido.some((r) => r.test(crua) || r.test(n))) soma(removidas, n, arquivo);
  } else if (bruta.startsWith('+') && !bruta.startsWith('+++')) {
    const crua = bruta.slice(1).trim();
    const n = normaliza(bruta.slice(1));
    if (!ruido.some((r) => r.test(crua) || r.test(n))) soma(adicionadas, n, arquivo);
  }
}

const semPar = (a, b) => {
  const sobras = [];
  for (const [linha, onde] of a) {
    const outras = b.get(linha)?.length ?? 0;
    for (let i = outras; i < onde.length; i += 1) sobras.push({ linha, arquivo: onde[i] });
  }
  return sobras;
};
const soRemovidas = semPar(removidas, adicionadas);
const soAdicionadas = semPar(adicionadas, removidas);

const total = (m) => [...m.values()].reduce((s, l) => s + l.length, 0);
console.log(`linhas de lógica removidas: ${total(removidas)} · adicionadas: ${total(adicionadas)}`);
console.log(`sem par → só removidas: ${soRemovidas.length} · só adicionadas: ${soAdicionadas.length}`);
const mostra = (titulo, lista) => {
  if (!lista.length) return;
  console.log(`\n${titulo}`);
  for (const { linha, arquivo: onde } of lista.slice(0, maximo)) console.log(`  ${onde}: ${linha.slice(0, 140)}`);
  if (lista.length > maximo) console.log(`  … e mais ${lista.length - maximo}`);
};
mostra('REMOVIDAS sem aparecer em outro lugar (lógica perdida ou alterada):', soRemovidas);
mostra('ADICIONADAS sem origem (lógica nova ou alterada):', soAdicionadas);
if (novosCss.length) {
  console.log(
    `\nAVISO: ${novosCss.length} arquivo(s) .css novo(s): extrair CSS de um componente Svelte o torna GLOBAL (perde o escopo).`,
  );
  for (const nome of novosCss) console.log(`  ${nome}`);
  process.exit(1);
}
if (soRemovidas.length || soAdicionadas.length) {
  console.log('\nVeredito: HÁ linhas de lógica sem par. Revise cada uma: pode ser mudança de comportamento.');
  process.exit(1);
}
console.log('\nVeredito: só movimento de código (nenhuma linha de lógica sem par).');
