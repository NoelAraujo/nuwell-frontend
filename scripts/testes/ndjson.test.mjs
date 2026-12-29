// MEMÓRIA: não remover este import. Use npm test -- scripts/ndjson.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Testes do codec `deck.ndjson` (src/lib/deck/ndjson.ts) — F1 do plano.
// Rodar: node --test scripts/ndjson.test.mjs
//
// O recorte é o combinado: o deck de UMA COLUNA é o caso principal, e o `g` do plano
// vai inteiro no arquivo (por isso há um caso com o preset `bento`: o codec não pode
// mentir sobre a grade que recebe).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TIPOS, blocoNovo } from '../../src/lib/deck/catalogo.ts';
import { renumerar } from '../../src/lib/deck/editar.ts';
import { PRESETS } from '../../src/lib/deck/presets.ts';
import {
  FORMATO,
  VERSAO,
  abrir,
  abrirDocumento,
  idDeSlide,
  paraNDJSON,
  parsear,
  serializar,
  validar,
} from '../../src/lib/deck/ndjson.ts';
import { transacao } from '../../src/lib/deck/operacoes.ts';

/** Um slide de uma coluna: um bloco por linha, e o slide rola. */
function slide(paresTipoId, { id = 1, layout = 'coluna', rolagem = true } = {}) {
  const blocks = paresTipoId.map(([tipo, idDoBloco]) => blocoNovo(tipo, idDoBloco));
  return {
    id,
    layout,
    square: false,
    category: 'CIDADES / MOBILIDADE',
    number: '01',
    footer: 'Design que aproxima',
    blocks,
    grid: {
      colunas: [1],
      linhas: blocks.map(() => 1),
      areas: blocks.map((block) => [block.id]),
      ...(rolagem && { rolagem: true }),
    },
  };
}

const vazio = () => ({
  ...slide([]),
  blocks: [],
  grid: { colunas: [1], linhas: [1], areas: [['.']], rolagem: true },
});

const textoDe = (itens) => itens.map((item) => JSON.stringify(item)).join('\n') + '\n';

test('edição em memória preserva imagens grandes e as regras de leitura do NDJSON', () => {
  const pagina = slide([
    ['figura', 'foto'],
    ['texto', 'corpo'],
  ]);
  const imagem = 'data:image/png;base64,' + 'AAAA'.repeat(10_000);
  pagina.blocks[0].data.imagem = imagem;
  pagina.blocks[1].data.texto = '\u0000nuwell:0';
  const deck = { titulo: 'PPTX', slides: [pagina] };
  const original = abrirDocumento(deck);
  assert.deepEqual(original, abrir(paraNDJSON(deck)));
  assert.equal(original.ok, true);
  const editado = transacao(original.deck, [{ op: 'set', s: idDeSlide(1), i: 'corpo', d: { texto: 'Revisado' } }]);
  assert.equal(editado.ok, true);
  assert.equal(editado.deck.slides[0].blocks[0].data.imagem, imagem);
  assert.equal(editado.deck.slides[0].blocks[1].data.texto, 'Revisado');
  assert.equal(original.deck.slides[0].blocks[1].data.texto, '\u0000nuwell:0');
});
const cabecalho = { f: FORMATO, v: VERSAO, t: 'Teste' };
const linhaDeSlide = {
  i: idDeSlide(1),
  T: 'slide',
  d: { categoria: 'X', rodape: 'rodapé', cantosRetos: false },
  g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['intro']], rolagem: true },
};
const linhaDeBloco = { i: 'intro', T: 'texto', d: { texto: 'oi' } };

// --- Escrita ---------------------------------------------------------------

