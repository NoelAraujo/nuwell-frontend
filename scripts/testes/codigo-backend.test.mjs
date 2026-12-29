// MEMÓRIA: não remover este import. Execute via npm test -- scripts/codigo-backend.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { gerarContratos } from '../checks/sincronizar-contratos-codigo.mjs';

// O systemd-run do limitador só repassa PATH; BACKEND_DIR do shell não chega aqui.
// Em compensação, localizamos o checkout irmão nós mesmos, inclusive no worktree
// (.ws/<nome>), onde ele fica em ../../nuwell-backend.
function diretorioBackend() {
  for (const candidato of [
    process.env.BACKEND_DIR,
    resolve(process.cwd(), '../../nuwell-backend'),
    resolve(process.cwd(), '../nuwell-backend'),
  ]) {
    if (candidato && existsSync(join(candidato, 'src/contracts/live-activity.contract.js'))) return resolve(candidato);
  }
  return null;
}

const resultado = await build({
  stdin: {
    contents: [
      "export * from './src/lib/backend/apiFetch.ts';",
      "export * from './src/lib/backend/configuracao.ts';",
      "export * from './src/lib/backend/codeActivityApi.ts';",
      "export * from './src/lib/backend/codeActivityRealtime.ts';",
      "export * from './src/lib/backend/teacherAuthToken.ts';",
      "export * from './src/lib/backend/sessionEntry.ts';",
      "export * from './src/lib/backend/http.ts';",
      "export * from './src/lib/backend/contratos/liveActivity.contract.ts';",
      "export * from './src/lib/blocos/codigo/atividades/prepararAtividade.ts';",
    ].join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'browser',
  format: 'esm',
  write: false,
  define: { 'import.meta.env': JSON.stringify({ VITE_BACKEND_ENABLED: 'true' }) },
});
const api = await import(
  `data:text/javascript;base64,${Buffer.from(resultado.outputFiles[0].text).toString('base64')}`
);

function progresso(sessionId = 'ABC123', mode = 'typing') {
  return {
    activity: {
      id: 'atividade-1',
      sessionId,
      sessionCode: sessionId,
      activityType: 'code',
      kind: `code.${mode}`,
      title: 'Trecho',
      mode,
      lessonId: null,
      slideId: 'slide:bloco',
      slideTitle: 'Trecho',
      language: 'javascript',
      sourceCode: 'console.log(1)',
      totalLines: 1,
      payload: {
        language: 'javascript',
        sourceCode: 'console.log(1)',
        displayTextContent: 'console.log(1)',
        typingTextContent: 'console.log(1)',
        totalLines: 1,
        unit: mode === 'typing' ? 'chars' : 'items',
      },
      durationSeconds: 600,
      startedAt: 1000,
      endsAt: 601000,
      status: 'active',
    },
    students: [],
    summary: { connected: 0, completed: 0, total: 0, averageProgress: 0 },
  };
}
const resposta = (data, status = 200) => new Response(JSON.stringify({ success: true, data }), { status });
const jwt = (claims) =>
  `header.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 300, ...claims })).toString('base64url')}.signature`;

test('backend: contratos gerados coincidem com fonte e padrões reais do backend', async (t) => {
  const backend = diretorioBackend();
  if (!backend) {
    t.skip(
      'checkout nuwell-backend não encontrado em ../nuwell-backend nem ../../nuwell-backend; comparação de contratos pulada',
    );
    return;
  }
  for (const [arquivo, esperado] of await gerarContratos(backend)) {
    // O artefato versionado é passado pelo Prettier; a fonte do backend não.
    // Formatar os dois antes de comparar evita falha só por aspas/quebras de linha.
    const opcoes = { ...(await resolveConfig(arquivo)), parser: 'typescript' };
    assert.equal(await format(await readFile(arquivo, 'utf8'), opcoes), await format(esperado, opcoes), arquivo);
  }
});

test('backend: proxy de mesma origem é habilitado explicitamente e URL não é obrigatória', () => {
  assert.deepEqual(api.configuracaoBackend({}), { habilitado: false, url: '' });
  assert.deepEqual(api.configuracaoBackend({ VITE_BACKEND_ENABLED: 'true' }), { habilitado: true, url: '' });
  assert.deepEqual(api.configuracaoBackend({ VITE_API_URL: 'http://localhost:3300///' }), {
    habilitado: true,
    url: 'http://localhost:3300',
  });
  assert.equal(
    api.configuracaoBackend({ VITE_API_URL: 'http://localhost:3300', VITE_BACKEND_ENABLED: 'false' }).habilitado,
    false,
  );
  assert.equal(api.hasCodeActivityBackend(), true);
  assert.equal(api.buildApiUrl('/api/auth'), '/api/auth');
});

test('backend: ambos os modos usam rotas existentes, Bearer e envelopes canônicos', async (t) => {
  const chamadas = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    chamadas.push({ url, options });
    return resposta(progresso('ABC123', JSON.parse(options.body || '{}').mode || 'typing'));
  });
  for (const mode of ['typing', 'reconstruction']) {
    const iniciado = await api.startCodeActivity(
      { sessionId: 'ABC123', slideId: 'slide:bloco', slideTitle: 'Trecho', mode },
      'token-professor',
    );
    assert.equal(iniciado.activity.mode, mode);
  }
  await api.fetchCodeActivityProgress('ABC123', 'a/b', 'token-professor');
  await api.endCodeActivity('ABC123', 'atividade-1', 'token-professor');
  await api.reportCodeActivityProgress('ABC123', { activityId: 'atividade-1', studentId: 'aluno-1' }, 'token-aluno');
  assert.deepEqual(
    chamadas.map((c) => c.url),
    [
      '/api/code-activity/start',
      '/api/code-activity/start',
      '/api/code-activity/ABC123/progress?activityId=a%2Fb',
      '/api/code-activity/ABC123/end',
      '/api/code-activity/ABC123/progress',
    ],
  );
  assert.equal(chamadas[0].options.headers.get('Authorization'), 'Bearer token-professor');
  assert.equal(chamadas[4].options.headers.get('Authorization'), 'Bearer token-aluno');
  assert.equal(chamadas[2].options.cache, 'no-store');
  const antes = chamadas.length;
  await assert.rejects(api.startCodeActivity({ slideId: '', slideTitle: '', mode: 'typing' }));
  assert.equal(chamadas.length, antes, 'pedido inválido não chega à rede');
});

