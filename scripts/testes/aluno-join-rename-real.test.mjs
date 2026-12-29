// MEMÓRIA: não remover este import. Execute via npm test -- scripts/aluno-join-rename-real.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { createServer as criarServidorTcp } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer as criarVite } from 'vite';
import { chromium } from 'playwright';
import { portaLivre } from '../lib/pilha-backend-real.mjs';
import { entrarComoAluno } from '../lib/aluno-entrada.mjs';

// O helper versionado resolve `../nuwell-backend`, que só vale quando o cwd é
// `nuwell-frontend`. Neste worktree (`.ws/paridade2`) o backend real fica em
// `../../nuwell-backend`; localizamos os dois sem tocar no helper compartilhado.
function diretorioBackend() {
  for (const candidato of [
    resolve(process.cwd(), '../../nuwell-backend'),
    resolve(process.cwd(), '../nuwell-backend'),
  ]) {
    if (existsSync(join(candidato, 'src', 'index.js'))) return candidato;
  }
  throw new Error('Backend real não encontrado em ../../nuwell-backend nem em ../nuwell-backend');
}

async function esperarHttp(url, limiteMs = 20000) {
  const prazo = Date.now() + limiteMs;
  while (Date.now() < prazo) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* ainda subindo */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timeout aguardando ${url}`);
}

async function esperarRedis(porta, limiteMs = 15000) {
  const prazo = Date.now() + limiteMs;
  while (Date.now() < prazo) {
    const emUso = await new Promise((resolver) => {
      const sonda = criarServidorTcp();
      sonda.unref();
      sonda.once('error', () => resolver(true));
      sonda.once('listening', () => sonda.close(() => resolver(false)));
      sonda.listen(porta, '127.0.0.1');
    });
    if (emUso) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timeout aguardando Redis na porta ${porta}`);
}

async function subirPilhaBackend(corsOrigin) {
  const portaRedis = await portaLivre();
  const portaBackend = await portaLivre();
  const redis = spawn('redis-server', ['--port', String(portaRedis), '--save', '', '--appendonly', 'no'], {
    stdio: 'ignore',
  });
  await esperarRedis(portaRedis);
  const backend = spawn('node', ['src/index.js'], {
    cwd: diretorioBackend(),
    env: {
      ...process.env,
      PORT: String(portaBackend),
      REDIS_URL: `redis://127.0.0.1:${portaRedis}`,
      TOKEN_SECRET: 'nuwell-test-secret-123',
      CORS_ORIGIN: corsOrigin,
      STORAGE_TYPE: 'local',
    },
    stdio: 'pipe',
  });
  const logs = [];
  backend.stdout.on('data', (pedaco) => logs.push(pedaco.toString()));
  backend.stderr.on('data', (pedaco) => logs.push(pedaco.toString()));
  await esperarHttp(`http://127.0.0.1:${portaBackend}/health`);
  return {
    backendUrl: `http://127.0.0.1:${portaBackend}`,
    logs: () => logs.join(''),
    parar: async () => {
      backend.kill('SIGTERM');
      redis.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 200));
      backend.kill('SIGKILL');
      redis.kill('SIGKILL');
    },
  };
}

const registros = [
  { f: 'nuwell/deck/1', v: 3, t: 'Entrada e rename' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Teste', rodape: '' },
    g: { base: 'coluna', areas: [['q']], linhas: [1], colunas: [1], rolagem: true },
  },
  {
    i: 'q',
    T: 'atividade',
    d: {
      modalidade: 'quiz',
      pergunta: 'Qual é a capital do Brasil?',
      opcoes: ['Brasília', 'Rio de Janeiro', 'São Paulo'],
      indiceCorreto: 0,
    },
  },
];

