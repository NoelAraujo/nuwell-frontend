// Caso do grupo app (veio de scripts/atividade-mobile-browser.test.mjs).
// MEMÓRIA: não remover este import. Execute via npm test -- scripts/atividade-mobile-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { entrarComoAluno } from '../lib/aluno-entrada.mjs';
import { subirEditor, abrirNavegador, raizDaSessao } from '../lib/sessao-de-teste.mjs';

// Tela REAL do aluno (`/join` → `StudentSessionShell`), não a prévia do estúdio.
// O backend é simulado no próprio navegador com `page.route`; os componentes e o
// CSS são os de produção. Cobre as cinco telas de atividade em 320/360/390 px:
// sem overflow horizontal e com os controles de resposta visíveis e clicáveis.

const CODIGO = 'ASTRO12';
const LARGURAS = [320, 360, 390];
const CENARIOS = ['quiz', 'votacao', 'resposta-aberta', 'digitacao', 'reconstrucao'];
const ALTURA = 800;

const registroDeck = [
  { f: 'nuwell/deck/1', v: 3, t: 'Astronomia' },
  {
    i: 's1',
    T: 'slide',
    d: { categoria: 'Astronomia', rodape: '' },
    g: { base: 'coluna', areas: [['t']], linhas: [1], colunas: [1], rolagem: true },
  },
  { i: 't', T: 'texto', d: { texto: 'Sistema Solar' } },
];

let servidor;
let navegador;
let base;
let raiz;
let anteriorRaiz;
let anteriorBackend;

function tokenAluno() {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'student',
      sessionId: CODIGO,
      exp: Math.floor(Date.now() / 1000) + 600,
    }),
  ).toString('base64url');
  return `header.${payload}.assinatura`;
}

const KIND_DO_CENARIO = {
  quiz: 'quiz.multiple-choice',
  votacao: 'poll.multiple-choice',
  'resposta-aberta': 'open-response.text',
};

function progressoInterativo(cenario) {
  const comum = {
    sessionId: CODIGO,
    sessionCode: CODIGO,
    lessonId: null,
    slideId: 'astronomia-1',
    slideTitle: 'Sistema Solar',
    activityKey: 'astro-1',
    durationSeconds: 600,
    maxStudents: 45,
    startedAt: Date.now() - 1000,
    endsAt: Date.now() + 600_000,
    status: 'active',
  };
  if (cenario === 'quiz') {
    return {
      activity: {
        ...comum,
        id: 'quiz-1',
        activityType: 'quiz',
        kind: 'quiz.multiple-choice',
        title: 'Quiz de astronomia',
        payload: {
          activityKey: 'astro-1',
          question: 'Qual é o maior planeta do Sistema Solar?',
          options: [
            { id: 'a', text: 'Júpiter' },
            { id: 'b', text: 'Saturno' },
            { id: 'c', text: 'Netuno' },
          ],
        },
      },
      students: [],
      summary: { optionCounts: {}, totalAnswered: 0, totalStudents: 0 },
    };
  }
  if (cenario === 'votacao') {
    return {
      activity: {
        ...comum,
        id: 'votacao-1',
        activityType: 'pool',
        kind: 'poll.multiple-choice',
        title: 'Votação de astronomia',
        payload: {
          activityKey: 'astro-1',
          question: 'Qual planeta você visitaria primeiro?',
          options: [
            { id: 'a', text: 'Marte' },
            { id: 'b', text: 'Saturno' },
          ],
        },
      },
      students: [],
      summary: { optionCounts: {}, totalAnswered: 0, totalStudents: 0 },
    };
  }
  return {
    activity: {
      ...comum,
      id: 'aberta-1',
      activityType: 'open-response',
      kind: 'open-response.text',
      title: 'Resposta aberta de astronomia',
      payload: {
        activityKey: 'astro-1',
        prompt: 'Explique por que Plutão deixou de ser classificado como planeta.',
        maxLength: 500,
        allowImage: true,
      },
    },
    responses: [],
    summary: { totalResponses: 0, typingStudents: 0, connectedStudents: 1, totalStudents: 1 },
  };
}

