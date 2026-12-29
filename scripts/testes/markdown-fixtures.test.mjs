// MEMÓRIA: não remover este import. Execute via npm test -- scripts/markdown-fixtures.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { converterMarkdown } from '../../src/lib/importacao/markdown.ts';
import { deckParaMarkdown } from '../../src/lib/markdown/serializar.ts';

const RAIZ = resolve(new URL('../..', import.meta.url).pathname);
const CORPUS = join(RAIZ, 'test-fixtures/corpus-importacao');

const FIXTURES = [
  {
    nome: 'figuras-legenda-markdown',
    arquivo: join(CORPUS, 'figuras-legenda-markdown/exemplo-figuras-legenda.md'),
    slides: 4,
    titulos: ['Figuras com legenda'],
    frases: [
      'Este exemplo mostra figuras com legenda e fonte usando o bloco :::figure.',
      'Exemplo de citação no meio do texto:',
      'Terra vista do espaço',
      'A Terra aparece iluminada de forma quase completa, com continentes e oceanos em contraste.',
      'Outra citação no meio do texto: na @fig:lua',
      'Lua em fase cheia',
      'A Lua em fase cheia mostra crateras e regiões escuras com boa definição.',
      'Como comparação, imagens markdown sem :::figure continuam funcionando e não entram na numeração:',
      'Terra sem bloco figure',
    ],
    creditos: [
      '[NASA](https://images.nasa.gov/details/PIA18033)',
      '[NASA](https://images.nasa.gov/details/KSC-20240819-PH-JBS01_0022)',
    ],
  },
  {
    nome: 'tabelas',
    arquivo: join(CORPUS, 'tabelas/tabelas-markdown.md'),
    slides: 6,
    titulos: [
      'Tabelas de planetas',
      'Tabela Simples',
      'Tabela de Comparação',
      'Tabela com Dados Numéricos',
      'Gravidade nos Planetas — via CSV',
      'Planetas — via CSV',
    ],
    frases: [
      'Raio e massa dos planetas',
      'Mercúrio',
      '2440',
      '0.330',
      '3.70',
      'Tipos de planeta',
      'Rochoso',
      'Órbita curta e superfície craterada',
      'Terceira lei de Kepler',
      '140.85',
      'Queda em 1 s (m)',
      '7.40',
      'Excentricidade',
      '0.387',
      'Período orbital (anos)',
      '11.86',
    ],
    creditos: [],
  },
];

