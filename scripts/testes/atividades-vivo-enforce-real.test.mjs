// MEMÓRIA: não remover este import. Execute via npm test -- scripts/atividades-vivo-enforce-real.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer as criarVite } from 'vite';
import { chromium } from 'playwright';
import { portaLivre, subirPilhaBackend } from '../lib/pilha-backend-real.mjs';

// ATIVIDADES AO VIVO: professor e dois alunos contra Redis + backend reais, com
// ACTIVITY_AUTH=enforce (rode com `ACTIVITY_AUTH=enforce npm test -- scripts/atividades-vivo-enforce-real.test.mjs`).
// O aluno entra só com o código e ganha um animal; depois troca de nome até o limite.

const FOTO_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lK3Q6wAAAABJRU5ErkJggg==',
  'base64',
);

const registros = [
  { f: 'nuwell/deck/1', v: 3, t: 'Atividades ao vivo' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Teste', rodape: '' },
    g: { base: 'coluna', areas: [['q'], ['v'], ['o']], linhas: [1, 1, 1], colunas: [1], rolagem: true },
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
  {
    i: 'v',
    T: 'atividade',
    d: { modalidade: 'votacao', pergunta: 'Qual método você prefere?', opcoes: ['Gráfico', 'Algébrico'] },
  },
  {
    i: 'o',
    T: 'atividade',
    d: {
      modalidade: 'resposta-aberta',
      pergunta: 'Explique o resultado.',
      permiteImagem: true,
      maxCaracteres: 200,
    },
  },
];

function diretorioBackend() {
  for (const candidato of [
    resolve(process.cwd(), '../../nuwell-backend'),
    resolve(process.cwd(), '../nuwell-backend'),
    resolve(process.cwd(), '../../../nuwell-backend'),
  ]) {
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
let monitor;
let alunoA;
let alunoB;
let codigo;
let animais;
const erros = [];
let anteriorAmbiente;

async function esperarAluno(pagina, seletor) {
  try {
    await pagina.locator(seletor).waitFor({ timeout: 20000 });
  } catch (erro) {
    const texto = await pagina
      .locator('.student-shell')
      .innerText()
      .catch(() => '<sem shell>');
    throw new Error(`Aluno sem ${seletor}. Tela: ${texto}\nBackend:\n${pilha.logs()}\n${erro.message}`, {
      cause: erro,
    });
  }
}

async function entrarAluno(pagina) {
  await pagina.goto(`${base}/join/${codigo}`, { waitUntil: 'domcontentloaded' });
  await pagina.locator('.student-header .nome').waitFor({ timeout: 20000 });
  return (await pagina.locator('.student-header .nome').innerText()).trim();
}

async function iniciar(id) {
  const bloco = professor.locator(`#main-preview [data-block="${id}"]`);
  await bloco.scrollIntoViewIfNeeded();
  await bloco.getByRole('button', { name: 'Iniciar atividade' }).dispatchEvent('click');
  await monitor.waitFor();
  await monitor.locator('.lam-codigo').waitFor({ timeout: 15000 });
  const exibido = (await monitor.locator('.lam-codigo').innerText()).trim();
  assert.match(exibido, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/, 'o monitor exibe o código como XXXX-XXXX');
  const valor = exibido.replace('-', '');
  assert.match(valor, /^[A-Z0-9]{8}$/);
  return valor;
}

async function encerrar() {
  const botao = monitor.getByRole('button', { name: 'Encerrar atividade' });
  if ((await botao.count()) > 0 && (await botao.isVisible().catch(() => false))) {
    await botao.click().catch(() => {});
  }
  const fechar = monitor.getByRole('button', { name: 'Fechar', exact: true });
  if ((await fechar.count()) > 0 && (await fechar.isVisible().catch(() => false))) {
    await fechar.click().catch(() => {});
  }
}

async function conferirSemOverflow(pagina, largura, rotulo) {
  const medidas = await pagina.evaluate(() => {
    const shell = document.querySelector('.student-shell');
    return {
      janela: window.innerWidth,
      documento: document.documentElement.scrollWidth,
      corpo: document.body.scrollWidth,
      shell: shell ? { visivel: shell.clientWidth, total: shell.scrollWidth } : null,
    };
  });
  assert.ok(medidas.documento <= largura + 1, `${rotulo}: documento estoura (${medidas.documento} > ${largura})`);
  assert.ok(medidas.corpo <= largura + 1, `${rotulo}: body estoura (${medidas.corpo} > ${largura})`);
  assert.ok(
    !medidas.shell || medidas.shell.total <= medidas.shell.visivel + 1,
    `${rotulo}: shell estoura (${JSON.stringify(medidas.shell)})`,
  );
}

async function progressoDaAluna() {
  return alunoA.evaluate(async () => {
    const { sessionStore } = await import('/src/lib/backend/sessionStore.svelte.ts');
    const resposta = await fetch(
      `/api/live-activity/${encodeURIComponent(sessionStore.sessionId)}/progress?kind=quiz.multiple-choice`,
      { headers: { Authorization: `Bearer ${sessionStore.authToken}` } },
    );
    return { status: resposta.status, corpo: await resposta.json() };
  });
}

test.before(async () => {
  anteriorAmbiente = {
    raiz: process.env.NUWELL_PROJECT_ROOT,
    proxy: process.env.NUWELL_BACKEND_PROXY,
    habilitado: process.env.VITE_BACKEND_ENABLED,
    url: process.env.VITE_API_URL,
  };
  const portaVite = await portaLivre();
  pilha = await subirPilhaBackend(`http://127.0.0.1:${portaVite},http://localhost:${portaVite}`);
  raiz = await mkdtemp(join(tmpdir(), 'nuwell-vivo-enforce-'));
  process.env.NUWELL_PROJECT_ROOT = raiz;
  process.env.NUWELL_BACKEND_PROXY = pilha.backendUrl;
  process.env.VITE_BACKEND_ENABLED = 'true';
  process.env.VITE_API_URL = pilha.backendUrl;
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
  const contextoA = await navegador.newContext({ viewport: { width: 360, height: 800 } });
  // O aluno A mantém o HTTP disponível enquanto a rede recusa o WebSocket.
  await contextoA.routeWebSocket(/\/socket\.io\//, (rota) => rota.close());
  alunoA = await contextoA.newPage();
  alunoB = await navegador.newPage({ viewport: { width: 390, height: 844 } });
  professor.on('pageerror', (e) => erros.push(`professor: ${e.stack || e.message}`));
  alunoA.on('pageerror', (e) => erros.push(`aluno A: ${e.stack || e.message}`));
  alunoB.on('pageerror', (e) => erros.push(`aluno B: ${e.stack || e.message}`));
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
    ['VITE_API_URL', anteriorAmbiente?.url],
  ]) {
    if (valor === undefined) delete process.env[chave];
    else process.env[chave] = valor;
  }
  if (raiz) await rm(raiz, { recursive: true, force: true });
});

test.afterEach(async () => {
  if (monitor) await encerrar();
});

test('está em enforce (o teste só prova 401 nesse modo)', () => {
  assert.equal(
    process.env.ACTIVITY_AUTH,
    'enforce',
    'rode com ACTIVITY_AUTH=enforce (npm run test:enforce mostra o comando)',
  );
});

test(
  'aluno entra só com o código, ganha animal; dois alunos respondem o quiz (360 px)',
  { timeout: 120000 },
  async () => {
    codigo = await iniciar('q');
    const pollingDireto = alunoA.waitForResponse((resposta) => {
      const url = new URL(resposta.url());
      return (
        url.origin === pilha.backendUrl &&
        url.pathname === '/socket.io/' &&
        url.searchParams.get('transport') === 'polling' &&
        resposta.ok()
      );
    });
    const nomeA = await entrarAluno(alunoA);
    await pollingDireto;
    const nomeB = await entrarAluno(alunoB);

    const { ANIMAL_NAMES } = await import(pathToFileURL(join(diretorioBackend(), 'src', 'lib', 'animalNames.js')).href);
    assert.ok(ANIMAL_NAMES.includes(nomeA), `A ganhou nome de animal (${nomeA})`);
    assert.ok(ANIMAL_NAMES.includes(nomeB), `B ganhou nome de animal (${nomeB})`);
    assert.notEqual(nomeA, nomeB, 'os dois alunos recebem animais diferentes');
    animais = [nomeA, nomeB];

    await esperarAluno(alunoA, '.atv-aluno[data-modalidade="quiz"]');
    await esperarAluno(alunoB, '.atv-aluno[data-modalidade="quiz"]');
    const esperarTransporte = (pagina, esperado) =>
      pagina.waitForFunction(
        async (transporte) => {
          const { socketStore } = await import('/src/lib/backend/socketStore.svelte.ts');
          return socketStore.isConnected && socketStore.socket?.io.engine?.transport.name === transporte;
        },
        esperado,
        { timeout: 15000 },
      );
    await Promise.all([esperarTransporte(alunoA, 'polling'), esperarTransporte(alunoB, 'websocket')]);
    await conferirSemOverflow(alunoA, 360, 'quiz 360px');
    assert.equal(await alunoA.locator('.escolha-botao').count(), 3);

    await alunoA.locator('[data-opcao="b"]').click();
    await alunoA.locator('[data-enviar]').click();
    await alunoA.locator('.escolha-resultado[data-resultado="enviada"]').waitFor({ timeout: 15000 });
    await alunoB.locator('[data-opcao="c"]').click();
    await alunoB.locator('[data-enviar]').click();
    await alunoB.locator('.escolha-resultado[data-resultado="enviada"]').waitFor({ timeout: 15000 });

    await professor.waitForFunction(
      (nomes) => {
        const texto = document.querySelector('aside.lam .lam-alunos tbody')?.textContent ?? '';
        return (
          nomes.every((nome) => texto.includes(nome)) && texto.includes('Rio de Janeiro') && texto.includes('São Paulo')
        );
      },
      animais,
      { timeout: 15000 },
    );
    const linhas = await monitor.locator('.lam-alunos tbody tr').allInnerTexts();
    assert.equal(linhas.length, 2, `o monitor lista os dois alunos: ${JSON.stringify(linhas)}`);
    assert.match(linhas.join('\n'), /Rio de Janeiro/);
    assert.match(linhas.join('\n'), /São Paulo/);

    const antes = await progressoDaAluna();
    assert.equal(antes.status, 200);
    const dados = antes.corpo?.data ?? antes.corpo;
    assert.equal(dados.activity.status, 'active');
    assert.equal((dados.students ?? []).length, 1, 'o GET do aluno devolve só o próprio registro');
    assert.equal(dados.students[0].optionId, 'b');

    await encerrar();
    await alunoA.locator('[data-tela-aula]').waitFor({ timeout: 15000 });
    await alunoA.getByRole('button', { name: 'Ver resultado da atividade' }).click();
    await alunoA.locator('.escolha-botao.is-correta').waitFor({ timeout: 15000 });
    assert.equal(await alunoA.locator('.escolha-botao.is-correta .escolha-letra').innerText(), 'A');
  },
);

test('aluno troca de nome 10 vezes; a 11ª é recusada com mensagem e o nome persiste', { timeout: 120000 }, async () => {
  for (let i = 1; i <= 10; i += 1) {
    await alunoA.getByRole('button', { name: 'Trocar nome' }).click();
    await alunoA.getByLabel('Novo nome').fill(`Nome ${i}`);
    await alunoA.getByRole('button', { name: 'Salvar' }).click();
    await alunoA.locator('.student-header .nome', { hasText: `Nome ${i}` }).waitFor({ timeout: 15000 });
  }
  await alunoA.getByRole('button', { name: 'Trocar nome' }).click();
  await alunoA.getByLabel('Novo nome').fill('Nome 11');
  await alunoA.getByRole('button', { name: 'Salvar' }).click();
  const alerta = alunoA.getByRole('alert');
  await alerta.waitFor({ timeout: 15000 });
  assert.match(await alerta.innerText(), /máximo de vezes nesta sessão/);
  await alunoA.getByRole('button', { name: 'Cancelar' }).click();
  assert.equal((await alunoA.locator('.student-header .nome').innerText()).trim(), 'Nome 10');

  await alunoA.reload({ waitUntil: 'domcontentloaded' });
  await alunoA.locator('.student-header .nome', { hasText: 'Nome 10' }).waitFor({ timeout: 20000 });
});

test('recarregar durante o quiz recupera a resposta marcada', { timeout: 120000 }, async () => {
  codigo = await iniciar('q');
  await esperarAluno(alunoA, '.atv-aluno[data-modalidade="quiz"]');
  await alunoA.locator('[data-opcao="b"]').click();
  await alunoA.locator('[data-enviar]').click();
  await alunoA.locator('.escolha-resultado[data-resultado="enviada"]').waitFor({ timeout: 15000 });
  const antes = await progressoDaAluna();
  assert.equal(antes.status, 200);
  const dados = antes.corpo?.data ?? antes.corpo;
  assert.equal(dados.students?.[0]?.optionId, 'b');

  await alunoA.reload({ waitUntil: 'domcontentloaded' });
  await alunoA.locator('.student-header .nome', { hasText: 'Nome 10' }).waitFor({ timeout: 20000 });
  await esperarAluno(alunoA, '.atv-aluno[data-modalidade="quiz"]');
  assert.equal(
    await alunoA.locator('[data-opcao="b"]').getAttribute('aria-checked'),
    'true',
    'a alternativa marcada antes da recarga continua marcada',
  );
  await alunoA.locator('.escolha-resultado[data-resultado="enviada"]').waitFor({ timeout: 15000 });
  await encerrar();
});

test('enquete real: os dois alunos votam e veem o resultado (360 px)', { timeout: 120000 }, async () => {
  codigo = await iniciar('v');
  await esperarAluno(alunoA, '.atv-aluno[data-modalidade="votacao"]');
  await esperarAluno(alunoB, '.atv-aluno[data-modalidade="votacao"]');
  await conferirSemOverflow(alunoA, 360, 'votação 360px');
  assert.equal(await alunoA.locator('.escolha-botao').count(), 2);

  await alunoA.locator('[data-opcao="a"]').click();
  await alunoA.locator('[data-enviar]').click();
  await alunoA.locator('.escolha-resultado[data-resultado="enviada"]').waitFor({ timeout: 15000 });
  await alunoB.locator('[data-opcao="b"]').click();
  await alunoB.locator('[data-enviar]').click();
  await alunoB.locator('.escolha-resultado[data-resultado="enviada"]').waitFor({ timeout: 15000 });

  await professor.waitForFunction(
    (nomes) => {
      const texto = document.querySelector('aside.lam .lam-alunos tbody')?.textContent ?? '';
      return nomes.every((nome) => texto.includes(nome)) && texto.includes('Gráfico') && texto.includes('Algébrico');
    },
    ['Nome 10', animais[1]],
    { timeout: 15000 },
  );
  await encerrar();
  await alunoA.locator('[data-tela-aula]').waitFor({ timeout: 15000 });
  await alunoA.getByText('A aula está acontecendo').waitFor({ timeout: 15000 });
  await alunoA.getByRole('button', { name: 'Ver resultado da atividade' }).click();
  await alunoA.locator('.escolha-resultado[data-resultado="encerrada"]').waitFor({ timeout: 15000 });
  assert.match(await alunoA.locator('.escolha-botao.is-marcada .escolha-numero').innerText(), /50%/);
  assert.equal(await alunoA.locator('.escolha-botao.is-correta').count(), 0, 'votação não tem correta');
});

test('resposta aberta com foto chega ao professor, e recarregar recupera a resposta', { timeout: 120000 }, async () => {
  codigo = await iniciar('o');
  await esperarAluno(alunoA, '.atv-aluno[data-modalidade="resposta-aberta"]');
  await esperarAluno(alunoB, '.atv-aluno[data-modalidade="resposta-aberta"]');
  await conferirSemOverflow(alunoA, 360, 'resposta aberta 360px');

  const texto = 'Porque a integral de x ao quadrado vale um terço.';
  await alunoA.locator('#aberta-texto').fill(texto);
  await alunoA
    .locator('.aberta-anexar input[type="file"]')
    .setInputFiles({ name: 'resolucao.png', mimeType: 'image/png', buffer: FOTO_PNG });
  await alunoA.locator('.aberta-previa img').waitFor();
  await alunoA.getByRole('button', { name: 'Enviar resposta' }).click();
  await alunoA.locator('.aberta-resultado[data-resultado="enviada"]').waitFor({ timeout: 20000 });

  await monitor.locator('.lam-respostas li', { hasText: 'Nome 10' }).locator('p:not(.lam-nota)').waitFor({
    timeout: 20000,
  });
  const foto = monitor.locator('.lam-respostas .lam-foto img');
  await foto.waitFor();
  await professor.waitForFunction(
    () => {
      const img = document.querySelector('aside.lam .lam-foto img');
      return img && img.complete && img.naturalWidth > 0;
    },
    undefined,
    { timeout: 15000 },
  );

  await alunoA.reload({ waitUntil: 'domcontentloaded' });
  await esperarAluno(alunoA, '.atv-aluno[data-modalidade="resposta-aberta"]');
  assert.equal(await alunoA.locator('#aberta-texto').inputValue(), texto, 'a resposta escrita volta após recarregar');
  await alunoA.locator('.aberta-resultado[data-resultado="enviada"]').waitFor({ timeout: 15000 });

  await encerrar();
});

test('token inválido recebe 401 ao enviar progresso (enforce)', async () => {
  const resposta = await fetch(`${pilha.backendUrl}/api/live-activity/${codigo}/progress`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-invalido' },
    body: JSON.stringify({ kind: 'quiz.multiple-choice', activityId: 'x', studentId: 'x', action: 'join' }),
  });
  assert.equal(resposta.status, 401, `POST /progress devolveu ${resposta.status}: ${await resposta.text()}`);
});