function progressoCodigo(cenario) {
  const modo = cenario === 'digitacao' ? 'typing' : 'reconstruction';
  const sourceCode = modo === 'typing' ? 'print("astro")\n' : 'const a = 1;\nconst b = 2;\nconsole.log(a + b);\n';
  const totalLines = sourceCode.trimEnd().split('\n').length;
  const linguagem = modo === 'typing' ? 'python' : 'javascript';
  return {
    activity: {
      id: `codigo-${modo}`,
      sessionId: CODIGO,
      sessionCode: CODIGO,
      activityType: 'code',
      kind: `code.${modo}`,
      title: 'Código de astronomia',
      payload: {
        language: linguagem,
        sourceCode,
        displayTextContent: sourceCode,
        typingTextContent: sourceCode,
        totalLines,
        unit: modo === 'typing' ? 'chars' : 'items',
      },
      lessonId: null,
      slideId: 'astronomia-1',
      slideTitle: 'Código',
      language: linguagem,
      sourceCode,
      displayTextContent: sourceCode,
      typingTextContent: sourceCode,
      mode: modo,
      totalLines,
      durationSeconds: 600,
      startedAt: Date.now() - 1000,
      endsAt: Date.now() + 600_000,
      status: 'active',
    },
    students: [],
    summary: { connected: 1, completed: 0, total: 1, averageProgress: 0 },
  };
}

function respostaJson(route, status, corpo) {
  return route.fulfill({
    status,
    contentType: 'application/json; charset=utf-8',
    body: JSON.stringify(corpo),
  });
}

const sucesso = (route, data) => respostaJson(route, 200, { success: true, data });
const falha = (route, status, code, message) =>
  respostaJson(route, status, {
    success: false,
    error: { code, message },
  });

async function prepararRede(contexto, cenario) {
  await contexto.route('**/api/**', async (route) => {
    const requisicao = route.request();
    const url = new URL(requisicao.url());
    const caminho = url.pathname;
    const metodo = requisicao.method();

    if (caminho === '/api/auth') {
      return sucesso(route, { token: tokenAluno(), expiresIn: 600 });
    }
    if (caminho === `/api/live-activity/${CODIGO}/student/rename`) {
      // O backend real responde sem envelope: { success, name }.
      return respostaJson(route, 200, { success: true, name: 'Ada' });
    }
    if (caminho.startsWith('/api/code-activity/') && caminho.endsWith('/progress')) {
      if (cenario === 'digitacao' || cenario === 'reconstrucao') {
        return sucesso(route, progressoCodigo(cenario));
      }
      return falha(route, 404, 'E_NOT_FOUND', 'Sem atividade de código.');
    }
    if (caminho.startsWith('/api/live-activity/') && caminho.endsWith('/progress')) {
      if (metodo === 'GET') {
        const kind = url.searchParams.get('kind');
        if (kind === KIND_DO_CENARIO[cenario]) return sucesso(route, progressoInterativo(cenario));
        return falha(route, 404, 'E_NOT_FOUND', 'Nenhuma atividade deste tipo.');
      }
      return sucesso(route, progressoInterativo(cenario));
    }
    if (caminho === '/api/status') {
      return sucesso(route, { servico: 'nuwell', protocol: 1 });
    }
    return falha(route, 404, 'E_NOT_FOUND', 'Rota simulada sem resposta.');
  });
  await contexto.route('**/socket.io/**', (route) => route.abort());
}

async function abrirAluno(contexto) {
  const pagina = await contexto.newPage();
  const erros = [];
  pagina.on('pageerror', (erro) => erros.push(erro.stack || erro.message));
  await pagina.goto(`${base}/join?code=${CODIGO}`, { waitUntil: 'domcontentloaded' });
  await entrarComoAluno(pagina, 'Ada');
  return { pagina, erros };
}

async function esperarAluno(pagina, seletor) {
  try {
    await pagina.locator(seletor).waitFor({ timeout: 20_000 });
  } catch (erro) {
    const texto = await pagina
      .locator('.student-shell')
      .innerText()
      .catch(() => '<sem shell>');
    throw new Error(`Aluno sem ${seletor}. Tela: ${texto}\n${erro.message}`, { cause: erro });
  }
}