test('escreve o cabeçalho na 1ª linha e um item por linha, com os blocos depois do slide', () => {
  const deck = {
    titulo: 'Cidade de 15 minutos',
    slides: [
      slide([
        ['titulo', 'title'],
        ['texto', 'intro'],
        ['figura', 'photo'],
      ]),
      slide([['indicador', 'percent']], { id: 2 }),
    ],
  };
  const texto = paraNDJSON(deck);
  assert.equal(texto.endsWith('\n'), true, 'o arquivo termina com quebra de linha');
  assert.equal(texto.includes('\n\n'), false, 'não há linha em branco');
  const linhas = texto
    .trimEnd()
    .split('\n')
    .map((linha) => JSON.parse(linha));
  assert.deepEqual(linhas[0], { f: FORMATO, v: VERSAO, t: 'Cidade de 15 minutos' });
  assert.deepEqual(Object.keys(linhas[0]), ['f', 'v', 't'], 'o cabeçalho é só f, v e t');
  assert.equal(linhas[1].T, 'slide');
  assert.equal(linhas[1].i, 's0000001');
  assert.equal(linhas[1].g.base, 'coluna');
  assert.equal('cantosRetos' in linhas[1].d, false, 'cantos arredondados são o padrão: não vão para o arquivo');
  assert.deepEqual(
    linhas.slice(2, 5).map((linha) => [linha.T, linha.i]),
    [
      ['titulo', 'title'],
      ['texto', 'intro'],
      ['figura', 'photo'],
    ],
  );
  assert.equal(linhas[5].i, 's0000002', 'o 2º slide vem depois dos blocos do 1º');
  assert.equal(linhas[5].T, 'slide');
  assert.deepEqual([linhas[6].T, linhas[6].i], ['indicador', 'percent'], 'e o bloco dele vem depois dele');
});

test('serializar devolve os itens na ordem do arquivo (cabeçalho, slide, blocos)', () => {
  const itens = serializar({ titulo: 'T', slides: [slide([['texto', 'intro']])] });
  assert.equal(itens.length, 3);
  assert.equal(itens[0].f, FORMATO);
  assert.equal(itens[1].T, 'slide');
  assert.equal(itens[2].T, 'texto');
});

// --- Ida e volta -----------------------------------------------------------

test('IDA E VOLTA: devolve o mesmo deck (1 coluna, os 7 tipos, slide vazio e bloco fora da grade)', () => {
  const comOculto = slide(
    [
      ['titulo', 'title'],
      ['texto', 'intro'],
    ],
    { id: 2 },
  );
  comOculto.blocks.push(blocoNovo('citacao', 'escondido')); // fora de `areas`: oculto, mas guardado
  const semBlocos = { ...vazio(), id: 3 };
  const entrada = {
    titulo: 'Cidade de 15 minutos',
    slides: [slide(TIPOS.map((tipo) => [tipo, tipo])), comOculto, semBlocos],
  };
  const texto = paraNDJSON(entrada);
  const saida = abrir(texto);
  assert.equal(saida.ok, true, saida.ok ? '' : saida.erro);
  assert.deepEqual(saida.deck, { titulo: entrada.titulo, slides: renumerar(entrada.slides) });
  assert.equal(saida.deck.slides[0].blocks.length, TIPOS.length);
  assert.equal(saida.deck.slides[2].blocks.length, 0, 'slide sem bloco nenhum sobrevive');
});

test('o `g` vai e volta fiel num layout de 4 colunas (o codec não força uma coluna)', () => {
  const bento = {
    ...slide(
      [
        ['titulo', 'title'],
        ['texto', 'intro'],
        ['indicador', 'percent'],
        ['indicador', 'time'],
        ['figura', 'photo'],
        ['equacao', 'equation'],
        ['lista', 'list'],
        ['citacao', 'quote'],
      ],
      { layout: 'bento', rolagem: false },
    ),
    grid: PRESETS.bento,
  };
  const texto = paraNDJSON({ titulo: 'Bento', slides: [bento] });
  const grade = JSON.parse(texto.trimEnd().split('\n')[1]).g;
  assert.equal(grade.colunas.length, 4, 'as 4 colunas do bento vão para o arquivo');
  assert.equal(grade.base, 'bento');
  const saida = abrir(texto);
  assert.equal(saida.ok, true, saida.ok ? '' : saida.erro);
  assert.deepEqual(saida.deck.slides[0].grid, PRESETS.bento);
  assert.equal(saida.deck.slides[0].layout, 'bento', 'o `base` volta como layout do slide');
  assert.equal(saida.deck.slides[0].blocks.length, 8);
});

