// MEMÓRIA: não remover este import. Execute via npm test -- scripts/professor-tofu.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { build, transform } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { compileModule } from 'svelte/compiler';

// Teste puro do TOFU do professor: sem backend, sem rede. O `fetch` é simulado e
// cada "dispositivo" é uma instância isolada do MESMO bundle (URL de dados
// distinta), com `localStorage`/`sessionStorage` próprios. Assim o segredo de dono
// em memória do dispositivo 1 não vaza para o dispositivo 2 — como no navegador.

const STUB_SOCKET = `export const socketStore = {
  conexoes: [],
  connect(token, sessionId) { this.conexoes.push({ token, sessionId }); },
  disconnect() {},
};`;

const resultado = await build({
  stdin: {
    contents: [
      "export * from './src/lib/backend/authApi.ts';",
      "export * from './src/lib/backend/teacherSession.ts';",
      "export * from './src/lib/backend/teacherAuthToken.ts';",
      "export * from './src/lib/backend/sessionEntry.ts';",
      "export * from './src/lib/backend/http.ts';",
      "export * from './src/lib/backend/jwt.ts';",
      "export { sessionStore } from './src/lib/backend/sessionStore.svelte.ts';",
      "export { socketStore } from './src/lib/backend/socketStore.svelte';",
    ].join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'browser',
  format: 'esm',
  write: false,
  define: { 'import.meta.env': JSON.stringify({ VITE_BACKEND_ENABLED: 'true' }) },
  plugins: [
    {
      // `socketStore` abriria um WebSocket de verdade; aqui ele só registra a chamada.
      name: 'socket-store-isolado',
      setup(plugin) {
        plugin.onResolve({ filter: /socketStore\.svelte$/ }, () => ({
          path: 'socket-store',
          namespace: 'stub',
        }));
        plugin.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
          contents: STUB_SOCKET,
          loader: 'js',
        }));
        plugin.onLoad({ filter: /\.svelte\.ts$/ }, async (args) => {
          const fonte = await readFile(args.path, 'utf8');
          const { code } = await transform(fonte, { loader: 'ts', format: 'esm', target: 'es2022' });
          const { js } = compileModule(code, {
            filename: args.path,
            generate: 'client',
            dev: false,
          });
          return { contents: js.code, loader: 'js', resolveDir: dirname(args.path) };
        });
      },
    },
  ],
});
const codigo = resultado.outputFiles[0].text;

const DESCRITORES_ORIGINAIS = new Map(
  ['localStorage', 'sessionStorage'].map((nome) => [nome, Object.getOwnPropertyDescriptor(globalThis, nome)]),
);

function area() {
  const dados = new Map();
  return {
    dados,
    getItem: (chave) => dados.get(chave) ?? null,
    setItem: (chave, valor) => {
      dados.set(chave, String(valor));
    },
    removeItem: (chave) => {
      dados.delete(chave);
    },
  };
}

function instalarArmazenamento(local, sessao) {
  for (const [nome, valor] of [
    ['localStorage', local],
    ['sessionStorage', sessao],
  ]) {
    Object.defineProperty(globalThis, nome, { value: valor, configurable: true, writable: true });
  }
}

function restaurarArmazenamento() {
  for (const [nome, descritor] of DESCRITORES_ORIGINAIS) {
    if (descritor) Object.defineProperty(globalThis, nome, descritor);
    else delete globalThis[nome];
  }
}

let instancia = 0;
/** Uma instância nova do bundle = um dispositivo novo (memória de módulo zerada). */
async function novoDispositivo() {
  instancia += 1;
  const local = area();
  const sessao = area();
  instalarArmazenamento(local, sessao);
  const url = `data:text/javascript;base64,${Buffer.from(`${codigo}\n// dispositivo ${instancia}`).toString('base64')}`;
  const api = await import(url);
  return { api, local, sessao };
}

const jwt = (claims = {}) =>
  `header.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 300, ...claims })).toString('base64url')}.assinatura`;

const sucesso = (data) =>
  new Response(JSON.stringify({ success: true, data }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

const falha = (status, code, message) =>
  new Response(
    JSON.stringify({
      success: false,
      error: { code, message },
    }),
    { status, headers: { 'content-type': 'application/json' } },
  );

/** Um fetch simulado por teste, com a implementação trocável entre cenários. */
function mockFetch(t) {
  const chamadas = [];
  let responder = () => {
    throw new Error('fetch simulado sem resposta definida');
  };
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    // A telemetria anônima (`session_open`) não faz parte do contrato de auth.
    if (String(url).includes('/api/stats/track')) return new Response(null, { status: 204 });
    const corpo = options.body ? JSON.parse(String(options.body)) : null;
    const pedido = { url: String(url), method: options.method ?? 'GET', corpo, options };
    chamadas.push(pedido);
    return responder(pedido);
  });
  return {
    chamadas,
    responder(implementacao) {
      responder = implementacao;
    },
  };
}

