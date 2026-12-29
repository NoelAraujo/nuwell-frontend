// MEMÓRIA: não remover este import. Use npm test -- scripts/lista-modelo.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  linhasDaLista,
  arvore,
  gravarLinhas,
  inserirDepois,
  remover,
  avancar,
  recuar,
  mover,
  podeAvancar,
  podeRecuar,
  podeMover,
  marcadores,
  numeracaoDosSubitens,
  definirNumeracaoDosSubitens,
  definirRotulo,
  linhasColadas,
  colarLinhas,
} from '../../src/lib/block-studio/lista/modelo.ts';
import {
  formatarNumero,
  validarOpcoesLista,
  classesDaLista,
  estiloDaLista,
  inicioDaLista,
  motivoSemHorizontal,
  listaHorizontal,
  tamanhoVisivel,
  LIMITES_LISTA_HORIZONTAL,
} from '../../src/lib/blocos/lista/opcoes.ts';

const estrutura = [
  { texto: 'A', filhos: [{ texto: 'A1' }, { texto: 'A2', filhos: [{ texto: 'A2a' }] }], ordenadaFilhos: true },
  { texto: 'B' },
  { texto: 'C', rotulo: 'Nota' },
];

const textos = (linhas) => linhas.map((l) => `${'  '.repeat(l.nivel)}${l.texto}`);

test('achatar e montar devolvem a mesma árvore', () => {
  const linhas = linhasDaLista({ itens: ['A', 'B', 'C'], estrutura });
  assert.deepEqual(textos(linhas), ['A', '  A1', '  A2', '    A2a', 'B', 'C']);
  assert.deepEqual(arvore(linhas), estrutura);
});

test('lista sem estrutura usa os itens', () => {
  assert.deepEqual(linhasDaLista({ itens: ['x', 'y'] }), [
    { texto: 'x', nivel: 0 },
    { texto: 'y', nivel: 0 },
  ]);
});

test('gravar mantém itens igual ao primeiro nível da estrutura', () => {
  const linhas = linhasDaLista({ itens: ['A', 'B', 'C'], estrutura });
  linhas[0] = { ...linhas[0], texto: 'A editado' };
  const { patch } = gravarLinhas(linhas, true);
  assert.deepEqual(patch.itens, ['A editado', 'B', 'C']);
  assert.deepEqual(
    patch.estrutura.map((i) => i.texto),
    patch.itens,
  );
});

test('lista plana sem estrutura de origem não ganha estrutura', () => {
  const { patch, unset } = gravarLinhas([{ texto: 'x', nivel: 0 }], false);
  assert.deepEqual(patch, { itens: ['x'] });
  assert.deepEqual(unset, ['estrutura']);
});

test('lista plana que ganha subitem passa a gravar estrutura', () => {
  const linhas = avancar(
    [
      { texto: 'x', nivel: 0 },
      { texto: 'y', nivel: 0 },
    ],
    1,
  );
  const { patch } = gravarLinhas(linhas, false);
  assert.deepEqual(patch, { itens: ['x'], estrutura: [{ texto: 'x', filhos: [{ texto: 'y' }] }] });
});

test('Tab leva o ramo junto e respeita o item anterior', () => {
  const linhas = linhasDaLista({ itens: ['A', 'B', 'C'], estrutura });
  assert.equal(podeAvancar(linhas, 0), false, 'o primeiro item não tem a quem pertencer');
  assert.equal(podeAvancar(linhas, 1), false, 'A1 já é o primeiro filho de A');
  assert.deepEqual(textos(avancar(linhas, 4)), ['A', '  A1', '  A2', '    A2a', '  B', 'C']);
});

test('Shift+Tab sobe o ramo e os irmãos seguintes viram filhos', () => {
  const linhas = linhasDaLista({ itens: ['A', 'B', 'C'], estrutura });
  assert.equal(podeRecuar(linhas, 0), false);
  assert.deepEqual(textos(recuar(linhas, 1)), ['A', 'A1', '  A2', '    A2a', 'B', 'C']);
});

