// MEMÓRIA: usado só pelos testes da edição em grupo, sempre sob o limitador.
// Sobe o backend real (branch com `services/colab`), um Redis próprio e o editor.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { createServer as servidorDePorta } from 'node:net';
import { createServer as servidorHttp } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

export const PARAGRAFO = 'O músculo emite um sinal que podemos ler.';
export const deckPadrao = (texto = PARAGRAFO) => [
  { f: 'nuwell/deck/1', v: 3, t: 'Sala' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Grupo' },
    g: { base: 'coluna', areas: [['t'], ['p'], ['l']], linhas: [1, 1, 1], colunas: [1] },
  },
  { i: 't', T: 'titulo', d: { titulo: 'Sinais', subtitulo: 'Do corpo' } },
  { i: 'p', T: 'texto', d: { texto } },
  { i: 'l', T: 'lista', d: { titulo: 'Passos', itens: ['medir', 'filtrar'] } },
];

const pastaDoBackend = () => {
  const candidatas = [process.env.NUWELL_BACKEND_DIR, '../colab-be', '../nuwell-backend'].filter(Boolean);
  const achada = candidatas.map((p) => resolve(p)).find((p) => existsSync(join(p, 'src/services/colab')));
  if (!achada) throw new Error('Backend com a edição em grupo não encontrado (NUWELL_BACKEND_DIR).');
  return achada;
};

const portaLivre = () =>
  new Promise((ok) => {
    const s = servidorDePorta().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });

export async function montarAmbiente({ limites = {} } = {}) {
  const raiz = await mkdtemp(join(tmpdir(), 'nuwell-colab-'));
  const backend = pastaDoBackend();
  const doBackend = createRequire(join(backend, 'package.json'));
  const importar = (caminho) => import(pathToFileURL(join(backend, caminho)).href);
  process.env.TOKEN_SECRET ??= 'segredo-somente-para-testes-0123456789';
  process.env.LOG_LEVEL ??= 'error';
  // O CORS do backend precisa conhecer a origem do editor antes de ser importado.
  const portaDoEditor = await portaLivre();
  process.env.CORS_ORIGIN = `http://127.0.0.1:${portaDoEditor}`;

  const portaRedis = await portaLivre();
  const redisServer = spawn('redis-server', ['--port', String(portaRedis), '--save', '', '--appendonly', 'no']);
  const { createClient } = doBackend('redis');
  const redis = createClient({ url: `redis://127.0.0.1:${portaRedis}` });
  redis.on('error', () => {});
  await redis.connect();

  const { createApp } = await importar('src/app.js');
  const { SalaService } = await importar('src/services/colab/salaService.js');
  const { setupColabSocket } = await importar('src/services/colab/colabSocket.js');
  const logger = { info() {}, warn() {}, error() {}, debug() {} };
  const salas = new SalaService({ redis, logger, limites });
  salas.iniciar();
  const app = createApp({
    colab: true,
    customContainer: {
      getLogger: () => logger,
      getSalaService: () => salas,
      getStatsService: () => ({}),
      getAbuseListService: () => ({ isFlagged: async () => false }),
      getTokenService: () => ({}),
    },
  });
  const http = servidorHttp(app);
  const transporte = setupColabSocket(http, { salas, logger, origens: [] });
  await new Promise((ok) => http.listen(0, '127.0.0.1', ok));

  const anterior = process.env.NUWELL_PROJECT_ROOT;
  Object.assign(process.env, {
    NUWELL_PROJECT_ROOT: raiz,
    VITE_COLAB: 'true',
    VITE_BACKEND_ENABLED: 'true',
    VITE_API_URL: '',
    NUWELL_BACKEND_PROXY: `http://127.0.0.1:${http.address().port}`,
  });
  const vite = await createServer({
    logLevel: 'error',
    cacheDir: join(raiz, '.vite'),
    server: { hmr: false, port: portaDoEditor, strictPort: true, host: '127.0.0.1' },
  });
  await vite.listen();
  const url = `http://127.0.0.1:${vite.httpServer.address().port}`;
  const redes = new Map();
  const navegador = await chromium.launch({ channel: 'chrome', headless: true });

  async function projeto(nome, registros = deckPadrao()) {
    await mkdir(join(raiz, 'projetos', nome), { recursive: true });
    await writeFile(
      join(raiz, 'projetos', nome, 'deck.ndjson'),
      registros.map((r) => JSON.stringify(r)).join('\n') + '\n',
    );
  }

  /** Uma pessoa: contexto próprio (armazenamento separado), como outro computador. */
  async function pessoa(nomeDoProjeto) {
    const contexto = await navegador.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const page = await contexto.newPage();
    page.erros = [];
    page.on('pageerror', (e) => page.erros.push(e.message));
    // Permite derrubar a rede da sala só desta pessoa.
    const rede = { caida: false, abertos: [] };
    redes.set(contexto, rede);
    await page.routeWebSocket(/colab-socket/, (ws) => {
      if (rede.caida) return void ws.close();
      rede.abertos.push(ws);
      ws.connectToServer();
    });
    await page.goto(`${url}/?projeto=${nomeDoProjeto}`, { waitUntil: 'networkidle' });
    await page.locator('.main-preview .deck-content > section').first().waitFor();
    return page;
  }

  const redeDe = async (apelido) => {
    for (const [contexto, rede] of redes) {
      const page = contexto.pages()[0];
      const salvo = await page?.evaluate(() => localStorage.getItem('nuwell:colab:apelido')).catch(() => null);
      if (salvo === apelido) return rede;
    }
    throw new Error(`Ninguém chamado ${apelido}.`);
  };
  async function derrubar(apelido) {
    const rede = await redeDe(apelido);
    rede.caida = true;
    for (const ws of rede.abertos.splice(0)) await ws.close();
  }
  async function religar(apelido) {
    (await redeDe(apelido)).caida = false;
  }

  async function fechar() {
    await navegador.close();
    await vite.close();
    transporte.fechar();
    salas.parar();
    await new Promise((ok) => http.close(ok));
    await redis.quit();
    redisServer.kill();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(raiz, { recursive: true, force: true });
  }

  return { projeto, pessoa, derrubar, religar, fechar, salas, redis, url, navegador };
}