test('a lista de blocos volta na ORDEM DE LEITURA; a grade não muda', () => {
  const fora = slide([
    ['titulo', 'title'],
    ['texto', 'intro'],
  ]);
  fora.blocks.reverse();
  const saida = abrir(paraNDJSON({ titulo: 'Ordem', slides: [fora] }));
  assert.equal(saida.ok, true, saida.ok ? '' : saida.erro);
  assert.deepEqual(
    saida.deck.slides[0].blocks.map((bloco) => bloco.id),
    ['title', 'intro'],
  );
  assert.deepEqual(saida.deck.slides[0].grid, fora.grid);
});

test('o número do slide NÃO entra no arquivo (é derivado) e o id do slide volta', () => {
  const texto = paraNDJSON({
    titulo: 'T',
    slides: [slide([['texto', 'intro']], { id: 7 }), slide([['texto', 'intro']], { id: 9 })],
  });
  assert.equal(/number|numero|"n"/.test(texto), false, 'nada de número de slide no arquivo');
  const saida = abrir(texto);
  assert.equal(saida.ok, true, saida.ok ? '' : saida.erro);
  assert.deepEqual(
    saida.deck.slides.map((item) => item.id),
    [7, 9],
  );
  assert.deepEqual(
    saida.deck.slides.map((item) => item.number),
    ['01', '02'],
  );
  assert.equal(idDeSlide(7), 's0000007');
});

test('v1 e v2 são recusados com instrução de migração, sem leitor legado', () => {
  for (const versao of [1, 2]) {
    const saida = abrir(textoDe([{ ...cabecalho, v: versao }, linhaDeSlide, linhaDeBloco]));
    assert.equal(saida.ok, false, `v${versao} devia ser recusada`);
    assert.match(saida.erro, new RegExp(`versão ${versao} não é aceita.*v${VERSAO}`), saida.erro);
  }
});

test('id de slide fora do padrão sNNNNNNN é recusado na v3, sem renumeração', () => {
  const itens = [
    cabecalho,
    { ...linhaDeSlide, i: 'sINVENTA' },
    linhaDeBloco,
    { ...linhaDeSlide, i: 'sOUTROIN' },
    linhaDeBloco,
  ];
  const saida = abrir(textoDe(itens));
  assert.equal(saida.ok, false, 'IDs não numéricos não são migrados');
});

test('o arquivo de exemplo do plano (o trecho do slide 1) abre', () => {
  const itens = [
    { f: 'nuwell/deck/1', v: 3, t: 'Cidade de 15 minutos' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'CIDADES / MOBILIDADE', rodape: 'Design que aproxima', espacamento: 'normal', cantosRetos: true },
      g: {
        base: 'bento',
        colunas: [1.45, 0.95, 0.95, 1.05],
        linhas: [1, 1.2, 1],
        areas: ['title intro intro intro', 'title percent time photo', 'equation list quote photo'],
      },
    },
    {
      i: 'title',
      T: 'titulo',
      d: { titulo: 'A cidade de\n15 minutos\ncomeça na rua.', subtitulo: 'Mais perto do que importa.' },
    },
    { i: 'intro', T: 'texto', d: { texto: 'Bairros completos aproximam moradia, trabalho e serviços.' } },
    {
      i: 'percent',
      T: 'indicador',
      d: { valor: '68', unidade: '%', legenda: 'dos trajetos podem\nacontecer no bairro' },
    },
    {
      i: 'photo',
      T: 'figura',
      d: {
        tipo: 'imagem',
        imagem: 'imagens/cidade-15-minutos.jpg',
        alt: 'Vista urbana',
        legenda: 'O bairro como ponto de partida.',
        ajuste: 'cobrir',
      },
    },
    { i: 'time', T: 'indicador', d: { valor: '12', unidade: ' min', legenda: 'até o que você precisa' } },
    {
      i: 'list',
      T: 'lista',
      d: { titulo: 'Uma rua para todos', itens: ['Calçadas acessíveis', 'Travessias seguras'] },
    },
    {
      i: 'equation',
      T: 'equacao',
      d: { numerador: 'A · P', denominador: 'T', resultado: '= V', legenda: 'Proximidade gera valor.' },
    },
    { i: 'quote', T: 'citacao', d: { texto: 'A rua é o lugar do encontro.', fonte: 'Jane Jacobs' } },
  ];
  // As áreas vêm como strings ("title intro intro intro") no exemplo do plano; o `g`
  // do arquivo usa a matriz, que é o que o `Grade` do editor já é.
  const grade = { ...itens[1].g, areas: itens[1].g.areas.map((linha) => linha.split(' ')) };
  const saida = abrir(textoDe([itens[0], { ...itens[1], g: grade }, ...itens.slice(2)]));
  assert.equal(saida.ok, true, saida.ok ? '' : saida.erro);
  assert.equal(saida.deck.slides[0].blocks.length, 8);
  assert.equal(saida.deck.slides[0].spacing, 'normal');
  assert.equal(saida.deck.slides[0].square, true);
});

