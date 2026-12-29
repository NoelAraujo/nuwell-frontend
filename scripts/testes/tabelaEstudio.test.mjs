// MEMÓRIA: não remover este import. Use npm test -- scripts/tabelaEstudio.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calcularLinhaResumo,
  dadosParaCsv,
  dadosParaTsv,
  detectarColunasCategoricas,
  detectarColunasNumericas,
  filtrarEOrdenarCorpo,
  matchesNumericFilter,
  matchesTextFilter,
  numerico,
  ordenarCorpo,
  parseTextoTabular,
  transporTabela,
} from '../../src/lib/blocos/tabela/dados.ts';
import { calcularIntervalosCalor, estiloCelulaMapaCalor, legendaMapaCalor } from '../../src/lib/blocos/tabela/heatmap.ts';
import {
  criarBlocoFiguraDoGrafico,
  gerarGraficoTabelaSvg,
  resolverSeriesGrafico,
} from '../../src/lib/blocos/tabela/grafico.ts';
import {
  alinhamentoDaColuna,
  completarDadosTabela,
  sanitizarCorCss,
  tirarPadroesTabela,
  validarDadosTabela,
} from '../../src/lib/blocos/tabela/modelo.ts';
import {
  adicionarColunaTabela,
  aplicarOrdenacaoTabela,
  duplicarLinhaTabela,
  moverColunaTabela,
  removerColunaTabela,
  transporDadosTabela,
} from '../../src/lib/blocos/tabela/operacoes.ts';

const cabecalhos = ['Região', 'Q1', 'Q2'];
const corpo = [
  ['Norte', '124', '180'],
  ['Sul', '143', '210'],
  ['Leste', '82', '95'],
];

test('numerico aceita vírgula decimal, múltiplos separadores de milhar, formato EN, percentual e espaços', () => {
  assert.equal(numerico('1.234,5'), 1234.5);
  assert.equal(numerico('1.234.567'), 1234567);
  assert.equal(numerico('1,234,567'), 1234567);
  assert.equal(numerico('1,234.5'), 1234.5);
  assert.equal(numerico('45,2%'), 45.2);
  assert.equal(numerico(' 42 '), 42);
  assert.ok(Number.isNaN(numerico('')));
});

test('numerico reconhece valores embrulhados em formatação LaTeX e Markdown (heatmap/gráficos)', () => {
  assert.equal(numerico('\\textbf{120}'), 120);
  assert.equal(numerico('$\\mathbf{-45,2\\%}$'), -45.2);
  assert.equal(numerico('\\textcolor{red}{\\textbf{1.234,56}}'), 1234.56);
  assert.equal(numerico('**120**'), 120);
  assert.equal(numerico('*98.5%*'), 98.5);
  assert.equal(numerico('−12,5'), -12.5);
  assert.ok(Number.isNaN(numerico('\\textbf{Total}')));
  assert.ok(Number.isNaN(numerico('$x + 1$')));

  const linhasFmt = [
    ['A', '\\textbf{120}'],
    ['B', '**80**'],
  ];
  assert.deepEqual(detectarColunasNumericas(['Item', 'Valor'], linhasFmt), [1]);
  const iv = calcularIntervalosCalor(linhasFmt, [1], numerico);
  assert.deepEqual(iv.global, { min: 80, max: 120 });
  const cel = estiloCelulaMapaCalor('\\textbf{120}', iv.global, { ativo: true }, numerico);
  assert.ok(cel && cel.forca === 100);
});

test('ordenarCorpo reorganiza sem descartar a primeira linha', () => {
  const asc = ordenarCorpo(corpo, 1, 1);
  assert.deepEqual(
    asc.map((l) => l[0]),
    ['Leste', 'Norte', 'Sul'],
  );
  const desc = ordenarCorpo(corpo, 1, -1);
  assert.deepEqual(
    desc.map((l) => l[0]),
    ['Sul', 'Norte', 'Leste'],
  );
});

test('filtros numéricos, textuais e filtrarEOrdenarCorpo preservam índice original', () => {
  assert.equal(matchesNumericFilter('130', '>120'), true);
  assert.equal(matchesNumericFilter('82', '80-100'), true);
  assert.equal(matchesNumericFilter('50', '80-100'), false);
  assert.equal(matchesTextFilter('São Paulo', 'sao'), true);

  const res = filtrarEOrdenarCorpo({
    linhas: corpo,
    filtrosColuna: { 1: '>=120' },
    colunasNumericas: [1, 2],
    ordenacao: { coluna: 1, direcao: -1 },
  });
  assert.deepEqual(
    res.map((r) => r.indice),
    [1, 0],
  );
  assert.deepEqual(
    res.map((r) => r.linha[0]),
    ['Sul', 'Norte'],
  );
});

