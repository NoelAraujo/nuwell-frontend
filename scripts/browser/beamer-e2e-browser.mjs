// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
/** Fluxo real com API, WebSocket e disco temporários. Nunca grava projetos do usuário. */
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { WebSocket } from 'ws';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
const root = fileURLToPath(new URL('../../', import.meta.url));
const isolated = await mkdtemp(join(tmpdir(), 'nuwell-beamer-e2e-'));
process.env.NUWELL_PROJECT_ROOT = isolated;
let vite, browser;
try {
  vite = await createServer({ root, server: { port: 0, strictPort: false, host: '127.0.0.1' }, clearScreen: false });
  await vite.listen();
  const port = vite.httpServer.address().port;
  const origin = `http://127.0.0.1:${port}`;
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  });
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  await page.addInitScript(() => {
    const Native = window.WebSocket;
    window.__deckSockets = [];
    window.WebSocket = class extends Native {
      constructor(...args) {
        super(...args);
        if (String(args[0]).includes('/api/sincronizar')) window.__deckSockets.push(this);
      }
    };
  });
  const errors = [];
  const sent = [];
  let importRequests = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/importar/beamer') && request.method() === 'POST')
      importRequests++;
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('websocket', (ws) => {
    if (ws.url().includes('/api/sincronizar'))
      ws.on('framesent', (frame) => {
        try {
          sent.push(JSON.parse(frame.payload));
        } catch {}
      });
  });
  await page.goto(origin);
  if (await page.locator('#file-menu-trigger').count()) await page.locator('#file-menu-trigger').click();
  await page.locator('#import-beamer-trigger').waitFor();
  await page.locator('#import-beamer-trigger').click();
  const tex = String.raw`\documentclass{beamer}
\title{Importação E2E real}\author{Autor de teste}
\begin{document}
\begin{frame}{Primeiro slide}
Conteúdo original para editar.
\[E=mc^2\]
\end{frame}
\begin{frame}{Segundo slide}
\begin{itemize}\item Um\item Dois\end{itemize}
\end{frame}
\end{document}`;
  await page
    .locator('#beamer-files')
    .setInputFiles({ name: 'main.tex', mimeType: 'text/plain', buffer: Buffer.from(tex) });
  await page.getByRole('button', { name: 'Converter e revisar' }).click();
  await page.getByRole('heading', { name: 'Importação E2E real', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Importar e abrir' }).click();
  await page.waitForFunction(() => new URL(location.href).searchParams.has('projeto'));
  const nome = new URL(page.url()).searchParams.get('projeto');
  await page.locator('.document-title').filter({ hasText: 'Importação E2E real' }).waitFor();
  assert.equal((await page.locator('.filmstrip').count()) > 0, true);
  const path = join(isolated, 'projetos', nome, 'deck.ndjson');
  const read = abrir(await readFile(path, 'utf8'));
  assert.equal(read.ok, true);
  assert.equal(read.deck.slides.length, 2);
  assert.equal(read.deck.metadados.autor, 'Autor de teste');
  // Alteração do arquivo por agente local deve chegar ao DOM sem reload.
  const textBlock = read.deck.slides[0].blocks.find((b) => b.type === 'texto');
  textBlock.data.texto = 'Mudança externa recebida pelo WebSocket';
  await writeFile(path, paraNDJSON(read.deck));
  await page.getByText('Mudança externa recebida pelo WebSocket', { exact: true }).first().waitFor();
  // Edição UI real deve gerar uma transação pequena, sem parser.
  const module = await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    return editor.slides[0].id;
  });
  await page.evaluate(
    async ({ slide, id }) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.updateBlockContent(slide, id, { texto: 'Edição local sincronizada' });
    },
    { slide: module, id: textBlock.id },
  );
  await page.waitForFunction(() => document.querySelector('.editor-header') && !document.querySelector('.save-state'));
  await new Promise((resolve) => setTimeout(resolve, 1100));
  const saved = abrir(await readFile(path, 'utf8'));
  assert.equal(saved.ok, true);
  assert.equal(saved.deck.slides[0].blocks.find((b) => b.id === textBlock.id).data.texto, 'Edição local sincronizada');
  const transaction = sent.findLast((m) => m.type === 'transaction');
  assert.ok(transaction);
  assert.equal(transaction.ops[0].op, 'set');
  assert.equal(transaction.ops[0].i, textBlock.id);
  assert.ok(JSON.stringify(transaction).length < 600);
  // Outro cliente (agente) altera o deck por operação validada.
  const socket = new WebSocket(`ws://127.0.0.1:${port}/api/sincronizar`);
  const messages = [];
  socket.on('message', (data) => messages.push(JSON.parse(data)));
  await new Promise((resolve) => socket.once('open', resolve));
  socket.send(JSON.stringify({ type: 'subscribe', nome }));
  for (let i = 0; i < 50 && !messages.some((m) => m.type === 'snapshot'); i++)
    await new Promise((r) => setTimeout(r, 20));
  const snapshot = messages.find((m) => m.type === 'snapshot');
  assert.ok(snapshot);
  socket.send(
    JSON.stringify({
      type: 'transaction',
      nome,
      id: 'agent-e2e',
      base: snapshot.revisao,
      ops: [{ op: 'set', s: 's0000001', i: textBlock.id, d: { texto: 'Conteúdo alterado pelo agente' } }],
    }),
  );
  await page.getByText('Conteúdo alterado pelo agente', { exact: true }).first().waitFor();
  const afterAgent = abrir(await readFile(path, 'utf8'));
  assert.equal(afterAgent.ok, true);
  const added = {
    id: 'agente-equacao',
    type: 'equacao',
    data: { latex: String.raw`\alpha+\beta=\gamma`, legenda: 'Equação criada pelo agente' },
  };
  const ids = afterAgent.deck.slides[0].blocks.map((b) => b.id).concat(added.id);
  const ack = messages.find((m) => m.type === 'ack' && m.id === 'agent-e2e');
  assert.ok(ack);
  socket.send(
    JSON.stringify({
      type: 'transaction',
      nome,
      id: 'agent-estrutura',
      base: ack.revisao,
      ops: [
        { op: 'insert', s: 's0000001', bloco: added },
        {
          op: 'grid',
          s: 's0000001',
          g: { colunas: [1], linhas: ids.map(() => 1), areas: ids.map((id) => [id]), rolagem: true },
        },
        { op: 'remove-slide', s: 's0000002' },
      ],
    }),
  );
  await page.locator('.composition-stage [data-block="agente-equacao"]').waitFor();
  const structural = abrir(await readFile(path, 'utf8'));
  assert.equal(structural.deck.slides.length, 1);
  assert.ok(structural.deck.slides[0].blocks.some((b) => b.id === added.id));
  socket.close();
  await page.reload();
  await page.getByText('Conteúdo alterado pelo agente', { exact: true }).first().waitFor();
  // Corrida debounce x edição externa: nenhuma das versões pode sumir sem escolha.
  await page.evaluate(
    async ({ slide, id }) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      window.__editor = editor;
      editor.updateBlockContent(slide, id, { texto: 'Rascunho local em conflito' });
    },
    { slide: module, id: textBlock.id },
  );
  const concurrent = abrir(await readFile(path, 'utf8'));
  assert.equal(concurrent.ok, true);
  concurrent.deck.slides[0].blocks.find((b) => b.id === textBlock.id).data.texto = 'Versão externa concorrente';
  await writeFile(path, paraNDJSON(concurrent.deck));
  await page.getByRole('button', { name: 'Salvar minha versão', exact: true }).waitFor();
  await new Promise((resolve) => setTimeout(resolve, 1100));
  assert.equal(
    abrir(await readFile(path, 'utf8')).deck.slides[0].blocks.find((b) => b.id === textBlock.id).data.texto,
    'Versão externa concorrente',
  );
  await page.getByText('Rascunho local em conflito', { exact: true }).first().waitFor();
  await page.getByRole('button', { name: 'Salvar minha versão', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.editor-header') && !document.querySelector('.save-state'));
  assert.equal(
    abrir(await readFile(path, 'utf8')).deck.slides[0].blocks.find((b) => b.id === textBlock.id).data.texto,
    'Rascunho local em conflito',
  );
  // Reconectar após ficar offline: manter rascunho até escolha explícita.
  await page.context().setOffline(true);
  await page.evaluate(
    ({ slide, id }) => {
      for (const ws of window.__deckSockets) ws.close();
      window.__editor.updateBlockContent(slide, id, { texto: 'Rascunho feito offline' });
    },
    { slide: module, id: textBlock.id },
  );
  await new Promise((resolve) => setTimeout(resolve, 1000));
  const offlineRemote = abrir(await readFile(path, 'utf8'));
  offlineRemote.deck.slides[0].blocks.find((b) => b.id === textBlock.id).data.texto = 'Mudança remota durante offline';
  await writeFile(path, paraNDJSON(offlineRemote.deck));
  await page.context().setOffline(false);
  await page.getByRole('button', { name: 'Carregar versão do disco', exact: true }).waitFor();
  await page.getByText('Rascunho feito offline', { exact: true }).first().waitFor();
  await new Promise((resolve) => setTimeout(resolve, 1100));
  assert.equal(
    abrir(await readFile(path, 'utf8')).deck.slides[0].blocks.find((b) => b.id === textBlock.id).data.texto,
    'Mudança remota durante offline',
  );
  await page.getByRole('button', { name: 'Carregar versão do disco', exact: true }).click();
  await page.getByText('Mudança remota durante offline', { exact: true }).first().waitFor();
  // Sem outra edição remota, reconectar deve salvar o rascunho sozinho.
  await page.context().setOffline(true);
  await page.evaluate(
    ({ slide, id }) => {
      for (const ws of window.__deckSockets) ws.close();
      window.__editor.updateBlockContent(slide, id, { texto: 'Rascunho offline salvo ao reconectar' });
    },
    { slide: module, id: textBlock.id },
  );
  await new Promise((resolve) => setTimeout(resolve, 1100));
  await page.context().setOffline(false);
  await page.waitForFunction(() => document.querySelector('.editor-header') && !document.querySelector('.save-state'));
  let persisted = false;
  for (let i = 0; i < 50; i++) {
    const current = abrir(await readFile(path, 'utf8'));
    persisted =
      current.ok &&
      current.deck.slides[0].blocks.find((b) => b.id === textBlock.id).data.texto ===
        'Rascunho offline salvo ao reconectar';
    if (persisted) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.equal(persisted, true, 'Rascunho sem conflito deve salvar depois da reconexão.');
  assert.equal(importRequests, 2, 'Edições e reconexões não podem chamar o parser Beamer.');
  await page.locator('#present-trigger').click();
  await page.locator('dialog[open] .present-rendered-slide').first().waitFor();
  assert.equal(errors.length, 0, errors.join('\n'));
  console.log(
    JSON.stringify({
      resultado: 'PASS',
      slidesImportados: 2,
      slidesAposOperacoesAgente: 1,
      importacao: 'API real e publicação atômica',
      edicaoExterna: 'WebSocket',
      edicaoLocal: 'set incremental',
      bytesTransacao: Buffer.byteLength(JSON.stringify(transaction)),
      agente: 'transação validada',
      reabertura: true,
      conflito: 'rascunho preservado e escolha explícita',
      reconexao: 'offline preserva rascunho e salva ao voltar sem conflito',
      chamadasImportacao: importRequests,
      apresentacao: true,
      errosJS: errors,
    }),
  );
} finally {
  await browser?.close();
  await vite?.close();
  await rm(isolated, { recursive: true, force: true });
  delete process.env.NUWELL_PROJECT_ROOT;
}