// --- Leitura estrita -------------------------------------------------------

test('recusa o arquivo inteiro no primeiro problema', () => {
  const recusa = (texto, trecho) => {
    const saida = abrir(texto);
    assert.equal(saida.ok, false, `devia recusar: ${texto.slice(0, 80)}`);
    assert.match(saida.erro, trecho, `mensagem inesperada: ${saida.erro}`);
  };

  recusa('', /vazio/);
  recusa('\n\n', /vazio/);
  recusa('isto não é json\n', /não é JSON/);
  recusa(textoDe([{ ...cabecalho, f: 'outro/deck/9' }]), /formato/);
  recusa(textoDe([{ ...cabecalho, v: VERSAO + 1 }]), /mais nova/);
  recusa(textoDe([{ f: FORMATO, v: VERSAO }]), /título/);
  recusa(textoDe([cabecalho, linhaDeSlide, linhaDeBloco]).replace('\n', '\n\n'), /em branco/);
  recusa(textoDe([cabecalho, { ...linhaDeSlide, T: 'zzz' }]), /desconhecido/);
  recusa(textoDe([cabecalho, linhaDeBloco]), /antes de qualquer slide/);
  recusa(textoDe([cabecalho, { ...linhaDeSlide, i: 's123' }]), /fora do formato/);
  recusa(textoDe([cabecalho, { ...linhaDeSlide, g: undefined }]), /precisa da grade/);
  recusa(textoDe([{ ...cabecalho, t: undefined }]), /título/);
  recusa(textoDe([cabecalho, { ...linhaDeSlide, d: 'x' }]), /precisa dos dados/);
  recusa(textoDe([cabecalho, linhaDeSlide, { ...linhaDeBloco, d: undefined }]), /precisa dos dados/);
  recusa(textoDe([cabecalho]), /ao menos um slide/);
  recusa(textoDe([{ ...cabecalho, inesperado: true }, linhaDeSlide, linhaDeBloco]), /não previsto no schema v3/);
  recusa(textoDe([cabecalho, { ...linhaDeSlide, outro: true }, linhaDeBloco]), /não previsto no schema v3/);
  recusa(
    textoDe([
      cabecalho,
      { ...linhaDeSlide, d: { categoria: 'X', rodape: '', cantosRetos: false, extra: 'perdido' } },
      linhaDeBloco,
    ]),
    /campo de slide não previsto/,
  );
  recusa(
    textoDe([cabecalho, { ...linhaDeSlide, d: { categoria: 'X', cantosRetos: 'sim' } }, linhaDeBloco]),
    /cantosRetos precisa ser booleano/,
  );
  recusa(textoDe([cabecalho, { ...linhaDeSlide, d: { categoria: 3 } }, linhaDeBloco]), /categoria precisa ser texto/);
  recusa(
    textoDe([cabecalho, { ...linhaDeSlide, g: { ...linhaDeSlide.g, base: 'desconhecido' } }, linhaDeBloco]),
    /base de layout inválida/,
  );
  recusa(
    textoDe([cabecalho, { ...linhaDeSlide, g: { ...linhaDeSlide.g, extra: true } }, linhaDeBloco]),
    /campo de grade não previsto/,
  );
  recusa(
    textoDe([cabecalho, { ...linhaDeSlide, d: { ...linhaDeSlide.d, secao: 2 } }, linhaDeBloco]),
    /secao precisa ser texto/,
  );
  recusa(textoDe([{ ...cabecalho, m: { autor: 2 } }, linhaDeSlide, linhaDeBloco]), /Metadado inválido: autor/);
  recusa(
    textoDe([{ ...cabecalho, m: { referencias: { r: false } } }, linhaDeSlide, linhaDeBloco]),
    /Metadado inválido: referencias/,
  );
  recusa(
    textoDe([
      cabecalho,
      { ...linhaDeSlide, d: { ...linhaDeSlide.d, origem: { arquivo: 'a.tex', linha: 1, offset: 8 } } },
      linhaDeBloco,
    ]),
    /campo de origem não previsto/,
  );

  // Semântica (o `validar`, depois do parse):
  const gradeComNomeEstranho = { ...linhaDeSlide, g: { ...linhaDeSlide.g, areas: [['naoexiste']] } };
  recusa(textoDe([cabecalho, gradeComNomeEstranho, linhaDeBloco]), /não é bloco deste slide/);
  const areaEmL = {
    ...linhaDeSlide,
    g: {
      colunas: [1, 1],
      linhas: [1, 1],
      areas: [
        ['intro', 'intro'],
        ['intro', 'outro'],
      ],
    },
  };
  recusa(
    textoDe([cabecalho, areaEmL, linhaDeBloco, { i: 'outro', T: 'texto', d: { texto: 'x' } }]),
    /não forma um retângulo/,
  );
  recusa(textoDe([cabecalho, linhaDeSlide, linhaDeBloco, linhaDeBloco]), /repetido/);
  recusa(
    textoDe([
      cabecalho,
      { ...linhaDeSlide, g: { ...linhaDeSlide.g, areas: [['Intro']] } },
      { ...linhaDeBloco, i: 'Intro' },
    ]),
    /fora do formato/,
  );
  recusa(textoDe([cabecalho, linhaDeSlide, { ...linhaDeBloco, d: { texto: 42 } }]), /"texto" precisa ser texto/);
  // Campo obrigatório ausente é o padrão (subtítulo vazio); com o tipo errado, recusa.
  const soTitulo = abrir(textoDe([cabecalho, linhaDeSlide, { i: 'intro', T: 'titulo', d: { titulo: 'só o título' } }]));
  assert.equal(soTitulo.ok, true, soTitulo.erro);
  assert.equal(soTitulo.deck.slides[0].blocks[0].data.subtitulo, '');
  recusa(
    textoDe([cabecalho, linhaDeSlide, { i: 'intro', T: 'titulo', d: { titulo: 'só o título', subtitulo: 7 } }]),
    /subtitulo/,
  );
  recusa(
    textoDe([cabecalho, linhaDeSlide, { i: 'intro', T: 'lista', d: { titulo: 'L', itens: 'não é lista' } }]),
    /"itens" precisa ser uma lista de textos/,
  );
  recusa(
    textoDe([cabecalho, linhaDeSlide, { i: 'intro', T: 'lista', d: { titulo: 'L', itens: ['ok', 3] } }]),
    /"itens" precisa ser uma lista de textos/,
  );
  recusa(
    textoDe([
      cabecalho,
      linhaDeSlide,
      { i: 'intro', T: 'figura', d: { tipo: 'grafico', imagem: 'x.png', alt: 'a', legenda: 'l' } },
    ]),
    /só a figura do tipo "imagem"/,
  );
});