test('remover não apaga os filhos', () => {
  const linhas = linhasDaLista({ itens: ['A', 'B', 'C'], estrutura });
  const { linhas: novas, foco } = remover(linhas, 0);
  assert.deepEqual(textos(novas), ['A1', 'A2', '  A2a', 'B', 'C']);
  assert.equal(foco, 0);
  assert.deepEqual(remover([{ texto: 'só', nivel: 0 }], 0), { linhas: [], foco: -1 });
});

test('Enter cria irmão, ou primeiro filho quando a linha já tem filhos', () => {
  const linhas = linhasDaLista({ itens: ['A', 'B', 'C'], estrutura });
  assert.deepEqual(textos(inserirDepois(linhas, 4).linhas), ['A', '  A1', '  A2', '    A2a', 'B', '', 'C']);
  const filho = inserirDepois(linhas, 0);
  assert.equal(filho.foco, 1);
  assert.equal(filho.linhas[1].nivel, 1);
  assert.equal(inserirDepois([], -1).linhas.length, 1);
});

test('mover troca ramos inteiros entre irmãos', () => {
  const linhas = linhasDaLista({ itens: ['A', 'B', 'C'], estrutura });
  const desce = mover(linhas, 0, 1);
  assert.deepEqual(textos(desce.linhas), ['B', 'A', '  A1', '  A2', '    A2a', 'C']);
  assert.equal(desce.foco, 1);
  const sobe = mover(linhas, 4, -1);
  assert.deepEqual(textos(sobe.linhas), ['B', 'A', '  A1', '  A2', '    A2a', 'C']);
  assert.equal(sobe.foco, 0);
  assert.equal(podeMover(linhas, 1, -1), false, 'o primeiro filho não sai do pai');
  assert.equal(podeMover(linhas, 5, 1), false);
  const filho = mover(linhas, 2, -1);
  assert.deepEqual(textos(filho.linhas), ['A', '  A2', '    A2a', '  A1', 'B', 'C']);
});

test('marcadores numeram por grupo; item com termo não tem marcador', () => {
  const linhas = linhasDaLista({ itens: ['A', 'B', 'C'], estrutura });
  assert.deepEqual(marcadores(linhas, true), ['1.', '1.', '2.', '▪', '2.', '']);
  assert.deepEqual(marcadores(linhas, false), ['•', '1.', '2.', '▪', '•', '']);
});

test('marcadores seguem estilo, início e símbolo escolhidos', () => {
  const linhas = [
    { texto: 'a', nivel: 0 },
    { texto: 'b', nivel: 1 },
    { texto: 'c', nivel: 0 },
  ];
  assert.deepEqual(marcadores(linhas, { ordenada: true, estiloNumero: 'a)', inicio: 3 }), ['c)', '◦', 'd)']);
  assert.deepEqual(marcadores(linhas, { ordenada: true, estiloNumero: 'i.', inicio: 4 }), ['iv.', '◦', 'v.']);
  assert.deepEqual(marcadores(linhas, { marcador: 'check' }), ['✓', '✓', '✓']);
  assert.deepEqual(marcadores(linhas, { marcador: 'nenhum' }), ['', '', '']);
  const comTermo = [
    { texto: 'a', nivel: 0 },
    { texto: 'b', nivel: 0, rotulo: 'Def.' },
    { texto: 'c', nivel: 0 },
  ];
  assert.deepEqual(marcadores(comTermo, true), ['1.', '', '2.'], 'item com termo não conta');
});

test('formatarNumero acompanha os estilos do slide', () => {
  assert.deepEqual(
    ['1.', '1)', 'a)', 'A.', 'i.'].map((estilo) => formatarNumero(28, estilo)),
    ['28.', '28)', 'ab)', 'AB.', 'xxviii.'],
  );
});

test('termo antes do item liga e desliga', () => {
  const linhas = [{ texto: 'taxa de variação', nivel: 0 }];
  const com = definirRotulo(linhas, 0, 'Derivada');
  assert.deepEqual(gravarLinhas(com, false).patch, {
    itens: ['taxa de variação'],
    estrutura: [{ texto: 'taxa de variação', rotulo: 'Derivada' }],
  });
  assert.deepEqual(definirRotulo(com, 0, undefined), linhas);
});

