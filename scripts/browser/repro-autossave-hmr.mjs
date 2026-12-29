// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Regressão do piscar depois de soltar um bloco: o autosave grava o NDJSON, mas
// o Vite não pode recarregar a página por causa do import.meta.glob eager.
// Usa o editor e a API reais numa cópia temporária, com um deck sintético.
// Nenhum arquivo de projetos/ do usuário é lido ou gravado.
// Rodar: node scripts/repro-autossave-hmr.mjs
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const projeto = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const temporario = await mkdtemp(join(tmpdir(), 'nuwell-autossave-hmr-'));
const pastaDeck = join(temporario, 'projetos', 'cidade-de-15-minutos');
const arquivoDeck = join(pastaDeck, 'deck.ndjson');
const fixture =
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Teste do autosave' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'TESTE', rodape: '' },
      g: {
        base: 'coluna',
        colunas: [1],
        linhas: [1, 1, 1],
        areas: [['titulo'], ['primeiro'], ['segundo']],
        rolagem: true,
      },
    },
    { i: 'titulo', T: 'titulo', d: { titulo: 'Teste do autosave', subtitulo: '' } },
    { i: 'primeiro', T: 'texto', d: { texto: 'Primeiro bloco' } },
    { i: 'segundo', T: 'texto', d: { texto: 'Segundo bloco' } },
  ]
    .map((linha) => JSON.stringify(linha))
    .join('\n') + '\n';

