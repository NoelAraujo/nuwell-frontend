// Protegido pelo limitador de memória compartilhado (docs/TESTES-E-MEMORIA.md).
// Execute sempre via `npm test -- scripts/banco-navegador.test.mjs`.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import {
  BancoNavegador,
  criarBackendMemoria,
  PASTA_NAVEGADOR_ID,
  PROJETO_GERAL_ID,
} from '../../src/lib/projetos/bancoNavegador.ts';

test('deck com mídia grande abre com URL temporária e mantém a referência binária no IndexedDB', async () => {
  const backend = criarBackendMemoria();
  const banco = new BancoNavegador(backend);
  const texto =
    [
      { f: 'nuwell/deck/1', v: 3, t: 'Grande' },
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'Capa', rodape: '', cantosRetos: false },
        g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['foto']], rolagem: true },
      },
      { i: 'foto', T: 'figura', d: { imagem: 'imagens/foto.png', alt: 'Capa' } },
    ]
      .map(JSON.stringify)
      .join('\n') + '\n';
  const { id } = await banco.workspaceCommand({
    acao: 'criar-apresentacao',
    titulo: 'Grande',
    projetoId: PROJETO_GERAL_ID,
    texto,
  });
  const imagem = new Blob([new Uint8Array(64 * 1024 * 1024)], { type: 'image/png' });
  await banco.gravarImagem(id, 'foto.png', imagem);

  const aberto = await banco.lerProjetoParaEditor(id);
  assert.match(aberto.texto, /blob:/);
  const editado = aberto.texto.replace('"categoria":"Capa"', '"categoria":"Capa revisada"');
  const salvo = await banco.salvarProjeto(id, editado, aberto.revisao);
  assert.equal(salvo.ok, true);
  const persistido = await backend.lerDeck(id);
  assert.match(persistido.texto, /imagens\/foto\.png/);
  assert.doesNotMatch(persistido.texto, /blob:/);
  assert.match((await banco.lerProjetoParaEditor(id)).texto, /Capa revisada/);
});

test('BancoNavegador inicializa pasta e projeto padrão e cria/edita apresentações', async () => {
  const banco = new BancoNavegador(criarBackendMemoria());

  const inicial = await banco.loadWorkspace();
  assert.equal(inicial.pastaPadrao, PASTA_NAVEGADOR_ID);
  assert.equal(inicial.pastas.length, 1);
  assert.equal(inicial.projetos.length, 1);
  assert.equal(inicial.projetos[0].id, PROJETO_GERAL_ID);

  const criada = await banco.workspaceCommand({
    acao: 'criar-apresentacao',
    titulo: 'Aula de Termodinâmica',
    projetoId: PROJETO_GERAL_ID,
  });
  assert.equal(criada.id, 'aula-de-termodinamica');
  assert.equal(criada.workspace.apresentacoes.length, 1);
  assert.equal(criada.workspace.apresentacoes[0].titulo, 'Aula de Termodinâmica');

  const lida = await banco.lerProjeto('aula-de-termodinamica');
  assert.ok(lida);
  assert.ok(lida.texto.includes('Aula de Termodinâmica'));

  // Salvar com revisão desatualizada gera conflito (equivalente ao 409 do servidor)
  const conflito = await banco.salvarProjeto('aula-de-termodinamica', lida.texto, 'revisao-antiga');
  assert.equal(conflito.ok, false);
  if (!conflito.ok) assert.equal(conflito.conflito, true);

  // Salvar com revisão correta atualiza o conteúdo (adiciona um 2º slide)
  const aberto = abrir(lida.texto);
  assert.equal(aberto.ok, true);
  if (!aberto.ok) return;
  aberto.deck.slides.push({
    id: 2,
    number: '02',
    category: '',
    footer: '',
    layout: 'coluna',
    square: false,
    grid: { colunas: [1], linhas: [1], areas: [['.']], rolagem: true },
    blocks: [],
  });
  const novoTexto = paraNDJSON(aberto.deck);
  const salvo = await banco.salvarProjeto('aula-de-termodinamica', novoTexto, lida.revisao);
  assert.equal(salvo.ok, true);
  if (salvo.ok) assert.notEqual(salvo.revisao, lida.revisao);

  const aposSalvar = await banco.loadWorkspace();
  assert.equal(aposSalvar.apresentacoes[0].slides, 2);
});

test('BancoNavegador gerencia projetos, cópia, renomeação, movimentação e exclusão', async () => {
  const banco = new BancoNavegador(criarBackendMemoria());

  const p2 = await banco.workspaceCommand({
    acao: 'criar-projeto',
    nome: 'Física II',
    pastaId: PASTA_NAVEGADOR_ID,
  });
  assert.equal(p2.id, 'fisica-ii');

  const a1 = await banco.workspaceCommand({
    acao: 'criar-apresentacao',
    titulo: 'Ondas',
    projetoId: PROJETO_GERAL_ID,
  });
  const a2 = await banco.workspaceCommand({
    acao: 'criar-apresentacao',
    titulo: 'Ondas (Cópia)',
    projetoId: PROJETO_GERAL_ID,
    origemId: a1.id,
  });
  assert.equal(a2.workspace.apresentacoes.length, 2);

  const movida = await banco.workspaceCommand({
    acao: 'mover-apresentacao',
    id: a1.id,
    projetoId: p2.id,
  });
  assert.equal(movida.workspace.apresentacoes.find((a) => a.id === a1.id)?.projetoId, p2.id);

  const renomeada = await banco.workspaceCommand({
    acao: 'renomear-apresentacao',
    id: a1.id,
    titulo: 'Ondas Eletromagnéticas',
  });
  assert.equal(renomeada.workspace.apresentacoes.find((a) => a.id === a1.id)?.titulo, 'Ondas Eletromagnéticas');

  const excluida = await banco.workspaceCommand({
    acao: 'excluir-apresentacao',
    id: a2.id,
  });
  assert.equal(excluida.workspace.apresentacoes.length, 1);

  // Salvar asset em memória/navegador devolve referência utilizável
  const urlAsset = await banco.salvarAsset(a1.id, 'imagens', 'figura.png', new Blob(['png'], { type: 'image/png' }));
  assert.ok(urlAsset.length > 0);
});