test('texto colado: recuo vira nível e marcadores somem', () => {
  assert.deepEqual(linhasColadas('- Primeiro\n  - sub\n\t- outro sub\n2) Segundo\n\n'), [
    { texto: 'Primeiro', recuo: 0 },
    { texto: 'sub', recuo: 1 },
    { texto: 'outro sub', recuo: 2 },
    { texto: 'Segundo', recuo: 0 },
  ]);
});

test('colar várias linhas no meio de um item', () => {
  const linhas = [
    { texto: 'Antes|Depois', nivel: 0 },
    { texto: 'Fim', nivel: 0 },
  ];
  const r = colarLinhas(linhas, 0, 'um\ndois\n  tres', 5, 6);
  assert.deepEqual(textos(r.linhas), ['Antesum', 'dois', '  tresDepois', 'Fim']);
  assert.equal(r.foco, 2);
  assert.equal(r.cursor, 4);
  assert.equal(colarLinhas(linhas, 0, 'uma linha só', 0, 0), null);
  const meio = colarLinhas([{ texto: 'Esquerda', nivel: 0 }], 0, ' (lado A)\n- Limite', 8, 8);
  assert.deepEqual(textos(meio.linhas), ['Esquerda (lado A)', 'Limite'], 'no meio do texto o espaço colado fica');
  const comeco = colarLinhas([{ texto: '', nivel: 0 }], 0, '- Um\n- Dois', 0, 0);
  assert.deepEqual(textos(comeco.linhas), ['Um', 'Dois'], 'no começo o marcador colado some');
  const pai = colarLinhas(
    [
      { texto: 'Pai', nivel: 0 },
      { texto: 'filho', nivel: 1 },
      { texto: 'Outro', nivel: 0 },
    ],
    0,
    '!\nNovo',
    3,
    3,
  );
  assert.deepEqual(
    textos(pai.linhas),
    ['Pai!', '  filho', 'Novo', 'Outro'],
    'os filhos continuam do item onde estavam',
  );
  assert.equal(pai.foco, 2);
});

test('opções da lista: classes, variáveis, início e validação', () => {
  assert.deepEqual(
    classesDaLista({
      ordenada: true,
      estiloNumero: 'a)',
      tamanhoTitulo: 'menor',
      colunas: 2,
      corMarcador: '#123456',
      espacoTitulo: 0.5,
    }),
    ['lista-titulo-menor', 'lista-numero-alfa', 'lista-tem-cor-marcador', 'lista-tem-espaco-titulo', 'lista-colunas-2'],
  );
  assert.deepEqual(
    classesDaLista({ estiloNumero: 'a)', marcador: 'seta' }),
    ['lista-marcador-seta'],
    'estilo de número só vale para lista numerada',
  );
  assert.equal(
    estiloDaLista({ corMarcador: '#123456', espacoTitulo: 0.5 }),
    '--lista-cor-marcador: #123456; --lista-espaco-titulo: 0.5em',
  );
  assert.equal(inicioDaLista({ ordenada: true, inicio: 4 }), 4);
  assert.equal(inicioDaLista({ ordenada: false, inicio: 4 }), undefined);
  assert.equal(inicioDaLista({ ordenada: true, inicio: 1 }), undefined);
  assert.deepEqual(
    validarOpcoesLista({
      tamanhoTitulo: 'menor',
      estiloNumero: 'i.',
      inicio: 0,
      marcador: 'nenhum',
      corMarcador: '#fff',
      espacoTitulo: 2,
      colunas: 2,
    }),
    [],
  );
  assert.equal(
    validarOpcoesLista({ tamanhoTitulo: 'gigante', inicio: 1.5, corMarcador: 'red; x', colunas: 3, espacoTitulo: -1 })
      .length,
    5,
  );
});

test('numeração dos subitens vale para todos os pais', () => {
  const linhas = linhasDaLista({ itens: ['A', 'B', 'C'], estrutura });
  assert.equal(numeracaoDosSubitens(linhas), 'misto');
  assert.equal(numeracaoDosSubitens(definirNumeracaoDosSubitens(linhas, true)), 'numeros');
  assert.equal(numeracaoDosSubitens(definirNumeracaoDosSubitens(linhas, false)), 'pontos');
  assert.equal(numeracaoDosSubitens([{ texto: 'x', nivel: 0 }]), null);
});

