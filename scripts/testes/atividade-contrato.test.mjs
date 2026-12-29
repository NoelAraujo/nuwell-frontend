// MEMÓRIA: não remover este import. Execute via npm test -- scripts/atividade-contrato.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  completarDadosAtividade,
  criarDadosAtividade,
  tirarPadroesAtividade,
  validarDadosAtividade,
} from '../../src/lib/blocos/atividade/modelo.ts';
import {
  calcularPorcentagemOpcao,
  formatarDuracaoConfiguracao,
  idDaAlternativa,
  letraDaAlternativa,
  modalidadeDoProgresso,
  montarProgressoPreviaAtividade,
  moverOpcaoAtividade,
  removerOpcaoAtividade,
  resolverIndiceCorretoExibido,
  rotuloModalidadeAtividade,
  temAssinaturaDeImagemValida,
  transicionarModalidadeAtividade,
  validarImagemRespostaAberta,
} from '../../src/lib/blocos/atividade/formatacao.ts';
import { parsear, paraNDJSON, validar } from '../../src/lib/deck/ndjson.ts';
import { ESQUEMA_REGISTROS } from '../../src/lib/deck/esquema.ts';
import { apagarBloco, duplicarSlide } from '../../src/lib/deck/editar.ts';
import { transacao } from '../../src/lib/deck/operacoes.ts';
import { unirEquacoes } from '../../src/lib/deck/unirEquacoes.ts';
import { semReferenciasDeOutroSlide, substituirReferenciaAtividade } from '../../src/lib/blocos/atividade/ligacao.ts';
import { parsearBlocoAtividadeMarkdown } from '../../src/lib/blocos/atividade/parserMarkdown.ts';
import { serializarEnunciadoAtividade } from '../../src/lib/blocos/atividade/enunciado.ts';
import { converterMarkdown } from '../../src/lib/importacao/markdown.ts';
import { blocoNovo, TIPOS } from '../../src/lib/deck/catalogo.ts';

const wire = (d, extra = []) =>
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Atividade' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'Cálculo' },
      g: { base: 'coluna', colunas: [1], linhas: [1, 1, 1], areas: [['figura'], ['equacao'], ['ativ']] },
    },
    { i: 'figura', T: 'texto', d: { texto: 'F' } },
    { i: 'equacao', T: 'equacao', d: { latex: 'x = 1', legenda: '' } },
    { i: 'ativ', T: 'atividade', d },
    ...extra,
  ]
    .map((r) => JSON.stringify(r))
    .join('\n') + '\n';
const ler = (d) => {
  const r = parsear(wire(d));
  assert.equal(r.ok, true, r.erro);
  return r.deck;
};

test('atividade: criação e validação por modalidade', () => {
  for (const m of ['quiz', 'votacao', 'resposta-aberta'])
    assert.equal(validarDadosAtividade(criarDadosAtividade(m)), null, m);
  assert.match(validarDadosAtividade({ modalidade: 'quiz', pergunta: 'x', opcoes: ['a', 'b'] }), /indiceCorreto/);
  assert.match(validarDadosAtividade({ modalidade: 'quiz', pergunta: 'x', opcoes: ['a'], indiceCorreto: 0 }), /opcoes/);
  assert.match(
    validarDadosAtividade({ modalidade: 'votacao', pergunta: 'x', opcoes: ['a', 'b'], indiceCorreto: 0 }),
    /quiz/,
  );
  assert.match(validarDadosAtividade({ modalidade: 'resposta-aberta', pergunta: 'x', opcoes: ['a', 'b'] }), /opcoes/);
  assert.match(
    validarDadosAtividade({ modalidade: 'resposta-aberta', pergunta: 'x', permiteTexto: false }),
    /texto ou imagem/,
  );
  assert.match(
    validarDadosAtividade({ modalidade: 'resposta-aberta', pergunta: 'x', maxCaracteres: 99999 }),
    /maxCaracteres/,
  );
  assert.match(
    validarDadosAtividade({
      modalidade: 'quiz',
      pergunta: 'x',
      opcoes: ['a', 'b'],
      indiceCorreto: 0,
      durationSeconds: 5,
    }),
    /durationSeconds/,
  );
  assert.match(
    validarDadosAtividade({
      modalidade: 'quiz',
      pergunta: 'x',
      opcoes: ['a', 'b'],
      indiceCorreto: 0,
      referencias: ['a', 'a'],
    }),
    /repetir/,
  );
});