test('authApi: contrato canônico, validação antes da rede e erros 5xx', async (t) => {
  const { api } = await novoDispositivo();
  const fetchMock = mockFetch(t);

  // Sessão curta é recusada pelo schema antes de qualquer fetch.
  fetchMock.responder(() => sucesso({ token: jwt({ role: 'student', sessionId: 'ASTRO12' }), expiresIn: 300 }));
  await assert.rejects(
    api.createAuthToken({ sessionId: 'ab', role: 'student', scope: 'session' }),
    /too small|at least 3|sessionId/i,
  );
  assert.equal(fetchMock.chamadas.length, 0, 'pedido inválido não chega à rede');

  const resposta = await api.createAuthToken({ sessionId: 'ASTRO12', role: 'student', scope: 'session' });
  assert.equal(resposta.expiresIn, 300);
  assert.equal(fetchMock.chamadas.length, 1);
  assert.equal(fetchMock.chamadas[0].url, '/api/auth');
  assert.equal(fetchMock.chamadas[0].method, 'POST');
  assert.equal(fetchMock.chamadas[0].options.headers.get('Content-Type'), 'application/json');
  assert.deepEqual(fetchMock.chamadas[0].corpo, { sessionId: 'ASTRO12', role: 'student', scope: 'session' });

  // 5xx vira HttpError (sem tentar ler envelope de erro).
  fetchMock.responder(() => new Response('indisponível', { status: 503 }));
  await assert.rejects(
    api.createAuthToken({ sessionId: 'ASTRO12', role: 'student', scope: 'session' }),
    (erro) => erro instanceof api.HttpError && erro.status === 503,
  );

  // 403 canônico preserva status, código e mensagem do backend.
  fetchMock.responder(() => falha(403, 'E_FORBIDDEN', 'Sessão pertence a outro professor.'));
  await assert.rejects(
    api.createAuthToken({ sessionId: 'ASTRO12', role: 'teacher', scope: 'session' }),
    (erro) =>
      erro instanceof api.ApiError &&
      erro.status === 403 &&
      erro.code === 'E_FORBIDDEN' &&
      /outro professor/.test(erro.message),
  );

  // 200 sem envelope canônico não é aceito.
  fetchMock.responder(() => new Response(JSON.stringify({ token: 'solto' }), { status: 200 }));
  await assert.rejects(
    api.createAuthToken({ sessionId: 'ASTRO12', role: 'teacher', scope: 'session' }),
    /Invalid canonical payload/,
  );
});

test('TOFU: primeiro dispositivo recebe o segredo; segundo, sem ele, é recusado', async (t) => {
  const SEGREDO = 'segredo-de-dono-123456';
  const fetchMock = mockFetch(t);

  // ---------- Dispositivo 1: primeira posse (TOFU) ----------
  const d1 = await novoDispositivo();
  d1.api.sessionStore.setSessionId('ASTRO12');
  fetchMock.chamadas.length = 0;
  fetchMock.responder(({ corpo }) =>
    sucesso({
      token: jwt({ role: 'teacher', sessionId: corpo.sessionId }),
      expiresIn: 300,
      professorName: corpo.professorName,
      ownerSecret: SEGREDO,
    }),
  );
  const primeira = await d1.api.garantirSessaoProfessor('Ana');
  assert.equal(primeira.sessionId, 'ASTRO12');
  assert.equal(d1.api.sessionStore.authToken, primeira.token);
  assert.equal(d1.api.sessionStore.role, 'professor');
  assert.equal(d1.api.getStoredOwnerSecret('ASTRO12'), SEGREDO);
  assert.equal(d1.local.getItem('nuwell-teacher-owner-secret:ASTRO12'), SEGREDO);
  const criacao = fetchMock.chamadas.at(-1);
  assert.deepEqual(criacao.corpo, { sessionId: 'ASTRO12', role: 'teacher', scope: 'session', professorName: 'Ana' });
  assert.equal(criacao.corpo.ownerSecret, undefined, 'a primeira criação não manda segredo');
  assert.equal(d1.api.socketStore.conexoes.length, 1, 'conecta o socket com o token novo');

  // Com token de professor válido, não pede outro token.
  fetchMock.chamadas.length = 0;
  await d1.api.garantirSessaoProfessor('Ana');
  assert.equal(fetchMock.chamadas.length, 0, 'token válido da mesma sessão é reaproveitado');

  // O segundo pedido de posse reenvia o segredo guardado.
  d1.api.sessionStore.setAuthToken(null);
  fetchMock.chamadas.length = 0;
  await d1.api.obterCredenciaisProfessor();
  assert.equal(fetchMock.chamadas.at(-1).corpo.ownerSecret, SEGREDO);

  // ---------- Dispositivo 2: mesma sessão, sem o segredo ----------
  // A partir daqui o backend simulado é o "dono já existe": quem não apresenta o
  // ownerSecret recebe 403, como no POST /api/auth real.
  fetchMock.responder(({ corpo }) => {
    if (!corpo.ownerSecret)
      return falha(403, 'E_FORBIDDEN', 'Sessão pertence a outro professor. Abra uma nova sessão.');
    if (corpo.ownerSecret !== SEGREDO) return falha(403, 'E_FORBIDDEN', 'Segredo de dono inválido.');
    return sucesso({ token: jwt({ role: 'teacher', sessionId: 'ASTRO12' }), expiresIn: 300 });
  });
  const d2 = await novoDispositivo();
  d2.api.sessionStore.setSessionId('ASTRO12');
  await assert.rejects(
    d2.api.garantirSessaoProfessor('Bia'),
    (erro) => erro instanceof d2.api.ApiError && erro.status === 403 && /outro professor/i.test(erro.message),
  );
  assert.equal(d2.api.getStoredOwnerSecret('ASTRO12'), undefined, 'o segundo dispositivo não recebe segredo');
  assert.equal(d2.api.sessionStore.authToken, null, 'não guarda token de uma sessão alheia');
  assert.equal(d2.local.getItem('nuwell-teacher-owner-secret:ASTRO12'), null);
  assert.equal(d2.api.socketStore.conexoes.length, 0, 'não conecta socket sem autenticar');

  // Mesmo dispositivo 2, agora com o segredo certo (ex.: colado/recuperado): aceito.
  d2.api.storeOwnerSecret('ASTRO12', SEGREDO);
  const credenciais = await d2.api.garantirSessaoProfessor('Bia');
  assert.equal(credenciais.sessionId, 'ASTRO12');
  assert.equal(d2.api.getStoredOwnerSecret('ASTRO12'), SEGREDO);
  assert.equal(d2.api.socketStore.conexoes.length, 1);
});

