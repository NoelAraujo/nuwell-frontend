// AVISO DE MEMÓRIA: rode via `npm test -- scripts/importacao-navegador.test.mjs`
// (limitador cgroup de 4 GiB; ver docs/TESTES-E-MEMORIA.md).
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync, strToU8 } from 'fflate';
import { abrir } from '../../src/lib/deck/ndjson.ts';
import { BancoNavegador, criarBackendMemoria, PROJETO_GERAL_ID } from '../../src/lib/projetos/bancoNavegador.ts';
import {
  ACCEPT_IMPORT_NAVEGADOR,
  abrirArquivosNavegador,
  importarNoNavegador,
  prepararImportacaoNavegador,
} from '../../src/lib/importacao/clienteNavegador.ts';

const RAIZ = fileURLToPath(new URL('../..', import.meta.url));
const CORPUS = join(RAIZ, 'test-fixtures/corpus-importacao');

async function entradas(pasta, nomes) {
  return Promise.all(
    nomes.map(async (nome) => ({
      nome,
      bytes: new Uint8Array(await readFile(join(pasta, nome))),
    })),
  );
}

async function entradasDoCorpus(pastaRelativa, nomes) {
  return entradas(join(CORPUS, pastaRelativa), nomes);
}

function blocosDe(deck) {
  return deck.slides.flatMap((slide) => slide.blocks);
}

function backendGravador() {
  const base = criarBackendMemoria();
  const chamadas = { assets: [], origens: [] };
  return {
    chamadas,
    backend: {
      ...base,
      async gravarAsset(asset) {
        chamadas.assets.push(asset);
        return base.gravarAsset(asset);
      },
      async gravarOrigem(origem) {
        chamadas.origens.push(origem);
        return base.gravarOrigem(origem);
      },
    },
  };
}

test('Beamer simples com imagens ao lado vira deck com data URLs e grava imagens/origem', async () => {
  const arquivos = await entradasDoCorpus('beamer-simples', [
    'apresentacao-beamer.tex',
    'terra.jpg',
    'marte.jpg',
    'referencias-kepler.bib',
  ]);
  const preparada = await prepararImportacaoNavegador(arquivos, { ceder: async () => {} });
  assert.ok(preparada.deck.slides.length > 0, 'o Beamer precisa gerar slides');
  assert.equal(preparada.diagnosticos.filter((d) => d.nivel === 'erro').length, 0);
  const figuras = blocosDe(preparada.deck).filter((bloco) => bloco.type === 'figura' && bloco.data.tikz === undefined);
  assert.ok(figuras.length > 0, 'o fixture tem figuras raster');
  assert.ok(
    figuras.every((figura) => figura.data.imagem.startsWith('data:image/')),
    'imagens do navegador não podem apontar para /api/projetos',
  );
  assert.ok(preparada.assets.some((asset) => asset.arquivo.endsWith('.jpg')));
  assert.equal(abrir(preparada.texto).ok, true);

  const { chamadas, backend } = backendGravador();
  const banco = new BancoNavegador(backend);
  const resultado = await importarNoNavegador({
    arquivos,
    projetoId: PROJETO_GERAL_ID,
    devolverTextoComImagens: false,
    banco,
    ceder: async () => {},
  });

  assert.ok(resultado.id, 'a apresentação precisa ser criada no workspace');
  assert.ok(resultado.slides > 0);
  assert.match(resultado.texto, /imagens\/[0-9a-f]+\.jpg/);
  assert.doesNotMatch(resultado.texto, /data:image\/jpeg;base64,/);
  assert.match((await backend.lerDeck(resultado.id)).texto, /imagens\/[0-9a-f]+\.jpg/);
  assert.ok(chamadas.assets.length > 0, 'as imagens precisam ir para o IndexedDB (memória no teste)');
  assert.ok(chamadas.assets.every((asset) => asset.pasta === 'imagens'));
  assert.ok(chamadas.assets.every((asset) => asset.projeto === resultado.id));
  assert.ok(chamadas.origens.some((origem) => origem.caminho.endsWith('.tex')));
  assert.ok(chamadas.origens.some((origem) => origem.caminho.endsWith('.bib')));
  assert.ok(chamadas.origens.some((origem) => origem.caminho.endsWith('.jpg')));

  const salvo = await banco.lerProjeto(resultado.id);
  assert.ok(salvo);
  assert.equal(abrir(salvo.texto).ok, true);
  assert.match(salvo.texto, /data:image\/jpeg;base64,/);
  const workspace = await banco.loadWorkspace();
  assert.ok(workspace.apresentacoes.some((item) => item.id === resultado.id));
});

