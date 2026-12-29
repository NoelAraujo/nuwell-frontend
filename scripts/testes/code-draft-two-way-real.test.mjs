// MEMÓRIA: não remover este import. Execute via npm test -- scripts/code-draft-two-way-real.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as criarVite } from 'vite';
import { chromium } from 'playwright';
import { portaLivre, subirPilhaBackend } from '../lib/pilha-backend-real.mjs';
import { entrarComoAluno } from '../lib/aluno-entrada.mjs';

// ACEITE REAL DA EDIÇÃO LIVRE: três contextos de navegador (professor, aluno A e
// aluno B), Redis/backend reais e a interface completa. O aluno A tem o upgrade
// WebSocket bloqueado no próprio BrowserContext e fica em polling; o aluno B
// faz upgrade. Nos dois transports o mesmo roteiro precisa provar os dois
// sentidos: rascunho do aluno chega ao painel e correção do professor chega ao
// editor do aluno, inclusive depois de devolver o controle.
//
// Rode com `ACTIVITY_AUTH=enforce npm test -- scripts/code-draft-two-way-real.test.mjs`.
// Nada de rascunho é lido/escrito por HTTP no teste: as únicas chamadas são as
// da própria interface. As respostas de GET são observadas para provar que o
// servidor criou/carregou o documento com o código inicial e o aluno como
// editor; as de PATCH, só como sinal de que o debounce foi confirmado.

const CODIGO_INICIAL = ['function soma(a, b) {', '  // TODO: retornar a soma', '  return 0;', '}'].join('\n');

const RASCUNHO_A = ['function soma(a, b) {', '  // rascunho A via polling', '  return a - b;', '}'].join('\n');
const CORRECAO_A = ['function soma(a, b) {', '  // rascunho A via polling', '  return a + b;', '}'].join('\n');
const CONTINUACAO_A = `${CORRECAO_A}\n// A continuou depois da devolução`;

const RASCUNHO_B = ['function soma(a, b) {', '  // rascunho B via websocket', '  return a * b;', '}'].join('\n');
const CORRECAO_B = ['function soma(a, b) {', '  // rascunho B via websocket', '  return a + b;', '}'].join('\n');
const CONTINUACAO_B = `${CORRECAO_B}\n// B continuou depois da devolução`;

const NOME_A = 'Aluno A polling';
const NOME_B = 'Aluno B websocket';

const registros = [
  { f: 'nuwell/deck/1', v: 3, t: 'Edição livre ao vivo' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Código', rodape: '' },
    g: { base: 'coluna', areas: [['c']], linhas: [1], colunas: [1], rolagem: true },
  },
  {
    i: 'c',
    T: 'codigo',
    d: { codigo: CODIGO_INICIAL, linguagem: 'javascript', titulo: 'Soma ao vivo' },
  },
];

let pilha;
let vite;
let navegador;
let base;
let raiz;
let professor;
let painel;
let alunoA;
let alunoB;
let monitor;
let codigoSessao;
let ambienteAnterior;
const erros = [];

function observarPagina(pagina, rotulo) {
  pagina.on('pageerror', (erro) => erros.push(`${rotulo}: ${erro.stack || erro.message}`));
  pagina.on('crash', () => erros.push(`${rotulo}: a página travou`));
}

async function textoDe(seletorPagina, limite = 2500) {
  try {
    return (await seletorPagina.innerText()).slice(0, limite);
  } catch {
    return '<indisponível>';
  }
}

async function coletarDiagnostico() {
  const partes = ['--- pageerror ---', erros.length > 0 ? erros.join('\n') : '(nenhum)'];
  if (pilha) {
    partes.push('--- backend ---');
    partes.push(pilha.logs().slice(-16000) || '(sem saída)');
  }
  for (const [rotulo, pagina] of [
    ['professor', professor],
    ['painel privado', painel],
    ['aluno A', alunoA],
    ['aluno B', alunoB],
  ]) {
    if (!pagina) continue;
    partes.push(`--- ${rotulo} ---`);
    partes.push(await textoDe(pagina.locator('body')));
  }
  return partes.join('\n');
}