test('validar e parsear são separáveis (o F2 vai querer só o parsear)', () => {
  const lido = parsear(textoDe([cabecalho, linhaDeSlide, linhaDeBloco]));
  assert.equal(lido.ok, true);
  assert.deepEqual(validar(lido.deck), { ok: true, erros: [] });

  const semSlide = parsear(textoDe([cabecalho]));
  assert.equal(semSlide.ok, true, 'parsear não opina sobre ter slide');
  assert.equal(validar(semSlide.deck).ok, false);
  assert.match(validar(semSlide.deck).erros.join(), /ao menos um slide/);

  assert.equal(parsear('nada').ok, false);
  assert.equal(validar({ titulo: 'x', slides: [] }).ok, false);
});

test('preserva a escala tipográfica local no round-trip sem alterar a grade ou o conteúdo', () => {
  const original = slide(
    [
      ['titulo', 't'],
      ['texto', 'body'],
    ],
    { layout: 'center', rolagem: false },
  );
  original.contentScale = 1.8;
  const encoded = paraNDJSON({ titulo: 'Teste de escala', slides: [original] });
  const resultado = abrir(encoded);
  assert.equal(resultado.ok, true);
  assert.equal(resultado.deck.slides[0].contentScale, 1.8);
  assert.deepEqual(resultado.deck.slides[0].grid, original.grid);
  assert.deepEqual(resultado.deck.slides[0].blocks, original.blocks);
});