async function conferirSemOverflow(pagina, largura, rotulo) {
  const medidas = await pagina.evaluate(() => {
    const shell = document.querySelector('.student-shell');
    return {
      janela: window.innerWidth,
      documento: document.documentElement.scrollWidth,
      corpo: document.body.scrollWidth,
      shell: shell ? { larguraVisivel: shell.clientWidth, larguraTotal: shell.scrollWidth } : null,
    };
  });
  assert.ok(medidas.documento <= largura + 1, `${rotulo}: documento estoura (${medidas.documento} > ${largura})`);
  assert.ok(medidas.corpo <= largura + 1, `${rotulo}: body estoura (${medidas.corpo} > ${largura})`);
  if (medidas.shell) {
    assert.ok(
      medidas.shell.larguraTotal <= medidas.shell.larguraVisivel + 1,
      `${rotulo}: shell estoura (${medidas.shell.larguraTotal} > ${medidas.shell.larguraVisivel})`,
    );
  }
}

async function conferirElemento(locator, largura, rotulo, { clicavel = false } = {}) {
  await locator.scrollIntoViewIfNeeded();
  const caixa = await locator.boundingBox();
  assert.ok(caixa && caixa.width > 0 && caixa.height > 0, `${rotulo}: sem caixa visível`);
  assert.ok(caixa.x >= -0.5, `${rotulo}: começa fora da tela (x=${caixa.x})`);
  assert.ok(
    caixa.x + caixa.width <= largura + 1,
    `${rotulo}: termina fora da tela (${caixa.x + caixa.width} > ${largura})`,
  );
  assert.equal(await locator.isVisible(), true, `${rotulo}: não está visível`);
  if (clicavel) {
    assert.equal(await locator.isEnabled(), true, `${rotulo}: está desabilitado`);
    await locator.click();
  }
}

async function conferirQuizOuVotacao(pagina, largura, cenario) {
  await esperarAluno(pagina, `.atv-aluno[data-modalidade="${cenario === 'quiz' ? 'quiz' : 'votacao'}"]`);
  await conferirSemOverflow(pagina, largura, cenario);
  const opcoes = pagina.locator('.escolha-botao');
  const esperadas = cenario === 'quiz' ? 3 : 2;
  assert.equal(await opcoes.count(), esperadas, `${cenario}: alternativas`);
  for (let indice = 0; indice < esperadas; indice += 1) {
    const opcao = opcoes.nth(indice);
    await conferirElemento(opcao, largura, `${cenario} alternativa ${indice + 1}`, { clicavel: true });
    assert.equal(
      await opcao.getAttribute('aria-checked'),
      'true',
      `${cenario}: clique marcou a alternativa ${indice + 1}`,
    );
  }
  // Tocar só marca a alternativa; a resposta só conta depois de "Enviar resposta".
  assert.equal(await pagina.locator('.escolha-resultado').count(), 0, `${cenario}: marcar não envia`);
  const enviar = pagina.locator('[data-enviar]');
  await conferirElemento(enviar, largura, `${cenario} enviar`, { clicavel: true });
  await pagina.locator('.escolha-resultado[data-resultado="enviada"]').waitFor({ timeout: 10_000 });
}

async function conferirRespostaAberta(pagina, largura) {
  await esperarAluno(pagina, '.atv-aluno[data-modalidade="resposta-aberta"]');
  await conferirSemOverflow(pagina, largura, 'resposta-aberta');
  const texto = pagina.locator('#aberta-texto');
  await conferirElemento(texto, largura, 'resposta-aberta textarea');
  await texto.fill('Plutão é pequeno e não limpa a vizinhança da sua órbita.');
  const enviar = pagina.locator('.aberta-enviar');
  await conferirElemento(enviar, largura, 'resposta-aberta enviar', { clicavel: true });
  await pagina.locator('.aberta-resultado[data-resultado="enviada"]').waitFor({ timeout: 10_000 });
}

