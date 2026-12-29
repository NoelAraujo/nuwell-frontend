// MEMÓRIA: não remover este import. Execute via npm test -- scripts/code-draft-lifecycle-real.test.mjs.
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
import { aguardarCondicao } from '../lib/aguardar.mjs';

// ACEITE DE CICLO E ISOLAMENTO DA EDIÇÃO LIVRE: professor e dois alunos em
// contextos independentes, Redis/backend reais e a interface final. A suíte
// cobre o que o teste de dois sentidos não exercita:
//
// - isolamento A/B (texto, revisão e sonda de leitura do documento alheio);
// - reconexão do professor durante a correção, dentro do lease de 15 s;
// - pausa/retomada da sessão sem alteração do aluno enquanto pausada;
// - entrega final protegida contra uma revisão atrasada de outra aba e contra
//   um evento `code:draft:changed` antigo;
// - geração de novo código com a atividade ativa (sessão antiga encerrada e
//   documento novo na sessão nova);
// - encerramento da atividade, com o editor saindo do estado ativo.
//
// Rode com `ACTIVITY_AUTH=enforce npm test -- scripts/code-draft-lifecycle-real.test.mjs`.
// A única chamada HTTP fora da interface é um GET de autorização (somente
// leitura) para provar que o aluno A não lê o documento do aluno B. Nenhum
// PATCH é feito pelo teste: as edições são as da própria UI. O evento atrasado
// é entregue ao handler real do cliente via `socket.onevent`, simulando um
// pacote que chegou depois da entrega.

const CODIGO_INICIAL = ['function soma(a, b) {', '  // TODO: retornar a soma', '  return 0;', '}'].join('\n');

const A_RASCUNHO = ['function soma(a, b) {', '  // aluno A: documento independente', '  return a - b;', '}'].join('\n');
const A_CORRIGIDO = ['function soma(a, b) {', '  // aluno A: documento independente', '  return a + b;', '}'].join(
  '\n',
);
const A_RECONECTADO = `${A_CORRIGIDO}\n// professor continuou após reconectar`;
const A_FINAL = `${A_RECONECTADO}\n// aluno continuou após a retomada`;
const A_ATRASADO = `${A_RECONECTADO}\n// alteração atrasada da segunda aba`;

const B_RASCUNHO = ['function soma(a, b) {', '  // aluno B: outro documento', '  return a * b;', '}'].join('\n');
const B_RASCUNHO_2 = `${B_RASCUNHO}\n// B editou de novo, sem tocar em A`;

const C_EDICAO = ['function soma(a, b) {', '  // aluno C: sessão nova', '  return a + b;', '}'].join('\n');

const NOME_A = 'Aluno A isolamento';
const NOME_B = 'Aluno B isolamento';
const NOME_C = 'Aluno C sessão nova';