test('backend: lifecycle da sessão e GET de progresso mandam Bearer', async (t) => {
  const chamadas = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    chamadas.push({ url, options });
    return String(url).endsWith('/session')
      ? resposta({ sessionId: 'ABC123', reason: 'ended', notified: true })
      : resposta(progresso());
  });
  await api.notifyCodeActivitySessionLifecycle('ABC123', 'ended', 'token-professor');
  await api.fetchCodeActivityProgress('ABC123', undefined, 'token-aluno');
  assert.equal(chamadas[0].url, '/api/code-activity/ABC123/session');
  assert.equal(chamadas[0].options.headers.get('Authorization'), 'Bearer token-professor');
  assert.equal(chamadas[1].options.headers.get('Authorization'), 'Bearer token-aluno');
});

test('backend: 409 mantém status/código e resposta sem envelope é recusada', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(
        JSON.stringify({ success: false, error: { code: 'E_CONFLICT', message: 'Já existe atividade ativa' } }),
        { status: 409 },
      ),
  );
  await assert.rejects(
    api.endCodeActivity('ABC123', 'a', 'token'),
    (error) => error instanceof api.ApiError && error.status === 409 && error.code === 'E_CONFLICT',
  );
  globalThis.fetch = async () => new Response(JSON.stringify(progresso()));
  await assert.rejects(api.fetchCodeActivityProgress('ABC123'), /Invalid canonical payload/);
});

