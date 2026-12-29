// MEMÓRIA: não remover este import. Use npm test -- scripts/dividir.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Contratos puros do planejador de divisão (sem DOM/estado Svelte).
// Rodar: node --test scripts/dividir.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ordemDeLeitura, validarGrade } from '../../src/lib/deck/grade.ts';
import {
  planejarDivisao,
  prepararAplicacaoDivisao,
  validarPreviaDivisao,
  validarPreviaOtimizacao,
} from '../../src/lib/deck/dividir.ts';

const slideBase = (blocos, { id = 8, layout = 'bento', spacing = 'airy' } = {}) => ({
  id,
  layout,
  square: true,
  spacing,
  category: 'CONTEÚDO / TESTE',
  number: String(id).padStart(2, '0'),
  footer: 'Rodapé preservado',
  blocks: blocos,
  grid: {
    colunas: [1],
    linhas: blocos.map(() => 1),
    areas: blocos.map((bloco) => [bloco.id]),
    rolagem: true,
  },
});

const titulo = () => ({ id: 'title', type: 'titulo', data: { titulo: 'Tema', subtitulo: 'Contexto' } });
const lista = (itens, id = 'list') => ({ id, type: 'lista', data: { titulo: 'Etapas', itens } });
const texto = (conteudo, id = 'body') => ({ id, type: 'texto', data: { texto: conteudo } });

test('divide lista em grupos contíguos e equilibrados, repetindo título como contexto', () => {
  const entrada = slideBase([titulo(), lista(['A', 'B', 'C', 'D', 'E'])]);
  const antes = structuredClone(entrada);
  const resultado = planejarDivisao(entrada, { maxItensPorSlide: 4 });

  assert.equal(resultado.ok, true);
  assert.equal(resultado.contextoDuplicado, true);
  assert.deepEqual(
    resultado.slides.map((item) => item.blocks.find((bloco) => bloco.type === 'lista').data.itens),
    [
      ['A', 'B', 'C'],
      ['D', 'E'],
    ],
  );
  assert.deepEqual(
    resultado.slides.map((item) => item.blocks.map((bloco) => bloco.id)),
    [
      ['title', 'list'],
      ['title', 'list'],
    ],
  );
  assert.deepEqual(
    resultado.slides.map((item) => item.id),
    [8, 9],
  );
  assert.deepEqual(
    resultado.slides.map((item) => item.number),
    ['08', '09'],
  );
  for (const item of resultado.slides) {
    assert.deepEqual(validarGrade(item.grid), []);
    assert.deepEqual(ordemDeLeitura(item.grid), ['title', 'list']);
    assert.equal(item.category, entrada.category);
    assert.equal(item.footer, entrada.footer);
    assert.equal(item.square, entrada.square);
    assert.equal(item.spacing, entrada.spacing);
    assert.equal(item.layout, entrada.layout);
  }
  assert.deepEqual(entrada, antes, 'planner não altera a entrada');
  resultado.slides[0].blocks.find((bloco) => bloco.type === 'titulo').data.titulo = 'alterado';
  assert.equal(entrada.blocks[0].data.titulo, 'Tema', 'saída não compartilha os dados clonados');
});

test('divide texto somente entre parágrafos explícitos e preserva a ordem', () => {
  const entrada = slideBase([titulo(), texto('Primeiro parágrafo.\n\nSegundo parágrafo.\n\nTerceiro parágrafo.')]);
  const resultado = planejarDivisao(entrada, { maxParagrafosPorSlide: 2 });

  assert.equal(resultado.ok, true);
  assert.deepEqual(
    resultado.slides.map((item) => item.blocks.find((bloco) => bloco.type === 'texto').data.texto),
    ['Primeiro parágrafo.\n\nSegundo parágrafo.', 'Terceiro parágrafo.'],
  );
  assert.deepEqual(
    resultado.slides.map((item) => item.blocks.map((bloco) => bloco.id)),
    [
      ['title', 'body'],
      ['title', 'body'],
    ],
  );
  assert.ok(resultado.slides.every((item) => validarGrade(item.grid).length === 0));
});

