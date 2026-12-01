// MEMÓRIA: não remover este import. Execute via npm test -- scripts/sessao-ao-vivo-configuracoes-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer as criarVite } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao } from './aguardar.mjs';
import { portaLivre, subirPilhaBackend } from './pilha-backend-real.mjs';

// SESSÃO AO VIVO EM CONFIGURAÇÕES: professor pausa/retoma, desconecta alunos e
// gera um código novo pelo diálogo real, contra Redis + backend reais e com
// ACTIVITY_AUTH=enforce (o aluno não consegue enviar enquanto pausado).

const registros = [
  { f: 'nuwell/deck/1', v: 3, t: 'Sessão ao vivo nas configurações' },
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

function diretorioBackend() {
  const candidatos = [
    process.env.BACKEND_DIR,
    resolve(process.cwd(), '../sessao-be'),
    resolve(process.cwd(), '../../nuwell-backend'),
    resolve(process.cwd(), '../nuwell-backend'),
  ].filter(Boolean);
  for (const candidato of candidatos) {
    if (existsSync(join(candidato, 'src', 'index.js'))) return candidato;
  }
  throw new Error('Backend real não encontrado');
}

let pilha;
let vite;
let navegador;
let base;
let raiz;
let professor;
let aluno;
let monitor;
let codigo;
let dialog;
const erros = [];
let anteriorAmbiente;

async function entrarAluno(pagina, codigoSessao) {
  await pagina.goto(`${base}/join/${codigoSessao}`, { waitUntil: 'domcontentloaded' });
  const campo = pagina.getByLabel('Código da sessão');
  await campo.waitFor({ timeout: 20000 });
  assert.equal(await campo.inputValue(), codigoSessao, 'o código vem preenchido do caminho /join/<código>');
  await pagina.getByRole('button', { name: 'Entrar na sessão' }).click();
  await pagina.locator('.student-header .nome').waitFor({ timeout: 20000 });
  return (await pagina.locator('.student-header .nome').innerText()).trim();
}

async function iniciarQuiz() {
  const bloco = professor.locator('#main-preview [data-block="q"]');
  await bloco.scrollIntoViewIfNeeded();
  await bloco.getByRole('button', { name: 'Iniciar atividade' }).dispatchEvent('click');
  await monitor.locator('.lam-codigo').waitFor({ timeout: 15000 });
  const valor = (await monitor.locator('.lam-codigo').innerText()).trim().replace(/-/g, '');
  assert.match(valor, /^[A-HJ-NP-Z2-9]{8}$/);
  return valor;
}

async function abrirConfiguracoesAoVivo() {
  if (!(await dialog.isVisible())) await professor.locator('.settings-button').click();
  await dialog.locator('[data-global-section="live"]').click();
  await dialog.locator('#global-live-session').waitFor({ state: 'visible', timeout: 15000 });
  await dialog.getByRole('button', { name: 'Pausar sessão', exact: true }).waitFor({ timeout: 15000 });
}

test.before(async () => {
  anteriorAmbiente = {
    raiz: process.env.NUWELL_PROJECT_ROOT,
    proxy: process.env.NUWELL_BACKEND_PROXY,
    habilitado: process.env.VITE_BACKEND_ENABLED,
  };
  const portaBackend = await portaLivre();
  raiz = await mkdtemp(join(tmpdir(), 'nuwell-sessao-config-'));
  process.env.NUWELL_PROJECT_ROOT = raiz;
  process.env.VITE_BACKEND_ENABLED = 'true';
  await mkdir(join(raiz, 'projetos', 'demo'), { recursive: true });
  await writeFile(
    join(raiz, 'projetos', 'demo', 'deck.ndjson'),
    registros.map((registro) => JSON.stringify(registro)).join('\n') + '\n',
  );
  vite = await criarVite({
    logLevel: 'error',
    cacheDir: join(raiz, '.vite'),
    server: {
      hmr: false,
      port: 0,
      host: '127.0.0.1',
      proxy: {
        '/api': { target: `http://127.0.0.1:${portaBackend}`, changeOrigin: true },
        '/socket.io': { target: `http://127.0.0.1:${portaBackend}`, changeOrigin: true, ws: true },
      },
    },
  });
  await vite.listen();
  base = `http://127.0.0.1:${vite.httpServer.address().port}`;
  pilha = await subirPilhaBackend(base, { port: portaBackend });
  navegador = await chromium.launch({ channel: 'chrome', headless: true });
  professor = await navegador.newPage({ viewport: { width: 1440, height: 1000 } });
  const contextoAluno = await navegador.newContext({ viewport: { width: 360, height: 800 } });
  aluno = await contextoAluno.newPage();
  professor.on('pageerror', (erro) => erros.push(`professor: ${erro.stack || erro.message}`));
  aluno.on('pageerror', (erro) => erros.push(`aluno: ${erro.stack || erro.message}`));
  await professor.goto(`${base}/?projeto=demo`, { waitUntil: 'networkidle' });
  monitor = professor.locator('aside.lam');
  dialog = professor.locator('dialog[data-janela="global-settings"]');
});

test.after(async () => {
  await navegador?.close().catch(() => {});
  await vite?.close().catch(() => {});
  await pilha?.parar();
  for (const [chave, valor] of [
    ['NUWELL_PROJECT_ROOT', anteriorAmbiente?.raiz],
    ['NUWELL_BACKEND_PROXY', anteriorAmbiente?.proxy],
    ['VITE_BACKEND_ENABLED', anteriorAmbiente?.habilitado],
  ]) {
    if (valor === undefined) delete process.env[chave];
    else process.env[chave] = valor;
  }
  if (raiz) await rm(raiz, { recursive: true, force: true });
});

test('está em enforce (o teste prova que aluno pausado não envia)', () => {
  assert.equal(
    process.env.ACTIVITY_AUTH,
    'enforce',
    'rode com ACTIVITY_AUTH=enforce (npm run test:enforce mostra o comando)',
  );
});

test(
  'professor pausa, retoma, desconecta e gera novo código; aluno vê o aviso e não envia pausado',
  { timeout: 180000 },
  async () => {
    codigo = await iniciarQuiz();
    const nomeAntigo = await entrarAluno(aluno, codigo);
    await aluno.locator('.atv-aluno[data-modalidade="quiz"]').waitFor({ timeout: 20000 });

    const { ANIMAL_NAMES } = await import(pathToFileURL(join(diretorioBackend(), 'src', 'lib', 'animalNames.js')).href);
    assert.ok(ANIMAL_NAMES.includes(nomeAntigo), `o aluno ganhou nome de animal (${nomeAntigo})`);

    // O monitor flutua sobre o cabeçalho; o professor o esconde antes de abrir as configurações.
    await professor.evaluate(async () => {
      const { liveActivityStore } = await import('/src/lib/backend/liveActivityStore.svelte.ts');
      liveActivityStore.alternarMonitor();
    });
    await monitor.waitFor({ state: 'hidden', timeout: 10000 });

    await abrirConfiguracoesAoVivo();
    assert.equal(
      (await dialog.locator('#global-live-session-code').innerText()).trim(),
      codigo,
      'as configurações mostram o código da sessão ativa',
    );

    // Pausar pelo diálogo real.
    await dialog.getByRole('button', { name: 'Pausar sessão', exact: true }).click();
    await dialog.locator('[data-live-session-state="paused"]').waitFor({ timeout: 15000 });
    await aguardarCondicao(
      aluno,
      () => document.querySelector('[data-sessao-pausada]')?.textContent?.includes('Sessão pausada pelo professor'),
      undefined,
      { timeout: 15000, mensagem: 'o aluno não viu o aviso de sessão pausada' },
    );
    assert.equal(
      await aluno.locator('[data-opcao="b"]').isDisabled(),
      true,
      'as alternativas ficam desabilitadas enquanto a sessão está pausada',
    );

    const recusa = await aluno.evaluate(async () => {
      const { sessionStore } = await import('/src/lib/backend/sessionStore.svelte.ts');
      const resposta = await fetch(`/api/live-activity/${encodeURIComponent(sessionStore.sessionId)}/progress`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionStore.authToken}`,
        },
        body: JSON.stringify({
          kind: 'quiz.multiple-choice',
          activityId: 'x',
          studentId: 'x',
          studentName: 'Aluno',
          action: 'answer',
          optionId: 'b',
        }),
      });
      return { status: resposta.status, body: await resposta.json() };
    });
    assert.equal(recusa.status, 409, `envio pausado deveria ser recusado: ${JSON.stringify(recusa)}`);
    assert.equal(recusa.body?.error?.code, 'E_SESSION_PAUSED');

    // Retomar: o aviso some e o envio volta a funcionar.
    await dialog.getByRole('button', { name: 'Retomar sessão', exact: true }).click();
    await aguardarCondicao(
      aluno,
      () => !document.querySelector('[data-sessao-pausada]') && !document.querySelector('[data-opcao="b"]')?.disabled,
      undefined,
      { timeout: 15000, mensagem: 'o aluno não foi liberado depois de retomar' },
    );
    await aluno.locator('[data-opcao="b"]').click();
    await aluno.locator('[data-enviar]').click();
    await aluno.locator('.escolha-resultado[data-resultado="enviada"]').waitFor({ timeout: 15000 });

    // Desconectar alunos: confirmação inline e contagem visível.
    await dialog.locator('#global-live-session-disconnect').click();
    await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await aguardarCondicao(
      professor,
      () => /aluno\(s\) desconectado/.test(document.querySelector('[data-live-session-message]')?.textContent ?? ''),
      undefined,
      { timeout: 15000, mensagem: 'a contagem de alunos desconectados não apareceu' },
    );
    await aluno.getByRole('button', { name: 'Entrar na sessão' }).waitFor({ timeout: 25000 });

    // Reentrada em um "dispositivo novo": identidade limpa, outro nome de animal.
    await aluno.evaluate(() => {
      for (const armazenamento of [localStorage, sessionStorage]) {
        for (const chave of Object.keys(armazenamento)) {
          if (chave === 'nuwell-student-id' || chave.startsWith('nuwell-student-session:')) {
            armazenamento.removeItem(chave);
          }
        }
      }
    });
    await aluno.reload({ waitUntil: 'domcontentloaded' });
    const campoAluno = aluno.getByLabel('Código da sessão');
    await campoAluno.waitFor({ timeout: 20000 });
    await campoAluno.fill(codigo);
    await aluno.getByRole('button', { name: 'Entrar na sessão' }).click();
    await aluno.locator('.student-header .nome').waitFor({ timeout: 20000 });
    const nomeNovo = (await aluno.locator('.student-header .nome').innerText()).trim();
    assert.ok(ANIMAL_NAMES.includes(nomeNovo), `o aluno reentrou com nome de animal (${nomeNovo})`);
    assert.notEqual(nomeNovo, nomeAntigo, 'a identidade nova recebe outro animal');
    await aluno.locator('.atv-aluno[data-modalidade="quiz"]').waitFor({ timeout: 20000 });

    // Gerar novo código: confirmação inline, troca a sessão do professor e o monitor mostra o código novo.
    await dialog.locator('#global-live-session-restart').click();
    await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await aguardarCondicao(
      professor,
      () => /Novo código gerado/.test(document.querySelector('[data-live-session-message]')?.textContent ?? ''),
      undefined,
      { timeout: 20000, mensagem: 'o novo código não foi confirmado no diálogo' },
    );
    const codigoNovo = (await dialog.locator('#global-live-session-code').innerText()).trim().replace(/-/g, '');
    assert.match(codigoNovo, /^[A-HJ-NP-Z2-9]{8}$/);
    assert.notEqual(codigoNovo, codigo);
    await dialog.getByRole('button', { name: 'Fechar configurações globais' }).click();
    await dialog.waitFor({ state: 'hidden', timeout: 10000 });
    // A atividade migrou para o código novo e o monitor continua aberto, sem precisar reabrir.
    await monitor.locator('.lam-codigo').waitFor({ timeout: 10000 });
    await aguardarCondicao(
      professor,
      (esperado) =>
        (document.querySelector('aside.lam .lam-codigo')?.textContent ?? '').trim().replace(/-/g, '') === esperado,
      codigoNovo,
      { timeout: 10000, mensagem: 'o monitor continuou mostrando o código antigo' },
    );

    // A atividade ativa acompanha o código novo: um aluno que entra nele vê o quiz.
    const alunoNovo = await (await navegador.newContext({ viewport: { width: 360, height: 800 } })).newPage();
    await entrarAluno(alunoNovo, codigoNovo);
    await alunoNovo.locator('.atv-aluno[data-modalidade="quiz"]').waitFor({
      timeout: 20000,
    });
    await alunoNovo.close();

    // O código antigo não entra mais: a UI mostra o 410 e o backend confirma E_SESSION_ENDED.
    await aluno.getByRole('button', { name: 'Entrar na sessão' }).waitFor({ timeout: 25000 });
    await aluno.getByLabel('Código da sessão').fill(codigo);
    await aluno.getByRole('button', { name: 'Entrar na sessão' }).click();
    await aguardarCondicao(
      aluno,
      () => /encerrada pelo professor/i.test(document.querySelector('.gate-error')?.textContent ?? ''),
      undefined,
      { timeout: 20000, mensagem: 'a tela do aluno não avisou que o código antigo foi encerrado' },
    );

    const respostaAntiga = await fetch(`${pilha.backendUrl}/api/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: codigo,
        role: 'student',
        scope: 'session',
        studentKey: 'aluno-codigo-antigo-123',
      }),
    });
    const corpoAntigo = await respostaAntiga.json();
    assert.equal(respostaAntiga.status, 410, JSON.stringify(corpoAntigo));
    assert.equal(corpoAntigo?.error?.code, 'E_SESSION_ENDED');

    assert.deepEqual(erros, [], `erros de página inesperados:\n${erros.join('\n')}`);
  },
);