test('recusa escalas locais inválidas e mantém compatibilidade com slides sem escala', () => {
  for (const escalaTexto of [0, -1, 0.49, 5.1, '2', null]) {
    const encoded = textoDe([cabecalho, { ...linhaDeSlide, d: { ...linhaDeSlide.d, escalaTexto } }, linhaDeBloco]);
    assert.equal(abrir(encoded).ok, false, `escala inválida: ${escalaTexto}`);
  }
  const resultado = abrir(textoDe([cabecalho, linhaDeSlide, linhaDeBloco]));
  assert.equal(resultado.ok, true);
  assert.equal(resultado.deck.slides[0].contentScale, undefined);
});

test('abre deck.ndjson salvo com BOM UTF-8 (comum no Windows), com LF ou CRLF', async () => {
  const { abrir: abrirDeck } = await import('../../src/lib/deck/ndjson.ts');
  const linhas = [
    { f: 'nuwell/deck/1', v: 3, t: 'Com BOM' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'T', rodape: '', cantosRetos: false },
      g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['b']], rolagem: true },
    },
    { i: 'b', T: 'texto', d: { texto: 'oi' } },
  ].map((linha) => JSON.stringify(linha));
  for (const quebra of ['\n', '\r\n']) {
    const lido = abrirDeck('﻿' + linhas.join(quebra) + quebra);
    assert.ok(lido.ok, lido.ok ? '' : lido.erro);
    assert.equal(lido.deck.titulo, 'Com BOM');
  }
});

test('figura nova nasce "sem legenda", e o estilo passa pelo arquivo', () => {
  const figura = blocoNovo('figura', 'foto');
  assert.equal(figura.data.estiloLegenda, 'nenhuma');
  assert.equal(figura.data.legenda, 'Legenda da figura.', 'o texto fica guardado para quando a legenda for ligada');
  assert.equal(blocoNovo('figura', 'diagrama', { tikz: '\\draw (0,0) -- (1,1);' }).data.estiloLegenda, 'nenhuma');
  const deck = {
    titulo: 'Legenda',
    slides: [
      {
        id: 1,
        layout: 'coluna',
        square: false,
        category: 'Figuras',
        number: '01',
        footer: '',
        blocks: [figura],
        grid: { colunas: [1], linhas: [1], areas: [['foto']], rolagem: true },
      },
    ],
  };
  assert.deepEqual(validar(deck).erros, []);
  const lido = abrir(paraNDJSON(deck));
  assert.ok(lido.ok, lido.erro);
  assert.equal(lido.deck.slides[0].blocks[0].data.estiloLegenda, 'nenhuma');
});

test('valores padrão não vão para o arquivo e voltam na leitura', () => {
  const deck = {
    titulo: 'Padrões',
    slides: [
      slide([
        ['titulo', 'title'],
        ['figura', 'photo'],
        ['lista', 'itens'],
        ['caixa', 'box'],
      ]),
    ],
  };
  deck.slides[0].blocks.find((bloco) => bloco.id === 'title').data.subtitulo = '';
  deck.slides[0].footer = '';
  const texto = paraNDJSON(deck);
  const [, slideDoArquivo, ...blocos] = texto
    .trimEnd()
    .split('\n')
    .map((linha) => JSON.parse(linha));
  assert.deepEqual(Object.keys(slideDoArquivo.d), ['categoria'], 'rodapé vazio e cantos arredondados ficam de fora');
  const porId = Object.fromEntries(blocos.map((bloco) => [bloco.i, bloco.d]));
  assert.equal('subtitulo' in porId.title, false);
  assert.equal('tipo' in porId.photo, false, 'figura é imagem por padrão');
  assert.equal('estilo' in porId.box, false, 'caixa normal é o padrão');
  const lido = abrir(texto);
  assert.equal(lido.ok, true, lido.erro);
  assert.deepEqual(lido.deck, abrir(paraNDJSON(lido.deck)).deck, 'ida e volta estável');
  assert.equal(paraNDJSON(lido.deck), texto, 'regravar não muda o texto (diff limpo)');
  const blocosLidos = Object.fromEntries(lido.deck.slides[0].blocks.map((bloco) => [bloco.id, bloco.data]));
  assert.equal(blocosLidos.title.subtitulo, '');
  assert.equal(blocosLidos.photo.tipo, 'imagem');
  assert.equal(blocosLidos.box.estilo, 'normal');
  assert.equal(lido.deck.slides[0].footer, '');
  assert.equal(lido.deck.slides[0].square, false);
});

