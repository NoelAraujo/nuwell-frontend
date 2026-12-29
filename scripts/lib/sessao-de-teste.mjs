// Sessão compartilhada pelos casos de um grupo (um processo): UM Vite e UM Chrome para todos.
// Cada caso continua isolado: pasta de projetos esvaziada e contextos de navegador novos (mesmo
// armazenamento vazio de um navegador recém-aberto). `close()` fecha só o que o caso abriu; o
// servidor e o navegador fecham uma vez, no fim do processo.
import '../exigir-limite-memoria.mjs';
import { after } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

let raiz;
let cache;
const servidores = new Map(); // config do servidor -> Vite (um só, salvo VITE_* ou `fs` diferentes)
const rotas = new Map(); // caminho de página de fixture -> handler do caso atual
let navegador; // { chave, instancia }

/** Raiz de projetos do servidor compartilhado, sem nada do caso anterior. */
export async function raizDaSessao() {
  raiz ??= await mkdtemp(join(tmpdir(), 'nuwell-sessao-'));
  await rm(join(raiz, 'projetos'), { recursive: true, force: true });
  return raiz;
}

const despachante = {
  name: 'fixtures-dos-casos',
  configureServer(vite) {
    vite.middlewares.use((req, res, next) => {
      const handler = rotas.get(req.url.split('?')[0]);
      return handler ? handler(req, res, next) : next();
    });
  },
};

/**
 * No lugar de `createServer` nos casos: devolve o Vite compartilhado com `listen`/`close` inertes.
 * Só aceita plugins que registram páginas de fixture (`configureServer` + `middlewares.use`); quem
 * precisa transformar módulos tem de manter o próprio servidor. De `server`, só `fs` é respeitado.
 */
export async function subirEditor({ plugins = [], server: { fs } = {} } = {}) {
  raiz ??= await raizDaSessao();
  cache ??= await mkdtemp(join(tmpdir(), 'nuwell-sessao-vite-'));
  // O Vite lê as VITE_* ao subir: caso que as muda ganha o próprio servidor.
  const ambiente = Object.entries(process.env).filter(([nome]) => nome.startsWith('VITE_'));
  const chave = JSON.stringify([fs ?? null, ambiente.sort()]);
  let vite = servidores.get(chave);
  if (!vite) {
    const anterior = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = raiz;
    vite = await createServer({
      logLevel: 'error',
      cacheDir: join(cache, String(servidores.size)),
      plugins: [despachante],
      server: { hmr: false, port: 0, host: '127.0.0.1', ...(fs && { fs }) },
    });
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await vite.listen();
    servidores.set(chave, vite);
  }
  for (const plugin of plugins) {
    const extras = Object.keys(plugin).filter((nome) => nome !== 'name' && nome !== 'configureServer');
    if (extras.length) throw new Error(`plugin ${plugin.name}: ${extras} não funciona no servidor compartilhado`);
    plugin.configureServer(
      Object.create(vite, {
        middlewares: { value: { use: (caminho, handler) => rotas.set(caminho, handler) } },
      }),
    );
  }
  const inerte = async () => {};
  return new Proxy(vite, {
    get: (alvo, nome) => (nome === 'listen' || nome === 'close' ? inerte : Reflect.get(alvo, nome)),
  });
}

/**
 * No lugar de `chromium.launch` nos casos. Há um Chrome só; pedir opções diferentes fecha o
 * anterior. O objeto devolvido abre contextos próprios do caso e `close()` fecha esses contextos.
 */
export async function abrirNavegador(opcoes = {}) {
  const chave = JSON.stringify(opcoes);
  if (navegador?.chave !== chave || !navegador.instancia.isConnected()) {
    await navegador?.instancia.close();
    navegador = { chave, instancia: await chromium.launch(opcoes) };
  }
  const { instancia } = navegador;
  const contextos = [];
  const newContext = async (config) => {
    const contexto = await instancia.newContext(config);
    contextos.push(contexto);
    return contexto;
  };
  return {
    newContext,
    newPage: async (config) => (await newContext(config)).newPage(),
    close: async () => {
      await Promise.all(contextos.splice(0).map((contexto) => contexto.close()));
    },
  };
}

after(async () => {
  await navegador?.instancia.close();
  for (const vite of servidores.values()) await vite.close();
  for (const pasta of [raiz, cache]) if (pasta) await rm(pasta, { recursive: true, force: true });
});
