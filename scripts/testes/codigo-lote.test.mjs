// MEMÓRIA: não remover este import. Execute via npm test -- scripts/codigo-lote.test.mjs.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ehArquivoCodigo, linguagemPorExtensao, rotuloDaLinguagem } from '../../src/lib/blocos/codigo/codigoExtensoes.ts';
import {
  dividirCodigoPorMarcador,
  gerarSlidesCodigo,
  tituloDoNomeDoArquivo,
} from '../../src/lib/blocos/codigo/loteCodigo.ts';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';

const REGRAS = {
  modo: 'arquivo',
  tituloDoNome: true,
  mostrarLinguagem: true,
  executar: true,
  numeracao: false,
  quebraDeLinha: false,
  compactoAcimaDe20: true,
  tema: 'default',
};

const item = (nome, codigo, linguagem = 'python') => ({
  nome,
  codigo,
  linguagem,
  titulo: tituloDoNomeDoArquivo(nome),
});

test('o mapa canônico cobre .jl, aliases de TypeScript e texto simples', () => {
  assert.equal(linguagemPorExtensao('sim.jl'), 'julia');
  assert.equal(linguagemPorExtensao('app.TSX'), 'typescript');
  assert.equal(linguagemPorExtensao('notas.txt'), '');
  assert.equal(linguagemPorExtensao('Makefile'), null);
  assert.equal(ehArquivoCodigo('sim.jl'), true);
  assert.equal(ehArquivoCodigo('deck.ndjson'), false);
  assert.equal(rotuloDaLinguagem('julia'), 'Julia');
});

test('o título do arquivo limpa prefixo numérico e extensão', () => {
  assert.equal(tituloDoNomeDoArquivo('slide-2-python.py'), 'Python');
  assert.equal(tituloDoNomeDoArquivo('01-intro-aula.ts'), 'Intro aula');
  assert.equal(tituloDoNomeDoArquivo('pasta/sem-extensao'), 'Sem extensao');
});

test('o marcador divide o arquivo e aceita #, // e --', () => {
  const partes = dividirCodigoPorMarcador(
    ['# --- Abertura', 'print(1)', '', '// --- Meio', 'print(2)', '-- --- Fim', 'print(3)'].join('\n'),
  );
  assert.deepEqual(
    partes.map((parte) => [parte.titulo, parte.codigo]),
    [
      ['Abertura', 'print(1)'],
      ['Meio', 'print(2)'],
      ['Fim', 'print(3)'],
    ],
  );
  assert.equal(dividirCodigoPorMarcador('print(1)').length, 1);
});

test('cada arquivo vira um slide com título, subtítulo e opções do bloco', () => {
  const slides = gerarSlidesCodigo([item('slide-2-python.py', 'print(1)\nprint(2)')], {
    ...REGRAS,
    numeracao: true,
    tema: 'nord',
    compactoAcimaDe20: true,
  });
  assert.equal(slides.length, 1);
  const [titulo, codigo] = slides[0].blocks;
  assert.equal(titulo.type, 'titulo');
  assert.deepEqual(titulo.type === 'titulo' && titulo.data, { titulo: 'Python', subtitulo: 'Python' });
  assert.equal(codigo.type, 'codigo');
  assert.equal(codigo.type === 'codigo' && codigo.data.linguagem, 'python');
  assert.equal(codigo.type === 'codigo' && codigo.data.numeracao, true);
  assert.equal(codigo.aparencia?.corFundo, '#2e3440');
});

test('o modo duplo pareia arquivos numa grade de duas colunas', () => {
  const slides = gerarSlidesCodigo([item('a.py', 'a = 1'), item('b.py', 'b = 2'), item('c.py', 'c = 3')], {
    ...REGRAS,
    modo: 'duplo',
    numeracao: false,
  });
  assert.equal(slides.length, 2);
  assert.equal(slides[0].layout, 'columns');
  assert.deepEqual(slides[0].grid.colunas, [1, 1]);
  assert.equal(slides[0].blocks.filter((bloco) => bloco.type === 'codigo').length, 2);
  assert.equal(slides[1].blocks.filter((bloco) => bloco.type === 'codigo').length, 1);
});

test('o modo compacto e as atividades respeitam as regras', () => {
  const codigo = Array.from({ length: 21 }, (_, indice) => `linha ${indice + 1}`).join('\n');
  const [slide] = gerarSlidesCodigo([item('longo.txt', codigo, 'plaintext')], {
    ...REGRAS,
    executar: false,
    atividades: { typing: false },
  });
  const bloco = slide.blocks.find((item) => item.type === 'codigo');
  assert.equal(bloco?.type === 'codigo' && bloco.data.compacto, true);
  assert.equal(bloco?.type === 'codigo' && bloco.data.executar, false);
  assert.deepEqual(bloco?.type === 'codigo' && bloco.data.atividades, { typing: false });
});

test('o modo marcador gera um slide por trecho', () => {
  const slides = gerarSlidesCodigo([item('aula.py', '# --- Um\nprint(1)\n# --- Dois\nprint(2)')], {
    ...REGRAS,
    modo: 'marcador',
  });
  assert.deepEqual(
    slides.map((slide) => slide.blocks[0]?.type === 'titulo' && slide.blocks[0].data.titulo),
    ['Um', 'Dois'],
  );
});

test('os slides gerados formam um deck válido no formato NDJSON', () => {
  const slides = gerarSlidesCodigo(
    [item('a.py', 'a = 1'), item('b.jl', 'b = 2', 'julia'), item('c.ts', 'const c = 3', 'typescript')],
    { ...REGRAS, modo: 'duplo', tema: 'dracula', numeracao: true },
  );
  const lido = abrir(paraNDJSON({ titulo: 'Códigos', slides }));
  assert.equal(lido.ok, true, lido.ok ? '' : lido.erro);
  assert.equal(lido.ok && lido.deck.slides.length, 2);
});