test('a validação aceita título ausente e exige conservar a sequência dos parágrafos', () => {
  const semTitulo = slideBase([texto('Parágrafo A.\n\nParágrafo B.\n\nParágrafo C.')]);
  const planoSemTitulo = planejarDivisao(semTitulo);
  assert.equal(planoSemTitulo.ok, true);
  if (planoSemTitulo.ok) {
    assert.equal(planoSemTitulo.contextoDuplicado, false);
    assert.equal(validarPreviaDivisao(semTitulo, planoSemTitulo.slides), true);
  }

  const comTitulo = slideBase([titulo(), texto('Parágrafo A.\n\nParágrafo B.\n\nParágrafo C.')]);
  const plano = planejarDivisao(comTitulo);
  assert.equal(plano.ok, true);
  if (plano.ok) {
    const adulterado = structuredClone(plano.slides);
    adulterado[0].blocks.find((bloco) => bloco.type === 'texto').data.texto = 'Parágrafo C.';
    adulterado[1].blocks.find((bloco) => bloco.type === 'texto').data.texto = 'Parágrafo A.\n\nParágrafo B.';
    assert.equal(validarPreviaDivisao(comTitulo, adulterado), false);
  }
});

test('não propõe divisão quando o conteúdo está abaixo do limite', () => {
  const resultado = planejarDivisao(slideBase([titulo(), lista(['A', 'B', 'C'])]), {
    maxItensPorSlide: 4,
  });
  assert.equal(resultado.ok, false);
  if (!resultado.ok) assert.equal(resultado.tipo, 'sem-divisao');
});

test('aceita limite de uma unidade por segmento para listas e parágrafos', () => {
  const listaDividida = planejarDivisao(slideBase([titulo(), lista(['A', 'B'])]), { maxItensPorSlide: 1 });
  assert.equal(listaDividida.ok, true);
  if (listaDividida.ok)
    assert.deepEqual(
      listaDividida.slides.map((item) => item.blocks.find((bloco) => bloco.type === 'lista').data.itens),
      [['A'], ['B']],
    );

  const textoDividido = planejarDivisao(slideBase([titulo(), texto('Parágrafo A.\n\nParágrafo B.')]), {
    maxParagrafosPorSlide: 1,
  });
  assert.equal(textoDividido.ok, true);
  if (textoDividido.ok)
    assert.deepEqual(
      textoDividido.slides.map((item) => item.blocks.find((bloco) => bloco.type === 'texto').data.texto),
      ['Parágrafo A.', 'Parágrafo B.'],
    );
});

test('busca quantidade exata de slides e equilibra a carga sem quebrar unidades', () => {
  const itens = ['a'.repeat(20), 'b'.repeat(20), 'c'.repeat(60), 'd'.repeat(60)];
  const origem = slideBase([titulo(), lista(itens)]);
  const antes = structuredClone(origem);
  const plano = planejarDivisao(origem, { quantidadeSlides: 2 });

  assert.equal(plano.ok, true);
  if (!plano.ok) return;
  const grupos = plano.slides.map((segmento) => segmento.blocks.find((bloco) => bloco.type === 'lista').data.itens);
  assert.equal(grupos.length, 2);
  assert.deepEqual(grupos, [itens.slice(0, 3), itens.slice(3)]);
  assert.deepEqual(grupos.flat(), itens, 'cada unidade aparece uma vez e na ordem original');
  assert.match(plano.reason, /equilibra volume visual/);
  assert.equal(validarPreviaDivisao(origem, plano.slides), true);
  assert.deepEqual(origem, antes, 'o planejamento não modifica a origem');

  const textoOrigem = slideBase([
    titulo(),
    texto('Curto.\n\n'.concat('Um parágrafo mais comprido '.repeat(80), '.\n\nMédio.')),
  ]);
  const textoPlano = planejarDivisao(textoOrigem, { quantidadeSlides: 2 });
  assert.equal(textoPlano.ok, true);
  if (textoPlano.ok) {
    const quantidades = textoPlano.slides.map(
      (slide) => slide.blocks.find((bloco) => bloco.type === 'texto').data.texto.split('\n\n').length,
    );
    assert.ok(
      [
        [1, 2],
        [2, 1],
      ].some((esperada) => esperada.every((valor, indice) => valor === quantidades[indice])),
    );
    assert.equal(validarPreviaDivisao(textoOrigem, textoPlano.slides), true);
  }
});