test('edição direta no slide mantém itens igual à estrutura', async () => {
  const { editarCampo } = await import('../../src/lib/components/editarCampo.ts');
  const data = editarCampo(
    { titulo: '', itens: ['A', 'B'], estrutura: [{ texto: 'A', filhos: [{ texto: 'a' }] }, { texto: 'B' }] },
    'estrutura.1.texto',
    'B novo',
  );
  assert.deepEqual(data.itens, ['A', 'B novo']);
  const filho = editarCampo(data, 'estrutura.0.filhos.0.texto', 'a novo');
  assert.deepEqual(filho.itens, ['A', 'B novo']);
  assert.equal(filho.estrutura[0].filhos[0].texto, 'a novo');
});

test('horizontal: só com dois itens curtos e sem subitens', () => {
  const curta = { itens: ['Seno', 'Cosseno', 'Tangente'], disposicao: 'horizontal' };
  assert.equal(motivoSemHorizontal(curta), null);
  assert.equal(listaHorizontal(curta), true);
  assert.deepEqual(motivoSemHorizontal({ itens: ['Só um'] }), {
    codigo: 'poucos',
    minimo: LIMITES_LISTA_HORIZONTAL.itensMinimos,
  });
  assert.deepEqual(
    motivoSemHorizontal({ itens: ['A', 'B'], estrutura: [{ texto: 'A', filhos: [{ texto: 'a' }] }, { texto: 'B' }] }),
    { codigo: 'subitens' },
  );
  assert.deepEqual(motivoSemHorizontal({ itens: ['Curto', 'Um item bem mais comprido'] }), {
    codigo: 'longo',
    item: 2,
    tamanho: 25,
    limite: 15,
  });
  assert.equal(
    motivoSemHorizontal({
      itens: ['A', 'B'],
      estrutura: [{ texto: 'A', rotulo: 'Termo grande demais' }, { texto: 'B' }],
    })?.codigo,
    'longo',
    'o termo conta',
  );
  assert.equal(
    motivoSemHorizontal({ itens: ['Curto', 'Um item bem mais comprido'] }, { caracteresPorItem: 30, itensMinimos: 2 }),
    null,
    'o limite é parâmetro',
  );
  assert.equal(
    listaHorizontal({ ...curta, itens: ['Seno', 'Uma frase longa demais aqui'] }),
    false,
    'deixou de caber: volta à vertical',
  );
});

test('tamanho visível ignora a marcação LaTeX', () => {
  assert.equal(tamanhoVisivel('$x \\to 1^{-}$'), 6);
  assert.equal(tamanhoVisivel('  dois   espaços '), 12);
  assert.equal(tamanhoVisivel('\\textbf{Seno} e \\emph{cos}'), 10, 'formatação conta só o conteúdo');
});

test('horizontal: classes trocam símbolo e colunas pelo separador', () => {
  const dados = { itens: ['A', 'B'], disposicao: 'horizontal', marcador: 'seta', colunas: 2, separador: 'ponto' };
  assert.deepEqual(classesDaLista(dados), ['lista-horizontal', 'lista-separador-ponto']);
  assert.deepEqual(classesDaLista({ itens: ['A', 'B'], disposicao: 'horizontal' }), [
    'lista-horizontal',
    'lista-separador-barra',
  ]);
  assert.deepEqual(
    classesDaLista({ ...dados, itens: ['A'] }),
    ['lista-marcador-seta', 'lista-colunas-2'],
    'sem caber, valem as opções da vertical',
  );
  const linhas = [
    { texto: 'A', nivel: 0 },
    { texto: 'B', nivel: 0 },
  ];
  assert.deepEqual(marcadores(linhas, { itens: ['A', 'B'], disposicao: 'horizontal' }), ['', '']);
  assert.deepEqual(marcadores(linhas, { itens: ['A', 'B'], disposicao: 'horizontal', ordenada: true }), ['1.', '2.']);
  assert.deepEqual(validarOpcoesLista({ disposicao: 'horizontal', separador: 'espaco' }), []);
  assert.equal(validarOpcoesLista({ disposicao: 'diagonal', separador: 'virgula' }).length, 2);
});