test('aluno entra por /join/<código> e renomeia pelo backend real', { timeout: 240000 }, async () => {
  const portaVite = await portaLivre();
  const pilha = await subirPilhaBackend(`http://127.0.0.1:${portaVite},http://localhost:${portaVite}`);
  const raiz = await mkdtemp(join(tmpdir(), 'nuwell-join-rename-real-'));
  const anterior = {
    raiz: process.env.NUWELL_PROJECT_ROOT,
    proxy: process.env.NUWELL_BACKEND_PROXY,
    habilitado: process.env.VITE_BACKEND_ENABLED,
  };
  process.env.NUWELL_PROJECT_ROOT = raiz;
  process.env.NUWELL_BACKEND_PROXY = pilha.backendUrl;
  process.env.VITE_BACKEND_ENABLED = 'true';

  let vite;
  let navegador;
  try {
    await mkdir(join(raiz, 'projetos', 'demo'), { recursive: true });
    await writeFile(
      join(raiz, 'projetos', 'demo', 'deck.ndjson'),
      registros.map((r) => JSON.stringify(r)).join('\n') + '\n',
    );

    vite = await criarVite({
      logLevel: 'error',
      cacheDir: join(raiz, '.vite'),
      server: {
        hmr: false,
        port: portaVite,
        host: '127.0.0.1',
        proxy: {
          '/api': { target: pilha.backendUrl, changeOrigin: true },
          '/socket.io': { target: pilha.backendUrl, changeOrigin: true, ws: true },
        },
      },
    });
    await vite.listen();
    const base = `http://127.0.0.1:${vite.httpServer.address().port}`;

    navegador = await chromium.launch({ channel: 'chrome', headless: true });
    const contextoProfessor = await navegador.newContext({ viewport: { width: 1440, height: 1000 } });
    const contextoAluno = await navegador.newContext({ viewport: { width: 420, height: 860 } });
    const professor = await contextoProfessor.newPage();
    const aluno = await contextoAluno.newPage();
    const errosProfessor = [];
    const errosAluno = [];
    professor.on('pageerror', (e) => errosProfessor.push(e.stack || e.message));
    aluno.on('pageerror', (e) => errosAluno.push(e.stack || e.message));

    await professor.goto(`${base}/?projeto=demo`, { waitUntil: 'networkidle' });
    const monitor = professor.locator('aside.lam');
    const bloco = professor.locator('#main-preview [data-block="q"]');
    await bloco.scrollIntoViewIfNeeded();
    await bloco.getByRole('button', { name: 'Iniciar atividade' }).dispatchEvent('click');
    await monitor.waitFor();
    await monitor.locator('.lam-codigo').waitFor({ timeout: 15000 });
    const codigo = (await monitor.locator('.lam-codigo').innerText()).trim().replace(/-/g, '');
    assert.match(codigo, /^[A-Z0-9]{8}$/);

    // Entrada pelo CAMINHO `/join/<código>` (não pela query string): entra
    // automaticamente na sessão sem pedir um segundo clique em "Entrar na sessão".
    await aluno.goto(`${base}/join/${codigo}`, { waitUntil: 'domcontentloaded' });
    assert.equal(new URL(aluno.url()).pathname, `/join/${codigo}`);
    await entrarComoAluno(aluno, 'Ana');
    assert.equal(await aluno.getByRole('button', { name: 'Entrar na sessão' }).count(), 0);

    await aluno.locator('.atv-aluno[data-modalidade="quiz"]').waitFor({ timeout: 15000 });
    await aluno.locator('.student-header .nome', { hasText: 'Ana' }).waitFor({ timeout: 15000 });
    await professor.waitForFunction(
      () => document.querySelector('aside.lam .lam-alunos tbody')?.textContent?.includes('Ana'),
      undefined,
      { timeout: 15000 },
    );

    // Responde antes de renomear: o rename não pode apagar a resposta.
    await aluno.locator('[data-opcao="b"]').click();
    await aluno.locator('[data-enviar]').click();
    await aluno.locator('.escolha-resultado[data-resultado="enviada"]').waitFor({ timeout: 15000 });
    await professor.waitForFunction(
      () => /Ana[\s\S]*Rio de Janeiro/.test(document.querySelector('aside.lam .lam-alunos tbody')?.textContent ?? ''),
      undefined,
      { timeout: 15000 },
    );

    // Renomeia pelo endpoint real `/api/live-activity/:sessao/student/rename`,
    // usando o studentId e o token que a própria tela do aluno obteve.
    const renomeado = await aluno.evaluate(async () => {
      const { sessionStore } = await import('/src/lib/backend/sessionStore.svelte.ts');
      const bruto =
        localStorage.getItem(`nuwell-student-session:${sessionStore.sessionId}`) ??
        sessionStorage.getItem(`nuwell-student-session:${sessionStore.sessionId}`);
      const identidade = JSON.parse(bruto);
      const url = `/api/live-activity/${encodeURIComponent(sessionStore.sessionId)}/student/rename`;
      const respostaRename = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStore.authToken}` },
        body: JSON.stringify({ name: 'Beatriz', studentId: identidade.studentId }),
      });
      const rename = { status: respostaRename.status, corpo: await respostaRename.json() };

      // Registra, sem esconder, o que o cliente de produção faz com a mesma resposta.
      let erroDoCliente = null;
      try {
        const { renameStudent } = await import('/src/lib/backend/liveActivityApi.ts');
        await renameStudent(sessionStore.sessionId, 'Beatriz', identidade.studentId, sessionStore.authToken);
      } catch (erro) {
        erroDoCliente = erro instanceof Error ? erro.message : String(erro);
      }

      const resposta = await fetch(
        `/api/live-activity/${encodeURIComponent(sessionStore.sessionId)}/progress?kind=quiz.multiple-choice`,
        { headers: { Authorization: `Bearer ${sessionStore.authToken}` } },
      );
      return {
        rename,
        erroDoCliente,
        status: resposta.status,
        corpo: await resposta.json(),
        studentId: identidade.studentId,
      };
    });
    assert.equal(renomeado.rename.status, 200);
    assert.equal(renomeado.rename.corpo.success, true);
    assert.equal(renomeado.rename.corpo.name, 'Beatriz');

    // O monitor do professor recebe o broadcast do rename e mantém a resposta.
    await professor.waitForFunction(
      () =>
        /Beatriz[\s\S]*Rio de Janeiro/.test(document.querySelector('aside.lam .lam-alunos tbody')?.textContent ?? ''),
      undefined,
      { timeout: 15000 },
    );

    // O backend persistiu o novo nome e a resposta 'b' continua lá. O GET do
    // professor devolve a turma inteira; é ele que prova a persistência.
    const progresso = await professor.evaluate(async (sessao) => {
      const { sessionStore } = await import('/src/lib/backend/sessionStore.svelte.ts');
      const resposta = await fetch(
        `/api/live-activity/${encodeURIComponent(sessao)}/progress?kind=quiz.multiple-choice`,
        { headers: { Authorization: `Bearer ${sessionStore.authToken}` } },
      );
      return { status: resposta.status, corpo: await resposta.json() };
    }, codigo);
    assert.equal(progresso.status, 200);
    const prova = progresso.corpo?.data ?? progresso.corpo;
    assert.equal(prova.activity.status, 'active');
    const propria = (prova.students ?? []).find((item) => item.studentId === renomeado.studentId);
    assert.ok(propria, 'o GET do professor devolve o aluno renomeado');
    assert.equal(propria.studentName, 'Beatriz');
    assert.equal(propria.optionId, 'b');
    assert.equal(propria.status, 'answered');

    // O GET do aluno devolve o próprio registro (identidade estável, mesmo em
    // `ACTIVITY_AUTH=warn`), então uma recarga recupera a resposta.
    assert.equal(renomeado.status, 200);
    const dadosGetDoAluno = renomeado.corpo?.data ?? renomeado.corpo;
    const propriaNoGetDoAluno = (dadosGetDoAluno?.students ?? []).find(
      (item) => item.studentId === renomeado.studentId,
    );
    assert.ok(propriaNoGetDoAluno, 'o GET do aluno devolve o próprio registro');

    // A tela do aluno não perdeu a marcação local com o rename.
    assert.equal(await aluno.locator('[data-opcao="b"]').getAttribute('aria-checked'), 'true');
    assert.equal(await aluno.locator('.escolha-resultado').getAttribute('data-resultado'), 'enviada');

    // O cliente de produção aceita o mesmo formato real `{ success, name }`
    // devolvido pelo backend, sem lançar erro.
    assert.equal(renomeado.erroDoCliente, null, `erro do cliente: ${renomeado.erroDoCliente}`);

    await monitor.getByRole('button', { name: 'Encerrar atividade' }).click();
    // Encerrada, o celular volta à tela da aula; o resultado abre quando o aluno pede.
    await aluno.getByRole('button', { name: 'Ver resultado da atividade' }).click({ timeout: 15000 });
    await aluno.locator('.escolha-botao.is-correta').waitFor({ timeout: 15000 });
    assert.equal(await aluno.locator('.escolha-botao.is-correta .escolha-letra').innerText(), 'A');

    assert.deepEqual(errosProfessor, []);
    assert.deepEqual(errosAluno, []);
  } finally {
    await navegador?.close().catch(() => {});
    await vite?.close().catch(() => {});
    await pilha.parar();
    for (const [chave, valor] of [
      ['NUWELL_PROJECT_ROOT', anterior.raiz],
      ['NUWELL_BACKEND_PROXY', anterior.proxy],
      ['VITE_BACKEND_ENABLED', anterior.habilitado],
    ]) {
      if (valor === undefined) delete process.env[chave];
      else process.env[chave] = valor;
    }
    await rm(raiz, { recursive: true, force: true });
  }
});