test('quantidade de segmentos exige unidades suficientes e respeita o teto automático', () => {
  const origem = slideBase([titulo(), lista(['A', 'B'])]);
  for (const quantidadeSlides of [1, 13]) {
    const invalido = planejarDivisao(origem, { quantidadeSlides });
    assert.equal(invalido.ok, false);
    if (!invalido.ok) assert.equal(invalido.tipo, 'revisao-manual');
  }
  const quantidadeExcessiva = planejarDivisao(origem, { quantidadeSlides: 3 });
  assert.equal(quantidadeExcessiva.ok, false);
  if (!quantidadeExcessiva.ok) assert.match(quantidadeExcessiva.reason, /menor ou igual/);
});

test('pede revisão manual quando não há duas frases completas para segmentar', () => {
  const resultado = planejarDivisao(slideBase([titulo(), texto('Uma única frase completa.')]), {});
  assert.equal(resultado.ok, false);
  if (!resultado.ok) assert.match(resultado.reason, /duas frases completas/);
});

test('pede revisão manual para lista indentada e hierarquia detectável', () => {
  const resultado = planejarDivisao(
    slideBase([titulo(), lista(['Grupo A', '  Subitem A1', 'Grupo B', '  Subitem B1', 'Grupo C'])]),
  );
  assert.equal(resultado.ok, false);
  if (!resultado.ok) assert.match(resultado.reason, /níveis ou subitens/);
});

test('pede revisão manual quando há sequências ambíguas de linhas vazias', () => {
  for (const conteudo of [
    'Parágrafo A.\n\n\nParágrafo B.',
    'Parágrafo A.\n   \nParágrafo B.',
    'Parágrafo A.\r\n\nParágrafo B.',
  ]) {
    const resultado = planejarDivisao(slideBase([titulo(), texto(conteudo)]));
    assert.equal(resultado.ok, false);
    if (!resultado.ok) assert.match(resultado.reason, /linhas vazias/);
  }
});

test('opções podem ser omitidas e entrada incompleta retorna revisão manual', () => {
  const resultadoPadrao = planejarDivisao(slideBase([titulo(), lista(['A', 'B', 'C', 'D', 'E'])]));
  assert.equal(resultadoPadrao.ok, true);

  const resultadoIncompleto = planejarDivisao({ id: 1, blocks: [] });
  assert.equal(resultadoIncompleto.ok, false);
  if (!resultadoIncompleto.ok) {
    assert.equal(resultadoIncompleto.tipo, 'revisao-manual');
    assert.match(resultadoIncompleto.reason, /incompletos/);
  }
});

test('valida e prepara a aplicação preservando sequência, IDs e ordem sem mutar o deck', () => {
  const origem = slideBase([titulo(), lista(['A', 'B', 'C', 'D', 'E'])]);
  const depois = { ...slideBase([titulo()], { id: 9, layout: 'center', spacing: undefined }), number: '09' };
  const anterior = { ...slideBase([titulo()], { id: 7, layout: 'center', spacing: undefined }), number: '07' };
  const deck = [anterior, origem, depois];
  const antes = structuredClone(deck);
  const plano = planejarDivisao(origem);
  assert.equal(plano.ok, true);
  if (!plano.ok) return;

  assert.equal(validarPreviaDivisao(origem, plano.slides), true);
  const feito = prepararAplicacaoDivisao(deck, origem.id, origem, plano.slides);
  assert.equal(feito.ok, true);
  if (!feito.ok) return;
  assert.equal(feito.indice, 1);
  assert.deepEqual(
    feito.slides.map((slide) => slide.id),
    [7, 8, 10, 9],
  );
  assert.deepEqual(
    feito.slides.map((slide) => slide.number),
    ['01', '02', '03', '04'],
  );
  assert.equal(new Set(feito.slides.map((slide) => slide.id)).size, feito.slides.length);
  assert.deepEqual(
    feito.slides[1].blocks
      .find((bloco) => bloco.type === 'lista')
      .data.itens.concat(feito.slides[2].blocks.find((bloco) => bloco.type === 'lista').data.itens),
    ['A', 'B', 'C', 'D', 'E'],
  );
  assert.deepEqual(deck, antes, 'preparar aplicação não muta o deck existente');
});