test('soluções: o modelo do estúdio leva a resposta e exige a estrutura', async () => {
  const { definirSolucao } = await import('../../src/lib/block-studio/lista/modelo.ts');
  const linhas = linhasDaLista({ itens: ['Calcule', 'Resolva'] });
  const comSolucao = definirSolucao(linhas, 0, '$4$');
  assert.deepEqual(arvore(comSolucao), [{ texto: 'Calcule', solucao: '$4$' }, { texto: 'Resolva' }]);
  assert.deepEqual(gravarLinhas(comSolucao, false).patch.estrutura, [
    { texto: 'Calcule', solucao: '$4$' },
    { texto: 'Resolva' },
  ]);
  assert.deepEqual(linhasDaLista({ itens: ['Calcule'], estrutura: [{ texto: 'Calcule', solucao: '$4$' }] }), [
    { texto: 'Calcule', nivel: 0, solucao: '$4$' },
  ]);
  assert.deepEqual(gravarLinhas(definirSolucao(comSolucao, 0, undefined), false), {
    patch: { itens: ['Calcule', 'Resolva'] },
    unset: ['estrutura'],
  });
});

test('soluções: horizontal, classes e validação', async () => {
  const { temSolucoes, solucoesVisiveis } = await import('../../src/lib/blocos/lista/opcoes.ts');
  const estrutura = [{ texto: 'A', solucao: '1' }, { texto: 'B' }];
  const dados = { itens: ['A', 'B'], estrutura, disposicao: 'horizontal' };
  assert.equal(temSolucoes([{ texto: 'A', filhos: [{ texto: 'a', solucao: 'x' }] }]), true);
  assert.equal(temSolucoes([{ texto: 'A', solucao: '  ' }]), false, 'solução em branco não conta');
  assert.deepEqual(motivoSemHorizontal(dados), { codigo: 'solucoes' });
  assert.ok(classesDaLista(dados).includes('lista-tem-solucoes'));
  // Escondidas: nada ao lado do item, a horizontal volta a valer.
  assert.equal(solucoesVisiveis({ ...dados, solucoes: 'ocultas' }), false);
  assert.equal(motivoSemHorizontal({ ...dados, solucoes: 'ocultas' }), null);
  assert.ok(!classesDaLista({ ...dados, solucoes: 'ocultas' }).includes('lista-tem-solucoes'));
  assert.deepEqual(validarOpcoesLista({ solucoes: 'fim' }), []);
  assert.match(validarOpcoesLista({ solucoes: 'depois' })[0], /solucoes precisa ser "cada", "fim", "ocultas"/);
});

test('soluções: cada uma é um passo — depois do item, no fim, nenhum, ou só elas', async () => {
  const { collectSlideFragments } = await import('../../src/lib/slides/slideFragments.ts');
  const estrutura = [
    { texto: 'A', solucao: '1' },
    { texto: 'B', filhos: [{ texto: 'b', solucao: '2' }] },
    { texto: 'C' },
  ];
  const slide = (data, extra = {}) => ({
    id: 1,
    blocks: [{ id: 'l', type: 'lista', data: { titulo: '', itens: ['A', 'B', 'C'], estrutura, ...data } }],
    grid: { colunas: [1], linhas: [1], areas: [['l']] },
    ...extra,
  });
  const passos = (s, list = 'item') =>
    collectSlideFragments(s, { block: 'block', table: 'table', code: 'block', text: 'block', list }).map((f) => f.part);
  assert.deepEqual(passos(slide({})), ['item:0', 'solution:0', 'item:1', 'item:1.0', 'solution:1.0', 'item:2']);
  assert.deepEqual(passos(slide({ solucoes: 'fim' })), [
    'item:0',
    'item:1',
    'item:1.0',
    'item:2',
    'solution:0',
    'solution:1.0',
  ]);
  assert.deepEqual(passos(slide({ solucoes: 'ocultas' })), ['item:0', 'item:1', 'item:1.0', 'item:2']);
  assert.deepEqual(
    passos(slide({}), 'block'),
    ['$block', 'solution:0', 'solution:1.0'],
    'lista inteira, depois as soluções',
  );
  assert.deepEqual(
    passos(slide({}, { autoFragment: false })),
    ['$block', 'solution:0', 'solution:1.0'],
    'sem revelação automática, só as soluções esperam',
  );
  assert.deepEqual(passos(slide({ solucoes: 'ocultas' }, { autoFragment: false })), []);
});
