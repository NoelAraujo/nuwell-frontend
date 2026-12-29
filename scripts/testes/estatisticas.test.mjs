// MEMÓRIA: não remover este import. Execute via npm test -- scripts/estatisticas.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

// Teste puro: sem Vite, sem navegador. O `fetch` é simulado e os módulos são os
// de produção (bundle esbuild), para validar o contrato canônico, a formatação
// e o envio anônimo de analytics.

const resultado = await build({
  stdin: {
    contents: [
      "export * from './src/lib/estatisticas/api.ts';",
      "export * from './src/lib/estatisticas/formato.ts';",
      "export * from './src/lib/analytics/analytics.ts';",
      "export * from './src/lib/status/health.ts';",
      "export * from './src/lib/backend/http.ts';",
    ].join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'browser',
  format: 'esm',
  write: false,
  define: { 'import.meta.env': JSON.stringify({ VITE_BACKEND_ENABLED: 'true', DEV: false }) },
});

const api = await import(
  `data:text/javascript;base64,${Buffer.from(resultado.outputFiles[0].text).toString('base64')}`
);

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

const sucesso = (data, status = 200) =>
  new Response(JSON.stringify({ success: true, data, requestId: 'req-1' }), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const falha = (status, message) =>
  new Response(JSON.stringify({ success: false, error: { code: 'E_SERVER', message }, requestId: 'req-2' }), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const saude = {
  status: 'ok',
  timestamp: '2026-11-29T12:00:00.000Z',
  uptime: 12,
  memory: { used: 10, total: 20, percentage: 50 },
  redis: 'connected',
};

test('estatísticas: sucesso valida o envelope, busca em /api/stats e formata os números', async (t) => {
  let chamada;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    chamada = { url, options };
    return sucesso(resumo());
  });

  const dados = await api.carregarEstatisticas();

  assert.equal(String(chamada.url), '/api/stats');
  assert.equal(chamada.options.cache, 'no-store');
  assert.equal(chamada.options.headers.get('Accept'), 'application/json');
  assert.equal(dados.periodo.alunosEmAula, 1234);

  const exibicao = api.prepararResumo(dados);
  assert.equal(exibicao.numeroPrincipal, 1234);
  assert.equal(exibicao.maiorSemana, 8);
  assert.deepEqual(
    exibicao.formatosComDados.map((item) => item.formato),
    ['pptx', 'md'],
    'formatos sem importação no período não entram na lista',
  );
  assert.equal(exibicao.frase, 'entraram numa aula publicada por 3 professores e somam 12 aulas entregues.');
  assert.equal(api.formatarNumero(1234), '1.234');
  assert.equal(api.formatarNumero(8), '8');
  assert.equal(api.formatarPorcentagem(0.6667), '67%');
  assert.equal(api.porcentagem(4, 8), '50%');
  assert.equal(api.rotuloFormato('pptx'), 'PPTX');
  assert.equal(api.rotuloFormato('desconhecido'), 'desconhecido');
  assert.equal(api.formatarDataCurta('2026-11-23'), '23/11');
  assert.notEqual(api.formatarDataHora(dados.atualizadoEm), 'data indisponível');
});

test('estatísticas: erro HTTP propaga ApiError sem inventar números', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => falha(500, 'Servidor fora do ar'));

  await assert.rejects(api.carregarEstatisticas(), (erro) => {
    assert.ok(erro instanceof api.ApiError, 'erro é ApiError');
    assert.equal(erro.status, 500);
    assert.match(erro.message, /Servidor fora do ar/);
    return true;
  });
});

test('estatísticas: vazio é recusado no contrato; resumo sem séries não quebra a derivação', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 200 }));
  await assert.rejects(api.carregarEstatisticas(), /Invalid canonical payload/);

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

  const exibicao = api.prepararResumo(vazio);
  assert.equal(exibicao.numeroPrincipal, 0);
  assert.equal(exibicao.maiorSemana, 1, 'divisão do gráfico não fica em zero');
  assert.deepEqual(exibicao.formatosComDados, []);
  assert.equal(exibicao.frase, 'entraram numa aula publicada por 0 professores e somam 0 aulas entregues.');
  assert.equal(api.formatarNumero(0), '0');
  assert.equal(api.porcentagem(0, 1), '0%');
});

test('analytics: só envia ação anônima, respeita DNT/offline/dev e nunca lança', async (t) => {
  assert.equal(api.classificarFormato('AULA.PPTX'), 'pptx');
  assert.equal(api.classificarFormato('tema.markdown?raw=1'), 'md');
  assert.equal(api.classificarFormato('foto.jpeg#x'), 'image');
  assert.equal(api.classificarFormato('sem-extensao'), 'other');
  assert.equal(api.classificarFormato('arquivo.xyz'), 'other');

  assert.equal(api.deveEnviar({ dev: false, dnt: null, online: true }), true);
  assert.equal(api.deveEnviar({ dev: true, dnt: null, online: true }), false);
  assert.equal(api.deveEnviar({ dev: true, dnt: null, online: true, forcar: true }), true);
  assert.equal(api.deveEnviar({ dev: false, dnt: '1', online: true }), false);
  assert.equal(api.deveEnviar({ dev: false, dnt: 'yes', online: true }), false);
  assert.equal(api.deveEnviar({ dev: false, dnt: null, online: false }), false);

  const chamadas = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    chamadas.push({ url, options });
    return new Response('', { status: 202 });
  });

  api.enviarEvento({ event: 'import', format: 'pptx' }, { endpoint: '/api/stats/track' });
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0].url, '/api/stats/track');
  assert.equal(chamadas[0].options.method, 'POST');
  assert.equal(chamadas[0].options.keepalive, true);
  assert.deepEqual(JSON.parse(chamadas[0].options.body), { event: 'import', format: 'pptx' });
  assert.doesNotMatch(chamadas[0].options.body, /nome|aluno|deck/i);

  let beacon = null;
  api.enviarEvento(
    { event: 'student_join' },
    {
      endpoint: '/api/stats/track',
      beacon: (url, blob) => {
        beacon = { url, blob };
        return true;
      },
    },
  );
  assert.equal(beacon.url, '/api/stats/track');
  assert.equal(beacon.blob.type, 'application/json');

  let tentativas = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    tentativas += 1;
    throw new Error('sem rede');
  });
  assert.doesNotThrow(() => api.enviarEvento({ event: 'invite_copied' }, { endpoint: '/api/stats/track' }));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(tentativas, 1, 'a primeira falha tenta uma vez');
  api.enviarEvento({ event: 'invite_copied' }, { endpoint: '/api/stats/track' });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(tentativas, 1, 'depois da falha o envio fica desligado na sessão');
});

test('status: valida /health canônico, aponta o alvo e devolve indisponível sem lançar', async (t) => {
  assert.equal(api.alvoSaude(''), 'mesma origem (/health)');
  assert.equal(api.alvoSaude('https://api.exemplo.com/'), 'https://api.exemplo.com/health');

  t.mock.method(globalThis, 'fetch', async () => sucesso(saude));
  const pronto = await api.verificarSaude(undefined, '');
  assert.equal(pronto.estado, 'pronto');
  assert.equal(pronto.dados.redis, 'connected');

  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('sem rede');
  });
  const offline = await api.verificarSaude(undefined, '');
  assert.equal(offline.estado, 'indisponivel');
  assert.match(offline.mensagem, /sem rede/);
});