test('detecção de colunas, resumo, transposição e colagem TSV/CSV', () => {
  assert.deepEqual(detectarColunasNumericas(cabecalhos, corpo), [1, 2]);
  const cats = detectarColunasCategoricas(
    ['Tipo', 'Valor'],
    [
      ['A', '10'],
      ['B', '20'],
      ['A', '30'],
    ],
    [1],
  );
  assert.deepEqual(cats[0], ['A', 'B']);

  const soma = calcularLinhaResumo(cabecalhos, corpo, 'soma');
  assert.equal(soma[0], 'Soma');
  assert.equal(soma[1], '349');

  const transp = transporTabela(
    ['A', 'B'],
    [
      ['1', '2'],
      ['3', '4'],
    ],
  );
  assert.deepEqual(transp.cabecalhos, ['A', '1', '3']);
  assert.deepEqual(transp.linhas, [['B', '2', '4']]);

  assert.deepEqual(parseTextoTabular('X\tY\n10\t20'), [
    ['X', 'Y'],
    ['10', '20'],
  ]);
});

test('motor de heatmap multipaleta/multiescala em passe único e contraste WCAG', () => {
  const intervalos = calcularIntervalosCalor(corpo, [1, 2], numerico);
  assert.deepEqual(intervalos.global, { min: 82, max: 210 });
  assert.deepEqual(intervalos.porColuna.get(1), { min: 82, max: 143 });
  assert.deepEqual(intervalos.porLinha.get(0), { min: 124, max: 180 });

  const celulaViridis = estiloCelulaMapaCalor(
    '210',
    intervalos.global,
    { ativo: true, paleta: 'viridis', escala: 'global', intensidade: 90 },
    numerico,
  );
  assert.ok(celulaViridis);
  assert.match(celulaViridis.background, /^rgb\(/);
  assert.match(celulaViridis.color, /^#(ffffff|0f172a)$/);

  const leg = legendaMapaCalor(intervalos.global, { ativo: true, paleta: 'viridis_reversed' });
  assert.ok(leg && leg.gradienteCss.includes('linear-gradient'));
});

test('gerarGraficoTabelaSvg multi-série nos 5 tipos + proteção XSS em cores + bloco figura', () => {
  for (const tipo of ['barras', 'barras-horizontais', 'linhas', 'dispersao', 'pizza']) {
    const res = gerarGraficoTabelaSvg({
      cabecalhos,
      linhas: corpo,
      grafico: { tipo, colunaX: 0, series: [1, 2, 1], paleta: 'set1', mostrarValores: true },
      colunasNumericas: [1, 2],
      destaques: [1],
      parseNumero: numerico,
    });
    assert.equal(res.vazio, false, `tipo ${tipo} não deve estar vazio`);
    assert.equal(res.series.length, 2, 'series duplicadas devem ser deduplicadas');
    assert.match(res.svg, /<svg/);
  }

  // Tentativa de XSS via cor maliciosa não pode vazar para o SVG
  const xss = gerarGraficoTabelaSvg({
    cabecalhos,
    linhas: corpo,
    grafico: { tipo: 'barras', colunaX: 0, series: [1], cor: '" /><image href=x onerror=alert(1) /><rect x="' },
    colunasNumericas: [1, 2],
    parseNumero: numerico,
  });
  assert.equal(xss.svg.includes('onerror='), false);
  assert.equal(sanitizarCorCss('red; background:url(x)'), undefined);
  assert.equal(sanitizarCorCss('#2563eb'), '#2563eb');
  assert.deepEqual(resolverSeriesGrafico([], { tipo: 'barras' }, []), []);

  const blocoFig = criarBlocoFiguraDoGrafico({
    id: 'tabela-1-grafico',
    svg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    titulo: 'Vendas Q1-Q2',
    fonte: 'Interno',
  });
  assert.equal(blocoFig.type, 'figura');
  assert.ok(blocoFig.data.imagem.startsWith('data:image/svg+xml;base64,'));
  assert.equal(blocoFig.data.legenda, 'Vendas Q1-Q2');
  assert.equal(blocoFig.data.fonte, 'Interno');
});

test('operacoes: mutações estruturais mantêm metadados indexados sincronizados', () => {
  const base = {
    cabecalhos: ['Região', 'Q1', 'Q2'],
    linhas: [
      ['Norte', '124', '180'],
      ['Sul', '143', '210'],
      ['Leste', '82', '95'],
    ],
    destaques: [1],
    estilo: { alinhamentoColunas: { 2: 'right' } },
    mapaCalor: { ativo: true, colunas: [1, 2] },
    grafico: { ativo: true, tipo: 'barras', colunaX: 0, series: [1, 2], serie: 1 },
  };

  // Inserir coluna na posição 1 desloca índices >= 1
  const insCol = adicionarColunaTabela(base, 1);
  assert.deepEqual(insCol.patch.mapaCalor.colunas, [2, 3]);
  assert.deepEqual(insCol.patch.grafico.series, [2, 3]);
  assert.equal(insCol.patch.estilo.alinhamentoColunas[3], 'right');

  // Remover coluna 1 remove 1 e desloca 2 -> 1
  const remCol = removerColunaTabela(base, 1);
  assert.deepEqual(remCol.patch.mapaCalor.colunas, [1]);
  assert.deepEqual(remCol.patch.grafico.series, [1]);
  assert.equal(remCol.patch.estilo.alinhamentoColunas[1], 'right');

  // Mover coluna 1 -> 2 troca os metadados
  const movCol = moverColunaTabela(base, 1, 1);
  assert.equal(movCol.patch.estilo.alinhamentoColunas[1], 'right');

  // Duplicar linha 0 desloca destaque 1 -> 2
  const dup = duplicarLinhaTabela(base, 0);
  assert.deepEqual(dup.patch.destaques, [2]);

  // Aplicar ordenação crescente por Q1 move Sul (índice 1) para índice 2
  const ord = aplicarOrdenacaoTabela(base, 1, 1);
  assert.deepEqual(ord.destaques, [2]);

  // Transpor reseta metadados dependentes de índices antigos
  const transp = transporDadosTabela(base);
  assert.deepEqual(transp.destaques, []);
  assert.equal(transp.mapaCalor.colunas, undefined);
});

test('modelo: roundtrip NDJSON, alinhamento padrão, poda de índices e validação', () => {
  const legado = completarDadosTabela({
    cabecalhos: ['Item', 'Qtd'],
    linhas: [
      ['A', '10'],
      ['B', '20'],
    ],
    grafico: { tipo: 'barras', serie: 1, series: [1, 99], cor: 'javascript:alert(1)' },
    mapaCalor: { ativo: true, colunas: [1, 42] },
  });
  assert.deepEqual(legado.grafico.series, [1]);
  assert.equal(legado.grafico.cor, undefined);
  assert.deepEqual(legado.mapaCalor.colunas, [1]);
  assert.equal(validarDadosTabela(legado), null);

  assert.equal(alinhamentoDaColuna(undefined, 0), 'left');
  assert.equal(alinhamentoDaColuna(undefined, 1), 'center');

  const enxuto = tirarPadroesTabela({
    cabecalhos: ['Item', 'Qtd'],
    linhas: [['A', '10']],
    estilo: { zebra: true, bordas: true },
    mapaCalor: { ativo: false, legenda: false },
    destaques: [],
  });
  assert.equal(enxuto.estilo, undefined);
  assert.equal(enxuto.mapaCalor, undefined);
  assert.equal(enxuto.destaques, undefined);
});

test('exportação TSV e CSV preserva aspas', () => {
  const linhas = [
    ['nome', 'nota'],
    ['Ana "a"', '10'],
  ];
  assert.match(dadosParaTsv(linhas), /Ana ""a""/);
  assert.match(dadosParaCsv(linhas), /Ana ""a""/);
});

test('TabelaEstudio: toda classe condicional da tabela tem regra em tabela.css', async () => {
  const { readFile } = await import('node:fs/promises');
  const svelte = await readFile(
    new URL('../../src/lib/block-studio/tabela/TabelaEstudio.svelte', import.meta.url),
    'utf8',
  );
  const css = await readFile(new URL('../../src/lib/block-studio/tabela/tabela.css', import.meta.url), 'utf8');
  const semEstiloDeProposito = new Set(['tbl-heatmap-page']);
  const classes = [...new Set([...svelte.matchAll(/class:([a-z-]+)=/g)].map((m) => m[1]))];
  const semRegra = classes.filter((c) => !semEstiloDeProposito.has(c) && !new RegExp(`\\.${c}(?![\\w-])`).test(css));
  assert.deepEqual(semRegra, []);
});