async function conferirDigitacao(pagina, largura) {
  await esperarAluno(pagina, '.typing-activity');
  await conferirSemOverflow(pagina, largura, 'digitação');
  await conferirElemento(pagina.locator('.typing-toolbar'), largura, 'digitação toolbar');
  const palco = pagina.locator('.code-stage');
  await conferirElemento(palco, largura, 'digitação palco', { clicavel: true });
  await pagina.keyboard.type('p');
  await pagina.locator('.char-typed').first().waitFor({ timeout: 10_000 });
  assert.ok((await pagina.locator('.char-typed').count()) > 0, 'digitação: a tecla chega ao código');
}

async function conferirReconstrucao(pagina, largura) {
  await esperarAluno(pagina, '.reconstruction-activity');
  await conferirSemOverflow(pagina, largura, 'reconstrução');
  await conferirElemento(pagina.locator('.reconstruction-toolbar'), largura, 'reconstrução toolbar');
  const mover = pagina.locator('.move-btn:not(:disabled)').first();
  assert.ok((await mover.count()) > 0, 'reconstrução: há linha móvel');
  await conferirElemento(mover, largura, 'reconstrução mover', { clicavel: true });
  const verificar = pagina.getByRole('button', { name: 'Verificar' });
  await conferirElemento(verificar, largura, 'reconstrução verificar', { clicavel: true });
  // O embaralhamento é aleatório: com 3 linhas, um único movimento pode já deixar tudo na ordem certa.
  // Nesse caso o verificar conclui a atividade e a tela de resultados SUBSTITUI a reconstrução (o
  // banner e o botão somem). Os dois desfechos são válidos; esperar só o banner era uma corrida.
  const desfecho = pagina.locator('.verify-banner, .results-card').first();
  // O motor de reconstrução nasce num efeito do Svelte; num primeiro carregamento
  // lento o clique pode chegar antes de `engine` existir. Repetir o clique é
  // inofensivo (verificar de novo) e evita depender do tempo de hidratação.
  try {
    await desfecho.waitFor({ timeout: 3000 });
  } catch {
    await verificar.click();
    await desfecho.waitFor({ timeout: 10_000 });
  }
}

describe('atividade-mobile', () => {
  test.before(async () => {
    anteriorRaiz = process.env.NUWELL_PROJECT_ROOT;
    anteriorBackend = process.env.VITE_BACKEND_ENABLED;
    process.env.VITE_BACKEND_ENABLED = 'true';
    raiz = await raizDaSessao();
    process.env.NUWELL_PROJECT_ROOT = raiz;
    await mkdir(join(raiz, 'projetos', 'demo'), { recursive: true });
    await writeFile(
      join(raiz, 'projetos', 'demo', 'deck.ndjson'),
      registroDeck.map((r) => JSON.stringify(r)).join('\n') + '\n',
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
    if (anteriorBackend === undefined) delete process.env.VITE_BACKEND_ENABLED;
    else process.env.VITE_BACKEND_ENABLED = anteriorBackend;
    await rm(raiz, { recursive: true, force: true });
  });

  for (const largura of LARGURAS) {
    test(
      `tela real do aluno em ${largura}px: quiz, votação, resposta aberta, digitação e reconstrução`,
      { timeout: 240_000 },
      async () => {
        for (const cenario of CENARIOS) {
          const contexto = await navegador.newContext({ viewport: { width: largura, height: ALTURA } });
          try {
            await prepararRede(contexto, cenario);
            const { pagina, erros } = await abrirAluno(contexto);
            if (cenario === 'quiz' || cenario === 'votacao') {
              await conferirQuizOuVotacao(pagina, largura, cenario);
            } else if (cenario === 'resposta-aberta') {
              await conferirRespostaAberta(pagina, largura);
            } else if (cenario === 'digitacao') {
              await conferirDigitacao(pagina, largura);
            } else {
              await conferirReconstrucao(pagina, largura);
            }
            await conferirSemOverflow(pagina, largura, `${cenario} (final)`);
            assert.deepEqual(erros, [], `${cenario}@${largura}px: sem erros de página`);
          } finally {
            await contexto.close();
          }
        }
      },
    );
  }
});
