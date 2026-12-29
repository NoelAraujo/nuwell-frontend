// MEMÓRIA: não remover este import. Execute via npm test -- scripts/reconexao-quiz-real.test.mjs.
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

// AUSÊNCIA: os sockets ficam recusados por >2 s para provar que o app não reconecta antes.
const QUEDA_MINIMA_MS = 3500;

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
  { f: 'nuwell/deck/1', v: 3, t: 'Reconexão com quiz' },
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

test(
  'reconexão real: socket do aluno cai >2 s com quiz em curso e a resposta permanece',
  { timeout: 240000 },
  async () => {
    const portaVite = await portaLivre();
    const pilha = await subirPilhaBackend(`http://127.0.0.1:${portaVite},http://localhost:${portaVite}`);
    const raiz = await mkdtemp(join(tmpdir(), 'nuwell-reconexao-real-'));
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

      // O WebSocket do aluno passa por um proxy controlável: fechamos a conexão e
      // recusamos novas tentativas por >2 s, sem derrubar o HTTP de polling.
      let socketsBloqueados = false;
      const rotasAbertas = new Set();
      await contextoAluno.routeWebSocket(/\/socket\.io\//, (rota) => {
        if (socketsBloqueados) {
          void rota.close();
          return;
        }
        rotasAbertas.add(rota);
        rota.onClose(() => rotasAbertas.delete(rota));
        rota.connectToServer();
      });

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

      await aluno.goto(`${base}/join/${codigo}`, { waitUntil: 'domcontentloaded' });
      await entrarComoAluno(aluno, 'Ana');
      await aluno.locator('.atv-aluno[data-modalidade="quiz"]').waitFor({ timeout: 15000 });
      await aluno.locator('.conn-pill.conn-ok').waitFor({ timeout: 15000 });

      await aluno.locator('[data-opcao="b"]').click();
      await aluno.locator('[data-enviar]').click();
      await aluno.locator('.escolha-resultado[data-resultado="enviada"]').waitFor({ timeout: 15000 });
      await professor.waitForFunction(
        () => /Ana[\s\S]*Rio de Janeiro/.test(document.querySelector('aside.lam .lam-alunos tbody')?.textContent ?? ''),
        undefined,
        { timeout: 15000 },
      );

      const progressoNoProfessor = async () =>
        professor.evaluate(async (sessao) => {
          const { sessionStore } = await import('/src/lib/backend/sessionStore.svelte.ts');
          const resposta = await fetch(
            `/api/live-activity/${encodeURIComponent(sessao)}/progress?kind=quiz.multiple-choice`,
            { headers: { Authorization: `Bearer ${sessionStore.authToken}` } },
          );
          return { status: resposta.status, corpo: await resposta.json() };
        }, codigo);

      const antes = await progressoNoProfessor();
      assert.equal(antes.status, 200);
      const dadosAntes = antes.corpo?.data ?? antes.corpo;
      assert.equal(dadosAntes.activity.status, 'active');

      // Queda do socket: fecha as conexões e recusa reconexões por mais de 2 s.
      socketsBloqueados = true;
      const inicioQueda = Date.now();
      for (const rota of [...rotasAbertas]) await rota.close();
      await aluno.waitForFunction(
        () => {
          const pill = document.querySelector('.conn-pill');
          return pill && !pill.classList.contains('conn-ok');
        },
        undefined,
        { timeout: 10000 },
      );
      const restanteQueda = Math.max(0, QUEDA_MINIMA_MS - (Date.now() - inicioQueda));
      await aluno.waitForTimeout(restanteQueda);
      const duracaoQueda = Date.now() - inicioQueda;
      assert.ok(duracaoQueda >= QUEDA_MINIMA_MS, `queda de ${duracaoQueda}ms supera 2s`);

      // Durante a queda o quiz continua em curso, dos dois lados.
      assert.equal(await aluno.locator('.atv-aluno[data-modalidade="quiz"]').count(), 1);
      assert.equal(await aluno.locator('.escolha-botao.is-correta').count(), 0, 'o quiz não encerrou');
      assert.equal(await monitor.getByRole('button', { name: 'Encerrar atividade' }).count(), 1);
      const durante = await progressoNoProfessor();
      assert.equal((durante.corpo?.data ?? durante.corpo).activity.status, 'active');

      socketsBloqueados = false;
      await aluno.locator('.conn-pill.conn-ok').waitFor({ timeout: 25000 });

      // A resposta marcada localmente sobreviveu à reconexão.
      assert.equal(await aluno.locator('[data-opcao="b"]').getAttribute('aria-checked'), 'true');
      assert.equal(await aluno.locator('.escolha-resultado').getAttribute('data-resultado'), 'enviada');
      assert.equal(await aluno.locator('.escolha-botao.is-correta').count(), 0, 'o quiz não encerrou após voltar');

      // O backend manteve a atividade ativa e a resposta 'b'.
      const depois = await progressoNoProfessor();
      assert.equal(depois.status, 200);
      const dadosDepois = depois.corpo?.data ?? depois.corpo;
      assert.equal(dadosDepois.activity.status, 'active');
      const propria = (dadosDepois.students ?? []).find((item) => item.studentName === 'Ana');
      assert.ok(propria, 'a resposta da aluna segue no progresso do professor');
      assert.equal(propria.optionId, 'b');
      assert.equal(propria.status, 'answered');

      // O monitor do professor também segue com a resposta e a atividade aberta.
      assert.match(await professor.locator('aside.lam .lam-alunos tbody').innerText(), /Ana[\s\S]*Rio de Janeiro/);
      assert.equal(await monitor.getByRole('button', { name: 'Encerrar atividade' }).count(), 1);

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
  },
);
