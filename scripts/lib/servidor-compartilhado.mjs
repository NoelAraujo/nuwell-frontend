// Um Vite para a rodada inteira (`--test-global-setup`, ligado por scripts/testes.sh).
// Subir o servidor e abrir a primeira página custa ~6 s por arquivo; num servidor já
// quente a mesma página abre em ~1 s. Os testes entram nele por `editorDeTeste`.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarServidorDoEditor } from './editor-de-teste.mjs';

let servidor;
let raiz;

export async function globalSetup() {
  raiz = await mkdtemp(join(tmpdir(), 'nuwell-compartilhado-'));
  // O Vite define NODE_ENV=development neste processo e os testes herdam: um `build()`
  // dentro deles sairia em modo DEV. Devolve o ambiente como estava.
  const nodeEnv = process.env.NODE_ENV;
  servidor = await criarServidorDoEditor(raiz, 'node_modules/.vite-testes');
  if (nodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = nodeEnv;
  process.env.NUWELL_TEST_SERVIDOR = JSON.stringify({ base: servidor.base, raiz });
}

export async function globalTeardown() {
  await servidor?.fechar();
  if (raiz) await rm(raiz, { recursive: true, force: true });
}