const registros = [
  { f: 'nuwell/deck/1', v: 3, t: 'Ciclo da edição livre' },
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
let alunoA2;
let alunoB;
let alunoC;
let monitor;
let codigoSessao;
let codigoExibido;
let dialog;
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
    partes.push(pilha.logs().slice(-20000) || '(sem saída)');
  }
  for (const [rotulo, pagina] of [
    ['professor', professor],
    ['painel privado', painel],
    ['aluno A', alunoA],
    ['aluno A (segunda aba)', alunoA2],
    ['aluno B', alunoB],
    ['aluno C', alunoC],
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
    throw erroComBackend(`${rotulo}: estado != ${estado}. Atual: ${JSON.stringify(atual)}.`, erro);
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

async function esperarSomenteLeitura(pagina, seletor, rotulo, timeout = 30000) {
  try {
    await pagina.waitForFunction(
      (seletor) => {
        const elemento = document.querySelector(seletor);
        return elemento instanceof HTMLTextAreaElement && elemento.readOnly;
      },
      seletor,
      { timeout },
    );
  } catch (erro) {
    const readonly = await pagina
      .locator(seletor)
      .evaluate((elemento) => (elemento instanceof HTMLTextAreaElement ? elemento.readOnly : null))
      .catch(() => null);
    throw erroComBackend(`${rotulo}: editor deveria estar readonly (readonly=${JSON.stringify(readonly)}).`, erro);
  }
}

function lerRevisaoDoTexto(texto, rotulo) {
  const encontrada = /revisão\s+(\d+)/i.exec(texto);
  assert.ok(encontrada, `${rotulo}: revisão ausente em ${JSON.stringify(texto)}`);
  return Number(encontrada[1]);
}

async function revisaoDe(pagina, seletor, rotulo) {
  const texto = await pagina.locator(seletor).innerText();
  return lerRevisaoDoTexto(texto, rotulo);
}

async function esperarRevisao(pagina, seletor, esperada, rotulo, timeout = 30000) {
  try {
    await pagina.waitForFunction(
      ({ seletor, esperada }) => {
        const texto = document.querySelector(seletor)?.textContent ?? '';
        return Number(new RegExp(/revisão\s+(\d+)/i).exec(texto)?.[1]) === esperada;
      },
      { seletor, esperada },
      { timeout },
    );
  } catch (erro) {
    const texto = await pagina
      .locator(seletor)
      .innerText()
      .catch(() => '<ausente>');
    throw erroComBackend(`${rotulo}: revisão != ${esperada}. Texto: ${JSON.stringify(texto)}.`, erro);
  }
}

async function esperarTextoContem(pagina, seletor, trecho, rotulo, timeout = 30000) {
  try {
    await pagina.waitForFunction(
      ({ seletor, trecho }) => (document.querySelector(seletor)?.textContent ?? '').includes(trecho),
      { seletor, trecho },
      { timeout },
    );
  } catch (erro) {
    const texto = await pagina
      .locator(seletor)
      .innerText()
      .catch(() => '<ausente>');
    throw erroComBackend(
      `${rotulo}: ${JSON.stringify(seletor)} não contém ${JSON.stringify(trecho)}. Atual: ${JSON.stringify(texto)}.`,
      erro,
    );
  }
}

/** Observa o PATCH disparado pelo debounce; não altera o rascunho. */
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

/** Observa o GET que a própria interface dispara e devolve o documento confirmado. */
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

async function preencherEConfirmarSincronizacao(pagina, seletorTextarea, seletorStatus, texto, rotulo) {
  const patch = aguardarPatchDraft(pagina, rotulo);
  try {
    await pagina.locator(seletorTextarea).fill(texto);
  } catch (erro) {
    patch.catch(() => {});
    throw erro;
  }
  await patch;
  await esperarStatus(pagina, seletorStatus, 'sincronizado', rotulo);
  await esperarValor(pagina, seletorTextarea, texto, rotulo);
}

async function selecionarAlunoNoPainel(pagina, nome) {
  const linha = pagina.locator('.tdp-student', { hasText: nome }).first();
  try {
    await linha.waitFor({ timeout: 30000 });
  } catch (erro) {
    throw erroComBackend(`painel não listou ${JSON.stringify(nome)}. Texto:\n${await textoDe(pagina)}`, erro);
  }

  const alunoId = await linha.getAttribute('data-aluno-id');
  assert.ok(alunoId, `painel não expôs o id de ${JSON.stringify(nome)}`);

  if ((await linha.getAttribute('aria-pressed')) !== 'true') {
    await linha.click();
  }

  try {
    await pagina.waitForFunction(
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
      `não foi possível fixar ${JSON.stringify(nome)} no painel. Texto:\n${await textoDe(pagina)}`,
      erro,
    );
  }

  return alunoId;
}

async function esperarLinhaAluno(pagina, alunoId, estado, revisao, rotulo, timeout = 30000) {
  try {
    await pagina.waitForFunction(
      ({ alunoId, estado, revisao }) => {
        const linha = [...document.querySelectorAll('.tdp-student')].find(
          (elemento) => elemento.getAttribute('data-aluno-id') === alunoId,
        );
        if (!linha) return false;
        const texto = linha.textContent ?? '';
        return (
          linha.getAttribute('data-estado') === estado &&
          (revisao === null || new RegExp(`rev\\. ${revisao}(?:\\D|$)`).test(texto))
        );
      },
      { alunoId, estado, revisao },
      { timeout },
    );
  } catch (erro) {
    const textos = await pagina
      .locator('.tdp-student')
      .allInnerTexts()
      .catch(() => []);
    throw erroComBackend(
      `${rotulo}: linha do aluno não ficou ${estado}/rev.${revisao}. Linhas: ${JSON.stringify(textos)}`,
      erro,
    );
  }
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

async function entrarAlunoComNome(pagina, nome, codigo, rotulo, codigoEsperado) {
  const getDraft = aguardarGetDraft(pagina, `${rotulo} (GET /draft inicial)`);
  try {
    await pagina.goto(`${base}/join/${codigo}`, { waitUntil: 'domcontentloaded' });
    await entrarComoAluno(pagina, nome);
    await esperarEditorLivre(pagina, rotulo);

    const documento = await getDraft;
    assert.equal(
      documento.codigo,
      codigoEsperado,
      `${rotulo}: o GET /draft precisa criar/carregar o documento esperado`,
    );
    assert.equal(documento.editor, 'student', `${rotulo}: o documento precisa começar com o aluno no controle`);
    assert.equal(documento.entregue, false, `${rotulo}: o documento inicial não pode estar entregue`);

    await esperarValor(pagina, 'textarea.free-code-textarea', codigoEsperado, `${rotulo} (carga inicial)`);
    await esperarEditavel(pagina, 'textarea.free-code-textarea', `${rotulo} (editor inicial)`);
  } catch (erro) {
    void getDraft.catch(() => {});
    throw erroComBackend(`${rotulo}: entrada/renomeação falhou.`, erro);
  }
}

async function abrirPainelAcompanhamento(rotulo, codigoEsperado) {
  const [popup] = await Promise.all([
    professor.waitForEvent('popup', { timeout: 30000 }),
    monitor.getByRole('button', { name: /Abrir acompanhamento em outra janela/ }).click(),
  ]);
  observarPagina(popup, rotulo);
  await popup.waitForLoadState('domcontentloaded');
  await popup.locator('.tcw-page').waitFor({ timeout: 30000 });
  await popup.locator('.tcw-session strong', { hasText: codigoEsperado }).waitFor({ timeout: 30000 });
  await popup.locator('.tcw-connection[data-status="connected"]').waitFor({ timeout: 30000 });
  return popup;
}

async function desconectarSocket(pagina, rotulo) {
  await pagina.evaluate(async () => {
    const { socketStore } = await import('/src/lib/backend/socketStore.svelte.ts');
    socketStore.socket?.disconnect();
  });
  await aguardarCondicao(
    pagina,
    async () => {
      const { socketStore } = await import('/src/lib/backend/socketStore.svelte.ts');
      return !socketStore.isConnected;
    },
    undefined,
    { timeout: 15000, mensagem: `${rotulo}: o socket não foi desconectado` },
  );
}

async function reconectarSocket(pagina, rotulo) {
  await pagina.evaluate(async () => {
    const { socketStore } = await import('/src/lib/backend/socketStore.svelte.ts');
    socketStore.socket?.connect();
  });
  await aguardarCondicao(
    pagina,
    async () => {
      const { socketStore } = await import('/src/lib/backend/socketStore.svelte.ts');
      return socketStore.isConnected;
    },
    undefined,
    { timeout: 15000, mensagem: `${rotulo}: o socket não reconectou` },
  );
}

async function identidadeDraftDaPagina(pagina) {
  return pagina.evaluate(async () => {
    const { sessionStore } = await import('/src/lib/backend/sessionStore.svelte.ts');
    return {
      sessionId: sessionStore.sessionId,
      studentId: sessionStore.userId,
      token: sessionStore.authToken,
    };
  });
}

async function atividadeAtualDoProfessor() {
  return professor.evaluate(async () => {
    const { codeActivityStore } = await import('/src/lib/backend/codeActivityStore.svelte.ts');
    const progresso = codeActivityStore.activeProgress;
    return {
      id: progresso?.activity.id ?? null,
      status: progresso?.activity.status ?? null,
      sessionId: progresso?.activity.sessionId ?? null,
    };
  });
}

async function identidadeDraftDoAluno(pagina) {
  return {
    ...(await identidadeDraftDaPagina(pagina)),
    activityId: (await atividadeAtualDoProfessor()).id,
  };
}

async function injetarEventoDraftAtrasado(pagina, evento) {
  await pagina.evaluate(async (evento) => {
    const { socketStore } = await import('/src/lib/backend/socketStore.svelte.ts');
    if (!socketStore.socket) throw new Error('socket ausente para injetar o evento atrasado');
    socketStore.socket.onevent({ data: ['code:draft:changed', evento] });
  }, evento);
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
    'rode com ACTIVITY_AUTH=enforce (npm test -- scripts/code-draft-lifecycle-real.test.mjs)',
  );

  const portaVite = await portaLivre();
  pilha = await subirPilhaBackend(`http://127.0.0.1:${portaVite},http://localhost:${portaVite}`);
  raiz = await mkdtemp(join(tmpdir(), 'nuwell-code-draft-lifecycle-'));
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

  const contextoProfessor = await navegador.newContext({ viewport: { width: 1440, height: 1000 } });
  // O monitor flutua no canto superior direito e cobriria os botões do
  // cabeçalho. A geometria persistida é do teste, não da produção.
  await contextoProfessor.addInitScript(() => {
    try {
      localStorage.setItem(
        'nuwell:code-activity-monitor-bounds',
        JSON.stringify({ x: 16, y: 140, largura: 460, altura: 620 }),
      );
    } catch {
      /* modo restrito: o teste segue com a posição padrão */
    }
  });
  professor = await contextoProfessor.newPage();
  observarPagina(professor, 'professor');

  const contextoA = await navegador.newContext({ viewport: { width: 1100, height: 900 } });
  alunoA = await contextoA.newPage();
  observarPagina(alunoA, 'aluno A');

  const contextoB = await navegador.newContext({ viewport: { width: 1100, height: 900 } });
  alunoB = await contextoB.newPage();
  observarPagina(alunoB, 'aluno B');

  await professor.goto(`${base}/?projeto=demo`, { waitUntil: 'domcontentloaded' });
  await professor.locator('#main-preview [data-block="c"]').waitFor({ timeout: 30000 });
  monitor = professor.locator('aside.code-activity-monitor');
  dialog = professor.locator('dialog[data-janela="global-settings"]');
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

test(
  'edição livre real: isolamento A/B, reconexão, pausa, novo código e encerramento',
  { timeout: 260000 },
  async () => {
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
      codigoExibido = (await monitor.locator('.cam-session-code').innerText()).trim();
      assert.match(codigoExibido, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/, 'o monitor mostra o código da sessão');
      codigoSessao = codigoExibido.replace(/[^A-Z0-9]/g, '');
      assert.match(codigoSessao, /^[A-Z0-9]{8}$/);
      assert.equal((await monitor.locator('.cam-mode-badge').innerText()).trim(), 'EDIÇÃO LIVRE');

      // 2. Abre a janela privada pelo botão, antes dos alunos entrarem.
      painel = await abrirPainelAcompanhamento('painel privado', codigoExibido);
      await painel.locator('.tdp-empty').waitFor({ timeout: 30000 });

      // 3. Dois alunos, em contextos independentes, entram pelo código.
      await entrarAlunoComNome(alunoA, NOME_A, codigoSessao, 'aluno A', CODIGO_INICIAL);
      await entrarAlunoComNome(alunoB, NOME_B, codigoSessao, 'aluno B', CODIGO_INICIAL);

      await painel.locator('.tdp-student', { hasText: NOME_A }).waitFor({ timeout: 30000 });
      await painel.locator('.tdp-student', { hasText: NOME_B }).waitFor({ timeout: 30000 });
      assert.equal(await painel.locator('.tdp-student').count(), 2, 'o painel lista exatamente os dois alunos');

      // 4. A e B escrevem documentos diferentes. B edita duas vezes para que a
      // revisão também seja independente (A rev. 1, B rev. 2).
      await preencherEConfirmarSincronizacao(
        alunoA,
        'textarea.free-code-textarea',
        '.free-code .free-status',
        A_RASCUNHO,
        'aluno A (rascunho)',
      );
      const alunoIdA = await selecionarAlunoNoPainel(painel, NOME_A);
      await esperarValor(painel, 'textarea.tdp-code', A_RASCUNHO, 'painel (A ao vivo)');
      await esperarStatus(painel, '.tdp-status', 'sincronizado', 'painel (A)');
      const revisaoA = await revisaoDe(alunoA, '.free-editor-meta', 'aluno A');
      assert.equal(revisaoA, 1, 'A começa em 0 e tem exatamente uma edição confirmada');

      await preencherEConfirmarSincronizacao(
        alunoB,
        'textarea.free-code-textarea',
        '.free-code .free-status',
        B_RASCUNHO,
        'aluno B (primeiro rascunho)',
      );
      await preencherEConfirmarSincronizacao(
        alunoB,
        'textarea.free-code-textarea',
        '.free-code .free-status',
        B_RASCUNHO_2,
        'aluno B (segundo rascunho)',
      );
      const alunoIdB = await selecionarAlunoNoPainel(painel, NOME_B);
      await esperarValor(painel, 'textarea.tdp-code', B_RASCUNHO_2, 'painel (B ao vivo)');
      await esperarStatus(painel, '.tdp-status', 'sincronizado', 'painel (B)');
      const revisaoB = await revisaoDe(alunoB, '.free-editor-meta', 'aluno B');
      assert.equal(revisaoB, 2, 'B tem duas edições confirmadas');
      assert.notEqual(revisaoA, revisaoB, 'as revisões de A e B são independentes');

      // A continua exatamente no próprio documento; B nunca aparece no editor de A.
      await esperarValor(alunoA, 'textarea.free-code-textarea', A_RASCUNHO, 'aluno A (não recebeu B)');
      assert.equal(await revisaoDe(alunoA, '.free-editor-meta', 'aluno A'), revisaoA);
      const corpoA = await textoDe(alunoA.locator('body'), 8000);
      assert.ok(!corpoA.includes('aluno B: outro documento'), 'o body de A não pode conter o código de B');

      // Sonda somente leitura: o token de A não lê o documento de B. Não é uma
      // escrita e usa a mesma rota GET que o painel do professor usa.
      const sondaIsolamento = await alunoA.evaluate(
        async ({ activityId, studentId }) => {
          const { sessionStore } = await import('/src/lib/backend/sessionStore.svelte.ts');
          const resposta = await fetch(
            `/api/code-activity/${encodeURIComponent(sessionStore.sessionId)}/draft?activityId=${encodeURIComponent(activityId)}&studentId=${encodeURIComponent(studentId)}`,
            {
              headers: { Authorization: `Bearer ${sessionStore.authToken}` },
              cache: 'no-store',
            },
          );
          return { status: resposta.status, corpo: await resposta.text() };
        },
        { activityId: (await atividadeAtualDoProfessor()).id, studentId: alunoIdB },
      );
      assert.equal(sondaIsolamento.status, 403, `A não pode ler B: ${JSON.stringify(sondaIsolamento)}`);
      assert.ok(
        !sondaIsolamento.corpo.includes('aluno B: outro documento'),
        'a resposta negada não pode vazar o código de B',
      );

      // Troca de aluno no painel: cada documento é mostrado com seu próprio texto.
      await selecionarAlunoNoPainel(painel, NOME_A);
      await esperarValor(painel, 'textarea.tdp-code', A_RASCUNHO, 'painel (volta para A)');
      assert.equal(await revisaoDe(painel, '.tdp-meta', 'painel (A)'), revisaoA);
      await selecionarAlunoNoPainel(painel, NOME_B);
      await esperarValor(painel, 'textarea.tdp-code', B_RASCUNHO_2, 'painel (volta para B)');
      assert.equal(await revisaoDe(painel, '.tdp-meta', 'painel (B)'), revisaoB);

      // 5. Professor assume A, corrige e vê o aluno bloqueado com o texto exato.
      await selecionarAlunoNoPainel(painel, NOME_A);
      await painel.getByRole('button', { name: 'Assumir edição' }).click();
      await esperarEditavel(painel, 'textarea.tdp-code', 'painel (controle de A)');
      await preencherEConfirmarSincronizacao(
        painel,
        'textarea.tdp-code',
        '.tdp-status',
        A_CORRIGIDO,
        'painel (correção de A)',
      );
      await esperarValor(alunoA, 'textarea.free-code-textarea', A_CORRIGIDO, 'aluno A (correção recebida)');
      await alunoA.locator('[data-professor-editando]').waitFor({ state: 'visible', timeout: 30000 });
      await esperarSomenteLeitura(alunoA, 'textarea.free-code-textarea', 'aluno A (bloqueado durante correção)');
      await esperarStatus(alunoA, '.free-code .free-status', 'professor', 'aluno A (professor no controle)');
      const revisaoCorrecao = await revisaoDe(painel, '.tdp-meta', 'painel (A corrigido)');
      assert.equal(revisaoCorrecao, revisaoA + 2, 'assumir + editar avançam a revisão em dois');

      // 6. Reconexão do professor durante a correção, dentro do lease de 15 s.
      // A queda é simulada no socket real do cliente; o mesmo socket/token volta.
      const inicioReconexao = Date.now();
      await desconectarSocket(painel, 'painel (queda)');
      const revisaoAntesDaQueda = await revisaoDe(painel, '.tdp-meta', 'painel (antes da queda)');
      // Deixa o servidor persistir a reserva; ainda estamos muito abaixo do lease.
      await new Promise((resolver) => setTimeout(resolver, 1200));
      await reconectarSocket(painel, 'painel (volta)');
      assert.ok(Date.now() - inicioReconexao < 15000, 'a reconexão precisa ocorrer dentro do lease de 15 s');

      await esperarValor(painel, 'textarea.tdp-code', A_CORRIGIDO, 'painel (documento recuperado)');
      await esperarRevisao(painel, '.tdp-meta', revisaoAntesDaQueda, 'painel (revisão preservada)');
      await esperarTextoContem(painel, '.tdp-meta', 'professor no controle', 'painel (controle preservado)');
      await esperarSomenteLeitura(alunoA, 'textarea.free-code-textarea', 'aluno A (ainda bloqueado após reconexão)');

      // O controle realmente voltou: uma edição após reconectar chega ao aluno.
      await preencherEConfirmarSincronizacao(
        painel,
        'textarea.tdp-code',
        '.tdp-status',
        A_RECONECTADO,
        'painel (edição após reconexão)',
      );
      await esperarValor(alunoA, 'textarea.free-code-textarea', A_RECONECTADO, 'aluno A (edição pós-reconexão)');
      await esperarSomenteLeitura(alunoA, 'textarea.free-code-textarea', 'aluno A (pós-reconexão)');

      // 7. Devolve o controle e pausa a sessão. O aluno não altera enquanto pausado.
      const patchDevolver = aguardarPatchDraft(painel, 'painel (devolução para A)');
      await painel.getByRole('button', { name: 'Devolver ao aluno' }).click();
      await patchDevolver;
      await esperarStatus(painel, '.tdp-status', 'sincronizado', 'painel (devolvido)');
      await alunoA.locator('[data-professor-editando]').waitFor({ state: 'hidden', timeout: 30000 });
      await esperarEditavel(alunoA, 'textarea.free-code-textarea', 'aluno A (liberado)');
      await esperarValor(alunoA, 'textarea.free-code-textarea', A_RECONECTADO, 'aluno A (texto devolvido)');

      await monitor.locator('.cam-pause-btn').click();
      await monitor.locator('.cam-pause-btn[aria-pressed="true"]').waitFor({ timeout: 15000 });
      await alunoA.locator('[data-sessao-pausada]').waitFor({ state: 'visible', timeout: 20000 });
      await alunoA.locator('.code-activity-wrap[inert]').waitFor({ state: 'attached', timeout: 20000 });
      const antesDaPausa = await alunoA.locator('textarea.free-code-textarea').inputValue();
      const focoNaPausa = await alunoA.evaluate(() => {
        const textarea = document.querySelector('textarea.free-code-textarea');
        textarea?.focus();
        return document.activeElement === textarea;
      });
      assert.equal(focoNaPausa, false, 'o textarea dentro de [inert] não pode receber foco durante a pausa');
      await alunoA.keyboard.type('// tentativa durante a pausa');
      assert.equal(
        await alunoA.locator('textarea.free-code-textarea').inputValue(),
        antesDaPausa,
        'o aluno não pode alterar o texto enquanto a sessão está pausada',
      );
      await esperarValor(painel, 'textarea.tdp-code', A_RECONECTADO, 'painel (não recebeu edição pausada)');

      await monitor.locator('.cam-pause-btn').click();
      await monitor.locator('.cam-pause-btn[aria-pressed="false"]').waitFor({ timeout: 15000 });
      await alunoA.locator('[data-sessao-pausada]').waitFor({ state: 'hidden', timeout: 20000 });
      await alunoA.locator('.code-activity-wrap[inert]').waitFor({ state: 'detached', timeout: 20000 });
      await esperarEditavel(alunoA, 'textarea.free-code-textarea', 'aluno A (liberado após retomada)');
      await preencherEConfirmarSincronizacao(
        alunoA,
        'textarea.free-code-textarea',
        '.free-code .free-status',
        A_FINAL,
        'aluno A (edição após retomada)',
      );
      await esperarValor(painel, 'textarea.tdp-code', A_FINAL, 'painel (edição pós-retomada)');

      // 8. Entrega final de A. Uma segunda aba do MESMO aluno fica sem socket e
      // tenta enviar uma revisão antiga depois da entrega; o servidor a recusa.
      alunoA2 = await (await navegador.newContext({ viewport: { width: 1100, height: 900 } })).newPage();
      observarPagina(alunoA2, 'aluno A (segunda aba)');
      // O segundo contexto não compartilha localStorage; copia a identidade
      // estável do aluno A para que as duas abas representem o mesmo aluno.
      const identidadeArmazenadaA = await alunoA.evaluate(
        (codigo) => ({
          id: localStorage.getItem('nuwell-student-id'),
          sessao: localStorage.getItem(`nuwell-student-session:${codigo}`),
        }),
        codigoSessao,
      );
      assert.ok(identidadeArmazenadaA.id, 'o aluno A precisa ter identidade estável');
      await alunoA2.addInitScript(
        (identidade) => {
          try {
            if (identidade.id) localStorage.setItem('nuwell-student-id', identidade.id);
            if (identidade.sessao) {
              localStorage.setItem(`nuwell-student-session:${identidade.codigo}`, identidade.sessao);
            }
          } catch {
            /* modo restrito */
          }
        },
        { ...identidadeArmazenadaA, codigo: codigoSessao },
      );
      await entrarAlunoComNome(alunoA2, NOME_A, codigoSessao, 'aluno A (segunda aba)', A_FINAL);
      await desconectarSocket(alunoA2, 'aluno A (segunda aba)');

      const patchEntrega = aguardarPatchDraft(alunoA, 'aluno A (entrega)');
      await alunoA.getByRole('button', { name: 'Entregar', exact: true }).click();
      await patchEntrega;
      await esperarStatus(alunoA, '.free-code .free-status', 'entregue', 'aluno A (entregue)');
      await esperarValor(alunoA, 'textarea.free-code-textarea', A_FINAL, 'aluno A (texto entregue)');
      await alunoA.locator('[data-entregue]').waitFor({ state: 'visible', timeout: 20000 });
      await esperarSomenteLeitura(alunoA, 'textarea.free-code-textarea', 'aluno A (entregue readonly)');
      const revisaoEntrega = await revisaoDe(alunoA, '.free-editor-meta', 'aluno A (revisão de entrega)');
      assert.ok(revisaoEntrega > revisaoCorrecao, 'a entrega avança a revisão');

      // O painel do professor confirma o conteúdo exato, a revisão e o estado.
      await selecionarAlunoNoPainel(painel, NOME_A);
      await esperarValor(painel, 'textarea.tdp-code', A_FINAL, 'painel (A entregue)');
      await esperarStatus(painel, '.tdp-status', 'entregue', 'painel (A entregue)');
      await esperarRevisao(painel, '.tdp-meta', revisaoEntrega, 'painel (revisão de entrega)');
      await painel.locator('.tdp-delivered').waitFor({ state: 'visible', timeout: 20000 });
      await esperarLinhaAluno(painel, alunoIdA, 'entregue', revisaoEntrega, 'painel (linha de A entregue)');

      // A segunda aba estava offline e ainda tem a revisão anterior. O PATCH
      // atrasado é recusado; o texto final no servidor não muda.
      const patchAtrasado = alunoA2.waitForResponse(
        (resposta) => {
          try {
            return resposta.request().method() === 'PATCH' && new URL(resposta.url()).pathname.endsWith('/draft');
          } catch {
            return false;
          }
        },
        { timeout: 30000 },
      );
      await alunoA2.locator('textarea.free-code-textarea').fill(A_ATRASADO);
      const respostaAtrasada = await patchAtrasado;
      assert.equal(respostaAtrasada.status(), 409, 'revisão atrasada depois da entrega precisa ser recusada');
      await alunoA2.locator('[data-conflito-draft]').waitFor({ state: 'visible', timeout: 30000 });

      // Nada do que a aba atrasada fez saiu do servidor nem do painel.
      await esperarValor(alunoA, 'textarea.free-code-textarea', A_FINAL, 'aluno A (entrega intacta)');
      await esperarStatus(alunoA, '.free-code .free-status', 'entregue', 'aluno A (continua entregue)');
      await esperarValor(painel, 'textarea.tdp-code', A_FINAL, 'painel (entrega intacta)');
      await esperarLinhaAluno(painel, alunoIdA, 'entregue', revisaoEntrega, 'painel (linha continua entregue)');

      // A aba atrasada reconcilia explicitamente com a versão do servidor.
      await alunoA2.getByRole('button', { name: 'Usar versão do servidor' }).click();
      await esperarValor(alunoA2, 'textarea.free-code-textarea', A_FINAL, 'aluno A segunda aba (versão do servidor)');
      await esperarStatus(alunoA2, '.free-code .free-status', 'entregue', 'aluno A segunda aba (entregue)');
      await esperarSomenteLeitura(alunoA2, 'textarea.free-code-textarea', 'aluno A segunda aba (readonly)');

      // Evento realtime atrasado, entregue ao handler real do cliente: revisão
      // menor com código antigo e entregue=false. Não pode desfazer a entrega.
      const identidadeA = await identidadeDraftDoAluno(alunoA);
      assert.ok(identidadeA.activityId && identidadeA.studentId, 'identidade da atividade/aluno de A ausente');
      await injetarEventoDraftAtrasado(alunoA, {
        activityId: identidadeA.activityId,
        studentId: identidadeA.studentId,
        documento: {
          codigo: A_RECONECTADO,
          revisao: Math.max(0, revisaoEntrega - 2),
          editor: 'student',
          entregue: false,
          atualizadoEm: Date.now() - 60000,
        },
      });
      await esperarValor(alunoA, 'textarea.free-code-textarea', A_FINAL, 'aluno A (evento atrasado ignorado)');
      await esperarStatus(alunoA, '.free-code .free-status', 'entregue', 'aluno A (evento atrasado não reabriu)');
      await esperarRevisao(alunoA, '.free-editor-meta', revisaoEntrega, 'aluno A (revisão final intacta)');

      // 9. Gera um novo código com a atividade ainda ativa. O backend encerra o
      // código antigo e o frontend migra a atividade para a sessão nova.
      const atividadeAntiga = (await atividadeAtualDoProfessor()).id;
      assert.ok(atividadeAntiga, 'atividade antiga ausente antes da troca de código');

      await professor.locator('#settings-trigger').click();
      await dialog.waitFor({ state: 'visible', timeout: 20000 });
      await dialog.locator('[data-global-section="live"]').click();
      await dialog.locator('#global-live-session-restart').click();
      await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click();
      await aguardarCondicao(
        professor,
        () => /Novo código/.test(document.querySelector('[data-live-session-message]')?.textContent ?? ''),
        undefined,
        { timeout: 30000, mensagem: 'o novo código não foi confirmado no diálogo' },
      );
      const codigoNovoExibido = (await dialog.locator('#global-live-session-code').innerText()).trim();
      const codigoNovo = codigoNovoExibido.replace(/-/g, '');
      assert.match(codigoNovo, /^[A-HJ-NP-Z2-9]{8}$/);
      assert.notEqual(codigoNovo, codigoSessao, 'o código novo precisa ser diferente do antigo');
      await dialog.getByRole('button', { name: 'Fechar configurações globais' }).click();
      await dialog.waitFor({ state: 'hidden', timeout: 20000 });

      // O monitor acompanha o código novo e a atividade é outra.
      await monitor.locator('.cam-session-code').waitFor({ timeout: 30000 });
      const codigoNovoMonitor = (await monitor.locator('.cam-session-code').innerText()).trim();
      assert.equal(codigoNovoMonitor.replace(/-/g, ''), codigoNovo, 'o monitor mostra o código novo');
      await aguardarCondicao(
        professor,
        (esperado) => {
          const codigo = document.querySelector('aside.code-activity-monitor .cam-session-code')?.textContent ?? '';
          return codigo.replace(/-/g, '').trim() === esperado;
        },
        codigoNovo,
        { timeout: 30000, mensagem: 'o monitor continuou mostrando o código antigo' },
      );
      const atividadeNova = await professor.evaluate(async () => {
        const { codeActivityStore } = await import('/src/lib/backend/codeActivityStore.svelte.ts');
        return {
          id: codeActivityStore.activeProgress?.activity.id ?? null,
          status: codeActivityStore.activeProgress?.activity.status ?? null,
          sessionId: codeActivityStore.activeProgress?.activity.sessionId ?? null,
        };
      });
      assert.equal(atividadeNova.status, 'active', 'a atividade migrada precisa estar ativa');
      assert.equal(atividadeNova.sessionId, codigoNovo, 'a atividade migrada pertence à sessão nova');
      assert.notEqual(atividadeNova.id, atividadeAntiga, 'a migração cria uma atividade nova');

      // Sessão antiga: o aluno é desconectado e o código antigo não abre mais.
      await alunoA.locator('.gate-error').waitFor({ timeout: 30000 });
      await aguardarCondicao(
        alunoA,
        () => /Sessão expirada|encerrada/i.test(document.querySelector('.gate-error')?.textContent ?? ''),
        undefined,
        { timeout: 15000, mensagem: 'o aluno não viu o fim da sessão antiga' },
      );
      await alunoA.getByRole('button', { name: 'Entrar na sessão' }).waitFor({ timeout: 20000 });
      await alunoA.getByLabel('Código da sessão').fill(codigoSessao);
      await alunoA.getByRole('button', { name: 'Entrar na sessão' }).click();
      await aguardarCondicao(
        alunoA,
        () => /encerrada pelo professor/i.test(document.querySelector('.gate-error')?.textContent ?? ''),
        undefined,
        { timeout: 20000, mensagem: 'o código antigo não foi recusado como encerrado' },
      );

      // A janela antiga do professor não é reaproveitada: abre-se a janela nova,
      // que herda a sessão nova do editor.
      await painel.close();
      painel = await abrirPainelAcompanhamento('painel privado (sessão nova)', codigoNovoMonitor);
      await painel.locator('.tdp-empty').waitFor({ timeout: 30000 });

      // Sessão nova: um aluno novo recebe o código inicial (não o documento
      // entregue da sessão antiga) e o professor acompanha o novo documento.
      const contextoC = await navegador.newContext({ viewport: { width: 1100, height: 900 } });
      alunoC = await contextoC.newPage();
      observarPagina(alunoC, 'aluno C');
      await entrarAlunoComNome(alunoC, NOME_C, codigoNovo, 'aluno C', CODIGO_INICIAL);
      await painel.locator('.tdp-student', { hasText: NOME_C }).waitFor({ timeout: 30000 });
      const alunoIdC = await selecionarAlunoNoPainel(painel, NOME_C);
      await esperarValor(painel, 'textarea.tdp-code', CODIGO_INICIAL, 'painel (C inicial)');
      const revisaoC = await revisaoDe(alunoC, '.free-editor-meta', 'aluno C');
      assert.equal(revisaoC, 0, 'a sessão nova começa com um documento novo na revisão 0');
      assert.notEqual(alunoIdC, alunoIdA, 'o aluno da sessão nova não é o aluno antigo');

      await preencherEConfirmarSincronizacao(
        alunoC,
        'textarea.free-code-textarea',
        '.free-code .free-status',
        C_EDICAO,
        'aluno C (edição na sessão nova)',
      );
      await esperarValor(painel, 'textarea.tdp-code', C_EDICAO, 'painel (C ao vivo)');
      await esperarStatus(painel, '.tdp-status', 'sincronizado', 'painel (C)');

      // 10. Encerramento: o editor sai do estado ativo e nada mais é editável.
      await monitor.getByRole('button', { name: 'Encerrar atividade' }).click();
      await monitor.locator('.cam-ended-note').waitFor({ timeout: 30000 });
      // O fim remove a atividade ativa no servidor; o polling do aluno pode
      // chegar antes de o evento `ended` virar a tela de resultado. O contrato
      // verificável aqui é o editor sair do estado ativo e não aceitar edição.
      await alunoC.locator('.waiting-card').waitFor({ timeout: 30000 });
      await esperarTextoContem(alunoC, '.waiting-card', 'A aula está acontecendo', 'aluno C (fora da atividade)');
      assert.equal(
        await alunoC.locator('textarea.free-code-textarea').count(),
        0,
        'o editor ativo precisa sumir depois do encerramento',
      );
      assert.equal(await alunoC.locator('.free-code').count(), 0, 'a superfície de edição livre precisa desmontar');
      await painel.locator('.tcw-state h2', { hasText: 'Esta atividade foi encerrada' }).waitFor({ timeout: 30000 });

      assert.deepEqual(erros, [], `erros de página inesperados:\n${erros.join('\n')}`);
    } catch (erro) {
      throw new Error(`${erro?.message ?? erro}\n\n${await coletarDiagnostico()}`, { cause: erro });
    }
  },
);