const normalizar = (texto) =>
  String(texto)
    .replace(/\u00AD/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Conteúdo dos `.csv`/`.tsv` do diretório da fixture, por caminho relativo à raiz. */
function arquivosVizinhos(caminhoMd) {
  const diretorio = dirname(caminhoMd);
  const mapa = {};
  for (const nome of readdirSync(diretorio)) {
    if (!/\.(csv|tsv)$/i.test(nome)) continue;
    const caminho = join(diretorio, nome);
    mapa[
      caminho
        .slice(RAIZ.length + 1)
        .split('\\')
        .join('/')
    ] = readFileSync(caminho, 'utf8');
  }
  return mapa;
}

function coletarTextos(deck, { incluirFonte = true } = {}) {
  const textos = new Set();
  const ignoradas = new Set(['imagem', 'estiloLegenda', 'referencias', 'id']);
  const visitar = (valor, chave = '') => {
    if (typeof valor === 'string') {
      const texto = normalizar(valor);
      if (texto.length >= 3 && (incluirFonte || chave !== 'fonte')) textos.add(texto);
      return;
    }
    if (Array.isArray(valor)) {
      valor.forEach((item) => visitar(item, chave));
      return;
    }
    if (!valor || typeof valor !== 'object') return;
    for (const [proximaChave, item] of Object.entries(valor)) {
      if (ignoradas.has(proximaChave)) continue;
      visitar(item, proximaChave);
    }
  };
  for (const slide of deck.slides) visitar(slide.blocks.map((bloco) => bloco.data));
  return textos;
}

function titulosDoDeck(deck) {
  return deck.slides.flatMap((slide) =>
    slide.blocks.filter((bloco) => bloco.type === 'titulo').map((bloco) => normalizar(bloco.data.titulo ?? '')),
  );
}

for (const fixture of FIXTURES) {
  test(`importa ${fixture.nome}: cada slide do arquivo aparece no deck`, () => {
    const fonte = readFileSync(fixture.arquivo, 'utf8');
    const resultado = converterMarkdown(fonte, { filename: fixture.arquivo, files: arquivosVizinhos(fixture.arquivo) });
    assert.deepEqual(
      resultado.diagnosticos.filter((item) => item.nivel === 'erro'),
      [],
    );
    assert.equal(resultado.deck.slides.length, fixture.slides, `slides de ${fixture.nome}`);
    assert.ok(
      resultado.deck.slides.every((slide) => slide.blocks.length > 0),
      'nenhum slide vazio',
    );
    const titulos = titulosDoDeck(resultado.deck);
    for (const titulo of fixture.titulos) assert.ok(titulos.includes(titulo), `título "${titulo}" no deck`);
    const todos = [...coletarTextos(resultado.deck)].join('\n');
    for (const frase of fixture.frases) assert.ok(todos.includes(frase), `texto "${frase}" no deck`);
  });

  test(`exporta e reimporta ${fixture.nome} no modo limpo sem perder o corpo do texto`, () => {
    const fonte = readFileSync(fixture.arquivo, 'utf8');
    const primeiro = converterMarkdown(fonte, { filename: fixture.arquivo, files: arquivosVizinhos(fixture.arquivo) });
    const exportado = deckParaMarkdown(primeiro.deck, { modo: 'limpo' }).texto;
    const exportadoNormalizado = normalizar(exportado);
    for (const frase of fixture.frases)
      assert.ok(exportadoNormalizado.includes(frase), `texto "${frase}" no Markdown exportado`);

    const segundo = converterMarkdown(exportado, { filename: 'exportado.md' });
    assert.deepEqual(
      segundo.diagnosticos.filter((item) => item.nivel === 'erro'),
      [],
    );
    assert.equal(segundo.deck.slides.length, fixture.slides, 'a ida e volta mantém todos os slides');
    const antes = coletarTextos(primeiro.deck, { incluirFonte: false });
    const depois = coletarTextos(segundo.deck, { incluirFonte: false });
    const perdidos = [...antes].filter((texto) => !depois.has(texto));
    assert.deepEqual(perdidos, [], `corpo do texto perdido na ida e volta de ${fixture.nome}`);
  });

  test(`ida e volta limpa de ${fixture.nome} preserva TODO o texto`, () => {
    const fonte = readFileSync(fixture.arquivo, 'utf8');
    const primeiro = converterMarkdown(fonte, { filename: fixture.arquivo, files: arquivosVizinhos(fixture.arquivo) });
    const exportado = deckParaMarkdown(primeiro.deck, { modo: 'limpo' }).texto;
    const segundo = converterMarkdown(exportado, { filename: 'exportado.md' });
    const antes = coletarTextos(primeiro.deck, { incluirFonte: true });
    const depois = coletarTextos(segundo.deck, { incluirFonte: true });
    const perdidos = [...antes].filter((texto) => !depois.has(texto));
    assert.deepEqual(perdidos, [], `texto perdido: ${perdidos.join(' | ')}`);

    const figurasComFonte = (deck) =>
      deck.slides
        .flatMap((slide) => slide.blocks)
        .filter((bloco) => bloco.type === 'figura' && bloco.data.fonte)
        .map((bloco) => ({
          fonte: bloco.data.fonte,
          legenda: bloco.data.legenda,
          estiloLegenda: bloco.data.estiloLegenda,
        }));
    assert.deepEqual(
      figurasComFonte(segundo.deck),
      figurasComFonte(primeiro.deck),
      `fonte/legenda das figuras perdidas em ${fixture.nome}`,
    );
  });
}

test('exportar no modo completo preserva a fonte das figuras', () => {
  const fonte = readFileSync(FIXTURES[0].arquivo, 'utf8');
  const deck = converterMarkdown(fonte, {
    filename: FIXTURES[0].arquivo,
    files: arquivosVizinhos(FIXTURES[0].arquivo),
  }).deck;
  const completo = deckParaMarkdown(deck, { modo: 'completo' }).texto;
  for (const credito of FIXTURES[0].creditos)
    assert.ok(normalizar(completo).includes(credito), `crédito "${credito}" no modo completo`);
  assert.match(completo, /estiloLegenda: academica/);
});
