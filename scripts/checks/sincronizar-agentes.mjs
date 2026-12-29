#!/usr/bin/env node
/**
 * Sincroniza AGENTS.md, SKILL.md, nuwell.py e deck.schema.json em todos os
 * projetos existentes sob projetos/ (sem sobrescrever arquivos personalizados,
 * salvo com --forcar).
 */
import { readdir, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { atualizarArquivosDoAgente } from '../../vite/arquivos-agente.ts';

const forcar = process.argv.includes('--forcar');
const raizProjetos = resolve(process.cwd(), 'projetos');

async function existeArquivo(caminho) {
  try {
    return (await stat(caminho)).isFile();
  } catch {
    return false;
  }
}

async function main() {
  let entradas;
  try {
    entradas = await readdir(raizProjetos, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      console.log(JSON.stringify({ ok: true, projetos: [] }));
      return;
    }
    throw error;
  }
  const resultado = [];
  for (const entrada of entradas) {
    if (!entrada.isDirectory()) continue;
    const pasta = resolve(raizProjetos, entrada.name);
    if (!(await existeArquivo(resolve(pasta, 'deck.ndjson')))) continue;
    const atualizados = await atualizarArquivosDoAgente(pasta, entrada.name, { forcar });
    if (atualizados.length) {
      resultado.push({ projeto: entrada.name, atualizados });
    }
  }
  console.log(
    JSON.stringify({ ok: true, forcar, projetosAtualizados: resultado.length, detalhes: resultado }, null, 2),
  );
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, erro: error instanceof Error ? error.message : String(error) }));
  process.exit(1);
});
