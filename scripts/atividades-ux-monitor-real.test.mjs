// MEMÓRIA: não remover este import. Use npm test -- scripts/atividades-ux-monitor-real.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer as criarVite } from 'vite';
import { chromium } from 'playwright';

// ATIVIDADES AO VIVO contra Redis + backend reais: o professor inicia o quiz, o aluno
// entra e vê a pergunta; o monitor copia o CÓDIGO, pausa/retoma a sessão e, ao encerrar,
// mostra quantos acertaram.
const registros = [
  { f: 'nuwell/deck/1', v: 3, t: 'Monitor de atividades' },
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
      opcoes: ['Brasília', 'Rio de Janeiro'],
      indiceCorreto: 0,
    },
  },
];

let pilha;
let vite;
let navegador;
let base;
let raiz;
let professor;
let monitor;
let alunoA;
let alunoB;
let codigo;
let anteriorAmbiente;

async function entrarAluno(pagina) {
  await pagina.goto(`${base}/join/${codigo}`, { waitUntil: 'domcontentloaded' });
  const campo = pagina.getByLabel('Código da sessão');
  await campo.waitFor({ timeout: 20000 });
  await pagina.getByRole('button', { name: 'Entrar na sessão' }).click();
  await pagina.locator('.student-header .nome').waitFor({ timeout: 20000 });
  await pagina.locator('.atv-aluno[data-modalidade="quiz"]').waitFor({ timeout: 20000 });
}

async function iniciar() {
  const bloco = professor.locator('#main-preview [data-block="q"]');
  await bloco.scrollIntoViewIfNeeded();
  await bloco.getByRole('button', { name: 'Iniciar atividade' }).dispatchEvent('click');
  await monitor.waitFor();
  await monitor.locator('.lam-codigo').waitFor({ timeout: 20000 });
  const exibido = (await monitor.locator('.lam-codigo').innerText()).trim();
  assert.match(exibido, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/, 'o monitor exibe o código como XXXX-XXXX');
  return exibido;
}

async function responder(pagina, opcao) {
  await pagina.locator(`[data-opcao="${opcao}"]`).click();
  await pagina.locator('[data-enviar]').click();
  await pagina.locator('.escolha-resultado[data-resultado="enviada"]').waitFor({ timeout: 15000 });
}

async function estadoPausado() {
  return professor.evaluate(async () => {
    const { sessionStore } = await import('/src/lib/backend/sessionStore.svelte.ts');
    const { fetchLiveSessionState } = await import('/src/lib/backend/liveSessionApi.ts');
    return (await fetchLiveSessionState(sessionStore.sessionId)).paused;
  });
}

test.before(async () => {
  anteriorAmbiente = {
    raiz: process.env.NUWELL_PROJECT_ROOT,
    proxy: process.env.NUWELL_BACKEND_PROXY,
    habilitado: process.env.VITE_BACKEND_ENABLED,
    backendDir: process.env.BACKEND_DIR,
  };
  if (!process.env.BACKEND_DIR) {
    const candidato = [
      resolve(process.cwd(), '../../../nuwell-backend'),
      resolve(process.cwd(), '../../nuwell-backend'),
      resolve(process.cwd(), '../nuwell-backend'),
    ].find((caminho) => existsSync(join(caminho, 'src', 'index.js')));
    if (candidato) process.env.BACKEND_DIR = candidato;
  }
  const { portaLivre, subirPilhaBackend } = await import('./pilha-backend-real.mjs');
  const portaVite = await portaLivre();
  pilha = await subirPilhaBackend(`http://127.0.0.1:${portaVite},http://localhost:${portaVite}`);
  raiz = await mkdtemp(join(tmpdir(), 'nuwell-atividades-ux-'));
  process.env.NUWELL_PROJECT_ROOT = raiz;
  process.env.NUWELL_BACKEND_PROXY = pilha.backendUrl;
  process.env.VITE_BACKEND_ENABLED = 'true';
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
  base = `http://127.0.0.1:${vite.httpServer.address().port}`;
  navegador = await chromium.launch({ channel: 'chrome', headless: true });
  professor = await navegador.newPage({ viewport: { width: 1440, height: 1000 } });
  await professor.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (valor) => {
          window.__copiado = valor;
        },
      },
    });
  });
  const contextoA = await navegador.newContext({ viewport: { width: 390, height: 844 } });
  alunoA = await contextoA.newPage();
  const contextoB = await navegador.newContext({ viewport: { width: 390, height: 844 } });
  alunoB = await contextoB.newPage();
  await professor.goto(`${base}/?projeto=demo`, { waitUntil: 'networkidle' });
  monitor = professor.locator('aside.lam');
});

