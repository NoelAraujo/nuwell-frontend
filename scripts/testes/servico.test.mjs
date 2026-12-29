// MEMÓRIA: não remover este import. Use npm test -- scripts/servico.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { WebSocket } from 'ws';
import { zipSync, strToU8 } from 'fflate';
import { criarServico } from '../../vite/servico.ts';
import { abrirPastaDeProjetos } from '../../vite/projetos.ts';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { gravarArquivosDoAgente } from '../../vite/arquivos-agente.ts';
const fixture = () => ({
  titulo: 'Demo',
  slides: [
    {
      id: 1,
      number: '01',
      layout: 'coluna',
      square: false,
      category: 'Demo',
      footer: '',
      blocks: [{ id: 'intro', type: 'texto', data: { texto: 'Original' } }],
      grid: { colunas: [1], linhas: [1], areas: [['intro']], rolagem: true },
    },
  ],
});
const tex = String.raw`\documentclass{beamer}
\title{Teste importado}
\begin{document}
\begin{frame}{Olá}
Texto de exemplo.
\begin{figure}\includegraphics[width=.7\textwidth]{imagem.png}\caption{Legenda de teste}\end{figure}
\end{frame}
\end{document}`;
async function setup(t, { isolateWorkspace = false } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-servico-'));
  await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
  await writeFile(join(root, 'projetos', 'demo', 'deck.ndjson'), paraNDJSON(fixture()));
  if (isolateWorkspace) {
    const alternateFolder = join(root, 'biblioteca');
    await mkdir(alternateFolder);
    await mkdir(join(root, '.nuwell'));
    await writeFile(
      join(root, '.nuwell', 'workspace.json'),
      JSON.stringify({
        pastas: [{ id: 'biblioteca', nome: 'Biblioteca', caminho: alternateFolder, padrao: true }],
        pastaPadrao: 'biblioteca',
        projetos: [],
        apresentacoes: [],
      }),
    );
  }
  let service;
  const server = createServer((req, res) => {
    void service.atender(req, res, () => {
      res.writeHead(404);
      res.end();
    });
  });
  service = await criarServico(root, abrirPastaDeProjetos(root), server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await service.fechar();
    await new Promise((resolve) => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  });
  async function request(path, body, method = 'POST') {
    const response = await fetch(url + path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
  }
  async function client() {
    const socket = new WebSocket(url.replace('http', 'ws') + '/api/sincronizar');
    const queue = [];
    let waiting;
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
      next: () =>
        queue.length
          ? Promise.resolve(queue.shift())
          : new Promise((resolve, reject) => {
              const timer = setTimeout(() => {
                waiting = null;
                reject(Error('Timeout WebSocket'));
              }, 4000);
              waiting = (v) => {
                clearTimeout(timer);
                resolve(v);
              };
            }),
    };
  }
  return { root, url, request, client };
}
test('WebSocket: snapshot, ack, broadcast, conflito, deduplicação, replay e edição externa', async (t) => {
  const env = await setup(t),
    a = await env.client(),
    b = await env.client();
  a.send({ type: 'subscribe', nome: 'demo' });
  const snap = await a.next();
  assert.equal(snap.type, 'snapshot');
  assert.equal(abrir(snap.texto).ok, true);
  b.send({ type: 'subscribe', nome: 'demo', revisao: snap.revisao });
  assert.equal((await b.next()).type, 'ready');
  const change = {
    type: 'transaction',
    nome: 'demo',
    id: 'edit-1',
    base: snap.revisao,
    ops: [{ op: 'set', s: 's0000001', i: 'intro', d: { texto: 'Alterado' } }],
  };
  a.send(change);
  const ack = await a.next();
  assert.equal(ack.type, 'ack');
  const patch = await a.next();
  assert.equal(patch.type, 'patch');
  assert.equal(patch.base, snap.revisao);
  assert.equal((await b.next()).revisao, ack.revisao);
  a.send(change);
  assert.deepEqual(await a.next(), ack);
  a.send({ ...change, ops: [{ op: 'set', d: { titulo: 'Outro' } }] });
  assert.equal((await a.next()).type, 'error');
  a.send({ ...change, id: 'stale' });
  assert.equal((await a.next()).type, 'conflict');
  const replay = await env.client();
  replay.send({ type: 'subscribe', nome: 'demo', revisao: snap.revisao });
  assert.equal((await replay.next()).type, 'patch');
  assert.equal((await replay.next()).type, 'ready');
  const external = fixture();
  external.titulo = 'Editor externo';
  external.slides[0].blocks[0].data.texto = 'Alterado';
  await writeFile(join(env.root, 'projetos', 'demo', 'deck.ndjson'), paraNDJSON(external));
  const update = await a.next();
  assert.equal(update.type, 'patch');
  assert.equal(update.ops[0].op, 'set');
  assert.equal(update.ops[0].d.titulo, 'Editor externo');
  const oldText = await readFile(join(env.root, 'projetos', 'demo', 'deck.ndjson'), 'utf8');
  a.send({
    type: 'transaction',
    nome: 'demo',
    id: 'invalid',
    base: update.revisao,
    ops: [{ op: 'grid', s: 's0000001', g: { colunas: [1], linhas: [1], areas: [['missing']] } }],
  });
  assert.equal((await a.next()).type, 'error');
  assert.equal(await readFile(join(env.root, 'projetos', 'demo', 'deck.ndjson'), 'utf8'), oldText);
});
test('HTTP importa ZIP com asset e origem; prévia não grava, confirmar é atômico e reabrível', async (t) => {
  const env = await setup(t);
  const image = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=',
    'base64',
  );
  const zip = zipSync({ 'main.tex': strToU8(tex), 'imagem.png': image });
  const preview = await env.request('/api/importar/beamer', {
    arquivos: [{ nome: 'deck.zip', base64: Buffer.from(zip).toString('base64') }],
  });
  assert.equal(preview.status, 200, JSON.stringify(preview.data));
  assert.equal(preview.data.slides, 1);
  assert.deepEqual(await readdir(join(env.root, 'projetos')), ['demo']);
  const imported = await env.request('/api/importar/beamer/' + preview.data.token, { preservarOrigem: true });
  assert.equal(imported.status, 201, JSON.stringify(imported.data));
  const opened = abrir(imported.data.texto);
  assert.equal(opened.ok, true, opened.erro);
  const fig = opened.deck.slides[0].blocks.find((b) => b.type === 'figura');
  assert.ok(fig);
  assert.match(fig.data.imagem, /\/imagens\//);
  assert.equal(fig.data.alt, 'imagem.png');
  assert.equal(fig.data.legenda, 'Legenda de teste');
  assert.equal(fig.data.opcoesLatex, 'width=.7\\textwidth');
  assert.ok((await readdir(join(env.root, 'projetos', imported.data.nome, 'imagens'))).length);
  assert.equal(await readFile(join(env.root, 'projetos', imported.data.nome, 'origem', 'main.tex'), 'utf8'), tex);
  const fetched = await fetch(env.url + '/api/projetos/' + imported.data.nome);
  assert.equal(fetched.status, 200);
  assert.equal((await fetched.json()).texto, imported.data.texto);
  const instructions = await readFile(join(env.root, 'projetos', imported.data.nome, 'AGENTS.md'), 'utf8');
  assert.match(instructions, /\/api\/projetos\//);
  assert.match(instructions, /\/api\/deck\.schema\.json/);
  const schema = JSON.parse(await readFile(join(env.root, 'projetos', imported.data.nome, 'deck.schema.json'), 'utf8'));
  assert.equal(schema.$id, 'https://nuwell.app/schemas/deck-record-v3.json');
  assert.ok(
    (await readFile(join(env.root, 'projetos', imported.data.nome, 'SKILL.md'), 'utf8')).startsWith('---\nname:'),
  );
  assert.ok(
    (await readFile(join(env.root, 'projetos', imported.data.nome, 'nuwell.py'), 'utf8')).startsWith(
      '#!/usr/bin/env python3',
    ),
  );
  const second = await env.request('/api/importar/beamer/' + preview.data.token, {});
  assert.equal(second.status, 400);
  const list = await readdir(join(env.root, 'projetos'));
  assert.ok(!list.some((name) => name.startsWith('.importacao')));
});
test('apresentação criada pela Home recebe pacote do agente e CLI Python validada por revisão', async (t) => {
  const env = await setup(t);
  const project = await env.request('/api/workspace', { acao: 'criar-projeto', nome: 'Aulas', pastaId: 'local' });
  assert.equal(project.status, 200);
  const text = paraNDJSON(fixture());
  const created = await env.request('/api/workspace', {
    acao: 'criar-apresentacao',
    titulo: 'CLI de campo',
    projetoId: project.data.id,
    texto: text,
  });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  const id = created.data.id;
  const folder = created.data.workspace.apresentacoes.find((item) => item.id === id).caminho;
  assert.deepEqual(
    (await readdir(folder)).sort(),
    ['AGENTS.md', 'SKILL.md', 'deck.ndjson', 'deck.schema.json', 'nuwell.py'].sort(),
  );
  const script = join(folder, 'nuwell.py');
  const exec = promisify(execFile);
  const run = async (args) => {
    try {
      const { stdout } = await exec('python3', [script, '--servidor', env.url, ...args], { cwd: env.root });
      return { code: 0, ...JSON.parse(stdout) };
    } catch (error) {
      if (typeof error.code !== 'number') throw error;
      return { code: error.code, ...JSON.parse(error.stdout) };
    }
  };
  const listed = await run(['listar']);
  assert.equal(listed.code, 0, JSON.stringify(listed));
  assert.equal(listed.projeto, id);
  assert.deepEqual(listed.slides, [{ id: 's0000001', blocos: [{ id: 'intro', tipo: 'texto' }] }]);
  const selected = await run(['ler', '--slide', 's0000001', '--bloco', 'intro']);
  assert.equal(selected.registro.d.texto, 'Original');
  const dados = join(env.root, 'dados.json');
  await writeFile(dados, JSON.stringify({ texto: 'Editado pela CLI, com acentuação' }));
  const change = [
    'alterar',
    '--slide',
    's0000001',
    '--bloco',
    'intro',
    '--dados-arquivo',
    dados,
    '--base',
    listed.revisao,
  ];
  const simulated = await run([...change, '--simular']);
  assert.equal(simulated.code, 0, JSON.stringify(simulated));
  assert.equal(simulated.simulacao, true);
  assert.equal(await readFile(join(folder, 'deck.ndjson'), 'utf8'), text);
  assert.equal((await readdir(folder)).includes('deck.ndjson.backup'), false);
  const saved = await run(change);
  assert.equal(saved.code, 0, JSON.stringify(saved));
  const updated = await readFile(join(folder, 'deck.ndjson'), 'utf8');
  assert.equal(abrir(updated).deck.slides[0].blocks[0].data.texto, 'Editado pela CLI, com acentuação');
  assert.deepEqual(
    updated.split('\n').slice(0, 2),
    text.split('\n').slice(0, 2),
    'untouched lines remain byte-identical',
  );
  assert.equal(await readFile(join(folder, 'deck.ndjson.backup'), 'utf8'), text);
  assert.equal((await run(change)).code, 1, 'stale revisions cannot overwrite newer edits');
  await writeFile(dados, JSON.stringify({ texto: 123 }));
  const invalid = await run([...change.slice(0, -1), saved.revisao]);
  assert.equal(invalid.code, 1);
  assert.match(invalid.erro, /HTTP 422/);
  assert.equal(await readFile(join(folder, 'deck.ndjson'), 'utf8'), updated);
  assert.equal(
    await readFile(join(folder, 'deck.ndjson.backup'), 'utf8'),
    text,
    'invalid edits do not replace the backup',
  );
  const proposal = join(env.root, 'proposta.ndjson');
  const next = updated.replace('"t":"Demo"', '"t":"Proposta completa"');
  await writeFile(proposal, next);
  assert.equal((await run(['conferir', '--arquivo', proposal])).code, 0);
  const applied = await run(['aplicar', '--arquivo', proposal, '--base', saved.revisao]);
  assert.equal(applied.code, 0, JSON.stringify(applied));
  assert.equal(await readFile(join(folder, 'deck.ndjson'), 'utf8'), next);
  assert.equal(await readFile(join(folder, 'deck.ndjson.backup'), 'utf8'), updated);
  const copied = await env.request('/api/workspace', {
    acao: 'criar-apresentacao',
    titulo: 'Cópia',
    projetoId: project.data.id,
    origemId: id,
  });
  assert.equal(copied.status, 200, JSON.stringify(copied.data));
  const copyFolder = copied.data.workspace.apresentacoes.find((item) => item.id === copied.data.id).caminho;
  assert.ok(
    (await readFile(join(copyFolder, 'AGENTS.md'), 'utf8')).includes(`/api/projetos/${copied.data.id}/contexto`),
  );
  assert.ok(!(await readFile(join(copyFolder, 'AGENTS.md'), 'utf8')).includes(`/api/projetos/${id}/contexto`));
  await writeFile(join(folder, 'AGENTS.md'), 'Instruções próprias do usuário.');
  await writeFile(script, '# CLI personalizada\n');
  await gravarArquivosDoAgente(folder, id);
  assert.equal(await readFile(join(folder, 'AGENTS.md'), 'utf8'), 'Instruções próprias do usuário.');
  assert.equal(await readFile(script, 'utf8'), '# CLI personalizada\n');
});
test('HTTP oferece schema e contexto compacto, com seleção canônica por slide e bloco', async (t) => {
  const env = await setup(t);
  const schema = await fetch(env.url + '/api/deck.schema.json');
  assert.equal(schema.status, 200);
  const value = await schema.json();
  assert.equal(value.title, 'Registro NDJSON Nuwell v3');
  assert.ok(value.oneOf.length >= 5);
  const base = await fetch(env.url + '/api/projetos/demo/contexto');
  assert.equal(base.status, 200);
  const context = await base.json();
  assert.equal(context.nome, 'demo');
  assert.equal(context.titulo, 'Demo');
  assert.equal(context.slides.length, 1);
  assert.equal(context.slides[0].i, 's0000001');
  assert.deepEqual(context.slides[0].blocos, [{ i: 'intro', T: 'texto' }]);
  assert.equal('selecao' in context, false);
  const selected = await fetch(env.url + '/api/projetos/demo/contexto?slide=s0000001&bloco=intro');
  assert.equal(selected.status, 200);
  const selection = (await selected.json()).selecao;
  assert.equal(selection.slide.i, 's0000001');
  assert.deepEqual(
    selection.blocos.map((b) => b.i),
    ['intro'],
  );
  assert.equal(selection.blocos[0].d.texto, 'Original');
  for (const [path, status] of [
    ['/api/projetos/demo/contexto?bloco=intro', 400],
    ['/api/projetos/ausente/contexto', 404],
    ['/api/projetos/demo/contexto?slide=s0000002', 404],
    ['/api/projetos/demo/contexto?slide=s0000001&bloco=ausente', 404],
  ])
    assert.equal((await fetch(env.url + path)).status, status, path);
});
test('HTTP dá aviso para imagem ausente, preserva origem e exige principal quando há mais de um Beamer', async (t) => {
  const env = await setup(t);
  const ambiguous = await env.request('/api/importar/beamer', {
    arquivos: [
      { nome: 'a.tex', base64: Buffer.from(tex).toString('base64') },
      { nome: 'b.tex', base64: Buffer.from(tex.replace('Teste importado', 'Outro principal')).toString('base64') },
    ],
  });
  assert.equal(ambiguous.status, 400);
  assert.match(ambiguous.data.erro, /Escolha o arquivo principal/);
  assert.deepEqual(await readdir(join(env.root, 'projetos')), ['demo']);
  const missing = await env.request('/api/importar/beamer', {
    arquivos: [{ nome: 'main.tex', base64: Buffer.from(tex).toString('base64') }],
  });
  assert.equal(missing.status, 200, JSON.stringify(missing.data));
  assert.ok(missing.data.diagnosticos.some((d) => /Imagem ausente/.test(d.mensagem)));
  const saved = await env.request('/api/importar/beamer/' + missing.data.token, { preservarOrigem: true });
  assert.equal(saved.status, 201, JSON.stringify(saved.data));
  const deck = abrir(saved.data.texto);
  assert.equal(deck.ok, true, deck.erro);
  const slide = deck.deck.slides[0];
  assert.equal(slide.origem.arquivo, 'main.tex');
  const figure = slide.blocks.find((b) => b.type === 'figura');
  assert.ok(figure);
  assert.equal(figure.data.imagem, '');
  assert.equal(figure.data.alt, 'imagem.png');
  assert.equal(await readFile(join(env.root, 'projetos', saved.data.nome, 'origem', 'main.tex'), 'utf8'), tex);
});
test('HTTP rejeita corpos e caminhos inválidos, cancela prévia e conserva projeto', async (t) => {
  const env = await setup(t);
  for (const body of [
    '{',
    null,
    {},
    { arquivos: [null] },
    { arquivos: [{ nome: '../evil.tex', base64: Buffer.from(tex).toString('base64') }] },
    { arquivos: [{ nome: '__assets__/evil.svg', base64: 'YQ==' }] },
  ]) {
    const response = await env.request('/api/importar/beamer', body);
    assert.equal(response.status, 400, JSON.stringify(response));
  }
  const zip = zipSync({ '../evil.tex': strToU8(tex) });
  assert.equal(
    (
      await env.request('/api/importar/beamer', {
        arquivos: [{ nome: 'bad.zip', base64: Buffer.from(zip).toString('base64') }],
      })
    ).status,
    400,
  );
  const preview = await env.request('/api/importar/beamer', {
    arquivos: [{ nome: 'a.tex', base64: Buffer.from(tex).toString('base64') }],
  });
  assert.equal(preview.status, 200, JSON.stringify(preview.data));
  assert.equal((await env.request('/api/importar/beamer/' + preview.data.token, undefined, 'DELETE')).status, 200);
  assert.equal((await env.request('/api/importar/beamer/' + preview.data.token, {})).status, 400);
  assert.deepEqual(await readdir(join(env.root, 'projetos')), ['demo']);
  assert.equal(abrir(await readFile(join(env.root, 'projetos', 'demo', 'deck.ndjson'), 'utf8')).ok, true);
});
test('origem WebSocket malformada ou de outro host é recusada sem derrubar HTTP', async (t) => {
  const env = await setup(t);
  for (const origin of ['invalid', 'https://outro.example']) {
    const socket = new WebSocket(env.url.replace('http', 'ws') + '/api/sincronizar', { origin });
    await assert.rejects(once(socket, 'open'));
    socket.terminate();
  }
  const status = await fetch(env.url + '/api/status');
  assert.equal(status.status, 200);
});

test('assinante novo recebe snapshot primeiro mesmo com edição externa pendente', async (t) => {
  const env = await setup(t),
    a = await env.client();
  a.send({ type: 'subscribe', nome: 'demo' });
  await a.next();
  const external = fixture();
  external.titulo = 'Pendente';
  await writeFile(join(env.root, 'projetos', 'demo', 'deck.ndjson'), paraNDJSON(external));
  const b = await env.client();
  b.send({ type: 'subscribe', nome: 'demo' });
  const first = await b.next();
  assert.equal(first.type, 'snapshot');
  assert.equal(abrir(first.texto).deck.titulo, 'Pendente');
});

test('watcher publica substituição atômica do deck para o WebSocket ativo', async (t) => {
  const env = await setup(t, { isolateWorkspace: true });
  const client = await env.client();
  client.send({ type: 'subscribe', nome: 'demo' });
  const snapshot = await client.next();
  assert.equal(snapshot.type, 'snapshot');

  const updated = fixture();
  updated.titulo = 'Alterado por substituição atômica';
  const path = join(env.root, 'projetos', 'demo', 'deck.ndjson');
  const temporary = join(env.root, 'projetos', 'demo', 'deck.tmp');
  await writeFile(temporary, paraNDJSON(updated));
  await rename(temporary, path);

  const patch = await client.next();
  assert.equal(patch.type, 'patch');
  assert.equal(patch.base, snapshot.revisao);
  assert.equal(patch.ops[0].d.titulo, updated.titulo);
  assert.equal(abrir(await readFile(path, 'utf8')).ok, true);
});

test('falha de publicação preserva destino existente e remove staging', async (t) => {
  const env = await setup(t);
  const preview = await env.request('/api/importar/beamer', {
    arquivos: [{ nome: 'a.tex', base64: Buffer.from(tex).toString('base64') }],
  });
  assert.equal(preview.status, 200);
  const target = join(env.root, 'projetos', preview.data.nome);
  await mkdir(target);
  await writeFile(join(target, 'sentinela'), 'intacto');
  const saved = await env.request('/api/importar/beamer/' + preview.data.token, {});
  assert.equal(saved.status, 400);
  assert.equal(await readFile(join(target, 'sentinela'), 'utf8'), 'intacto');
  assert.ok(!(await readdir(join(env.root, 'projetos'))).some((name) => name.startsWith('.importacao-')));
});

test('assets resolvem caminhos relativos normalizados e graphicspath sem perder referência', async () => {
  const { criarImportador } = await import('../../vite/importacao.ts');
  const root = await mkdtemp(join(tmpdir(), 'nuwell-assets-paths-'));
  try {
    for (const [ref, preamble] of [
      ['../assets/foto.png', ''],
      ['foto', String.raw`\graphicspath{{../assets/}}`],
    ]) {
      const importer = criarImportador(root);
      const source =
        String.raw`\documentclass{beamer}` +
        preamble +
        String.raw`\begin{document}\begin{frame}{Imagem}\includegraphics{` +
        ref +
        String.raw`}\end{frame}\end{document}`;
      const preview = await importer.preparar({
        principal: 'slides/main.tex',
        arquivos: [
          { nome: 'slides/main.tex', base64: Buffer.from(source).toString('base64') },
          { nome: 'assets/foto.png', base64: Buffer.from('imagem-persistida').toString('base64') },
        ],
      });
      assert.ok(
        !preview.diagnosticos.some((d) => d.mensagem.includes('Imagem ausente')),
        JSON.stringify(preview.diagnosticos),
      );
      const saved = await importer.gravar(preview.token);
      const deck = abrir(saved.texto);
      assert.equal(deck.ok, true);
      assert.match(
        deck.deck.slides[0].blocks.find((b) => b.type === 'figura').data.imagem,
        /\/imagens\/[a-f0-9]+\.png$/,
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test('CLI Python: comando lista altera e gera blocos com todas as opções da lista', async (t) => {
  const env = await setup(t);
  const project = await env.request('/api/workspace', { acao: 'criar-projeto', nome: 'Listas', pastaId: 'local' });
  const deck = fixture();
  deck.slides[0].blocks = [{ id: 'passos', type: 'lista', data: { titulo: 'Passos', itens: ['Antigo'] } }];
  deck.slides[0].grid = { colunas: [1], linhas: [1], areas: [['passos']] };
  const text = paraNDJSON(deck);
  const created = await env.request('/api/workspace', {
    acao: 'criar-apresentacao',
    titulo: 'Listas pela CLI',
    projetoId: project.data.id,
    texto: text,
  });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  const folder = created.data.workspace.apresentacoes.find((item) => item.id === created.data.id).caminho;
  const script = join(folder, 'nuwell.py');
  const exec = promisify(execFile);
  const run = async (args) => {
    try {
      const { stdout } = await exec('python3', [script, '--servidor', env.url, ...args], { cwd: folder });
      return { code: 0, ...JSON.parse(stdout) };
    } catch (error) {
      if (typeof error.code !== 'number') throw error;
      return { code: error.code, ...JSON.parse(error.stdout) };
    }
  };
  await writeFile(join(folder, 'itens.txt'), '- Seno\n- Cosseno\n  - é par\n[Def.] Tangente\n');
  const { revisao } = await run(['listar']);
  const opcoes = [
    '--itens-arquivo',
    'itens.txt',
    '--titulo',
    'Funções',
    '--numeros',
    '--estilo-numero',
    'a)',
    '--inicio',
    '3',
    '--subitens',
    'numeros',
    '--cor-marcador',
    '#326fd2',
    '--tamanho-titulo',
    'menor',
    '--espaco-titulo',
    '0.5',
    '--colunas',
    '2',
    '--espaco-itens',
    '0.6',
    '--alinhamento',
    'center',
    '--cor-texto',
    '#222222',
    '--cor-titulo',
    '#326fd2',
  ];
  const simulado = await run([
    'lista',
    '--slide',
    's0000001',
    '--bloco',
    'passos',
    ...opcoes,
    '--base',
    revisao,
    '--simular',
  ]);
  assert.equal(simulado.code, 0, JSON.stringify(simulado));
  assert.equal(await readFile(join(folder, 'deck.ndjson'), 'utf8'), text, 'simular não grava');
  const salvo = await run(['lista', '--slide', 's0000001', '--bloco', 'passos', ...opcoes, '--base', revisao]);
  assert.equal(salvo.code, 0, JSON.stringify(salvo));
  const aberto = abrir(await readFile(join(folder, 'deck.ndjson'), 'utf8'));
  assert.equal(aberto.ok, true, aberto.erro);
  const bloco = aberto.deck.slides[0].blocks[0];
  assert.deepEqual(bloco.data, {
    titulo: 'Funções',
    itens: ['Seno', 'Cosseno', 'Tangente'],
    estrutura: [
      { texto: 'Seno' },
      { texto: 'Cosseno', filhos: [{ texto: 'é par' }], ordenadaFilhos: true },
      { texto: 'Tangente', rotulo: 'Def.' },
    ],
    ordenada: true,
    estiloNumero: 'a)',
    inicio: 3,
    tamanhoTitulo: 'menor',
    colunas: 2,
    espacoTitulo: 0.5,
    corMarcador: '#326fd2',
  });
  assert.deepEqual(bloco.aparencia, {
    corTexto: '#222222',
    corSecundaria: '#326fd2',
    alinhamento: 'center',
    espaco: 0.6,
  });

  // Escolher o padrão apaga a chave, como no estúdio; horizontal que não cabe vira aviso.
  const voltar = await run([
    'lista',
    '--slide',
    's0000001',
    '--bloco',
    'passos',
    '--pontos',
    '--estilo-numero',
    '1.',
    '--inicio',
    '1',
    '--colunas',
    '1',
    '--alinhamento',
    'left',
    '--espaco-itens',
    '0.3',
    '--cor-texto',
    '',
    '--direcao',
    'horizontal',
    '--base',
    salvo.revisao,
  ]);
  assert.equal(voltar.code, 0, JSON.stringify(voltar));
  assert.match(voltar.avisos[0], /mostra na vertical: a horizontal não tem subitens/);
  const depois = abrir(await readFile(join(folder, 'deck.ndjson'), 'utf8')).deck.slides[0].blocks[0];
  for (const campo of ['ordenada', 'estiloNumero', 'inicio', 'colunas'])
    assert.equal(campo in depois.data, false, campo);
  assert.equal(depois.data.disposicao, 'horizontal');
  assert.deepEqual(depois.aparencia, { corSecundaria: '#326fd2' });

  // Erros são recusados antes de gravar.
  const ruim = await run([
    'lista',
    '--slide',
    's0000001',
    '--bloco',
    'passos',
    '--cor-marcador',
    'red; x',
    '--base',
    voltar.revisao,
  ]);
  assert.equal(ruim.code, 1);
  assert.match(ruim.erro, /corMarcador/);

  // Sem --slide: gera o registro (sem servidor nem deck), pronto para uma proposta.
  await writeFile(join(folder, 'curta.txt'), 'Seno\nCosseno\nTangente\n');
  const gerado = await run([
    'lista',
    '--bloco',
    'trig',
    '--itens-arquivo',
    'curta.txt',
    '--direcao',
    'horizontal',
    '--separador',
    'ponto',
    '--alinhamento',
    'right',
  ]);
  assert.equal(gerado.code, 0, JSON.stringify(gerado));
  assert.deepEqual(gerado.avisos, []);
  assert.deepEqual(gerado.registro, {
    i: 'trig',
    T: 'lista',
    d: { itens: ['Seno', 'Cosseno', 'Tangente'], disposicao: 'horizontal', separador: 'ponto' },
    aparencia: { alinhamento: 'right' },
  });
  const linhas = (await readFile(join(folder, 'deck.ndjson'), 'utf8'))
    .trim()
    .split('\n')
    .map((linha) => JSON.parse(linha));
  linhas[1].g = { ...linhas[1].g, linhas: [1, 1], areas: [['passos'], ['trig']] };
  const proposta = [...linhas, gerado.registro].map((linha) => JSON.stringify(linha)).join('\n') + '\n';
  await writeFile(join(folder, 'proposta.ndjson'), proposta);
  const conferido = await run(['conferir', '--arquivo', 'proposta.ndjson']);
  assert.equal(conferido.code, 0, JSON.stringify(conferido));

  // Exercícios: "> resposta" logo abaixo é a solução do item (o recuo dela não cria nível).
  await writeFile(
    join(folder, 'exercicios.txt'),
    '1. Calcule $2+2$\n   > $4$\n2. Resolva:\n   a) $x+1=2$\n      > $x=1$\n   b) $2x=6$\n   > $x=3$\n',
  );
  const exercicios = await run([
    'lista',
    '--slide',
    's0000001',
    '--bloco',
    'passos',
    '--itens-arquivo',
    'exercicios.txt',
    '--solucoes',
    'fim',
    '--base',
    voltar.revisao,
  ]);
  assert.equal(exercicios.code, 0, JSON.stringify(exercicios));
  const comSolucoes = abrir(await readFile(join(folder, 'deck.ndjson'), 'utf8')).deck.slides[0].blocks[0].data;
  assert.deepEqual(comSolucoes.estrutura, [
    { texto: 'Calcule $2+2$', solucao: '$4$' },
    {
      texto: 'Resolva:',
      filhos: [
        { texto: '$x+1=2$', solucao: '$x=1$' },
        { texto: '$2x=6$', solucao: '$x=3$' },
      ],
    },
  ]);
  assert.equal(comSolucoes.solucoes, 'fim');
  assert.match(exercicios.avisos[0], /mostra na vertical/, 'a lista estava marcada como horizontal');
  await writeFile(join(folder, 'solta.txt'), '> sem item\n- a\n');
  const solta = await run(['lista', '--bloco', 'x', '--itens-arquivo', 'solta.txt']);
  assert.equal(solta.code, 1);
  assert.match(solta.erro, /antes de qualquer item/);
});

test('CLI Python e editor usam o mesmo limite da lista horizontal', async () => {
  const { LIMITES_LISTA_HORIZONTAL } = await import('../../src/lib/blocos/lista/opcoes.ts');
  const fonte = await readFile(new URL('../../vite/templates/nuwell.py', import.meta.url), 'utf8');
  const python = JSON.parse(fonte.match(/^LIMITES_LISTA_HORIZONTAL = (\{.*\})$/m)[1]);
  assert.deepEqual(python, {
    caracteres_por_item: LIMITES_LISTA_HORIZONTAL.caracteresPorItem,
    itens_minimos: LIMITES_LISTA_HORIZONTAL.itensMinimos,
  });
});

test('CLI Python e editor usam os mesmos padrões e limites da aparência do deck', async () => {
  const ts = await import('../../src/lib/deck/ndjson.ts');
  const fonte = await readFile(new URL('../../vite/templates/nuwell.py', import.meta.url), 'utf8');
  const padroes = JSON.parse(fonte.match(/^PADROES_APARENCIA = (\{.*\})$/m)[1]);
  const limites = JSON.parse(fonte.match(/^LIMITES_APARENCIA = (\{.*\})$/m)[1]);
  assert.deepEqual(padroes, {
    raio: ts.RAIO_PADRAO_DOS_BLOCOS,
    espaco: ts.ESPACO_PADRAO_DOS_BLOCOS,
    margem: ts.MARGEM_PADRAO_DO_SLIDE,
  });
  assert.deepEqual(limites, {
    raio: ts.RAIO_MAXIMO_DOS_BLOCOS,
    espaco: ts.ESPACO_MAXIMO_DOS_BLOCOS,
    margem: ts.MARGEM_MAXIMA_DO_SLIDE,
  });
});

test('CLI Python edita cabeçalho, campos do slide, grade e aparência do bloco', async (t) => {
  const env = await setup(t);
  const project = await env.request('/api/workspace', { acao: 'criar-projeto', nome: 'Metadados', pastaId: 'local' });
  const text = paraNDJSON(fixture());
  const created = await env.request('/api/workspace', {
    acao: 'criar-apresentacao',
    titulo: 'Metadados pela CLI',
    projetoId: project.data.id,
    texto: text,
  });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  const folder = created.data.workspace.apresentacoes.find((item) => item.id === created.data.id).caminho;
  const script = join(folder, 'nuwell.py');
  const exec = promisify(execFile);
  const run = async (args) => {
    try {
      const { stdout } = await exec('python3', [script, '--servidor', env.url, ...args], { cwd: folder });
      return { code: 0, ...JSON.parse(stdout) };
    } catch (error) {
      if (typeof error.code !== 'number') throw error;
      return { code: error.code, ...JSON.parse(error.stdout) };
    }
  };
  const lido = async () => abrir(await readFile(join(folder, 'deck.ndjson'), 'utf8'));
  let revisao = (await run(['listar'])).revisao;
  assert.equal((await run(['ler'])).registro.f, 'nuwell/deck/1', 'ler sem --slide devolve o cabeçalho');

  // Cabeçalho: título, tamanho, aparência e metadados.
  await writeFile(join(folder, 'meta.json'), JSON.stringify({ autor: 'Ana', assunto: 'Cálculo' }));
  const simulado = await run([
    'deck',
    '--titulo',
    'Aula 3',
    '--largura',
    '1440',
    '--altura',
    '900',
    '--raio',
    '1.5',
    '--espaco',
    '0',
    '--margem',
    '1',
    '--metadados-arquivo',
    'meta.json',
    '--base',
    revisao,
    '--simular',
  ]);
  assert.equal(simulado.code, 0, JSON.stringify(simulado));
  assert.equal(await readFile(join(folder, 'deck.ndjson'), 'utf8'), text, 'simular não grava');
  const salvo = await run([
    'deck',
    '--titulo',
    'Aula 3',
    '--largura',
    '1440',
    '--altura',
    '900',
    '--raio',
    '1.5',
    '--espaco',
    '0',
    '--margem',
    '1',
    '--metadados-arquivo',
    'meta.json',
    '--base',
    revisao,
  ]);
  assert.equal(salvo.code, 0, JSON.stringify(salvo));
  revisao = salvo.revisao;
  let deck = (await lido()).deck;
  assert.equal(deck.titulo, 'Aula 3');
  assert.deepEqual(deck.slideSize, { widthPx: 1440, heightPx: 900 });
  assert.deepEqual(deck.aparencia, { raio: 1.5, espaco: 0, margem: 1 });
  assert.deepEqual(deck.metadados, { autor: 'Ana', assunto: 'Cálculo' });

  // Escolher o padrão apaga a chave; valor fora da faixa é recusado antes de gravar.
  const padrao = await run(['deck', '--raio', '0', '--margem', '3', '--base', revisao]);
  assert.equal(padrao.code, 0, JSON.stringify(padrao));
  revisao = padrao.revisao;
  assert.deepEqual((await run(['ler'])).registro.ap, { espaco: 0 });
  const fora = await run(['deck', '--raio', '9', '--base', revisao]);
  assert.equal(fora.code, 1);
  assert.match(fora.erro, /raio/);
  const limpo = await run(['deck', '--restaurar-aparencia', '--base', revisao]);
  revisao = limpo.revisao;
  assert.equal('ap' in (await run(['ler'])).registro, false);

  // Slide: campos de `d` por JSON e remoção.
  await writeFile(
    join(folder, 'slide.json'),
    JSON.stringify({
      categoria: 'Limites',
      cantosRetos: true,
      escalaTexto: 1.2,
      espacamento: 'compact',
      hidden: true,
      notes: 'Falar devagar',
    }),
  );
  const slide = await run(['alterar', '--slide', 's0000001', '--dados-arquivo', 'slide.json', '--base', revisao]);
  assert.equal(slide.code, 0, JSON.stringify(slide));
  revisao = slide.revisao;
  let s1 = (await lido()).deck.slides[0];
  assert.deepEqual(
    [s1.category, s1.square, s1.contentScale, s1.spacing, s1.hidden, s1.notes],
    ['Limites', true, 1.2, 'compact', true, 'Falar devagar'],
  );
  const removido = await run([
    'alterar',
    '--slide',
    's0000001',
    '--remover',
    'cantosRetos',
    'escalaTexto',
    '--base',
    revisao,
  ]);
  assert.equal(removido.code, 0, JSON.stringify(removido));
  revisao = removido.revisao;
  s1 = (await lido()).deck.slides[0];
  assert.deepEqual([s1.square, s1.contentScale], [false, undefined]);

  // Grade do slide e aparência do bloco.
  await writeFile(join(folder, 'grade.json'), JSON.stringify({ colunas: [2, 1], areas: [['intro', '.']] }));
  const grade = await run(['alterar', '--slide', 's0000001', '--grade-arquivo', 'grade.json', '--base', revisao]);
  assert.equal(grade.code, 0, JSON.stringify(grade));
  revisao = grade.revisao;
  assert.deepEqual((await lido()).deck.slides[0].grid.colunas, [2, 1]);
  await writeFile(
    join(folder, 'visual.json'),
    JSON.stringify({ corFundo: '#eef3ff', borda: '#326fd2', alinhamento: 'center', espaco: 0.5 }),
  );
  const visual = await run([
    'alterar',
    '--slide',
    's0000001',
    '--bloco',
    'intro',
    '--aparencia-arquivo',
    'visual.json',
    '--base',
    revisao,
  ]);
  assert.equal(visual.code, 0, JSON.stringify(visual));
  revisao = visual.revisao;
  assert.deepEqual((await lido()).deck.slides[0].blocks[0].aparencia, {
    corFundo: '#eef3ff',
    borda: '#326fd2',
    alinhamento: 'center',
    espaco: 0.5,
  });
  await writeFile(
    join(folder, 'visual.json'),
    JSON.stringify({ corFundo: null, borda: null, alinhamento: null, espaco: null }),
  );
  const limpa = await run([
    'alterar',
    '--slide',
    's0000001',
    '--bloco',
    'intro',
    '--aparencia-arquivo',
    'visual.json',
    '--base',
    revisao,
  ]);
  assert.equal(limpa.code, 0, JSON.stringify(limpa));
  assert.equal((await lido()).deck.slides[0].blocks[0].aparencia, undefined);
  const errada = await run([
    'alterar',
    '--slide',
    's0000001',
    '--aparencia-arquivo',
    'visual.json',
    '--base',
    limpa.revisao,
  ]);
  assert.equal(errada.code, 1);
});