function erroComBackend(mensagem, causa) {
  return new Error(`${mensagem}\nBackend:\n${pilha?.logs?.() ?? '(sem backend)'}`, { cause: causa });
}

async function esperarValor(pagina, seletor, esperado, rotulo, timeout = 30000) {
  try {
    await pagina.waitForFunction(
      ({ seletor, esperado }) => {
        const elemento = document.querySelector(seletor);
        return elemento instanceof HTMLTextAreaElement && elemento.value === esperado;
      },
      { seletor, esperado },
      { timeout },
    );
  } catch (erro) {
    const atual = await pagina
      .locator(seletor)
      .inputValue()
      .catch(() => '<ausente>');
    throw erroComBackend(
      `${rotulo}: o textarea não atingiu o valor esperado.
Esperado: ${JSON.stringify(esperado)}
Atual: ${JSON.stringify(atual)}`,
      erro,
    );
  }
}

async function esperarStatus(pagina, seletor, estado, rotulo, timeout = 30000) {
  try {
    await pagina.waitForFunction(
      ({ seletor, estado }) => document.querySelector(seletor)?.getAttribute('data-estado') === estado,
      { seletor, estado },
      { timeout },
    );
  } catch (erro) {
    const atual = await pagina
      .locator(seletor)
      .getAttribute('data-estado')
      .catch(() => null);
    throw erroComBackend(`${rotulo}: estado do rascunho != ${estado}. Atual: ${JSON.stringify(atual)}.`, erro);
  }
}

async function esperarDestaqueAutoria(pagina, autor, rotulo, timeout = 30000) {
  try {
    await pagina.waitForFunction(
      (autor) => document.querySelector(`.editor-autoria-espelho mark[data-autor="${autor}"]`),
      autor,
      { timeout },
    );
    const marcas = pagina.locator(`.editor-autoria-espelho mark[data-autor="${autor}"]`);
    const quantidade = await marcas.count();
    assert.ok(quantidade > 0, `${rotulo}: nenhum trecho recebeu autoria ${autor}`);
    const textoMarcado = await marcas.allTextContents();
    assert.ok(
      textoMarcado.every((trecho) => !trecho.includes('\n')),
      `${rotulo}: o destaque não deve cobrir uma linha inteira`,
    );
    return textoMarcado;
  } catch (erro) {
    throw erroComBackend(`${rotulo}: destaque ${autor} não apareceu no espelho de código.`, erro);
  }
}

async function esperarEditavel(pagina, seletor, rotulo, timeout = 30000) {
  try {
    await pagina.waitForFunction(
      (seletor) => {
        const elemento = document.querySelector(seletor);
        return elemento instanceof HTMLTextAreaElement && !elemento.readOnly && !elemento.disabled;
      },
      seletor,
      { timeout },
    );
  } catch (erro) {
    const readonly = await pagina
      .locator(seletor)
      .evaluate((elemento) => (elemento instanceof HTMLTextAreaElement ? elemento.readOnly : null))
      .catch(() => null);
    throw erroComBackend(`${rotulo}: editor não ficou editável (readonly=${JSON.stringify(readonly)}).`, erro);
  }
}

async function esperarTransporte(pagina, esperado, rotulo) {
  const lerTransporte = () =>
    pagina.evaluate(async () => {
      const { socketStore } = await import('/src/lib/backend/socketStore.svelte.ts');
      return {
        conectado: socketStore.isConnected,
        status: socketStore.connectionStatus,
        transport: socketStore.socket?.io?.engine?.transport?.name ?? null,
        erro: socketStore.lastError,
      };
    });

  try {
    await pagina.waitForFunction(
      async (transporte) => {
        const { socketStore } = await import('/src/lib/backend/socketStore.svelte.ts');
        return socketStore.isConnected && socketStore.socket?.io?.engine?.transport?.name === transporte;
      },
      esperado,
      { timeout: 30000 },
    );
  } catch (erro) {
    const estado = await lerTransporte().catch(() => '<indisponível>');
    throw erroComBackend(`${rotulo}: transporte != ${esperado}. Estado: ${JSON.stringify(estado)}.`, erro);
  }

  return lerTransporte();
}