test('rejeita prévias com conteúdo perdido, duplicado, reordenado ou inventado', () => {
  const origem = slideBase([titulo(), lista(['A', 'B', 'C', 'D', 'E'])]);
  const plano = planejarDivisao(origem);
  assert.equal(plano.ok, true);
  if (!plano.ok) return;

  const adulterar = (transformar) => {
    const copia = structuredClone(plano.slides);
    transformar(copia);
    return copia;
  };
  const corrupcoes = [
    adulterar((slides) => {
      slides[1].blocks.find((bloco) => bloco.type === 'lista').data.itens.pop();
    }),
    adulterar((slides) => {
      slides[1].blocks.find((bloco) => bloco.type === 'lista').data.itens[0] = 'C';
    }),
    adulterar((slides) => {
      const a = slides[0].blocks.find((bloco) => bloco.type === 'lista');
      const b = slides[1].blocks.find((bloco) => bloco.type === 'lista');
      [a.data.itens[0], b.data.itens[0]] = [b.data.itens[0], a.data.itens[0]];
    }),
    adulterar((slides) => {
      slides[1].blocks.push({ id: 'inventado', type: 'texto', data: { texto: 'extra' } });
    }),
    adulterar((slides) => {
      slides[1].blocks.find((bloco) => bloco.type === 'titulo').data.titulo = 'Outro título';
    }),
    adulterar((slides) => {
      slides[1].id = slides[0].id;
    }),
    adulterar((slides) => {
      slides[1].id = 99;
    }),
    adulterar((slides) => {
      slides[1].category = 'Outra categoria';
    }),
    adulterar((slides) => {
      slides[1].footer = 'Outro rodapé';
    }),
    adulterar((slides) => {
      slides[1].square = false;
    }),
    adulterar((slides) => {
      slides[1].spacing = 'compact';
    }),
    adulterar((slides) => {
      slides[1].grid = { colunas: [1], linhas: [1, 1], areas: [['list'], ['title']], rolagem: true };
    }),
  ];
  for (const [indice, previa] of corrupcoes.entries()) {
    assert.equal(validarPreviaDivisao(origem, previa), false, `corrupção ${indice}`);
    const deck = [origem];
    const antes = structuredClone(deck);
    const resultado = prepararAplicacaoDivisao(deck, origem.id, origem, previa);
    assert.equal(resultado.ok, false);
    assert.deepEqual(deck, antes, 'prévia inválida deixa o deck pronto para aplicar intacto');
  }
});

test('rejeita origem obsoleta antes de preparar substituições', () => {
  const origem = slideBase([titulo(), lista(['A', 'B', 'C', 'D', 'E'])]);
  const plano = planejarDivisao(origem);
  assert.equal(plano.ok, true);
  if (!plano.ok) return;
  const deck = [slideBase([titulo()], { id: 7 }), { ...structuredClone(origem), footer: 'Editado depois da análise' }];
  const antes = structuredClone(deck);
  const resultado = prepararAplicacaoDivisao(deck, origem.id, origem, plano.slides);
  assert.equal(resultado.ok, false);
  if (!resultado.ok) assert.equal(resultado.stale, true);
  assert.deepEqual(deck, antes);
});

test('rejeita IDs finais que ultrapassariam o inteiro seguro sem mutar o deck', () => {
  const origem = slideBase([titulo(), lista(['A', 'B', 'C', 'D', 'E'])], { id: Number.MAX_SAFE_INTEGER });
  const plano = planejarDivisao(origem);
  assert.equal(plano.ok, false, 'o planner recusa ID temporário sem precisão segura');
  const ultimoIdSeguro = { ...slideBase([titulo()], { id: Number.MAX_SAFE_INTEGER }), number: '01' };
  const base = slideBase([titulo(), lista(['A', 'B', 'C', 'D', 'E'])], { id: 1 });
  const planoBase = planejarDivisao(base);
  assert.equal(planoBase.ok, true);
  if (!planoBase.ok) return;
  const deck = [base, ultimoIdSeguro];
  const antes = structuredClone(deck);
  const resultado = prepararAplicacaoDivisao(deck, base.id, base, planoBase.slides);
  assert.equal(resultado.ok, false);
  assert.deepEqual(deck, antes);
});

