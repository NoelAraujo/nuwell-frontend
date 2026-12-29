// Caso do grupo app (veio de scripts/estatisticas-browser.test.mjs).
// MEMÓRIA: não remover este import. Execute via npm test -- scripts/estatisticas-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { subirEditor, abrirNavegador, raizDaSessao } from '../lib/sessao-de-teste.mjs';

// Páginas reais `/stats` e `/status`, servidas pelo Vite de desenvolvimento.
// A API é simulada com `context.route`: os componentes e o CSS são os de
// produção. O objetivo é provar que os números do contrato aparecem na tela.

const registroDeck = [
  { f: 'nuwell/deck/1', v: 3, t: 'Demo' },
  {
    i: 's1',
    T: 'slide',
    d: { categoria: 'Demo', rodape: '' },
    g: { base: 'coluna', areas: [['t']], linhas: [1], colunas: [1], rolagem: true },
  },
  { i: 't', T: 'texto', d: { texto: 'Demo' } },
];

const resumo = (overrides = {}) => ({
  atualizadoEm: '2026-11-29T12:00:00.000Z',
  janela: { dias: 90, inicio: '2026-09-01', fim: '2026-11-29' },
  periodo: {
    aulasEntregues: 12,
    alunosEmAula: 1234,
    professoresAtivos: 3,
    slidesCriados: 45,
    visitasHome: 0,
    visitasDocs: 0,
    importacoes: 6,
    sessoesAbertas: 0,
    doacoesAbertas: 0,
    convitesCopiados: 0,
    cliquesDoAluno: 0,
  },
  total: { aulasEntregues: 120, alunosEmAula: 5000, slidesCriados: 450, importacoes: 60 },
  janelaAnterior: { professoresAtivos: 2 },
  semanas: [
    { inicio: '2026-11-16', aulasEntregues: 4 },
    { inicio: '2026-11-23', aulasEntregues: 8 },
  ],
  formatos: [
    { formato: 'pptx', periodo: 4, total: 40, participacao: 0.6667 },
    { formato: 'md', periodo: 2, total: 20, participacao: 0.3333 },
    { formato: 'tex', periodo: 0, total: 0, participacao: 0 },
  ],
  retencao: { janelaDias: 90, contadoresDias: 400, esbocosDias: 400 },
  ...overrides,
});

const envelope = (data) => JSON.stringify({ success: true, data, requestId: 'req-browser' });

const falha = (status, message) =>
  JSON.stringify({ success: false, error: { code: 'E_SERVER', message }, requestId: 'req-erro' });

let servidor;
let navegador;
let base;
let raiz;
let anteriorRaiz;

async function abrirPagina(contexto, caminho) {
  const pagina = await contexto.newPage();
  const erros = [];
  pagina.on('pageerror', (erro) => erros.push(erro.stack || erro.message));
  await pagina.goto(`${base}${caminho}`, { waitUntil: 'domcontentloaded' });
  return { pagina, erros };
}

async function rotearStats(contexto, resposta) {
  await contexto.route('**/api/stats**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/stats' && route.request().method() === 'GET') {
      await route.fulfill({
        status: resposta.status,
        contentType: 'application/json',
        body: resposta.body,
      });
      return;
    }
    await route.fulfill({
      status: 202,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: { counted: true }, requestId: 'req-track' }),
    });
  });
}

