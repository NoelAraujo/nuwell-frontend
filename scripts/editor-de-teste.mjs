// O editor no ar para um teste de navegador: uma pasta de projeto só dele e a URL.
// Com o servidor compartilhado da rodada, só cria a pasta; sem ele, sobe um Vite próprio.
// Teste que precisa de plugin ou de configuração própria continua com o seu `createServer`.
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';

/** A raiz dos projetos é lida do ambiente quando o servidor sobe, e vale até ele fechar. */
export async function criarServidorDoEditor(raiz, cacheDir) {
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = raiz;
  try {
    const vite = await createServer({
      logLevel: 'error',
      cacheDir,
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await vite.listen();
    return { base: `http://127.0.0.1:${vite.httpServer.address().port}`, fechar: () => vite.close() };
  } finally {
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
  }
}

export async function editorDeTeste(prefixo) {
  const comum = process.env.NUWELL_TEST_SERVIDOR && JSON.parse(process.env.NUWELL_TEST_SERVIDOR);
  const raiz = comum ? comum.raiz : await mkdtemp(join(tmpdir(), prefixo));
  // Nome único: na rodada compartilhada todos os projetos moram na mesma raiz.
  const projeto = `demo-${process.pid}-${Math.random().toString(36).slice(2, 7)}`;
  const pasta = join(raiz, 'projetos', projeto);
  await mkdir(pasta, { recursive: true });
  const proprio = comum ? null : await criarServidorDoEditor(raiz, join(raiz, '.vite'));
  const base = comum ? comum.base : proprio.base;
  return {
    pasta,
    projeto,
    base,
    url: `${base}/?projeto=${projeto}`,
    async fechar() {
      await proprio?.fechar();
      await rm(comum ? pasta : raiz, { recursive: true, force: true });
    },
  };
}
