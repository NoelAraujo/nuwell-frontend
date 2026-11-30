#!/usr/bin/env node
// Gera a CÓPIA CANDIDATA para um Git novo (item 4.3) a partir de `git ls-files` —
// nunca da cópia do diretório —, aplicando a lista de exclusão e varrendo segredos.
// Uso: node scripts/gerar-snapshot.mjs --repo <dir> --excluir <lista.txt> --saida <dir>
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

const arg = (nome) => process.argv[process.argv.indexOf(`--${nome}`) + 1];
const repo = resolve(arg('repo'));
const saida = resolve(arg('saida'));
const listaTexto = await readFile(resolve(arg('excluir')), 'utf8');
const excluir = listaTexto
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#'));

const sempre = (c) =>
  (/(^|\/)\.env($|\.)/.test(c) && !c.endsWith('.env.example')) ||
  /(^|\/)(node_modules|dist|coverage|asset_cache|model_cache|\.venv-assets|\.nuwell)\//.test(c) ||
  /(^|\/)(dump\.rdb|server\.log|server\.pid|\.servidor\..*)$/.test(c);

const todos = execFileSync('git', ['-C', repo, 'ls-files', '-z'], { maxBuffer: 1 << 28 })
  .toString()
  .split('\0')
  .filter(Boolean);
const incluidos = todos.filter(
  (c) => !sempre(c) && !excluir.some((e) => (e.endsWith('/') ? c.startsWith(e) : c === e)),
);
await rm(saida, { recursive: true, force: true });
for (const c of incluidos) {
  await mkdir(dirname(join(saida, c)), { recursive: true });
  await cp(join(repo, c), join(saida, c));
}

const padroes = [
  /AKIA[0-9A-Z]{16}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY/,
  /gh[pousr]_[A-Za-z0-9]{30,}/,
  /xox[bp]-[A-Za-z0-9-]{10,}/,
  /\bsk-[A-Za-z0-9]{20,}/,
  /\/home\/nuwell\b/,
];
// Padrões privados extras (e-mail, nome) vêm do ambiente, nunca do código: SNAPSHOT_PADROES='a|b'.
if (process.env.SNAPSHOT_PADROES) padroes.push(new RegExp(process.env.SNAPSHOT_PADROES));
const achados = [];
for (const c of incluidos) {
  let t;
  try {
    t = await readFile(join(saida, c), 'utf8');
  } catch {
    continue;
  }
  if (t.includes('\0')) continue;
  for (const p of padroes) if (p.test(t)) achados.push(`${c}  ~ ${p}`);
}
console.log(
  JSON.stringify(
    {
      repo,
      saida,
      rastreados: todos.length,
      incluidos: incluidos.length,
      excluidos: todos.length - incluidos.length,
      achados,
    },
    null,
    2,
  ),
);
process.exit(achados.length ? 2 : 0);