describe('estatisticas', () => {
  test.before(async () => {
    anteriorRaiz = process.env.NUWELL_PROJECT_ROOT;
    raiz = await raizDaSessao();
    process.env.NUWELL_PROJECT_ROOT = raiz;
    await mkdir(join(raiz, 'projetos', 'demo'), { recursive: true });
    await writeFile(
      join(raiz, 'projetos', 'demo', 'deck.ndjson'),
      registroDeck.map((registro) => JSON.stringify(registro)).join('\n') + '\n',
    );

    servidor = await subirEditor({
      logLevel: 'error',
      cacheDir: join(raiz, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await servidor.listen();
    base = `http://127.0.0.1:${servidor.httpServer.address().port}`;
    navegador = await abrirNavegador({ channel: 'chrome', headless: true });
  });

  test.after(async () => {
    await navegador?.close().catch(() => {});
    await servidor?.close().catch(() => {});
    if (anteriorRaiz === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anteriorRaiz;
    await rm(raiz, { recursive: true, force: true });
  });

  test('/stats renderiza os números do contrato em tabelas acessíveis', { timeout: 120_000 }, async () => {
    const contexto = await navegador.newContext({ viewport: { width: 1100, height: 900 } });
    try {
      await rotearStats(contexto, { status: 200, body: envelope(resumo()) });
      const { pagina, erros } = await abrirPagina(contexto, '/stats');

      await pagina.getByRole('heading', { name: 'Os números do NuWell', level: 1 }).waitFor({ timeout: 30_000 });
      await pagina.locator('.stats-numero-grande').waitFor({ timeout: 30_000 });

      assert.equal(await pagina.locator('.stats-numero-grande').innerText(), '1.234');
      assert.deepEqual(await pagina.locator('.stats-cartao .stats-numero').allInnerTexts(), ['12', '3', '45', '6']);
      assert.match(await pagina.locator('.stats-contexto').innerText(), /3 professores/);
      assert.match(await pagina.locator('.stats-contexto').innerText(), /12 aulas entregues/);

      const tabelas = pagina.locator('table.stats-tabela');
      assert.equal(await tabelas.count(), 2, 'semana e formatos usam tabelas');
      assert.equal(await pagina.locator('table.stats-tabela thead th').count(), 4, 'th no cabeçalho');
      assert.equal(await pagina.locator('table.stats-tabela tbody th').count(), 4, 'th de linha');
      assert.deepEqual(await tabelas.nth(0).locator('tbody th').allInnerTexts(), ['16/11', '23/11']);
      assert.deepEqual(await tabelas.nth(0).locator('.stats-barra-valor').allInnerTexts(), ['4', '8']);
      assert.deepEqual(await tabelas.nth(1).locator('tbody th').allInnerTexts(), ['PPTX', 'Markdown']);
      assert.deepEqual(await tabelas.nth(1).locator('.stats-barra-valor').allInnerTexts(), ['67%', '33%']);

      assert.equal(await pagina.getByRole('heading', { name: 'Como contamos', level: 2 }).count(), 1);
      assert.equal(await pagina.locator('main.stats-page').count(), 1, 'landmark main');
      assert.deepEqual(erros, [], 'sem erros de página');
    } finally {
      await contexto.close();
    }
  });

  test('/stats mostra erro sem números e estado vazio sem séries', { timeout: 120_000 }, async () => {
    const erroContexto = await navegador.newContext({ viewport: { width: 1100, height: 900 } });
    try {
      await rotearStats(erroContexto, { status: 500, body: falha(500, 'Servidor fora do ar') });
      const { pagina, erros } = await abrirPagina(erroContexto, '/stats');
      await pagina.getByRole('alert').waitFor({ timeout: 30_000 });
      assert.match(await pagina.getByRole('alert').innerText(), /Não foi possível carregar os números agora/);
      assert.equal(await pagina.locator('.stats-numero-grande').count(), 0, 'não inventa números no erro');
      assert.deepEqual(erros, []);
    } finally {
      await erroContexto.close();
    }

    const vazioContexto = await navegador.newContext({ viewport: { width: 1100, height: 900 } });
    try {
      const vazio = resumo({
        semanas: [],
        formatos: [],
        periodo: {
          aulasEntregues: 0,
          alunosEmAula: 0,
          professoresAtivos: 0,
          slidesCriados: 0,
          visitasHome: 0,
          visitasDocs: 0,
          importacoes: 0,
          sessoesAbertas: 0,
          doacoesAbertas: 0,
          convitesCopiados: 0,
          cliquesDoAluno: 0,
        },
        total: { aulasEntregues: 0, alunosEmAula: 0, slidesCriados: 0, importacoes: 0 },
        janelaAnterior: { professoresAtivos: 0 },
      });
      await rotearStats(vazioContexto, { status: 200, body: envelope(vazio) });
      const { pagina, erros } = await abrirPagina(vazioContexto, '/stats');
      await pagina.getByText('Sem aulas registradas nesta janela.').waitFor({ timeout: 30_000 });
      assert.equal(await pagina.locator('.stats-numero-grande').innerText(), '0');
      assert.equal(await pagina.getByText('Ainda não há material importado neste período.').count(), 1);
      assert.deepEqual(erros, []);
    } finally {
      await vazioContexto.close();
    }
  });

  test('/status valida /health e mostra o contrato', { timeout: 120_000 }, async () => {
    const contexto = await navegador.newContext({ viewport: { width: 1000, height: 800 } });
    try {
      await contexto.route('**/health', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: envelope({
            status: 'ok',
            timestamp: '2026-11-29T12:00:00.000Z',
            uptime: 42,
            memory: { used: 10, total: 20, percentage: 50 },
            redis: 'connected',
          }),
        });
      });

      const { pagina, erros } = await abrirPagina(contexto, '/status');
      await pagina.getByRole('heading', { name: 'Status da API', level: 1 }).waitFor({ timeout: 30_000 });
      assert.equal(await pagina.getByText('Pronto para validar a rota de saúde.').count(), 1);
      assert.equal(await pagina.getByText('GET /health').count(), 1);

      await pagina.getByRole('button', { name: 'Testar API' }).click();
      await pagina.getByText('Backend pronto e payload canônico validado.').waitFor({ timeout: 30_000 });
      assert.equal(await pagina.getByText('{ success, data, requestId }').count(), 1);
      assert.deepEqual(erros, []);
    } finally {
      await contexto.close();
    }
  });
});