test.after(async () => {
  await navegador?.close().catch(() => {});
  await vite?.close().catch(() => {});
  await pilha?.parar();
  for (const [chave, valor] of [
    ['NUWELL_PROJECT_ROOT', anteriorAmbiente?.raiz],
    ['NUWELL_BACKEND_PROXY', anteriorAmbiente?.proxy],
    ['VITE_BACKEND_ENABLED', anteriorAmbiente?.habilitado],
    ['BACKEND_DIR', anteriorAmbiente?.backendDir],
  ]) {
    if (valor === undefined) delete process.env[chave];
    else process.env[chave] = valor;
  }
  if (raiz) await rm(raiz, { recursive: true, force: true });
});

test.afterEach(async () => {
  const encerrar = monitor?.getByRole('button', { name: 'Encerrar atividade' });
  if (encerrar && (await encerrar.count()) > 0 && (await encerrar.isVisible().catch(() => false))) {
    await encerrar.click().catch(() => {});
  }
  const fechar = monitor?.getByRole('button', { name: 'Fechar', exact: true });
  if (fechar && (await fechar.count()) > 0 && (await fechar.isVisible().catch(() => false))) {
    await fechar.click().catch(() => {});
  }
});

test('copiar código, pausar/retomar e resultado "N acertaram" no monitor', { timeout: 150000 }, async () => {
  codigo = await iniciar();

  // O código é o artefato copiado; com origem 127.0.0.1 o link não aparece.
  await monitor.getByRole('button', { name: 'Copiar código' }).click();
  const copiado = await professor.evaluate(() => window.__copiado);
  assert.equal(copiado, codigo, 'o botão copia o código formatado da sessão');
  assert.equal(await monitor.getByRole('button', { name: 'Copiar link' }).count(), 0, 'o link local não é oferecido');
  assert.match(await monitor.innerText(), /O link só funciona na máquina do professor/);

  // Roteiro de transições: o professor inicia, o aluno entra e vê o quiz.
  await entrarAluno(alunoA);
  await entrarAluno(alunoB);
  assert.equal(await alunoA.locator('.escolha-botao').count(), 2);

  // Pausar no próprio monitor: o aluno vê o aviso e o servidor confirma a pausa.
  await monitor.getByRole('button', { name: 'Pausar' }).click();
  await monitor.getByRole('button', { name: 'Retomar' }).waitFor({ timeout: 15000 });
  await alunoA.locator('[data-sessao-pausada]').waitFor({ timeout: 15000 });
  assert.equal(await estadoPausado(), true, 'o backend registra a sessão pausada');

  // Retomar pelo mesmo botão; o aluno volta a poder responder.
  await monitor.getByRole('button', { name: 'Retomar' }).click();
  await monitor.getByRole('button', { name: 'Pausar' }).waitFor({ timeout: 15000 });
  await alunoA.locator('[data-sessao-pausada]').waitFor({ state: 'hidden', timeout: 15000 });
  assert.equal(await estadoPausado(), false);

  await responder(alunoA, 'a');
  await responder(alunoB, 'b');
  await professor.waitForFunction(
    () => {
      const texto = document.querySelector('aside.lam .lam-alunos tbody')?.textContent ?? '';
      const responderam = document.querySelector('aside.lam .lam-resumo')?.textContent ?? '';
      return (
        document.querySelectorAll('aside.lam .lam-alunos tbody tr').length === 2 &&
        texto.includes('Brasília') &&
        texto.includes('Rio de Janeiro') &&
        responderam.includes('2/2')
      );
    },
    undefined,
    { timeout: 15000 },
  );

  await monitor.getByRole('button', { name: 'Encerrar atividade' }).click();
  await monitor.locator('[data-acertos]').waitFor({ timeout: 15000 });
  const acertos = (await monitor.locator('[data-acertos]').innerText()).replace(/\s+/g, ' ').trim();
  assert.equal(acertos, 'Acertaram 1/2', `o cartão de acertos conta os alunos certos (${acertos})`);
  const rodape = await monitor.locator('.lam-rodape').innerText();
  assert.match(rodape, /1 de 2 acertaram/, 'o rodapé encerrado diz quantos acertaram');
  const linhas = await monitor.locator('.lam-alunos tbody tr').allInnerTexts();
  assert.equal(linhas.length, 2);
  assert.match(linhas.join('\n'), /Sim/);
  assert.match(linhas.join('\n'), /Não/);
});
