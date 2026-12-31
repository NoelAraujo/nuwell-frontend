// MEMÓRIA: não remover este import. Execute via npm test -- scripts/testes/conferencia-sympy-assistente.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/guias/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { abrir } from '../../src/lib/deck/ndjson.ts';

const PASSOS = [
  { latex: '(x+1)^2 = x^2+2x+1', nome: 'Expandir' },
  { latex: '2x+2 = 2(x+1)', nome: 'Fatorar' },
  { latex: '2+2 = 5', nome: 'Erro de propósito' },
  { latex: 'x = 2', nome: 'Condição' },
];
const LATEX_FINAL = '\\begin{aligned}' + PASSOS.map((passo) => passo.latex).join(' \\\\ ') + '\\end{aligned}';

function deck(dadosDaEquacao) {
  const linhas = [
    { f: 'nuwell/deck/1', v: 3, t: 'Teste da conferência' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'Teste' },
      g: { colunas: [1], linhas: [1, 1], areas: [['texto'], ['eq']], rolagem: true },
    },
    { i: 'texto', T: 'texto', d: { texto: 'Slide de teste.' } },
    { i: 'eq', T: 'equacao', d: dadosDaEquacao },
  ];
  return linhas.map((linha) => JSON.stringify(linha)).join('\n') + '\n';
}

const INICIAL = deck({ latex: 'x = x', legenda: '' });
const FINAL = deck({
  latex: LATEX_FINAL,
  legenda: '',
  deducao: { ativo: true, modo: 'anota', passos: PASSOS },
});

function sse(eventos) {
  return eventos.map((evento) => 'data: ' + JSON.stringify(evento) + '\n\n').join('');
}

async function abrirAssistente(pagina) {
  if ((await pagina.locator('.assistente-janela').count()) === 0) {
    await pagina.getByRole('button', { name: /Assistente de IA/ }).first().click();
    await pagina.locator('.assistente-janela').waitFor({ timeout: 30000 });
  }
}

async function estadosDosItens(pagina) {
  return await pagina
    .locator('.assistente-janela .conferencia-lista li')
    .evaluateAll((elementos) => elementos.map((elemento) => elemento.getAttribute('data-estado')));
}

async function depuracao(pagina) {
  return await pagina.evaluate(() => {
    const a = window.__assistente;
    const e = a?.execucao;
    return {
      rodando: a?.rodando,
      opcao: a?.opcoes?.conferirContas,
      execucao: e
        ? {
            id: e.id,
            fim: e.fim,
            mensagem: e.mensagem,
            dialogo: e.dialogo,
            passos: e.passos.map((passo) => passo.tipo),
            atividade: e.atividade,
            caiu: e.caiu,
          }
        : null,
      turnos: a?.turnos?.map((turno) => ({
        id: turno.id,
        fim: turno.execucao?.fim ?? null,
        conferencia: turno.conferencia
          ? {
              fase: turno.conferencia.fase,
              problema: turno.conferencia.problema ?? null,
              itens: turno.conferencia.itens.length,
            }
          : null,
      })),
    };
  });
}