test('teacherAuthToken: token de outro papel/sessão é recusado e não grava segredo', async (t) => {
  const casos = [
    { role: 'student', sessionId: 'ASTRO12' },
    { role: 'teacher', sessionId: 'OUTRA12' },
  ];
  for (const claims of casos) {
    const { api } = await novoDispositivo();
    const fetchMock = mockFetch(t);
    fetchMock.responder(() =>
      sucesso({
        token: jwt(claims),
        expiresIn: 300,
        ownerSecret: 'segredo-que-nao-deve-ser-gravado',
      }),
    );
    await assert.rejects(
      api.requestTeacherToken('ASTRO12'),
      (erro) => erro instanceof api.ApiError && erro.status === 403,
    );
    assert.equal(fetchMock.chamadas.length, 1);
    assert.equal(api.getStoredOwnerSecret('ASTRO12'), undefined);
  }
});

test('teacherAuthToken: pedidos simultâneos da mesma sessão são um só e a falha libera a fila', async (t) => {
  const { api } = await novoDispositivo();
  let liberar;
  const bloqueio = new Promise((resolver) => {
    liberar = resolver;
  });
  const fetchMock = mockFetch(t);
  fetchMock.responder(async () => {
    await bloqueio;
    return sucesso({ token: jwt({ role: 'teacher', sessionId: 'ASTRO12' }), expiresIn: 300 });
  });
  const a = api.requestTeacherToken('ASTRO12');
  const b = api.requestTeacherToken('ASTRO12');
  assert.equal(a, b, 'a promessa em voo é compartilhada');
  assert.equal(fetchMock.chamadas.length, 1, 'dois pedidos simultâneos = um POST');
  liberar();
  await Promise.all([a, b]);

  // Depois que a fila fecha, erro não fica cacheado: a próxima chamada tenta de novo.
  fetchMock.responder(() => falha(403, 'E_FORBIDDEN', 'Sem posse.'));
  await assert.rejects(api.requestTeacherToken('ASTRO12'), (erro) => erro.status === 403);
  await assert.rejects(api.requestTeacherToken('ASTRO12'), (erro) => erro.status === 403);
});

test('teacherSession: 401/403 descarta o token; outros erros preservam', async () => {
  const { api } = await novoDispositivo();
  api.sessionStore.setAuthToken('token-em-cache');
  api.descartarTokenRecusado(new api.ApiError(403, 'sem posse'));
  assert.equal(api.sessionStore.authToken, null);
  api.sessionStore.setAuthToken('token-em-cache');
  api.descartarTokenRecusado(new api.ApiError(401, 'expirado'));
  assert.equal(api.sessionStore.authToken, null);
  api.sessionStore.setAuthToken('token-em-cache');
  api.descartarTokenRecusado(new api.ApiError(500, 'instável'));
  assert.equal(api.sessionStore.authToken, 'token-em-cache', 'erro transitório não descarta sessão');
  api.descartarTokenRecusado(new Error('rede'));
  assert.equal(api.sessionStore.authToken, 'token-em-cache');
});

test.after(restaurarArmazenamento);
