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
  servidor = await criarServidorDoEditor(raiz, 'node_modules/.vite-testes');
  process.env.NUWELL_TEST_SERVIDOR = JSON.stringify({ base: servidor.base, raiz });
}

export async function globalTeardown() {
  await servidor?.fechar();
  if (raiz) await rm(raiz, { recursive: true, force: true });
}