test('pede revisão manual quando não consegue associar outro bloco ao segmento', () => {
  const figura = {
    id: 'photo',
    type: 'figura',
    data: { tipo: 'imagem', imagem: 'foto.webp', alt: 'Foto', legenda: 'Legenda' },
  };
  const resultado = planejarDivisao(slideBase([titulo(), lista(['A', 'B', 'C', 'D', 'E']), figura]), {});
  assert.equal(resultado.ok, false);
  if (!resultado.ok) assert.match(resultado.reason, /outros blocos/);
});

test('só agrupa blocos atômicos após confirmação e preserva ordem contígua', () => {
  const figura = {
    id: 'photo',
    type: 'figura',
    data: { tipo: 'imagem', imagem: 'foto.webp', alt: 'Foto', legenda: 'Legenda' },
  };
  const indicador = { id: 'metric', type: 'indicador', data: { valor: '42', rotulo: 'Resultado' } };
  const citacao = { id: 'quote', type: 'citacao', data: { texto: 'Fonte', autor: 'Equipe' } };
  const origem = slideBase([titulo(), figura, indicador, citacao]);
  const padrao = planejarDivisao(origem);
  assert.equal(padrao.ok, false);
  if (!padrao.ok) assert.equal(padrao.tipo, 'revisao-manual');

  const plano = planejarDivisao(origem, { blocosIndependentes: true, maxBlocosPorSlide: 1 });
  assert.equal(plano.ok, true);
  if (!plano.ok) return;
  assert.equal(plano.tipoDeCorte, 'blocos');
  assert.deepEqual(
    plano.slides.map((segmento) => ordemDeLeitura(segmento.grid)),
    [
      ['title', 'photo'],
      ['title', 'metric'],
      ['title', 'quote'],
    ],
  );
  assert.deepEqual(
    plano.slides.map((segmento) => segmento.blocks.map((bloco) => bloco.id)),
    [
      ['title', 'photo'],
      ['title', 'metric'],
      ['title', 'quote'],
    ],
  );
  assert.equal(plano.slides[0].blocks.find((bloco) => bloco.id === 'photo').data.legenda, 'Legenda');
  assert.equal(validarPreviaDivisao(origem, plano.slides), true);

  const adulterado = structuredClone(plano.slides);
  adulterado.reverse();
  assert.equal(validarPreviaDivisao(origem, adulterado), false, 'segmentos fora de sequência são rejeitados');
});

test('opt-in agrupa texto e lista como blocos inteiros junto de figuras e indicadores', () => {
  const textoMisto = texto('Parágrafo A.\n\nParágrafo B.', 'body');
  const listaMista = lista(['Um', 'Dois', 'Três'], 'steps');
  const figura = {
    id: 'photo',
    type: 'figura',
    data: { tipo: 'imagem', imagem: 'foto.webp', alt: 'Foto', legenda: 'Legenda' },
  };
  const indicador = { id: 'metric', type: 'indicador', data: { valor: '42', rotulo: 'Resultado' } };
  const origem = slideBase([titulo(), textoMisto, listaMista, figura, indicador]);

  const semOptIn = planejarDivisao(origem, { maxBlocosPorSlide: 2 });
  assert.equal(semOptIn.ok, false, 'sem confirmação, conteúdo misto permanece em revisão manual');
  if (!semOptIn.ok) assert.equal(semOptIn.tipo, 'revisao-manual');

  const plano = planejarDivisao(origem, { blocosIndependentes: true, maxBlocosPorSlide: 2 });
  assert.equal(plano.ok, true);
  if (!plano.ok) return;
  assert.equal(plano.tipoDeCorte, 'blocos');
  assert.deepEqual(
    plano.slides.map((segmento) => segmento.blocks.map((bloco) => bloco.id)),
    [
      ['title', 'body', 'steps'],
      ['title', 'photo', 'metric'],
    ],
  );
  assert.deepEqual(
    plano.slides[0].blocks.find((bloco) => bloco.id === 'body'),
    textoMisto,
  );
  assert.deepEqual(
    plano.slides[0].blocks.find((bloco) => bloco.id === 'steps'),
    listaMista,
  );
  assert.equal(validarPreviaDivisao(origem, plano.slides), true);

  const layoutsAlternativos = structuredClone(plano.slides).map((segmento) => {
    segmento.layout = 'coluna';
    const ids = ordemDeLeitura(segmento.grid);
    segmento.grid = { colunas: [1], linhas: ids.map(() => 1), areas: ids.map((id) => [id]), rolagem: true };
    return segmento;
  });
  assert.equal(
    validarPreviaDivisao(origem, layoutsAlternativos),
    true,
    'layout e grade podem mudar se mantiverem a ordem de leitura',
  );
  const ordemAdulterada = structuredClone(layoutsAlternativos);
  ordemAdulterada[0].grid = { colunas: [1], linhas: [1, 1, 1], areas: [['title'], ['steps'], ['body']], rolagem: true };
  assert.equal(validarPreviaDivisao(origem, ordemAdulterada), false, 'ordem de leitura alterada é rejeitada');
  const blocoAdulterado = structuredClone(plano.slides);
  blocoAdulterado[0].blocks.find((bloco) => bloco.id === 'steps').data.itens[0] = 'Novo';
  assert.equal(
    validarPreviaDivisao(origem, blocoAdulterado),
    false,
    'texto/lista atômicos não podem ser editados na prévia',
  );
});

