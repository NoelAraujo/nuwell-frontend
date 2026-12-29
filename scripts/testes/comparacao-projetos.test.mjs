// MEMÓRIA: não remover este import. Use npm test -- scripts/comparacao-projetos.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import '../lib/registrar-runas.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { abrirPastaDeProjetos } from '../../vite/projetos.ts';
import { abrirWorkspace } from '../../vite/workspace.ts';
import { criarDadosComparacao } from '../../src/lib/blocos/comparacao/modelo.ts';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';

const { imagensDaComparacao, urlImagemComparacao } = await import('../../src/lib/blocos/comparacao/arquivos.ts');
const bytes = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4xkAAAAASUVORK5CYII=',
  'base64',
);
const deck = () => {
  const data = criarDadosComparacao();
  data.inicial.imagem = '/api/projetos/origem/imagens/exterior.png';
  data.revelada.imagem = 'imagens/interior.png';
  data.anotacoes = [
    { id: 'a', camada: 'inicial', texto: 'Escamas', ponto: { x: 0.3, y: 0.5 }, caixa: { x: 0.3, y: 0.8 } },
  ];
  return {
    titulo: 'Origem',
    slides: [
      {
        id: 1,
        layout: 'coluna',
        category: 'BIOLOGIA',
        number: '01',
        footer: '',
        square: false,
        blocks: [{ id: 'comparacao', type: 'comparacao', data }],
        grid: { colunas: [1], linhas: [1], areas: [['comparacao']] },
      },
    ],
  };
};
async function fixture(fn) {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-comparacao-projetos-'));
  try {
    const core = abrirPastaDeProjetos(root);
    assert.equal((await core.salvar('origem', paraNDJSON(deck()), null)).status, 200);
    for (const name of ['exterior.png', 'interior.png'])
      assert.equal((await core.salvarImagem('origem', name, bytes, 'image/png')).status, 200);
    await fn(root, core);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
test('renomear projeto conserva ambos os arquivos e reescreve referência aninhada absoluta', async () =>
  fixture(async (root, core) => {
    const renamed = await core.renomear('origem', 'renomeado');
    assert.equal(renamed.status, 200);
    const result = abrir(renamed.texto);
    assert.equal(result.ok, true, result.erro);
    const data = result.deck.slides[0].blocks[0].data;
    assert.equal(data.inicial.imagem, '/api/projetos/renomeado/imagens/exterior.png');
    assert.equal(data.revelada.imagem, 'imagens/interior.png');
    assert.equal(data.anotacoes[0].texto, 'Escamas');
    for (const file of ['exterior.png', 'interior.png'])
      assert.deepEqual((await core.imagem('renomeado', file)).bytes, bytes);
  }));
test('cópia existente do workspace inclui ambas as camadas e funciona após excluir a origem', async () =>
  fixture(async (root, core) => {
    const workspace = abrirWorkspace(root, core);
    await workspace.init();
    const project = await workspace.command({ acao: 'criar-projeto', nome: 'Projeto de teste', pastaId: 'local' });
    const copied = await workspace.command({
      acao: 'criar-apresentacao',
      titulo: 'Cópia',
      projetoId: project.id,
      origemId: 'origem',
    });
    assert.ok(copied.id);
    assert.notEqual(copied.id, 'origem');
    const document = await core.ler(copied.id);
    const parsed = abrir(document.texto);
    assert.equal(parsed.ok, true, parsed.erro);
    const data = parsed.deck.slides[0].blocks[0].data;
    assert.equal(data.inicial.imagem, `/api/projetos/${copied.id}/imagens/exterior.png`);
    assert.equal(data.revelada.imagem, 'imagens/interior.png');
    assert.deepEqual(imagensDaComparacao(data), [data.inicial.imagem, data.revelada.imagem]);
    assert.equal((await core.excluir('origem')).status, 200);
    for (const file of ['exterior.png', 'interior.png'])
      assert.deepEqual((await core.imagem(copied.id, file)).bytes, bytes);
    assert.equal(
      urlImagemComparacao(data.revelada.imagem, copied.id),
      `/api/projetos/${copied.id}/imagens/interior.png`,
    );
  }));
test('NDJSON conserva referências; pacote da pasta com deck e imagens permite restaurar as duas camadas', async () =>
  fixture(async (root) => {
    // Não existe exportador ZIP nativo na interface. Exercita portabilidade do pacote
    // de pasta que os mecanismos de cópia/movimentação preservam integralmente.
    const original = deck();
    for (const side of ['inicial', 'revelada'])
      original.slides[0].blocks[0].data[side].imagem = `imagens/${side === 'inicial' ? 'exterior' : 'interior'}.png`;
    const text = paraNDJSON(original);
    assert.deepEqual(imagensDaComparacao(abrir(text).deck.slides[0].blocks[0].data), [
      'imagens/exterior.png',
      'imagens/interior.png',
    ]);
    const archive = zipSync({
      'deck.ndjson': strToU8(text),
      'imagens/exterior.png': bytes,
      'imagens/interior.png': bytes,
    });
    const unpacked = unzipSync(archive);
    const target = join(root, 'projetos', 'restaurado');
    await mkdir(join(target, 'imagens'), { recursive: true });
    for (const [name, content] of Object.entries(unpacked)) await writeFile(join(target, name), content);
    const restored = abrir(strFromU8(unpacked['deck.ndjson']));
    assert.equal(restored.ok, true, restored.erro);
    assert.deepEqual(restored.deck, original);
    for (const ref of imagensDaComparacao(restored.deck.slides[0].blocks[0].data))
      assert.deepEqual(await readFile(join(target, ref)), bytes);
  }));