/** Observa a resposta do PATCH disparado pelo debounce; não altera o rascunho. */
function aguardarPatchDraft(pagina, rotulo, timeout = 30000) {
  return pagina
    .waitForResponse(
      (resposta) => {
        try {
          return (
            resposta.request().method() === 'PATCH' &&
            new URL(resposta.url()).pathname.endsWith('/draft') &&
            resposta.status() === 200
          );
        } catch {
          return false;
        }
      },
      { timeout },
    )
    .catch((erro) => {
      throw erroComBackend(`${rotulo}: o debounce não gerou um PATCH /draft confirmado pelo servidor.`, erro);
    });
}

/** Espera o GET que a própria interface dispara e devolve o documento confirmado. */
function aguardarGetDraft(pagina, rotulo, timeout = 30000) {
  return pagina
    .waitForResponse(
      (resposta) => {
        try {
          return (
            resposta.request().method() === 'GET' &&
            new URL(resposta.url()).pathname.endsWith('/draft') &&
            resposta.status() === 200
          );
        } catch {
          return false;
        }
      },
      { timeout },
    )
    .then(async (resposta) => {
      const corpo = await resposta.json();
      const documento = corpo.documento ?? corpo.data?.documento;
      assert.ok(documento, `${rotulo}: o GET /draft não devolveu um documento.`);
      return documento;
    })
    .catch((erro) => {
      throw erroComBackend(`${rotulo}: o GET /draft não foi confirmado pelo servidor.`, erro);
    });
}

/**
 * O painel do professor só busca o rascunho quando fixa um aluno. Guardamos as
 * respostas do documento selecionado para provar que o servidor entregou o
 * código inicial, sem ler o rascunho por fora da interface.
 */
const draftsDoPainel = new Map();

function observarGetsDraftDoPainel() {
  painel.on('response', (resposta) => {
    try {
      const url = new URL(resposta.url());
      const studentId = url.searchParams.get('studentId');
      if (
        !studentId ||
        resposta.request().method() !== 'GET' ||
        !url.pathname.endsWith('/draft') ||
        resposta.status() !== 200
      ) {
        return;
      }
      void resposta
        .json()
        .then((corpo) => {
          const documento = corpo.documento ?? corpo.data?.documento;
          if (documento) draftsDoPainel.set(studentId, documento);
        })
        .catch(() => {});
    } catch {
      // Resposta que não pertence ao rascunho.
    }
  });
}

async function documentoDoPainel(studentId, rotulo, timeout = 30000) {
  const limite = Date.now() + timeout;
  while (Date.now() < limite) {
    const documento = draftsDoPainel.get(studentId);
    if (documento) return documento;
    await new Promise((resolver) => setTimeout(resolver, 50));
  }
  throw erroComBackend(`${rotulo}: o painel não confirmou um GET /draft para o aluno selecionado.`);
}

async function preencherEConfirmarSincronizacao(pagina, seletorTextarea, seletorStatus, texto, rotulo) {
  const patch = aguardarPatchDraft(pagina, rotulo);
  try {
    await pagina.locator(seletorTextarea).fill(texto);
  } catch (erro) {
    // Não deixa a espera do PATCH pendente virar rejeição solta se o fill falhar.
    patch.catch(() => {});
    throw erro;
  }
  await patch;
  await esperarStatus(pagina, seletorStatus, 'sincronizado', rotulo);
  await esperarValor(pagina, seletorTextarea, texto, rotulo);
}