test('backend: segredo de dono é reutilizado e emissão concorrente é única', async (t) => {
  const armazenamento = new Map();
  const anterior = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  t.after(() => {
    if (anterior) Object.defineProperty(globalThis, 'localStorage', anterior);
    else delete globalThis.localStorage;
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (chave) => armazenamento.get(chave) ?? null,
      setItem: (chave, valor) => armazenamento.set(chave, valor),
    },
    configurable: true,
  });
  let pedidos = 0;
  const corpos = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    pedidos += 1;
    corpos.push(JSON.parse(options.body));
    return resposta({
      token: jwt({ role: 'teacher', sessionId: 'DONO123' }),
      expiresIn: 300,
      ownerSecret: 'segredo-de-dono-123456',
    });
  });
  const a = api.requestTeacherToken('DONO123');
  const b = api.requestTeacherToken('DONO123');
  assert.equal(a, b);
  await Promise.all([a, b]);
  assert.equal(pedidos, 1);
  assert.equal(api.getStoredOwnerSecret('DONO123'), 'segredo-de-dono-123456');
  await api.requestTeacherToken('DONO123');
  assert.equal(corpos[1].ownerSecret, 'segredo-de-dono-123456');
});

test('backend: rebaixamento para aluno ou sessão divergente impede autenticação de professor', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    resposta({ token: jwt({ role: 'student', sessionId: 'OUTRO123' }), expiresIn: 300 }),
  );
  await assert.rejects(api.requestTeacherToken('OUTRO123'), (error) => error.status === 403);
  globalThis.fetch = async () =>
    resposta({ token: jwt({ role: 'teacher', sessionId: 'SESSAO-ERRADA' }), expiresIn: 300 });
  await assert.rejects(api.requestTeacherToken('OUTRO123'), (error) => error.status === 403);
});

test('backend: update Socket.IO é validado e filtra sessão/eventos estranhos', () => {
  for (const mode of ['typing', 'reconstruction']) {
    for (const fase of ['started', 'progress', 'ended']) {
      const mensagem = { success: true, data: { event: `code-activity:${fase}`, payload: progresso('ABC123', mode) } };
      assert.equal(api.lerAtualizacaoCodigo(mensagem, 'ABC123')?.fase, fase);
      assert.equal(api.lerAtualizacaoCodigo(mensagem, 'OUTRA'), null);
    }
  }
  assert.equal(
    api.lerAtualizacaoCodigo({ success: true, data: { event: 'code-activity:progress', payload: {} } }, 'ABC123'),
    null,
  );
  assert.equal(
    api.lerAtualizacaoCodigo({ success: true, data: { event: 'quiz:started', payload: progresso() } }, 'ABC123'),
    null,
  );
});

test('backend: pedidos montados pelos motores passam nos schemas StartCodeActivitySchema e ReportCodeActivityProgressSchema', () => {
  const typingReq = api.montarPedidoInicioAtividadeCodigo({
    sessionId: 'S12345',
    slideId: 's0000001',
    slideTitle: 'Laço em Python',
    language: 'python',
    sourceCode: '# comentário\nfor i in range(3):\n    print(i)',
    mode: 'typing',
    durationSeconds: 300,
    maxStudents: 40,
  });
  assert.equal(api.StartCodeActivitySchema.safeParse(typingReq).success, true);
  assert.equal(typingReq.totalLines, 2);

  const reconReq = api.montarPedidoInicioAtividadeCodigo({
    sessionId: 'S12345',
    slideId: 's0000001',
    language: 'javascript',
    sourceCode: 'const a = 1;\nconst b = 2;\nconsole.log(a + b);',
    mode: 'reconstruction',
    durationSeconds: 180,
    maxStudents: 30,
  });
  assert.equal(api.StartCodeActivitySchema.safeParse(reconReq).success, true);
  assert.equal(reconReq.totalLines, 3);

  assert.equal(
    api.ReportCodeActivityProgressSchema.safeParse({
      activityId: 'act-1',
      studentId: 'stu-1',
      studentName: 'Ana',
      linesCompleted: 2,
      totalLines: typingReq.totalLines,
      completedUnits: 25,
      totalUnits: 25,
      unit: 'chars',
      tabCount: 0,
      progressPercent: 100,
      status: 'done',
    }).success,
    true,
  );

  assert.equal(
    api.ReportCodeActivityProgressSchema.safeParse({
      activityId: 'act-2',
      studentId: 'stu-2',
      studentName: 'Beto',
      linesCompleted: 2,
      totalLines: reconReq.totalLines,
      completedUnits: 2,
      totalUnits: reconReq.totalLines,
      unit: 'items',
      tabCount: 1,
      progressPercent: 67,
      status: 'typing',
    }).success,
    true,
  );
});
