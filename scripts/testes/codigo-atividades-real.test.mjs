// MEMÓRIA: não remover este import. Execute via npm test -- scripts/codigo-atividades-real.test.mjs.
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
  { f: 'nuwell/deck/1', v: 3, t: 'Atividades de código ao vivo' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Código', rodape: '' },
    g: { base: 'coluna', areas: [['c']], linhas: [1], colunas: [1], rolagem: true },
  },
  {
    i: 'c',
    T: 'codigo',
    d: { codigo: 'let a = 1;\nlet b = 2;\nconsole.log(a + b);', linguagem: 'javascript', titulo: 'Soma JS' },
  },
];

test('atividades de código reais: digitação e reconstrução, professor × aluno', { timeout: 240000 }, async () => {
  const portaVite = await portaLivre();
  const pilha = await subirPilhaBackend(`http://127.0.0.1:${portaVite},http://localhost:${portaVite}`);
  const raiz = await mkdtemp(join(tmpdir(), 'nuwell-codigo-atividades-real-'));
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
    const professor = await navegador.newPage({ viewport: { width: 1440, height: 960 } });
    const aluno = await navegador.newPage({ viewport: { width: 1024, height: 768 } });
    const errosProfessor = [];
    const errosAluno = [];
    professor.on('pageerror', (e) => errosProfessor.push(e.stack || e.message));
    aluno.on('pageerror', (e) => errosAluno.push(e.stack || e.message));

    await professor.goto(`${base}/?projeto=demo`, { waitUntil: 'networkidle' });
    // O acompanhamento vive no palco do editor: a apresentação não projeta o monitor.
    const monitor = professor.locator('aside.code-activity-monitor');
    const iniciar = async (rotulo) => {
      await professor.locator('#main-preview .deck-code-menu-trigger').click();
      await professor.getByRole('menuitem', { name: rotulo }).click();
      await monitor.waitFor();
      const mostrar = monitor.getByRole('button', { name: 'Mostrar' });
      if ((await mostrar.count()) > 0 && (await mostrar.isVisible())) await mostrar.click();
      try {
        await monitor.locator('.cam-session-code').waitFor({ timeout: 15000 });
      } catch (erro) {
        const texto = await monitor.innerText().catch(() => '<sem monitor>');
        throw new Error(
          `Monitor sem código (${rotulo}). Texto:\n${texto}\nBackend:\n${pilha.logs()}\n${erro.message}`,
          { cause: erro },
        );
      }
      return (await monitor.locator('.cam-session-code').innerText()).trim().replace(/-/g, '');
    };
    const esperarPercentual = async () => {
      await professor.waitForFunction(
        () => {
          const no = document.querySelector('aside.code-activity-monitor .cam-percent');
          return no && /\(([1-9][0-9]*)%\)/.test(no.textContent ?? '');
        },
        undefined,
        { timeout: 20000 },
      );
    };
    const esperarAluno = async (seletor) => {
      try {
        await aluno.locator(seletor).waitFor({ timeout: 15000 });
      } catch (erro) {
        const texto = await aluno
          .locator('.student-shell')
          .innerText()
          .catch(() => '<sem shell>');
        throw new Error(`Aluno sem ${seletor}. Tela: ${texto}\nBackend:\n${pilha.logs()}\n${erro.message}`, {
          cause: erro,
        });
      }
    };

    /** Encerrada, o aluno volta à tela da aula e abre o resultado quando quiser. */
    const verResultado = async () => {
      await aluno.getByRole('button', { name: 'Ver resultado da atividade' }).click({ timeout: 15000 });
      await aluno.locator('.results-card').waitFor({ timeout: 15000 });
      await aluno.getByRole('button', { name: 'Voltar para a aula' }).click();
    };

    // ---------- Digitação ----------
    const codigoDigitacao = await iniciar('Iniciar digitação');
    assert.match(codigoDigitacao, /^[A-Z0-9]{8}$/);
    assert.match(
      await monitor
        .locator('.cam-title')
        .innerText()
        .catch(() => ''),
      /digita|Soma JS/i,
    );

    await aluno.goto(`${base}/join?code=${codigoDigitacao}`, { waitUntil: 'domcontentloaded' });
    await entrarComoAluno(aluno, 'Carlos');
    await esperarAluno('.typing-activity');

    await aluno.locator('.typing-hidden-input').focus();
    await aluno.keyboard.type('let a = 1;');
    await esperarPercentual();
    await professor.waitForFunction(
      () =>
        document.querySelector('aside.code-activity-monitor tbody')?.textContent?.includes('Carlos'),
      undefined,
      { timeout: 15000 },
    );
    assert.equal(
      (await monitor.locator('.cam-student-name-text').first().innerText()).trim(),
      'Carlos',
      'o monitor mostra o nome real digitado pelo aluno',
    );

    await monitor.getByRole('button', { name: 'Encerrar atividade' }).click();
    await verResultado();
    await monitor.getByRole('button', { name: 'Fechar', exact: true }).click();

    // ---------- Reconstrução ----------
    const codigoReconstrucao = await iniciar('Iniciar reconstrução');
    assert.equal(codigoReconstrucao, codigoDigitacao, 'a mesma sessão continua no monitor');
    await esperarAluno('.reconstruction-activity');

    const mover = aluno.locator('.move-btn:not(:disabled)').first();
    assert.ok((await mover.count()) > 0, 'há linha móvel na reconstrução');
    await mover.click();
    const verificar = aluno.getByRole('button', { name: 'Verificar' });
    await verificar.click();
    // O embaralhamento é aleatório: se um único movimento já deixa as linhas na ordem certa, o verificar
    // conclui a atividade e a tela de resultados SUBSTITUI a reconstrução (banner e botão somem).
    // Os dois desfechos são válidos; esperar só o banner era uma corrida.
    const desfecho = aluno.locator('.verify-banner, .results-card').first();
    try {
      await desfecho.waitFor({ timeout: 3000 });
    } catch {
      // O motor de reconstrução nasce num efeito do Svelte; repetir o clique
      // é inofensivo e evita depender do tempo de hidratação.
      await verificar.click();
      await desfecho.waitFor({ timeout: 10000 });
    }
    await professor.waitForFunction(
      () =>
        document.querySelector('aside.code-activity-monitor tbody')?.textContent?.includes('Carlos'),
      undefined,
      { timeout: 15000 },
    );
    assert.match(
      await monitor.locator('.cam-percent').first().innerText(),
      /\d+%/,
      'o aluno aparece no monitor com progresso',
    );

    await monitor.getByRole('button', { name: 'Encerrar atividade' }).click();
    await verResultado();

    // ---------- Início pela apresentação: o aluno recebe, o monitor não é projetado ----------
    await monitor.getByRole('button', { name: 'Fechar', exact: true }).click();
    await professor.getByRole('button', { name: 'Apresentar' }).click();
    const apresentacao = professor.locator('#presentation-dialog[open]');
    await apresentacao.waitFor();
    await apresentacao.locator('.deck-code-menu-trigger').click();
    await apresentacao.getByRole('menuitem', { name: 'Iniciar digitação' }).click();
    await esperarAluno('.typing-activity');
    assert.equal(await apresentacao.locator('.code-activity-monitor').count(), 0);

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
