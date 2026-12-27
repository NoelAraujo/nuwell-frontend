// Aba avulsa no Chrome e no Vite do grupo, para os fixtures e para quem precisa carregar ou recarregar
// a página sem tocar na página compartilhada. Cada aba tem contexto próprio (nada vaza entre casos).
import { cp } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

export async function naBancada(grupo, opcoes, corpo) {
  const page = await grupo.page.context().browser().newPage(opcoes);
  const erros = [];
  page.on('pageerror', (e) => erros.push(e.message));
  try {
    await corpo({ page, erros, origin: new URL(grupo.page.url()).origin });
  } finally {
    await page.close();
  }
}

/** Copia o projeto aberto por `abrir`, para a aba avulsa não disputar o arquivo com a principal. */
export async function copiarProjeto(grupo) {
  const origem = dirname(grupo.arquivo);
  const destino = origem + '-bancada';
  await cp(origem, destino, { recursive: true });
  return { projeto: basename(destino), arquivo: join(destino, 'deck.ndjson') };
}