test('atividade: roundtrip NDJSON omite padrões e preserva referências', () => {
  const d = {
    modalidade: 'resposta-aberta',
    pergunta: 'Explique $x^2$',
    referencias: ['figura', 'equacao'],
    permiteImagem: true,
    maxCaracteres: 800,
  };
  const deck = ler(d);
  const bloco = deck.slides[0].blocks.find((b) => b.id === 'ativ');
  assert.deepEqual(bloco.data.referencias, ['figura', 'equacao']);
  assert.equal(bloco.data.permiteTexto, true);
  const saida = paraNDJSON(deck);
  const linha = JSON.parse(saida.split('\n').find((l) => l.includes('"atividade"')));
  assert.equal(linha.d.permiteTexto, undefined);
  assert.deepEqual(linha.d.referencias, ['figura', 'equacao']);
  assert.equal(paraNDJSON(ler(linha.d)), saida);
});

test('atividade: arquivo inválido ou autorreferência é recusado e o esquema lista o tipo', () => {
  const r = parsear(wire({ modalidade: 'quiz', pergunta: 'x', opcoes: ['a', 'b'] }));
  assert.equal(r.ok, false);
  assert.match(r.erro, /indiceCorreto/);
  const autoRef = parsear(wire({ modalidade: 'votacao', pergunta: 'x', opcoes: ['a', 'b'], referencias: ['ativ'] }));
  assert.equal(autoRef.ok, false);
  assert.match(autoRef.erro, /próprio bloco/);
  assert.ok(ESQUEMA_REGISTROS.oneOf.some((item) => item.properties?.T?.const === 'atividade'));
  assert.ok(TIPOS.includes('atividade'));
  assert.equal(validarDadosAtividade(blocoNovo('atividade', 'a').data), null);
});

test('atividade: apagar bloco (direto ou via transacao), mover entre slides, duplicar slide e unir equações mantêm integridade de referências', () => {
  const deck = ler({ modalidade: 'votacao', pergunta: 'x', opcoes: ['a', 'b'], referencias: ['figura', 'equacao'] });
  const slide = deck.slides[0];
  const { slide: sem } = apagarBloco(slide, 'figura');
  assert.deepEqual(sem.blocks.find((b) => b.id === 'ativ').data.referencias, ['equacao']);
  const { slide: sem2 } = apagarBloco(sem, 'equacao');
  assert.equal('referencias' in sem2.blocks.find((b) => b.id === 'ativ').data, false);
  assert.deepEqual(
    slide.blocks.find((b) => b.id === 'ativ').data.referencias,
    ['figura', 'equacao'],
    'não muta a entrada',
  );

  // Remoção canônica via transacao (op: 'remove') também limpa referências e grade.
  const tx = transacao(deck, [
    { op: 'remove', s: 's0000001', i: 'figura' },
    { op: 'grid', s: 's0000001', g: { base: 'coluna', colunas: [1], linhas: [1, 1], areas: [['equacao'], ['ativ']] } },
  ]);
  assert.equal(tx.ok, true, tx.erro);
  assert.deepEqual(tx.deck.slides[0].blocks.find((b) => b.id === 'ativ').data.referencias, ['equacao']);

  // Duplicar slide preserva referências locais sem acoplamento com o slide original.
  const { slides: duplicados } = duplicarSlide(deck.slides, 0);
  assert.equal(duplicados.length, 2);
  const { slide: copiaSemFigura } = apagarBloco(duplicados[1], 'figura');
  assert.deepEqual(copiaSemFigura.blocks.find((b) => b.id === 'ativ').data.referencias, ['equacao']);
  assert.deepEqual(duplicados[0].blocks.find((b) => b.id === 'ativ').data.referencias, ['figura', 'equacao']);

  // Unir equações substitui a referência da equação absorvida pela equação resultante, sem duplicar.
  const slideComDuasEq = {
    ...slide,
    grid: {
      base: 'coluna',
      colunas: [1],
      linhas: [1, 1, 1, 1],
      areas: [['figura'], ['equacao'], ['equacao2'], ['ativ']],
    },
    blocks: [
      ...slide.blocks.filter((b) => b.id !== 'ativ'),
      { id: 'equacao2', type: 'equacao', data: { latex: 'y = 2', legenda: '' } },
      {
        id: 'ativ',
        type: 'atividade',
        data: { modalidade: 'votacao', pergunta: 'x', opcoes: ['a', 'b'], referencias: ['figura', 'equacao2'] },
      },
    ],
  };
  const unido = unirEquacoes(slideComDuasEq, 'equacao', 'equacao2');
  assert.ok(unido);
  assert.deepEqual(unido.blocks.find((b) => b.id === 'ativ').data.referencias, ['figura', 'equacao']);
  // Se ambas já estavam vinculadas, não duplica o ID sobrevivente.
  const semDuplicata = substituirReferenciaAtividade(
    [
      {
        id: 'ativ',
        type: 'atividade',
        data: { modalidade: 'votacao', pergunta: 'x', opcoes: ['a', 'b'], referencias: ['equacao', 'equacao2'] },
      },
    ],
    'equacao2',
    'equacao',
  );
  assert.deepEqual(semDuplicata[0].data.referencias, ['equacao']);

  const movida = semReferenciasDeOutroSlide(slide.blocks.find((b) => b.id === 'ativ'));
  assert.equal('referencias' in movida.data, false);
  assert.equal(movida.data.pergunta, 'x');
});