let servidor;
let browser;
try {
  await Promise.all(
    ['src', 'vite', 'vite.config.ts', 'svelte.config.js', 'index.html', 'package.json', 'tsconfig.json'].map(
      (arquivo) => cp(join(projeto, arquivo), join(temporario, arquivo), { recursive: true }),
    ),
  );
  await symlink(join(projeto, 'node_modules'), join(temporario, 'node_modules'), 'dir');
  await mkdir(pastaDeck, { recursive: true });
  await writeFile(arquivoDeck, fixture);
  servidor = await createServer({
    root: temporario,
    configFile: join(temporario, 'vite.config.ts'),
    cacheDir: join(temporario, '.vite-cache'),
    server: { host: '127.0.0.1', port: 0, strictPort: false },
  });
  // REPRO_HMR_BASELINE=1 reproduz o comportamento anterior para comparar.
  if (process.env.REPRO_HMR_BASELINE === '1')
    delete servidor.config.plugins.find((plugin) => plugin.name === 'nuwell:projetos').hotUpdate;
  await servidor.listen();
  const endereco = servidor.httpServer.address();
  assert.ok(endereco && typeof endereco === 'object');
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(15000);
  // Mantém a janela aberta ao lado da árvore, sem cobrir os alvos do arrasto.
  await page.addInitScript(() => {
    localStorage.setItem(
      'nuwell-novo-frontend:janela:slide-settings',
      JSON.stringify({
        versao: 1,
        geometria: { x: 900, y: 100, largura: 500, altura: 720 },
      }),
    );
  });
  const erros = [];
  const mensagens = [];
  let documentos = 0;
  let editorUrl;
  page.on('pageerror', (erro) => erros.push(String(erro)));
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documentos++;
    if (new URL(request.url()).pathname === '/src/lib/state/editor.svelte.ts') editorUrl = request.url();
  });
  page.on('websocket', (socket) =>
    socket.on('framereceived', (frame) => {
      try {
        mensagens.push(JSON.parse(String(frame.payload)));
      } catch {
        /* ignora frames não JSON */
      }
    }),
  );
  await page.goto(`http://127.0.0.1:${endereco.port}/`, { waitUntil: 'networkidle' });
  await page.locator('#slide-settings-trigger').click();
  await page.locator('dialog[data-janela="slide-settings"][open]').waitFor();
  await page.locator('#slide-estrutura-trigger').click();
  const lista = page.locator('.estrutura-blocos[data-slide="1"]');
  const primeiro = lista.locator('[data-bloco="primeiro"] > .estrutura-linha');
  const segundo = lista.locator('[data-bloco="segundo"] > .estrutura-linha');
  await primeiro.hover();
  await primeiro.waitFor({ state: 'visible' });
  await page.waitForFunction(() => !document.querySelector('#main-preview [data-skeleton]'));
  await page.evaluate(() => {
    window.__reproAutosave = {
      preview: document.querySelector('#main-preview'),
      janela: document.querySelector('dialog[data-janela="slide-settings"]'),
      bloco: document.querySelector('#main-preview [data-block="segundo"]'),
    };
  });
  assert.ok(editorUrl, 'runtime do editor foi observado');
  const passosAntes = await page.evaluate(async (url) => (await import(url)).editor.passos, editorUrl);
  const documentosAntes = documentos;
  const caixaOrigem = await segundo.boundingBox();
  const caixaDestino = await primeiro.boundingBox();
  assert.ok(caixaOrigem && caixaDestino, 'blocos visíveis na árvore');
  const salvamento = page.waitForResponse(
    (response) => response.request().method() === 'PUT' && response.url().includes('/api/projetos/'),
  );
  await page.mouse.move(caixaOrigem.x + 80, caixaOrigem.y + caixaOrigem.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(350);
  await page.mouse.move(caixaDestino.x + 80, caixaDestino.y + 4, { steps: 15 });
  await page.waitForTimeout(200);
  await page.mouse.up();
  const resposta = await salvamento;
  assert.equal(resposta.status(), 200, 'autosave persiste o arrasto pela API real');
  const { revisao } = await resposta.json();
  await esperarEvento(revisao);
  await page.waitForTimeout(250);
  assert.equal(documentos, documentosAntes, 'salvar o arrasto não recarrega o documento');
  assert.ok(!mensagens.some((mensagem) => mensagem.type === 'full-reload'), 'NDJSON não propaga full-reload pelo HMR');
  const estado = await page.evaluate(async (url) => {
    const { editor } = await import(url);
    const anterior = window.__reproAutosave;
    return {
      previewPreservado: anterior?.preview === document.querySelector('#main-preview'),
      janelaPreservada:
        anterior?.janela === document.querySelector('dialog[data-janela="slide-settings"]') && anterior.janela.open,
      blocoPreservado: anterior?.bloco === document.querySelector('#main-preview [data-block="segundo"]'),
      ordem: editor.slide.grid.areas.flat(),
      passos: editor.passos,
    };
  }, editorUrl);
  assert.ok(
    estado.previewPreservado && estado.janelaPreservada && estado.blocoPreservado,
    'palco, janela e bloco mantêm os mesmos elementos',
  );
  assert.deepEqual(estado.ordem, ['titulo', 'segundo', 'primeiro'], 'arrasto mudou a ordem dos blocos');
  assert.equal(estado.passos, passosAntes + 1, 'histórico de desfazer sobrevive ao autosave');

  const salvamentoDoUndo = page.waitForResponse(
    (response) => response.request().method() === 'PUT' && response.url().includes('/api/projetos/'),
  );
  const desfeito = await page.evaluate(async (url) => {
    const { editor } = await import(url);
    return { ok: editor.desfazer(), ordem: editor.slide.grid.areas.flat(), passos: editor.passos };
  }, editorUrl);
  assert.ok(desfeito.ok, 'o gesto pode ser desfeito depois do salvamento');
  assert.deepEqual(desfeito.ordem, ['titulo', 'primeiro', 'segundo'], 'desfazer devolve a ordem original');
  assert.equal(desfeito.passos, passosAntes);
  const respostaDoUndo = await salvamentoDoUndo;
  assert.equal(respostaDoUndo.status(), 200);
  await esperarEvento((await respostaDoUndo.json()).revisao);
  assert.equal(documentos, documentosAntes, 'salvar o undo também não recarrega');

  // Uma edição externa continua chegando pelo evento customizado, sem reload.
  const textoSalvo = await readFile(arquivoDeck, 'utf8');
  const externo = textoSalvo.replace('Primeiro bloco', 'Texto editado por fora');
  await writeFile(arquivoDeck, externo);
  await page.locator('#main-preview [data-block="primeiro"]').filter({ hasText: 'Texto editado por fora' }).waitFor();
  assert.equal(documentos, documentosAntes, 'editar o arquivo por fora atualiza o conteúdo sem recarregar');
  assert.ok(
    await page.evaluate(
      () => window.__reproAutosave?.janela === document.querySelector('dialog[data-janela="slide-settings"]'),
    ),
    'a janela continua montada depois da edição externa',
  );

  // Criar/apagar um projeto também muda o glob eager. O cache precisa refletir
  // a nova lista no próximo carregamento, mantendo a sessão atual em tela.
  const criado = await page.request.put(`http://127.0.0.1:${endereco.port}/api/projetos/outro-projeto`, {
    data: { texto: fixture, revisao: null },
  });
  assert.equal(criado.status(), 200);
  await esperarEvento((await criado.json()).revisao, 'outro-projeto');
  const moduloComNovoProjeto = await page.request.get(`http://127.0.0.1:${endereco.port}/src/lib/data/slides.ts`);
  assert.ok(
    (await moduloComNovoProjeto.text()).includes('/projetos/outro-projeto/deck.ndjson'),
    'cache do glob inclui o projeto criado',
  );
  await rm(join(temporario, 'projetos', 'outro-projeto', 'deck.ndjson'));
  await esperarEvento(null, 'outro-projeto');
  const moduloSemProjeto = await page.request.get(`http://127.0.0.1:${endereco.port}/src/lib/data/slides.ts`);
  assert.ok(
    !(await moduloSemProjeto.text()).includes('/projetos/outro-projeto/deck.ndjson'),
    'cache do glob remove o projeto apagado',
  );
  await page.waitForTimeout(250);
  assert.equal(documentos, documentosAntes, 'criar/apagar projetos não recarrega a sessão');
  assert.ok(
    !mensagens.some((mensagem) => mensagem.type === 'full-reload'),
    'nenhuma mudança de NDJSON dispara full-reload',
  );
  assert.deepEqual(erros, [], 'navegador sem erros');
  console.log(
    'ok: autosave, undo, edição externa e criação/exclusão sem reload; DOM e janela preservados; cache atualizado.',
  );

  async function esperarEvento(revisao, nome = 'cidade-de-15-minutos') {
    const fim = Date.now() + 5000;
    while (
      !mensagens.some(
        (mensagem) =>
          mensagem.type === 'custom' &&
          mensagem.event === 'deck:mudou' &&
          mensagem.data.nome === nome &&
          mensagem.data.revisao === revisao,
      )
    ) {
      assert.ok(Date.now() < fim, 'watcher deve emitir deck:mudou depois do autosave');
      await page.waitForTimeout(25);
    }
  }
} finally {
  await browser?.close();
  await servidor?.close();
  await rm(temporario, { recursive: true, force: true });
}