test('valida uma prévia de um slide com layout/grade/escala ajustados e rejeita corrupção', () => {
  const origem = slideBase([titulo(), lista(['A', 'B'])]);
  const previa = structuredClone(origem);
  previa.layout = 'coluna';
  previa.contentScale = 1.25;
  previa.grid = { colunas: [1], linhas: [1, 1], areas: [['title'], ['list']], rolagem: true };
  assert.equal(validarPreviaOtimizacao(origem, [previa]), true);

  const deck = [origem];
  const aplicado = prepararAplicacaoDivisao(deck, origem.id, origem, [previa]);
  assert.equal(aplicado.ok, true);
  if (aplicado.ok) {
    assert.equal(aplicado.slides.length, 1);
    assert.equal(aplicado.slides[0].layout, 'coluna');
    assert.equal(aplicado.slides[0].contentScale, 1.25);
  }

  const escalaInvalida = structuredClone(previa);
  escalaInvalida.contentScale = 9;
  assert.equal(validarPreviaOtimizacao(origem, [escalaInvalida]), false);
  const layoutInvalido = structuredClone(previa);
  layoutInvalido.layout = 'inventado';
  assert.equal(validarPreviaOtimizacao(origem, [layoutInvalido]), false);
  const perda = structuredClone(previa);
  perda.blocks.pop();
  perda.grid = { colunas: [1], linhas: [1], areas: [['title']], rolagem: true };
  assert.equal(validarPreviaOtimizacao(origem, [perda]), false);
});

test('pede revisão manual para blocos ocultos, múltiplos candidatos ou IDs não seguros', () => {
  const oculto = slideBase([titulo(), lista(['A', 'B', 'C', 'D', 'E'])]);
  oculto.blocks.push({ id: 'hidden', type: 'texto', data: { texto: 'Oculto' } });
  assert.equal(planejarDivisao(oculto, {}).ok, false);

  const multiplos = slideBase([titulo(), lista(['A', 'B', 'C', 'D', 'E']), texto('Outro conteúdo')]);
  assert.equal(planejarDivisao(multiplos, {}).ok, false);
});

test('lista numerada dividida continua a contagem no slide seguinte', () => {
  const numerada = {
    ...lista(['A', 'B', 'C', 'D', 'E']),
    data: { titulo: 'Etapas', itens: ['A', 'B', 'C', 'D', 'E'], ordenada: true, inicio: 3 },
  };
  const entrada = slideBase([titulo(), numerada]);
  const resultado = planejarDivisao(entrada, { maxItensPorSlide: 4 });
  assert.equal(resultado.ok, true);
  const partes = resultado.slides.map((item) => item.blocks.find((bloco) => bloco.type === 'lista').data);
  assert.deepEqual(
    partes.map((parte) => [parte.itens, parte.inicio]),
    [
      [['A', 'B', 'C'], 3],
      [['D', 'E'], 6],
    ],
  );
  assert.equal(validarPreviaDivisao(entrada, resultado.slides), true, 'a prévia com início diferente continua válida');
  const pontos = planejarDivisao(slideBase([titulo(), lista(['A', 'B', 'C', 'D', 'E'])]), { maxItensPorSlide: 4 });
  assert.equal(
    pontos.slides[1].blocks.find((bloco) => bloco.type === 'lista').data.inicio,
    undefined,
    'lista com pontos não ganha início',
  );
});
