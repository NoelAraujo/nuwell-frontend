// MEMÓRIA: não remover este import. Use npm test -- scripts/workspace.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { abrirPastaDeProjetos } from '../../vite/projetos.ts';
import { abrirWorkspace } from '../../vite/workspace.ts';
import { paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { blocoNovo } from '../../src/lib/deck/catalogo.ts';

test('workspace persists project/presentation and discovers legacy decks without moving them', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-workspace-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const legacy = resolve(root, 'projetos', 'antigo');
  await mkdir(legacy, { recursive: true });
  const deck = paraNDJSON({
    titulo: 'Legado',
    slides: [
      {
        id: 1,
        layout: 'coluna',
        square: false,
        category: '',
        number: '01',
        footer: '',
        blocks: [blocoNovo('titulo', 't')],
        grid: { colunas: [1], linhas: [1], areas: [['t']], rolagem: true },
      },
    ],
  });
  await writeFile(resolve(legacy, 'deck.ndjson'), deck);
  const core = abrirPastaDeProjetos(root),
    w = abrirWorkspace(root, core);
  await w.init();
  assert.equal(w.snapshot().apresentacoes.find((x) => x.id === 'antigo')?.titulo, 'Legado');
  assert.equal(await readFile(resolve(legacy, 'deck.ndjson'), 'utf8'), deck);
  const project = await w.command({ acao: 'criar-projeto', nome: 'Projeto Novo', pastaId: 'local' });
  const other = resolve(root, 'disco-externo');
  const storage = await w.command({ acao: 'adicionar-pasta', nome: 'Disco externo', caminho: other });
  const presentation = await w.command({ acao: 'criar-apresentacao', titulo: 'Rascunho', projetoId: project.id });
  const id = presentation.id;
  assert.ok(id);
  assert.ok(await core.ler(id));
  const custom = await w.command({
    acao: 'criar-apresentacao',
    titulo: 'Fora',
    projetoId: project.id,
    pastaId: storage.id,
  });
  const customPath = w.snapshot().apresentacoes.find((x) => x.id === custom.id).caminho;
  assert.ok(customPath.startsWith(other));
  await w.command({ acao: 'mover-apresentacao', id: custom.id, pastaId: 'local' });
  assert.equal(
    w.snapshot().apresentacoes.find((x) => x.id === custom.id).caminho,
    resolve(project.workspace.projetos.find((x) => x.id === project.id).caminho, custom.id),
  );
  const imported = resolve(root, 'projetos', 'chegou-depois');
  await mkdir(imported, { recursive: true });
  await writeFile(resolve(imported, 'deck.ndjson'), deck);
  await w.command({ acao: 'adotar-apresentacao', id: 'antigo', projetoId: project.id });
  await w.command({ acao: 'adotar-apresentacao', id: 'chegou-depois', projetoId: project.id });
  assert.equal((await core.ler('antigo'))?.texto, deck);
  const restarted = abrirWorkspace(root, abrirPastaDeProjetos(root));
  await restarted.init();
  assert.equal(restarted.snapshot().apresentacoes.find((x) => x.id === id)?.titulo, 'Rascunho');
  assert.equal(restarted.snapshot().apresentacoes.find((x) => x.id === 'antigo')?.projetoId, project.id);
  assert.equal(restarted.snapshot().apresentacoes.find((x) => x.id === 'chegou-depois')?.projetoId, project.id);
  assert.equal(
    await readFile(resolve(root, '.nuwell', 'workspace.json'), 'utf8')
      .then(JSON.parse)
      .then((x) => x.projetos.length),
    2,
  );
});