async function selecionarAlunoNoPainel(nome) {
  const linha = painel.locator('.tdp-student', { hasText: nome }).first();
  try {
    await linha.waitFor({ timeout: 30000 });
  } catch (erro) {
    throw erroComBackend(`painel não listou ${JSON.stringify(nome)}. Texto do painel:\n${await textoDe(painel)}`, erro);
  }

  const alunoId = await linha.getAttribute('data-aluno-id');
  assert.ok(alunoId, `painel não expôs o id de ${JSON.stringify(nome)}`);

  if ((await linha.getAttribute('aria-pressed')) !== 'true') {
    await linha.click();
  }

  try {
    await painel.waitForFunction(
      (nome) => {
        const botao = [...document.querySelectorAll('.tdp-student')].find((elemento) =>
          elemento.textContent?.includes(nome),
        );
        const painelEditor = document.querySelector('.tdp-editor-pane');
        return (
          botao?.getAttribute('aria-pressed') === 'true' &&
          botao?.getAttribute('aria-busy') !== 'true' &&
          painelEditor?.getAttribute('aria-busy') === 'false' &&
          document.querySelector('.tdp-editor-title strong')?.textContent?.trim() === nome
        );
      },
      nome,
      { timeout: 30000 },
    );
  } catch (erro) {
    throw erroComBackend(
      `não foi possível fixar ${JSON.stringify(nome)} no painel. Texto:\n${await textoDe(painel)}`,
      erro,
    );
  }

  return alunoId;
}

async function esperarEditorLivre(pagina, rotulo) {
  try {
    await pagina.locator('.free-code[data-modalidade="livre"]').waitFor({ timeout: 30000 });
    await pagina.locator('textarea.free-code-textarea').waitFor({ timeout: 30000 });
  } catch (erro) {
    const shell = await textoDe(pagina.locator('.student-shell'));
    throw erroComBackend(`${rotulo}: a tela de edição livre não abriu. Tela:\n${shell}`, erro);
  }
}

async function entrarAlunoComNome(pagina, nome, rotulo) {
  const getDraft = aguardarGetDraft(pagina, `${rotulo} (GET /draft inicial)`);
  try {
    await pagina.goto(`${base}/join/${codigoSessao}`, { waitUntil: 'domcontentloaded' });
    await entrarComoAluno(pagina, nome);
    await esperarEditorLivre(pagina, rotulo);

    const documento = await getDraft;
    assert.equal(
      documento.codigo,
      CODIGO_INICIAL,
      `${rotulo}: o GET /draft precisa criar/carregar o documento com o sourceCode original`,
    );
    assert.equal(documento.editor, 'student', `${rotulo}: o documento precisa começar com o aluno no controle`);
    assert.equal(documento.entregue, false, `${rotulo}: o documento inicial não pode estar entregue`);

    await esperarValor(pagina, 'textarea.free-code-textarea', CODIGO_INICIAL, `${rotulo} (carga inicial)`);
    await esperarEditavel(pagina, 'textarea.free-code-textarea', `${rotulo} (editor inicial)`);
  } catch (erro) {
    void getDraft.catch(() => {});
    throw erroComBackend(`${rotulo}: entrada/renomeação falhou.`, erro);
  }
}