test('atividade: proteção contra prototype pollution em completar/tirar padrões e calcularPorcentagemOpcao', () => {
  const sujo = JSON.parse(
    '{"modalidade":"resposta-aberta","pergunta":"ok","__proto__":{"poluido":true},"constructor":"x","prototype":"y"}',
  );
  const completado = completarDadosAtividade(sujo);
  assert.equal({}.poluido, undefined);
  assert.equal(Object.hasOwn(completado, 'constructor'), false);
  assert.equal(Object.hasOwn(completado, 'prototype'), false);
  const limpo = tirarPadroesAtividade(sujo);
  assert.equal(Object.hasOwn(limpo, 'constructor'), false);
  assert.equal(calcularPorcentagemOpcao({ a: 3, b: 1 }, 'toString', 4), 0);
  assert.equal(calcularPorcentagemOpcao({ a: 3, b: 1 }, 'constructor', 4), 0);
  assert.equal(calcularPorcentagemOpcao({ a: 3, b: 1 }, '__proto__', 4), 0);
  assert.equal(calcularPorcentagemOpcao({ a: 3, b: 1 }, 'a', 4), 75);
  assert.equal(calcularPorcentagemOpcao(null, 'a', 0), 0);
});

test('atividade: formatação pura, gabarito oculto ao vivo, transições de modalidade, opções e prévia do aluno', () => {
  assert.equal(idDaAlternativa(0), 'a');
  assert.equal(idDaAlternativa(3), 'd');
  assert.equal(letraDaAlternativa(0), 'A');
  assert.equal(letraDaAlternativa(3), 'D');
  assert.equal(formatarDuracaoConfiguracao(45), '45 s');
  assert.equal(formatarDuracaoConfiguracao(600), '10 min');
  assert.equal(formatarDuracaoConfiguracao(90), '1 min 30 s');
  assert.equal(rotuloModalidadeAtividade('votacao', 'pt-BR'), 'Votação');
  assert.equal(rotuloModalidadeAtividade('votacao', 'en-US'), 'Poll');
  assert.equal(rotuloModalidadeAtividade('resposta-aberta', 'en-US'), 'Open response');

  // Nunca vaza a alternativa correta na apresentação enquanto a atividade está ativa.
  const dadosQuiz = criarDadosAtividade('quiz');
  dadosQuiz.indiceCorreto = 2;
  const slideMock = { id: 1, blocks: [] };
  const blocoQuiz = { id: 'q1', type: 'atividade', data: dadosQuiz };
  const previaAtiva = montarProgressoPreviaAtividade({
    slide: slideMock,
    bloco: blocoQuiz,
    html: '<p>Q</p>',
    texto: 'Q',
    encerrada: false,
  });
  assert.equal(modalidadeDoProgresso(previaAtiva), 'quiz');
  assert.equal(previaAtiva.activity.payload.correctOptionId, undefined, 'prévia ativa não inclui correctOptionId');
  assert.equal(
    resolverIndiceCorretoExibido(dadosQuiz, previaAtiva, false),
    undefined,
    'apresentação ao vivo esconde a correta',
  );
  assert.equal(resolverIndiceCorretoExibido(dadosQuiz, previaAtiva, true), 2, 'editor mostra a correta ao professor');

  const previaEncerrada = montarProgressoPreviaAtividade({
    slide: slideMock,
    bloco: blocoQuiz,
    html: '<p>Q</p>',
    texto: 'Q',
    escolhida: 'c',
    encerrada: true,
  });
  assert.equal(previaEncerrada.activity.payload.correctOptionId, 'c');
  assert.equal(
    resolverIndiceCorretoExibido(dadosQuiz, previaEncerrada, false),
    2,
    'apresentação revela a correta após encerrar',
  );

  // Transições de modalidade no estúdio
  const paraVotacao = transicionarModalidadeAtividade(dadosQuiz, 'votacao');
  assert.equal(paraVotacao.patch.modalidade, 'votacao');
  assert.ok(paraVotacao.unset.includes('indiceCorreto'));
  const paraAberta = transicionarModalidadeAtividade(dadosQuiz, 'resposta-aberta');
  assert.equal(paraAberta.patch.modalidade, 'resposta-aberta');
  assert.deepEqual(paraAberta.unset, ['opcoes', 'indiceCorreto']);
  assert.equal(transicionarModalidadeAtividade(dadosQuiz, 'quiz'), null);

  // Remoção e movimentação de alternativas acompanham o índice correto
  assert.deepEqual(removerOpcaoAtividade(['A', 'B', 'C'], 1, 'quiz', 2), { opcoes: ['A', 'C'], indiceCorreto: 1 });
  assert.deepEqual(removerOpcaoAtividade(['A', 'B', 'C'], 2, 'quiz', 2), { opcoes: ['A', 'B'], indiceCorreto: 0 });
  assert.equal(removerOpcaoAtividade(['A', 'B'], 0, 'quiz', 0), null, 'respeita mínimo de 2 alternativas');
  assert.deepEqual(moverOpcaoAtividade(['A', 'B', 'C'], 2, -1, 'quiz', 2), {
    opcoes: ['A', 'C', 'B'],
    indiceCorreto: 1,
  });
  assert.equal(moverOpcaoAtividade(['A', 'B'], 0, -1, 'quiz', 0), null);

  // Validação de imagem da resposta aberta e assinatura binária (magic bytes)
  assert.equal(validarImagemRespostaAberta({ type: 'image/png', size: 1024 }), null);
  assert.match(validarImagemRespostaAberta({ type: 'image/svg+xml', size: 1024 }), /PNG, JPEG/);
  assert.match(validarImagemRespostaAberta({ type: 'text/html', size: 100 }), /PNG, JPEG/);
  assert.match(validarImagemRespostaAberta({ type: 'image/png', size: 0 }), /vazio/);
  assert.match(validarImagemRespostaAberta({ type: 'image/jpeg', size: 11 * 1024 * 1024 }), /10 MB/);
  assert.equal(
    temAssinaturaDeImagemValida(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    true,
    'PNG',
  );
  assert.equal(temAssinaturaDeImagemValida(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), true, 'JPEG');
  assert.equal(temAssinaturaDeImagemValida(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])), true, 'GIF89a');
  assert.equal(
    temAssinaturaDeImagemValida(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])),
    true,
    'WebP',
  );
  assert.equal(
    temAssinaturaDeImagemValida(new TextEncoder().encode('<script>alert(1)</script>')),
    false,
    'HTML disfarçado',
  );
});