test('moving a project carries all presentations and assets, and choosing its current folder is a no-op', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-workspace-move-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const core = abrirPastaDeProjetos(root),
    w = abrirWorkspace(root, core);
  await w.init();
  const project = await w.command({ acao: 'criar-projeto', nome: 'Fisica', pastaId: 'local' });
  const presentation = await w.command({ acao: 'criar-apresentacao', titulo: 'Ondas', projetoId: project.id });
  const before = w.snapshot().apresentacoes.find((x) => x.id === presentation.id);
  assert.ok(before);
  const originalProjectPath = w.snapshot().projetos.find((x) => x.id === project.id).caminho;
  await w.command({ acao: 'renomear-projeto', id: project.id, nome: 'Física Aplicada' });
  const renamedProject = w.snapshot().projetos.find((x) => x.id === project.id);
  assert.equal(renamedProject.nome, 'Física Aplicada');
  assert.notEqual(renamedProject.caminho, originalProjectPath);
  assert.equal((await core.ler(presentation.id))?.nome, presentation.id);
  const renamedDeck = w.snapshot().apresentacoes.find((x) => x.id === presentation.id);
  assert.ok(renamedDeck);
  const imageDir = resolve(renamedDeck.caminho, 'imagens');
  await mkdir(imageDir, { recursive: true });
  await writeFile(resolve(imageDir, 'grafico.svg'), '<svg/>');
  await w.command({ acao: 'mover-projeto', id: project.id, pastaId: 'local' });
  assert.equal((await core.ler(presentation.id))?.nome, presentation.id);
  const storage = await w.command({ acao: 'adicionar-pasta', nome: 'Externo', caminho: resolve(root, 'externo') });
  await w.command({ acao: 'mover-projeto', id: project.id, pastaId: storage.id });
  const moved = w.snapshot().apresentacoes.find((x) => x.id === presentation.id);
  assert.ok(moved);
  assert.ok(moved.caminho.startsWith(resolve(root, 'externo')));
  assert.equal((await core.ler(presentation.id))?.nome, presentation.id);
  assert.equal(await readFile(resolve(moved.caminho, 'imagens', 'grafico.svg'), 'utf8'), '<svg/>');
});

test('replacing an existing managed presentation can re-adopt it without changing its identity', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-workspace-replace-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const core = abrirPastaDeProjetos(root),
    w = abrirWorkspace(root, core);
  await w.init();
  const project = await w.command({ acao: 'criar-projeto', nome: 'Aulas', pastaId: 'local' });
  const presentation = await w.command({ acao: 'criar-apresentacao', titulo: 'Rascunho', projetoId: project.id });
  const id = presentation.id;
  await w.command({ acao: 'adotar-apresentacao', id, projetoId: project.id });
  assert.equal(w.snapshot().apresentacoes.find((x) => x.id === id)?.projetoId, project.id);
});

test('refresh and init prune presentations whose deck.ndjson no longer exists on disk', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-workspace-prune-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const core = abrirPastaDeProjetos(root),
    w = abrirWorkspace(root, core);
  await w.init();
  const project = await w.command({ acao: 'criar-projeto', nome: 'Aulas', pastaId: 'local' });
  const viva = await w.command({ acao: 'criar-apresentacao', titulo: 'Viva', projetoId: project.id });
  const apagada = await w.command({ acao: 'criar-apresentacao', titulo: 'Apagada', projetoId: project.id });
  const dirApagada = w.snapshot().apresentacoes.find((x) => x.id === apagada.id).caminho;
  await rm(dirApagada, { recursive: true, force: true });
  await w.refresh();
  assert.equal(
    w.snapshot().apresentacoes.some((x) => x.id === apagada.id),
    false,
  );
  assert.equal(
    w.snapshot().apresentacoes.some((x) => x.id === viva.id),
    true,
  );
  const restarted = abrirWorkspace(root, abrirPastaDeProjetos(root));
  await restarted.init();
  assert.equal(
    restarted.snapshot().apresentacoes.some((x) => x.id === apagada.id),
    false,
  );
  assert.equal(
    restarted.snapshot().apresentacoes.some((x) => x.id === viva.id),
    true,
  );
});