async function cenarioDoAluno(aluno, nome, transportesEsperados, rascunho, correcao, continuacao) {
  const rotulo = `${nome} (${transportesEsperados})`;
  const alunoId = await selecionarAlunoNoPainel(nome);

  // O painel só busca o documento do aluno que fixa. A resposta do GET prova
  // que o professor recebeu o mesmo sourceCode inicial e o aluno como editor.
  const documentoDoAluno = await documentoDoPainel(alunoId, `${rotulo} (GET do painel)`);
  assert.equal(
    documentoDoAluno.codigo,
    CODIGO_INICIAL,
    `${rotulo}: o painel precisa carregar o documento inicial do aluno selecionado`,
  );
  assert.equal(documentoDoAluno.editor, 'student', `${rotulo}: o documento selecionado começa no aluno`);

  // O painel é selecionado antes da digitação: assim o valor que aparece nele
  // prova o evento em tempo real, não apenas uma leitura feita ao selecionar.
  await esperarValor(painel, 'textarea.tdp-code', CODIGO_INICIAL, `${rotulo} (painel antes da digitação)`);
  await esperarStatus(painel, '.tdp-status', 'sincronizado', `${rotulo} (painel carregado)`);
  await esperarValor(aluno, 'textarea.free-code-textarea', CODIGO_INICIAL, `${rotulo} (editor antes da digitação)`);
  await esperarEditavel(aluno, 'textarea.free-code-textarea', `${rotulo} (editor antes da digitação)`);

  // Sentido aluno -> professor: digitação livre do aluno.
  const inicioAlunoProfessor = Date.now();
  await preencherEConfirmarSincronizacao(
    aluno,
    'textarea.free-code-textarea',
    '.free-code .free-status',
    rascunho,
    `${rotulo} (envio do aluno)`,
  );
  await esperarValor(painel, 'textarea.tdp-code', rascunho, `${rotulo} (painel recebeu o aluno)`);
  await esperarDestaqueAutoria(aluno, 'aluno', `${rotulo} (marcas no editor do aluno)`);
  await esperarDestaqueAutoria(painel, 'aluno', `${rotulo} (marcas no painel)`);
  assert.ok(
    Date.now() - inicioAlunoProfessor <= 2000,
    `${rotulo}: aluno→professor levou ${Date.now() - inicioAlunoProfessor} ms (meta: até 2000 ms)`,
  );
  assert.equal(
    (await painel.locator('.tdp-editor-title strong').innerText()).trim(),
    nome,
    `${rotulo}: o painel continua com o aluno correto`,
  );

  // Sentido professor -> aluno: assume, corrige e o aluno vê a correção bloqueado.
  await painel.getByRole('button', { name: 'Assumir edição' }).click();
  await esperarEditavel(painel, 'textarea.tdp-code', `${rotulo} (painel no controle)`);
  const inicioProfessorAluno = Date.now();
  await preencherEConfirmarSincronizacao(
    painel,
    'textarea.tdp-code',
    '.tdp-status',
    correcao,
    `${rotulo} (correção do professor)`,
  );

  await esperarValor(aluno, 'textarea.free-code-textarea', correcao, `${rotulo} (aluno recebeu a correção)`);
  const marcasProfessorAluno = await esperarDestaqueAutoria(
    aluno,
    'professor',
    `${rotulo} (marcas do professor no aluno)`,
  );
  const marcasProfessorPainel = await esperarDestaqueAutoria(
    painel,
    'professor',
    `${rotulo} (marcas do professor no painel)`,
  );
  assert.ok(
    marcasProfessorAluno.length > 0 && marcasProfessorPainel.length > 0,
    `${rotulo}: as marcas do professor aparecem nos dois editores`,
  );
  assert.ok(
    Date.now() - inicioProfessorAluno <= 2000,
    `${rotulo}: professor→aluno levou ${Date.now() - inicioProfessorAluno} ms (meta: até 2000 ms)`,
  );
  await aluno.locator('[data-professor-editando]').waitFor({ state: 'visible', timeout: 30000 });
  await aluno.waitForFunction(
    () => {
      const elemento = document.querySelector('textarea.free-code-textarea');
      return elemento instanceof HTMLTextAreaElement && elemento.readOnly;
    },
    undefined,
    { timeout: 30000 },
  );
  await esperarStatus(aluno, '.free-code .free-status', 'professor', `${rotulo} (aluno bloqueado)`);

  // Devolve o controle e o aluno continua a partir da versão corrigida.
  const patchDevolver = aguardarPatchDraft(painel, `${rotulo} (devolução)`);
  try {
    await painel.getByRole('button', { name: 'Devolver ao aluno' }).click();
  } catch (erro) {
    patchDevolver.catch(() => {});
    throw erro;
  }
  await patchDevolver;
  await esperarStatus(painel, '.tdp-status', 'sincronizado', `${rotulo} (professor devolveu)`);

  await aluno.locator('[data-professor-editando]').waitFor({ state: 'hidden', timeout: 30000 });
  await esperarEditavel(aluno, 'textarea.free-code-textarea', `${rotulo} (aluno liberado)`);
  await esperarStatus(aluno, '.free-code .free-status', 'sincronizado', `${rotulo} (aluno liberado)`);
  await esperarValor(aluno, 'textarea.free-code-textarea', correcao, `${rotulo} (aluno mantém a correção)`);

  await preencherEConfirmarSincronizacao(
    aluno,
    'textarea.free-code-textarea',
    '.free-code .free-status',
    continuacao,
    `${rotulo} (continuação do aluno)`,
  );
  await esperarValor(painel, 'textarea.tdp-code', continuacao, `${rotulo} (painel recebeu a continuação)`);

  // O transporte medido no começo não pode ter mudado durante o roteiro.
  await esperarTransporte(aluno, transportesEsperados, `${rotulo} (transporte após o roteiro)`);
}