test('parser Markdown de atividade: quebra :::quiz, :::pool e :::open-response em blocos do slide vinculados em referencias', async () => {
  // 1. :::quiz com imagem dentro do enunciado -> bloco figura separado + bloco atividade vinculado
  const mdQuiz = [
    ':::quiz',
    'Em comparação com outras figuras do folclore, qual traço distingue o Saci em muitas versões?',
    '![Ilustração de Saci-Pererê](https://commons.wikimedia.org/wiki/Special:FilePath/Saci.jpg)',
    '',
    '- [ ] Ser uma entidade aquática que atrai pessoas pelo canto',
    '- [x] Ser um personagem travesso associado ao **gorro vermelho**',
    '- [ ] Ser um guardião da mata reconhecido pelos pés invertidos',
    ':::',
  ].join('\n');
  const parsedQuiz = parsearBlocoAtividadeMarkdown(mdQuiz, { idsUsados: ['titulo'] });
  assert.equal(parsedQuiz.ok, true);
  assert.equal(parsedQuiz.dados.modalidade, 'quiz');
  assert.match(parsedQuiz.dados.pergunta, /qual traço distingue o Saci/);
  assert.equal(parsedQuiz.dados.indiceCorreto, 1);
  assert.match(parsedQuiz.dados.opcoes[1], /\\textbf\{gorro vermelho\}/);
  assert.equal(parsedQuiz.blocosApoio.length, 1);
  assert.equal(parsedQuiz.blocosApoio[0].type, 'figura');
  assert.equal(parsedQuiz.blocosApoio[0].data.imagem, 'https://commons.wikimedia.org/wiki/Special:FilePath/Saci.jpg');
  assert.deepEqual(parsedQuiz.dados.referencias, [parsedQuiz.blocosApoio[0].id]);

  // 2. :::open-response com parágrafo de contexto, diagrama TikZ, tabela, equações $$...$$ e pedido de foto
  const mdAberta = [
    ':::open-response',
    'Mecânica dos Sólidos — tração axial em barra prismática.',
    '',
    '```tikz',
    '\\begin{tikzpicture}[scale=1.0]',
    '  \\draw[thick] (0,0) rectangle (4,1);',
    '  \\node at (2,1.3) {Barra com seção constante $A$};',
    '\\end{tikzpicture}',
    '```',
    '',
    '| Material | Módulo $E$ (GPa) |',
    '|---|---:|',
    '| Aço | 210 |',
    '| Alumínio | 69 |',
    '',
    '$$',
    '\\sigma = \\frac{P}{A}',
    '$$',
    '',
    'Qual material minimiza a massa no regime elástico? Envie **uma foto da sua resolução** no papel.',
    ':::',
  ].join('\n');
  const parsedAberta = parsearBlocoAtividadeMarkdown(mdAberta);
  assert.equal(parsedAberta.ok, true);
  assert.equal(parsedAberta.dados.modalidade, 'resposta-aberta');
  assert.equal(parsedAberta.dados.permiteImagem, true, 'detecta pedido de foto no enunciado');
  assert.match(parsedAberta.dados.pergunta, /Qual material minimiza a massa/);
  assert.deepEqual(
    parsedAberta.blocosApoio.map((b) => b.type),
    ['texto', 'figura', 'tabela', 'equacao'],
    'cria texto de apoio, figura TikZ, tabela e equação na ordem de leitura',
  );
  assert.ok(parsedAberta.blocosApoio[1].data.tikz.includes('\\begin{tikzpicture}'));
  assert.deepEqual(
    parsedAberta.dados.referencias,
    parsedAberta.blocosApoio.map((b) => b.id),
  );

  // 3. :::pool / :::enquete -> votação sem indiceCorreto
  const mdPool = ':::enquete\nQual método você prefere?\n- [ ] Gráfico\n- [ ] Algébrico\n:::';
  const parsedPool = parsearBlocoAtividadeMarkdown(mdPool);
  assert.equal(parsedPool.ok, true);
  assert.equal(parsedPool.dados.modalidade, 'votacao');
  assert.equal(parsedPool.dados.indiceCorreto, undefined);
  assert.deepEqual(parsedPool.dados.opcoes, ['Gráfico', 'Algébrico']);

  // 4. converterMarkdown: documento completo com múltiplos slides e atividades vira deck NDJSON válido e conectado
  const docMd = [
    '# Aula: Folclore e Mecânica',
    '',
    '## Saci-Pererê',
    '',
    'Contexto do slide fora da atividade.',
    '',
    mdQuiz,
    '',
    '---',
    '',
    mdAberta,
  ].join('\n');
  const importado = converterMarkdown(docMd, { filename: 'aula.md' });
  assert.deepEqual(
    importado.diagnosticos.filter((d) => d.nivel === 'erro'),
    [],
  );
  assert.equal(importado.deck.slides.length, 2);

  // Slide 1 tem título, texto fora da atividade, figura extraída do :::quiz e o bloco atividade conectado à figura
  const slide1 = importado.deck.slides[0];
  const ativ1 = slide1.blocks.find((b) => b.type === 'atividade');
  const fig1 = slide1.blocks.find((b) => b.type === 'figura');
  assert.ok(ativ1 && fig1);
  assert.deepEqual(ativ1.data.referencias, [fig1.id]);

  // Slide 2 tem os 4 blocos extraídos do :::open-response + o bloco atividade conectado a todos os 4
  const slide2 = importado.deck.slides[1];
  const ativ2 = slide2.blocks.find((b) => b.type === 'atividade');
  assert.equal(slide2.blocks.length, 5);
  assert.equal(ativ2.data.referencias.length, 4);

  // O serializador de enunciado do slide 2 recompõe todos os 4 blocos + pergunta para o celular do aluno
  const enunciado2 = await serializarEnunciadoAtividade({ slide: slide2, bloco: ativ2 });
  assert.match(enunciado2.html, /Mecânica dos Sólidos/);
  assert.match(enunciado2.html, /<table>/);
  assert.match(enunciado2.html, /data-latex="\\sigma = \\frac\{P\}\{A\}"/);
  assert.match(enunciado2.html, /<strong>uma foto da sua resolução<\/strong>/);

  // Roundtrip NDJSON completo do deck importado do Markdown
  const ndjson = paraNDJSON(importado.deck);
  const reaberto = parsear(ndjson);
  assert.equal(reaberto.ok, true, reaberto.erro);
  assert.equal(validar(reaberto.deck).ok, true);
});