test('Markdown com figuras locais resolve as imagens para data URLs', async () => {
  const arquivos = await entradasDoCorpus('figuras-legenda-markdown', [
    'exemplo-figuras-legenda.md',
    'terra.webp',
    'lua.jpg',
  ]);
  const preparada = await prepararImportacaoNavegador(arquivos, { ceder: async () => {} });
  assert.ok(preparada.deck.slides.length >= 4);
  const figuras = blocosDe(preparada.deck).filter((bloco) => bloco.type === 'figura');
  assert.ok(figuras.length >= 3);
  assert.ok(figuras.every((figura) => figura.data.imagem.startsWith('data:image/')));
  assert.ok(preparada.assets.some((asset) => asset.arquivo.endsWith('.webp')));
  assert.ok(preparada.assets.some((asset) => asset.arquivo.endsWith('.jpg')));
});

test('ZIP composto do Beamer expande capítulos e imagens', async () => {
  const bytes = new Uint8Array(await readFile(join(RAIZ, 'test-fixtures/beamer/composto-zips.zip')));
  const preparada = await prepararImportacaoNavegador([{ nome: 'composto-zips.zip', bytes }], {
    ceder: async () => {},
  });
  assert.ok(preparada.deck.slides.length > 0);
  assert.match(preparada.principal, /\.tex$/i);
  assert.ok(preparada.arquivos.has('main-taylor-swift.tex'));
  assert.ok([...preparada.arquivos.keys()].some((nome) => nome.startsWith('images/')));
});

test('ZIP com traversal de caminho é recusado antes de gravar qualquer coisa', () => {
  const zip = zipSync({ '../fora.tex': strToU8('\\documentclass{beamer}') });
  assert.throws(() => abrirArquivosNavegador([{ nome: 'malicioso.zip', bytes: zip }]), /Caminho inválido no pacote/);
});

test('ZIP com excesso de entradas é recusado (limite de 500 arquivos)', () => {
  const entradasZip = {};
  for (let i = 0; i < 501; i++) entradasZip[`f${i}.txt`] = strToU8('x');
  const zip = zipSync(entradasZip, { level: 0 });
  assert.throws(
    () => abrirArquivosNavegador([{ nome: 'muitos.zip', bytes: zip }]),
    /ZIP excede o limite descompactado/,
  );
});

test('lista de aceitação do navegador exclui formatos sem conversor no frontend', () => {
  assert.match(ACCEPT_IMPORT_NAVEGADOR, /\.tex/);
  assert.match(ACCEPT_IMPORT_NAVEGADOR, /\.pptx/);
  assert.match(ACCEPT_IMPORT_NAVEGADOR, /\.odp/);
  assert.match(ACCEPT_IMPORT_NAVEGADOR, /\.ipynb/);
  assert.match(ACCEPT_IMPORT_NAVEGADOR, /\.md/);
  assert.match(ACCEPT_IMPORT_NAVEGADOR, /\.html/);
  assert.match(ACCEPT_IMPORT_NAVEGADOR, /\.zip/);
  assert.doesNotMatch(ACCEPT_IMPORT_NAVEGADOR, /\.csv|\.pdf|\.mp4|\.webm|\.mov/);
});

test('banco recusa origem e imagem com caminho/arquivo inválido', async () => {
  const banco = new BancoNavegador(criarBackendMemoria());
  await assert.rejects(() => banco.gravarOrigem(PROJETO_GERAL_ID, '../fora.tex', new Blob(['x'])), /inválido/);
  await assert.rejects(() => banco.gravarImagem(PROJETO_GERAL_ID, '../fora.png', new Blob(['x'])), /inválido/);
  await assert.rejects(() => banco.gravarOrigem('../geral', 'main.tex', new Blob(['x'])), /inválido/);
});