test.before(async () => {
  ambienteAnterior = {
    raiz: process.env.NUWELL_PROJECT_ROOT,
    proxy: process.env.NUWELL_BACKEND_PROXY,
    habilitado: process.env.VITE_BACKEND_ENABLED,
    url: process.env.VITE_API_URL,
  };

  assert.equal(
    process.env.ACTIVITY_AUTH,
    'enforce',
    'rode com ACTIVITY_AUTH=enforce (npm test -- scripts/code-draft-two-way-real.test.mjs)',
  );

  const portaVite = await portaLivre();
  pilha = await subirPilhaBackend(`http://127.0.0.1:${portaVite},http://localhost:${portaVite}`);
  raiz = await mkdtemp(join(tmpdir(), 'nuwell-code-draft-two-way-'));
  process.env.NUWELL_PROJECT_ROOT = raiz;
  process.env.NUWELL_BACKEND_PROXY = pilha.backendUrl;
  process.env.VITE_BACKEND_ENABLED = 'true';
  process.env.VITE_API_URL = pilha.backendUrl;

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

  // Contexto 1: professor. A janela privada é um popup do mesmo contexto para
  // herdar o sessionStorage da sessão, como no uso real.
  const contextoProfessor = await navegador.newContext({ viewport: { width: 1440, height: 1000 } });
  professor = await contextoProfessor.newPage();
  observarPagina(professor, 'professor');
  // O popup é criado depois; este listener pega erros desde o primeiro frame.
  contextoProfessor.on('page', (pagina) => {
    if (pagina !== professor) observarPagina(pagina, 'painel privado');
  });

  // Contexto 2: aluno A, sempre em polling. O HTTP continua disponível; só o
  // upgrade WebSocket é recusado neste contexto.
  const contextoA = await navegador.newContext({ viewport: { width: 1100, height: 900 } });
  await contextoA.routeWebSocket(/\/socket\.io\//, (rota) => rota.close());
  alunoA = await contextoA.newPage();
  observarPagina(alunoA, 'aluno A');

  // Contexto 3: aluno B, sem bloqueio, para o cliente concluir o upgrade.
  const contextoB = await navegador.newContext({ viewport: { width: 1100, height: 900 } });
  alunoB = await contextoB.newPage();
  observarPagina(alunoB, 'aluno B');

  await professor.goto(`${base}/?projeto=demo`, { waitUntil: 'domcontentloaded' });
  await professor.locator('#main-preview [data-block="c"]').waitFor({ timeout: 30000 });
  monitor = professor.locator('aside.code-activity-monitor');
});

test.after(async () => {
  await painel?.close().catch(() => {});
  await navegador?.close().catch(() => {});
  await vite?.close().catch(() => {});
  await pilha?.parar().catch(() => {});
  for (const [chave, valor] of [
    ['NUWELL_PROJECT_ROOT', ambienteAnterior?.raiz],
    ['NUWELL_BACKEND_PROXY', ambienteAnterior?.proxy],
    ['VITE_BACKEND_ENABLED', ambienteAnterior?.habilitado],
    ['VITE_API_URL', ambienteAnterior?.url],
  ]) {
    if (valor === undefined) delete process.env[chave];
    else process.env[chave] = valor;
  }
  if (raiz) await rm(raiz, { recursive: true, force: true }).catch(() => {});
});

test('edição livre real: aluno→professor e professor→aluno em polling e WebSocket', { timeout: 240000 }, async () => {
  try {
    // 1. Professor inicia a edição livre pelo menu do próprio bloco.
    const bloco = professor.locator('#main-preview [data-block="c"]');
    await bloco.scrollIntoViewIfNeeded();
    await bloco.locator('.deck-code-menu-trigger').click();
    await professor.getByRole('menuitem', { name: 'Iniciar edição livre' }).click();

    await monitor.waitFor({ timeout: 30000 });
    await professor.waitForFunction(
      () => {
        const codigo = document.querySelector('aside.code-activity-monitor .cam-session-code')?.textContent?.trim();
        return /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(codigo ?? '');
      },
      undefined,
      { timeout: 30000 },
    );

    const codigoExibido = (await monitor.locator('.cam-session-code').innerText()).trim();
    assert.match(codigoExibido, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/, 'o monitor mostra o código da sessão');
    codigoSessao = codigoExibido.replace(/[^A-Z0-9]/g, '');
    assert.match(codigoSessao, /^[A-Z0-9]{8}$/);
    await monitor.locator('.cam-mode-badge').waitFor({ timeout: 30000 });
    await monitor.locator('.cam-title').waitFor({ timeout: 30000 });
    assert.equal((await monitor.locator('.cam-mode-badge').innerText()).trim(), 'EDIÇÃO LIVRE');
    assert.match(await monitor.locator('.cam-title').innerText(), /Soma ao vivo/);

    // 2. Abre a janela privada pelo botão, antes dos alunos entrarem. A rota
    // reutiliza a sessão do professor e monta o TeacherDraftPanel.
    const [popup] = await Promise.all([
      professor.waitForEvent('popup', { timeout: 30000 }),
      monitor.getByRole('button', { name: /Abrir acompanhamento em outra janela/ }).click(),
    ]);
    painel = popup;
    observarGetsDraftDoPainel();
    await painel.waitForLoadState('domcontentloaded');
    await painel.locator('.tcw-page').waitFor({ timeout: 30000 });
    await painel.locator('.tcw-session strong', { hasText: codigoExibido }).waitFor({ timeout: 30000 });
    await painel.locator('.tdp-empty').waitFor({ timeout: 30000 });
    // O painel precisa estar inscrito no tempo real antes de os alunos
    // digitarem; sem isso o teste mediria o fallback de atualização.
    await painel.locator('.tcw-connection[data-status="connected"]').waitFor({ timeout: 30000 });

    // 3. Cada aluno entra pelo código em seu próprio BrowserContext e troca o
    // nome pelos controles da interface. Os nomes fixos dão seleção estável.
    await entrarAlunoComNome(alunoA, NOME_A, 'aluno A');
    await entrarAlunoComNome(alunoB, NOME_B, 'aluno B');

    await painel.locator('.tdp-student', { hasText: NOME_A }).waitFor({ timeout: 30000 });
    await painel.locator('.tdp-student', { hasText: NOME_B }).waitFor({ timeout: 30000 });
    assert.equal(await painel.locator('.tdp-student').count(), 2, 'o painel lista os dois alunos');

    // 4. Confirma os transports no mesmo estado do socketStore que o app usa.
    await esperarTransporte(alunoA, 'polling', 'aluno A');
    await esperarTransporte(alunoB, 'websocket', 'aluno B');

    // 5. Mesmo roteiro nos dois transportes, no mesmo arquivo/execução.
    await cenarioDoAluno(alunoA, NOME_A, 'polling', RASCUNHO_A, CORRECAO_A, CONTINUACAO_A);
    await cenarioDoAluno(alunoB, NOME_B, 'websocket', RASCUNHO_B, CORRECAO_B, CONTINUACAO_B);

    assert.equal(
      erros.length,
      0,
      `nenhum pageerror durante o roteiro. Erros:\n${erros.join('\n')}\nBackend:\n${pilha.logs()}`,
    );
  } catch (erro) {
    throw new Error(`${erro?.message ?? erro}\n\n${await coletarDiagnostico()}`, { cause: erro });
  }
});
