// MEMÓRIA: não remover este import. Use npm test -- scripts/annotations-service.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createServer as createHttpServer } from 'node:http';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { criarServico } from '../../vite/servico.ts';
import { abrirPastaDeProjetos } from '../../vite/projetos.ts';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { transacao } from '../../src/lib/deck/operacoes.ts';
import { analisarEstruturaEquacao } from '../../src/lib/math/annotations/structure.ts';
import { validarDocumentoAnotacoes } from '../../src/lib/math/annotations/document.ts';

const baseSource = '😀x+x';
function annotationFor(source, title = 'Nota persistida') {
  const symbols = analisarEstruturaEquacao(source).nos.filter((node) => node.tipo === 'simbolo' && node.latex === 'x');
  assert.ok(symbols.length > 0);
  return {
    estilo: 'margem',
    alvos: [
      { id: 'target-x', seletor: { tipo: 'trecho', inicio: symbols[0].inicio, fim: symbols[0].fim, latex: 'x' } },
    ],
    comentarios: [
      {
        id: 'comment-1',
        alvo: 'target-x',
        titulo: title,
        texto: 'Conteúdo do comentário',
        preferencia: 'abaixo',
        posicoes: { margem: { x: 0.3, y: 0.7 } },
      },
    ],
  };
}
function deck(source = baseSource, annotation = annotationFor(source)) {
  return {
    titulo: 'Equações anotadas',
    slides: [
      {
        id: 1,
        number: '01',
        layout: 'coluna',
        square: false,
        category: 'Anotações',
        footer: '',
        blocks: [
          { id: 'eq', type: 'equacao', data: { latex: source, legenda: 'Expressão', anotacoesEquacao: annotation } },
        ],
        grid: { colunas: [1], linhas: [1], areas: [['eq']], rolagem: true },
      },
    ],
  };
}
const revisionOf = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-anotacoes-service-'));
  const folder = join(root, 'projetos', 'demo');
  await mkdir(folder, { recursive: true });
  const original = paraNDJSON(deck());
  await writeFile(join(folder, 'deck.ndjson'), original);
  let service;
  const httpServer = createHttpServer((req, res) => {
    void service.atender(req, res, () => {
      res.writeHead(404);
      res.end();
    });
  });
  service = await criarServico(root, abrirPastaDeProjetos(root), httpServer);
  httpServer.listen(0, '127.0.0.1');
  await once(httpServer, 'listening');
  const url = `http://127.0.0.1:${httpServer.address().port}`;
  const sockets = new Set();
  t.after(async () => {
    for (const socket of sockets) socket.close();
    await service.fechar();
    await new Promise((resolve) => httpServer.close(resolve));
    await rm(root, { recursive: true, force: true });
  });
  async function request(path, body, method = 'GET') {
    const response = await fetch(url + path, {
      method,
      ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
    return { status: response.status, data: await response.json() };
  }
  async function client() {
    const socket = new WebSocket(url.replace('http', 'ws') + '/api/sincronizar');
    sockets.add(socket);
    const queue = [];
    let waiting = null;
    socket.on('message', (data) => {
      const value = JSON.parse(data.toString());
      if (waiting) {
        const resolve = waiting;
        waiting = null;
        resolve(value);
      } else queue.push(value);
    });
    await once(socket, 'open');
    return {
      socket,
      send: (value) => socket.send(JSON.stringify(value)),
      next: (timeoutMs = 4000) =>
        queue.length
          ? Promise.resolve(queue.shift())
          : new Promise((resolve, reject) => {
              const timer = setTimeout(() => {
                waiting = null;
                reject(Error('Timeout WebSocket'));
              }, timeoutMs);
              waiting = (value) => {
                clearTimeout(timer);
                resolve(value);
              };
            }),
    };
  }
  return { root, folder, url, original, request, client };
}

let vite, editor, viteCache;
before(async () => {
  viteCache = await mkdtemp(join(tmpdir(), 'nuwell-vcache-annotations-service-'));
  vite = await createViteServer({
    configFile: false,
    root: process.cwd(),
    logLevel: 'error',
    cacheDir: viteCache,
    plugins: [svelte()],
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });
  ({ editor } = await vite.ssrLoadModule('/src/lib/state/editor.svelte.ts'));
});
after(async () => {
  await vite?.close();
  if (viteCache) await rm(viteCache, { recursive: true, force: true });
});

test('snapshot e transação externa persistem anotação v3 com revisão, disco e leitura HTTP coerentes', async (t) => {
  const env = await setup(t);
  const agent = await env.client();
  const peer = await env.client();
  agent.send({ type: 'subscribe', nome: 'demo' });
  const snapshot = await agent.next();
  assert.equal(snapshot.type, 'snapshot');
  const opened = abrir(snapshot.texto);
  assert.equal(opened.ok, true, opened.ok ? '' : opened.erro);
  assert.deepEqual(opened.deck.slides[0].blocks[0].data.anotacoesEquacao, annotationFor(baseSource));
  peer.send({ type: 'subscribe', nome: 'demo', revisao: snapshot.revisao });
  assert.equal((await peer.next()).type, 'ready');

  const updatedSource = `Q+${baseSource}`;
  const updatedAnnotation = annotationFor(updatedSource, 'Atualizada pelo agente');
  const data = { latex: updatedSource, legenda: 'Expressão', anotacoesEquacao: updatedAnnotation };
  const transaction = {
    type: 'transaction',
    nome: 'demo',
    id: 'annotation-update',
    base: snapshot.revisao,
    ops: [{ op: 'set', s: 's0000001', i: 'eq', d: data }],
  };
  agent.send(transaction);
  const ack = await agent.next();
  assert.equal(ack.type, 'ack', JSON.stringify(ack));
  assert.notEqual(ack.revisao, snapshot.revisao);
  const patch = await agent.next();
  assert.equal(patch.type, 'patch');
  assert.equal(patch.base, snapshot.revisao);
  assert.equal((await peer.next()).type, 'patch');

  const savedText = await readFile(join(env.folder, 'deck.ndjson'), 'utf8');
  const saved = abrir(savedText);
  assert.equal(saved.ok, true, saved.ok ? '' : saved.erro);
  assert.equal(saved.deck.slides[0].blocks[0].data.latex, updatedSource);
  assert.deepEqual(saved.deck.slides[0].blocks[0].data.anotacoesEquacao, updatedAnnotation);
  assert.equal(ack.revisao, revisionOf(savedText));
  const fetched = await env.request('/api/projetos/demo');
  assert.equal(fetched.status, 200);
  assert.equal(fetched.data.revisao, ack.revisao);
  assert.equal(fetched.data.texto, savedText);
  const lateClient = await env.client();
  lateClient.send({ type: 'subscribe', nome: 'demo' });
  const latestSnapshot = await lateClient.next();
  assert.equal(latestSnapshot.type, 'snapshot');
  assert.equal(latestSnapshot.revisao, ack.revisao);
  assert.equal(latestSnapshot.texto, savedText);
  const peerPatchDeck = abrir(paraNDJSON(transactFromPatch(opened.deck, patch.ops)));
  assert.equal(peerPatchDeck.ok, true, peerPatchDeck.ok ? '' : peerPatchDeck.erro);
  assert.deepEqual(peerPatchDeck.deck.slides[0].blocks[0].data.anotacoesEquacao, updatedAnnotation);
});

function transactFromPatch(original, ops) {
  // O conjunto de operações do patch é o mesmo que um segundo assinante aplica localmente.
  const result = transacao(original, ops);
  assert.equal(result.ok, true, result.ok ? '' : result.erro);
  return result.deck;
}

test('payload equivalente do editor e do agente gera o mesmo NDJSON canônico', async (t) => {
  const env = await setup(t);
  const initial = abrir(env.original);
  assert.equal(initial.ok, true);
  assert.ok(editor.abrirNDJSON(env.original).ok);
  const source = `Q+${baseSource}`;
  const annotations = annotationFor(source, 'Mesmo payload normalizado');
  const data = { ...editor.slides[0].blocks[0].data, latex: source, anotacoesEquacao: annotations };
  assert.equal(editor.updateBlockContent(1, 'eq', data).ok, true);
  const editorText = editor.paraNDJSON();

  const agent = await env.client();
  agent.send({ type: 'subscribe', nome: 'demo' });
  const snapshot = await agent.next();
  agent.send({
    type: 'transaction',
    nome: 'demo',
    id: 'same-edit',
    base: snapshot.revisao,
    ops: [
      { op: 'set', s: 's0000001', i: 'eq', d: { latex: source, legenda: 'Expressão', anotacoesEquacao: annotations } },
    ],
  });
  const ack = await agent.next();
  assert.equal(ack.type, 'ack', JSON.stringify(ack));
  await agent.next(); // patch gerado pelo commit
  const stored = await env.request('/api/projetos/demo');
  assert.equal(stored.status, 200);
  assert.equal(stored.data.texto, editorText);
  const result = abrir(stored.data.texto);
  assert.equal(result.ok, true, result.ok ? '' : result.erro);
  assert.equal(validarDocumentoAnotacoes(result.deck.slides[0].blocks[0].data.anotacoesEquacao, source), null);
});

test('transações inválidas com referência, coordenada ou fonte divergente não gravam nem publicam patch', async (t) => {
  const env = await setup(t);
  const client = await env.client();
  const peer = await env.client();
  client.send({ type: 'subscribe', nome: 'demo' });
  const initial = await client.next();
  peer.send({ type: 'subscribe', nome: 'demo', revisao: initial.revisao });
  await peer.next();
  const invalidDocs = [
    { ...annotationFor(baseSource), comentarios: [{ id: 'c', alvo: 'missing', titulo: 'Órfão' }] },
    {
      ...annotationFor(baseSource),
      comentarios: [{ id: 'c', alvo: 'target-x', titulo: 'Coords', posicoes: { margem: { x: 1.1, y: 0 } } }],
    },
    {
      ...annotationFor(baseSource),
      alvos: [{ id: 'target-x', seletor: { tipo: 'trecho', inicio: 1, fim: 2, latex: 'z' } }],
    },
  ];
  const beforeText = await readFile(join(env.folder, 'deck.ndjson'), 'utf8');
  for (let index = 0; index < invalidDocs.length; index++) {
    client.send({
      type: 'transaction',
      nome: 'demo',
      id: `invalid-${index}`,
      base: initial.revisao,
      ops: [
        {
          op: 'set',
          s: 's0000001',
          i: 'eq',
          d: { latex: baseSource, legenda: 'Expressão', anotacoesEquacao: invalidDocs[index] },
        },
      ],
    });
    const error = await client.next();
    assert.equal(error.type, 'error', JSON.stringify(error));
    const fetched = await env.request('/api/projetos/demo');
    assert.equal(fetched.data.revisao, initial.revisao);
    assert.equal(fetched.data.texto, beforeText);
    assert.equal(await readFile(join(env.folder, 'deck.ndjson'), 'utf8'), beforeText);
    assert.equal(
      await peer.next(80).then(
        () => 'patch',
        () => 'quiet',
      ),
      'quiet',
    );
  }
});

test('base obsoleta conflita sem sobrescrever a revisão e anotação já confirmadas', async (t) => {
  const env = await setup(t);
  const editorClient = await env.client();
  const agent = await env.client();
  editorClient.send({ type: 'subscribe', nome: 'demo' });
  const initial = await editorClient.next();
  agent.send({ type: 'subscribe', nome: 'demo', revisao: initial.revisao });
  await agent.next();
  const committedSource = `Q+${baseSource}`;
  const committedDoc = annotationFor(committedSource, 'Edição local mantida');
  editorClient.send({
    type: 'transaction',
    nome: 'demo',
    id: 'local-commit',
    base: initial.revisao,
    ops: [
      {
        op: 'set',
        s: 's0000001',
        i: 'eq',
        d: { latex: committedSource, legenda: 'Expressão', anotacoesEquacao: committedDoc },
      },
    ],
  });
  const ack = await editorClient.next();
  assert.equal(ack.type, 'ack');
  await editorClient.next();
  await agent.next();
  agent.send({
    type: 'transaction',
    nome: 'demo',
    id: 'stale-agent',
    base: initial.revisao,
    ops: [
      {
        op: 'set',
        s: 's0000001',
        i: 'eq',
        d: { latex: 'R+😀x+x', legenda: '', anotacoesEquacao: annotationFor('R+😀x+x') },
      },
    ],
  });
  const conflict = await agent.next();
  assert.equal(conflict.type, 'conflict');
  const fetched = await env.request('/api/projetos/demo');
  const unchanged = abrir(fetched.data.texto);
  assert.equal(fetched.data.revisao, ack.revisao);
  assert.equal(unchanged.deck.slides[0].blocks[0].data.latex, committedSource);
  assert.deepEqual(unchanged.deck.slides[0].blocks[0].data.anotacoesEquacao, committedDoc);
  assert.equal(await readFile(join(env.folder, 'deck.ndjson'), 'utf8'), fetched.data.texto);
});