test('arquivo que grava os padrões explicitamente continua válido', () => {
  const texto =
    [
      { f: FORMATO, v: VERSAO, t: 'Explícito' },
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'A', rodape: '', cantosRetos: false },
        g: { base: 'coluna', colunas: [1], linhas: [1, 1], areas: [['eq'], ['box']] },
      },
      { i: 'eq', T: 'equacao', d: { latex: '', legenda: '' } },
      { i: 'box', T: 'caixa', d: { titulo: '', texto: '', estilo: 'normal' } },
    ]
      .map((linha) => JSON.stringify(linha))
      .join('\n') + '\n';
  const lido = abrir(texto);
  assert.equal(lido.ok, true, lido.erro);
  const eq = JSON.parse(paraNDJSON(lido.deck).trimEnd().split('\n')[2]);
  assert.deepEqual(eq.d, { latex: '' }, 'latex vazio fica (distingue a equação nova da legada); legenda vazia sai');
});

test('configurações globais do deck (cfg) sobrevivem ida e volta e são omitidas quando padrão', () => {
  const slideBase = {
    id: 1,
    layout: 'stack',
    square: false,
    category: 'A',
    number: '01',
    footer: '',
    blocks: [{ id: 'title', type: 'titulo', data: { titulo: 'Deck A', subtitulo: '' } }],
    grid: { colunas: [1], linhas: [1], areas: [['title']] },
  };
  const deckPadrao = {
    titulo: 'Padrao',
    slides: [slideBase],
    config: {
      tema: 'light',
      acento: 'petroleo',
      escalaConteudo: 1,
      alturaAcompanha: true,
      conteudoPodePassar: false,
      transicao: 'fade',
      velocidadeTransicao: 1,
      proporcao: 'tela',
      rolarAntesDeAvancar: false,
      mostrarContador: true,
      mostrarRotulos: false,
      entropia: true,
      autoEmbed: true,
      pdfNormalizarZoom: true,
    },
  };
  const cabPadrao = JSON.parse(paraNDJSON(deckPadrao).split('\n')[0]);
  assert.equal(cabPadrao.cfg, undefined, 'tudo no padrão não grava cfg');

  const deckCustom = {
    titulo: 'Custom',
    slides: [slideBase],
    config: {
      tema: 'dark',
      acento: 'purple',
      escalaConteudo: 1.25,
      alturaAcompanha: false,
      conteudoPodePassar: true,
      transicao: 'slide',
      velocidadeTransicao: 1.5,
      proporcao: 'slide',
      rolarAntesDeAvancar: true,
      mostrarContador: false,
      mostrarRotulos: true,
      entropia: false,
      entorno: { intensidade: 40, tamanhoImagem: 18, opacidadeImagem: 60, posicaoImagem: 'bottom-left' },
      cronometro: { ativo: true, avancarAuto: true, segundos: 600, modo: 'end-time', horarioFim: '18:30' },
      execucaoCodigo: { remota: true, unkernel: true, distroUrl: '/distros/alpine.erofs' },
      autoEmbed: false,
      pdfNormalizarZoom: false,
    },
  };
  const ndjson = paraNDJSON(deckCustom);
  const reaberto = abrir(ndjson);
  assert.equal(reaberto.ok, true, reaberto.ok ? '' : reaberto.erro);
  assert.deepEqual(reaberto.deck.config, deckCustom.config);
});

test('cfg inválido no cabeçalho é recusado pela leitura estrita', () => {
  const texto =
    [
      { f: FORMATO, v: VERSAO, t: 'Inválido', cfg: { tema: 'neon' } },
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'A' },
        g: { base: 'stack', colunas: [1], linhas: [1], areas: [['title']] },
      },
      { i: 'title', T: 'titulo', d: { titulo: 'Oi' } },
    ]
      .map((l) => JSON.stringify(l))
      .join('\n') + '\n';
  const res = abrir(texto);
  assert.equal(res.ok, false);
});