// A lista do deck de teste também tem um `titulo`: o do slide é o do bloco `t`.
export const campo = (nome) =>
  `.main-preview ${nome === 'titulo' ? '[data-inline-block="t"]' : ''}[data-inline-field="${nome}"]`;
export const painel = (page) => page.locator('dialog.colab-dialogo');

export async function abrirPainel(page) {
  if (!(await painel(page).isVisible())) {
    await page.locator('#file-menu-trigger').click();
    await page.locator('#group-editing-trigger').click();
  }
  await painel(page).waitFor();
}

// A janela pode ter fechado sozinha (quem entra por convite vai direto ao editor).
export async function fecharPainel(page) {
  await page.waitForTimeout(300);
  if (await painel(page).isVisible()) await painel(page).getByRole('button', { name: 'Fechar', exact: true }).click();
}

/** Abre a janela do grupo já com "Gerenciar o grupo" aberto (só o dono o vê). */
export async function abrirGerenciar(page) {
  await abrirPainel(page);
  const resumo = painel(page).locator('summary', { hasText: 'Gerenciar o grupo' });
  if ((await resumo.locator('xpath=..').getAttribute('open')) === null) await resumo.click();
}

export async function criarSala(page, { apelido = 'Ana', vagas = 4, imagens = false } = {}) {
  await abrirPainel(page);
  const p = painel(page);
  await p.getByLabel('Como você quer aparecer').fill(apelido);
  await p.getByRole('tab', { name: /^(Começar um grupo|Reunir o grupo)$/ }).click();
  await p.getByLabel('Quantas pessoas, no máximo').selectOption(String(vagas));
  if (imagens) await p.getByRole('checkbox').check();
  await p.getByRole('button', { name: /^(Criar grupo e gerar convite|Reunir grupo)$/ }).click();
  await p.locator('[data-convite]').waitFor();
  const codigo = new URL(await p.locator('[data-convite]').inputValue()).searchParams.get('sala');
  await fecharPainel(page);
  return codigo;
}

export async function entrarNaSala(page, codigo, apelido = 'Bia') {
  await abrirPainel(page);
  const p = painel(page);
  await p.getByLabel('Como você quer aparecer').fill(apelido);
  await p.getByRole('tab', { name: 'Entrar com um convite' }).click();
  await p.getByLabel('Link do convite').fill(codigo);
  await p.getByRole('button', { name: 'Entrar no grupo' }).click();
  // Quem entra por convite cai direto no editor: a janela fecha sozinha.
  await page.locator('.group-chip').waitFor();
  await p.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => fecharPainel(page));
}

export async function editar(page) {
  const lapis = page.locator('#slide-edit-trigger');
  if ((await lapis.getAttribute('aria-pressed')) !== 'true') await lapis.click();
  await page.locator(`${campo('texto')}[data-colab]`).waitFor();
}

export async function sairDaEdicao(page) {
  const lapis = page.locator('#slide-edit-trigger');
  if ((await lapis.getAttribute('aria-pressed')) === 'true') await lapis.click();
}

export const ler = (page, nome = 'texto') =>
  page.locator(campo(nome)).evaluate((el) => {
    const texto = (no) =>
      [...no.childNodes]
        .map((f) => (f.nodeType === 3 ? f.data : f.tagName === 'BR' ? (f.dataset.fim ? '' : '\n') : texto(f)))
        .join('');
    const cores = [...el.querySelectorAll('[data-inline-color],[data-inline-mark]')].map(
      (s) => `${s.dataset.inlineColor ?? 'marca ' + s.dataset.inlineMark}:${s.textContent}`,
    );
    return { texto: texto(el), cores };
  });

/** Seleção em índices do texto visível, com foco no campo. */
export const cursor = (page, de, ate = de, nome = 'texto') =>
  page.locator(campo(nome)).evaluate(
    (el, [de, ate]) => {
      el.focus({ preventScroll: true });
      const ponto = (alvo) => {
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let n;
        while ((n = w.nextNode())) {
          if (alvo <= n.length) return [n, alvo];
          alvo -= n.length;
        }
        return [el, el.childNodes.length];
      };
      getSelection().setBaseAndExtent(...ponto(de), ...ponto(ate));
    },
    [de, ate],
  );

export const textoDoSlide = (page) =>
  page.locator('.main-preview .deck-content').evaluate((el) => el.innerText.replaceAll('­', ''));

export const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