test('assistente do editor confere uma dedução real, persiste e marca edição como desatualizada', { timeout: 240000 }, async () => {
  const inicialLido = abrir(INICIAL);
  assert.equal(inicialLido.ok, true, inicialLido.erro);
  const finalLido = abrir(FINAL);
  assert.equal(finalLido.ok, true, finalLido.erro);

  const temp = await mkdtemp(join(tmpdir(), 'nuwell-sympy-assistente-'));
  const ambienteAnterior = {
    projetos: process.env.NUWELL_PROJECT_ROOT,
    harness: process.env.NUWELL_HARNESS,
  };
  process.env.NUWELL_PROJECT_ROOT = temp;
  process.env.NUWELL_HARNESS = 'http://127.0.0.1:1';
  await mkdir(join(temp, 'projetos', 'demo'), { recursive: true });
  const caminhoDeck = join(temp, 'projetos', 'demo', 'deck.ndjson');
  await writeFile(caminhoDeck, INICIAL);

  let servidorVite;
  let navegador;
  try {
    servidorVite = await createServer({
      logLevel: 'error',
      cacheDir: join(temp, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1', strictPort: false },
    });
    await servidorVite.listen();
    const endereco = servidorVite.httpServer.address();
    if (!endereco || typeof endereco === 'string') throw new Error('o Vite não informou a porta');
    const base = 'http://127.0.0.1:' + endereco.port;

    navegador = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
    const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 } });
    const pagina = await contexto.newPage();

    const inesperadas = [];
    const estado = {
      ollama: { ok: true, url: 'http://127.0.0.1:1', versao: 'falso', erro: null },
      modelos: [{ nome: 'falso:1b', tamanho: 1, ferramentas: true, pensa: false }],
      execucao: null,
      aula: { titulo: 'Teste da conferência', slides: [] },
      fila: { simultaneas: 1, rodando: 0, esperando: 0 },
    };
    const destino = { provedor: 'local', porta: 11434, chaves: { openrouter: false, deepseek: false } };
    const eventos = [
      { tipo: 'inicio', seq: 1, t: 0, modelo: 'falso:1b', pedido: 'Adicione uma dedução com os passos.' },
      { tipo: 'ferramenta', seq: 2, t: 0.1, nome: 'alterar_bloco', args: { bloco: 'eq' } },
      { tipo: 'resultado', seq: 3, t: 0.2, nome: 'alterar_bloco', ok: true, texto: 'Bloco eq alterado.' },
      { tipo: 'aula', seq: 4, t: 0.3, resumo: { titulo: 'Teste da conferência', slides: [] } },
      { tipo: 'fim', seq: 5, t: 0.4, estado: 'concluido', mensagem: 'Pronto.' },
    ];

    await pagina.route('**/harness/api/**', async (rota) => {
      const requisicao = rota.request();
      const url = new URL(requisicao.url());
      const caminho = url.pathname.replace(/^\/harness\/api/, '');
      const metodo = requisicao.method();
      const responder = (corpo, status = 200, contentType = 'application/json') =>
        rota.fulfill({ status, contentType, body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) });

      if (metodo === 'GET' && caminho === '/estado') return responder(estado);
      if (metodo === 'GET' && caminho === '/conexao') return responder(destino);
      if (metodo === 'POST' && caminho === '/aula/carregar') return responder({ ok: true });
      if (metodo === 'POST' && caminho === '/execucoes') return responder({ id: 'exec-teste' });
      if (metodo === 'GET' && caminho === '/execucoes/exec-teste/eventos') {
        return rota.fulfill({
          status: 200,
          headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' },
          body: sse(eventos),
        });
      }
      if (metodo === 'GET' && caminho === '/aula') {
        return responder({ ndjson: FINAL, resumo: { titulo: 'Teste da conferência', slides: [] } });
      }
      inesperadas.push(metodo + ' ' + caminho);
      return responder({ erro: 'rota não mockada: ' + metodo + ' ' + caminho }, 404);
    });

    await pagina.goto(base + '/?projeto=demo', { waitUntil: 'domcontentloaded' });
    await pagina.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      window.__editor = editor;
    });
    await pagina.waitForFunction(() => window.__editor?.slides?.length > 0, null, { timeout: 30000 });

    await abrirAssistente(pagina);
    await pagina.locator('.assistente-janela [data-conexao="pronto"]').waitFor({ state: 'attached', timeout: 30000 });
    await pagina.evaluate(async () => {
      const { assistente } = await import('/src/lib/harness/assistente.svelte.ts');
      window.__assistente = assistente;
    });

    await pagina.getByRole('button', { name: 'Opções do assistente' }).click();
    await pagina.locator('.assistente-janela summary').filter({ hasText: 'Criação de slides' }).click();
    const chave = pagina.getByRole('switch', { name: 'Conferir contas com SymPy' });
    await chave.waitFor();
    assert.equal(await chave.getAttribute('aria-checked'), 'false', 'a opção deve começar desligada');
    await chave.click();
    assert.equal(await chave.getAttribute('aria-checked'), 'true', 'a opção deve ligar');
    await pagina.locator('.assistente-janela .botao-voltar').click();

    const campo = pagina.locator('#assistente-pedido');
    await campo.waitFor();
    await campo.fill('Adicione uma dedução com os passos no slide atual.');
    await pagina.getByRole('button', { name: 'Enviar' }).click();

    await pagina.waitForFunction(
      () =>
        window.__editor.slides.some((slide) =>
          slide.blocks.some((bloco) => bloco.type === 'equacao' && bloco.data?.deducao?.ativo === true),
        ),
      null,
      { timeout: 60000 },
    );
    const blocoAntes = await pagina.evaluate(() => {
      const slide = window.__editor.slides.find((s) => s.blocks.some((b) => b.type === 'equacao'));
      const bloco = slide.blocks.find((b) => b.type === 'equacao');
      return { slideId: slide.id, blockId: bloco.id, quantidade: slide.blocks.length, dados: JSON.parse(JSON.stringify(bloco.data)) };
    });

    await pagina
      .waitForFunction(
        () => {
          const execucao = window.__assistente?.execucao;
          return Boolean(execucao && execucao.fim);
        },
        null,
        { timeout: 30000 },
      )
      .catch(async (erro) => {
        throw new Error('A execução não terminou: ' + JSON.stringify(await depuracao(pagina)) + ' / ' + erro.message);
      });
    const secao = pagina.locator('.assistente-janela .conferencia');
    await secao.waitFor({ timeout: 30000 }).catch(async (erro) => {
      throw new Error('A conferência não apareceu: ' + JSON.stringify(await depuracao(pagina)) + ' / ' + erro.message);
    });
    await pagina
      .locator('.assistente-janela .conferencia[data-fase="concluida"]')
      .waitFor({ timeout: 90000 })
      .catch(async (erro) => {
        const fase = await secao.getAttribute('data-fase');
        const texto = await secao.innerText();
        throw new Error(
          'Conferência não concluiu (fase=' + fase + '): ' + texto + ' / ' + JSON.stringify(await depuracao(pagina)) + ' / ' + erro.message,
        );
      });
    const itens = pagina.locator('.assistente-janela .conferencia-lista li');
    await itens.first().waitFor();
    assert.equal(await itens.count(), 4, 'a dedução deve render quatro igualdades');
    assert.deepEqual(await estadosDosItens(pagina), [
      'equivalente',
      'equivalente',
      'inconsistente',
      'não verificado',
    ]);
    const primeiro = await itens.first().innerText();
    assert.match(primeiro, /Slide 1/);
    assert.match(primeiro, /Bloco eq/);
    assert.match(primeiro, /\(x\+1\)\^2 = x\^2\+2x\+1/);
    assert.match(primeiro, /equivalente/);

    const blocoDepois = await pagina.evaluate(() => {
      const slide = window.__editor.slides.find((s) => s.blocks.some((b) => b.type === 'equacao'));
      const bloco = slide.blocks.find((b) => b.type === 'equacao');
      return { slideId: slide.id, blockId: bloco.id, quantidade: slide.blocks.length, dados: JSON.parse(JSON.stringify(bloco.data)) };
    });
    assert.deepEqual(blocoDepois, blocoAntes, 'a conferência não pode modificar os slides');
    assert.equal(blocoDepois.quantidade, 2);

    let salvo = '';
    const limite = Date.now() + 20000;
    while (Date.now() < limite) {
      try {
        salvo = await readFile(caminhoDeck, 'utf8');
      } catch {
        salvo = '';
      }
      if (salvo.includes('"deducao"') && salvo.includes('"passos"')) break;
      await new Promise((resolver) => setTimeout(resolver, 150));
    }
    assert.ok(salvo.includes('"deducao"'), 'o autosave precisa gravar a dedução antes do reload');

    const fechar = pagina.getByRole('button', { name: /Fechar Assistente de IA/ });
    if ((await fechar.count()) > 0) await fechar.click();
    await pagina.reload({ waitUntil: 'domcontentloaded' });
    await pagina.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      window.__editor = editor;
    });
    await pagina.waitForFunction(() => window.__editor?.slides?.length > 0, null, { timeout: 30000 });
    await abrirAssistente(pagina);
    await pagina.locator('.assistente-janela .conferencia[data-fase="concluida"]').waitFor({ timeout: 60000 });
    const itensRestaurados = pagina.locator('.assistente-janela .conferencia-lista li');
    await itensRestaurados.first().waitFor();
    assert.equal(await itensRestaurados.count(), 4, 'a conversa guardada deve restaurar os quatro itens');
    assert.deepEqual(await estadosDosItens(pagina), [
      'equivalente',
      'equivalente',
      'inconsistente',
      'não verificado',
    ]);

    const editado = await pagina.evaluate(() => {
      const slide = window.__editor.slides.find((s) => s.blocks.some((b) => b.type === 'equacao'));
      const bloco = slide.blocks.find((b) => b.type === 'equacao');
      const dados = JSON.parse(JSON.stringify(bloco.data));
      dados.deducao.passos[0].latex = '(x+1)^2 = x^2+1';
      return window.__editor.updateBlockContent(slide.id, bloco.id, dados);
    });
    assert.equal(editado.ok, true, editado.erro);
    const desatualizados = pagina.locator('.assistente-janela .conferencia-lista li.desatualizada');
    await desatualizados.first().waitFor({ timeout: 15000 });
    assert.equal(await desatualizados.count(), 4, 'todos os itens do bloco editado devem ficar desatualizados');
    assert.deepEqual(await estadosDosItens(pagina), [
      'não verificado',
      'não verificado',
      'não verificado',
      'não verificado',
    ]);
    assert.ok((await pagina.locator('.assistente-janela .conferencia-desatualizada').count()) >= 1);

    assert.deepEqual(inesperadas, [], 'rotas do harness não previstas: ' + inesperadas.join(', '));
  } finally {
    await navegador?.close().catch(() => {});
    await servidorVite?.close().catch(() => {});
    if (ambienteAnterior.projetos === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = ambienteAnterior.projetos;
    if (ambienteAnterior.harness === undefined) delete process.env.NUWELL_HARNESS;
    else process.env.NUWELL_HARNESS = ambienteAnterior.harness;
    await rm(temp, { recursive: true, force: true });
  }
});
