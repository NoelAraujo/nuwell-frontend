// Aviso de memória: este teste respeita o teto de 4 GiB via exigir-limite-memoria.mjs.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { converterMarkdown } from '../../src/lib/importacao/markdown.ts';
import { criarAvaliadorDeNiveis } from '../../src/lib/deck/entropia/niveisDoDeck.ts';
import {
  acumularVocabularioAnterior,
  analisarPixelsRgba,
  avaliarEntropiaSlide,
  calcularEntropiaTextoBloco,
  calcularEntropiaEstrutura,
  calcularEntropiaVisualBloco,
  calcularGeometriaGrade,
  classificarArquetipoSlide,
  entropiaShannon,
  fatorCompressibilidadeLz,
  limparFormatacaoInline,
} from '../../src/lib/deck/entropia/index.ts';

function criarSolida(w, h) {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    buf[i * 4] = 30;
    buf[i * 4 + 1] = 80;
    buf[i * 4 + 2] = 140;
    buf[i * 4 + 3] = 255;
  }
  return buf;
}

function criarDegrade(w, h) {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = x / Math.max(1, w - 1);
      const i = (y * w + x) * 4;
      buf[i] = Math.round(10 + 230 * t);
      buf[i + 1] = Math.round(30 + 200 * t);
      buf[i + 2] = Math.round(120 + 110 * (1 - t));
      buf[i + 3] = 255;
    }
  }
  return buf;
}

function criarXadrezRuidoso(w, h) {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const claro = (x + y) % 2 === 0;
      buf[i] = claro ? 245 : 15;
      buf[i + 1] = claro ? 240 : 20;
      buf[i + 2] = claro ? 250 : 30;
      buf[i + 3] = 255;
    }
  }
  return buf;
}

test('entropiaShannon retorna 0 para distribuição concentrada e log2(N) para uniforme', () => {
  assert.equal(entropiaShannon([100]), 0);
  assert.equal(entropiaShannon([100, 0, 0]), 0);
  assert.ok(Math.abs(entropiaShannon([50, 50]) - 1) < 1e-9);
  assert.ok(Math.abs(entropiaShannon([25, 25, 25, 25]) - 2) < 1e-9);
});

test('analisarPixelsRgba resolve o paradoxo do degradê: degradê suave < ruído/xadrez', () => {
  const solida = analisarPixelsRgba(criarSolida(80, 45), 80, 45);
  const degrade = analisarPixelsRgba(criarDegrade(80, 45), 80, 45);
  const ruido = analisarPixelsRgba(criarXadrezRuidoso(80, 45), 80, 45);

  assert.equal(solida.entropiaLuminancia, 0);
  assert.equal(solida.densidadeBordas, 0);
  assert.ok(solida.cargaVisual < 0.05);

  // Degradê tem alta entropia de luminância, mas baixíssima densidade de bordas → carga baixa!
  assert.ok(degrade.entropiaLuminancia > 4.0, 'degradê tem alta entropia de histograma');
  assert.ok(degrade.densidadeBordas < 0.02, 'degradê quase não tem bordas');
  assert.ok(degrade.cargaVisual < 0.25, `cargaVisual do degradê deve ser baixa, veio ${degrade.cargaVisual}`);

  // Padrão de alta frequência tem alta densidade de bordas → carga visual bem maior
  assert.ok(ruido.densidadeBordas > 0.8);
  assert.ok(ruido.cargaVisual > degrade.cargaVisual * 2.5);
});

test('gradientes de 0 e 13 ocupam intervalos distintos e contribuem com 1 dos 5 bits', () => {
  // Quatro colunas de cinza 100, 100, 100, 113. Só os dois pixels internos entram no Sobel.
  const pixels = new Uint8ClampedArray(4 * 3 * 4);
  for (let i = 0; i < 12; i++) {
    const v = i % 4 === 3 ? 113 : 100;
    pixels.set([v, v, v, 255], i * 4);
  }
  const m = analisarPixelsRgba(pixels, 4, 3);
  assert.equal(m.entropiaGradiente, 1);
  assert.equal(m.densidadeBordas, 0);
  const tonal = (0.6 * entropiaShannon([9, 3])) / 5;
  const espacial = (0.45 / 5) * 0.85;
  const carga = espacial * (0.72 + 0.28 * tonal) + 0.08 * tonal;
  assert.ok(Math.abs(m.cargaVisual - carga) < 1e-12);

  const slide = converterMarkdown('## Curva\n\n![Curva](curva.png)').deck.slides[0];
  const figura = slide.blocks.find((b) => b.type === 'figura');
  assert.ok(figura);
  const avaliar = (metrica) => avaliarEntropiaSlide(slide, { metricasImagem: new Map([[figura.id, metrica]]) });
  // Com 16 intervalos, os dois gradientes caíam juntos e só restava o termo tonal.
  const anterior = avaliar({ ...m, entropiaGradiente: 0, cargaVisual: 0.08 * tonal });
  const atual = avaliar(m);
  assert.ok(atual.componentes.imagem > anterior.componentes.imagem);
  assert.ok(atual.score > anterior.score);
  assert.equal(atual.nivel, anterior.nivel);
});

test('ruído de luminância ±3 em fundo uniforme não cria entropia de gradiente', () => {
  const pixels = new Uint8ClampedArray(7 * 7 * 4);
  for (let padrao = 0; padrao < 512; padrao++) {
    pixels.fill(128);
    for (let i = 0; i < 9; i++) {
      const v = (padrao & (1 << i)) !== 0 ? 131 : 125;
      const pos = (2 + Math.floor(i / 3)) * 7 + 2 + (i % 3);
      pixels.set([v, v, v, 255], pos * 4);
    }
    const m = analisarPixelsRgba(pixels, 7, 7);
    assert.equal(m.entropiaGradiente, 0, 'padrão ' + padrao);
    assert.equal(m.densidadeBordas, 0);
  }
});

test('avaliarEntropiaSlide distingue slides limpos de slides sobrecarregados e aponta top contribuinte', () => {
  const capa = converterMarkdown('# Título\n\n:::dinamico\ntitulo: Capa\nsubtitulo: Sub\n:::').deck.slides[0];
  assert.equal(classificarArquetipoSlide(capa), 'capa');
  const resCapa = avaliarEntropiaSlide(capa);
  assert.equal(resCapa.nivel, 'ok');

  const equilibrado = converterMarkdown('## Ideia Central\n\n- Ponto curto um\n- Ponto curto dois\n- Ponto curto três')
    .deck.slides[0];
  const resEq = avaliarEntropiaSlide(equilibrado);
  assert.equal(resEq.nivel, 'ok');

  const parede = converterMarkdown(
    `## Excesso\n\n${'Este parágrafo contém excesso de informação textual simultânea para testar o detector de sobrecarga visual em projeções acadêmicas. '.repeat(9)}`,
  ).deck.slides[0];
  const resParede = avaliarEntropiaSlide(parede);
  assert.equal(resParede.nivel, 'red-flag');
  assert.equal(resParede.contribuintes[0].tipo, 'texto');
  assert.ok(resParede.sugestoes.some((s) => s.codigo === 'dividir-slide'));

  const frankenstein = converterMarkdown(
    `## Tudo Junto\n\nTexto introdutório longo com vários conceitos diferentes misturados no mesmo quadro.\n\n| A | B | C | D |\n| --- | --- | --- | --- |\n| 1 | 2 | 3 | 4 |\n| 5 | 6 | 7 | 8 |\n| 9 | 10 | 11 | 12 |\n| 13 | 14 | 15 | 16 |\n\n$$\\frac{d^2x}{dt^2} + 2\\gamma\\frac{dx}{dt} + \\omega_0^2 x = F_0\\cos(\\omega t)$$\n\n- Item um longo\n- Item dois longo\n- Item três longo\n- Item quatro longo\n- Item cinco longo\n\n:::alerta Cuidado\nMais texto competindo pela atenção do público.\n:::`,
  ).deck.slides[0];
  const resFrank = avaliarEntropiaSlide(frankenstein);
  assert.equal(resFrank.nivel, 'red-flag');
  assert.ok(resFrank.componentes.conflito > 0);
  assert.ok(resFrank.sugestoes.length >= 1);
});

test('revelação progressiva (autoFragment) reduz a carga instantânea do slide', () => {
  const base = converterMarkdown('## Passos\n\n- Um\n- Dois\n- Três\n- Quatro\n- Cinco\n- Seis').deck.slides[0];
  const semFrag = avaliarEntropiaSlide({ ...base, autoFragment: false });
  const comFrag = avaliarEntropiaSlide({ ...base, autoFragment: true });
  assert.ok(comFrag.bitsInstantaneos < semFrag.bitsInstantaneos);
  assert.ok(comFrag.score < semFrag.score);
});

test('converter tabela densa em gráfico exclusivo reavalia pela carga visual do gráfico (não pelas células ocultas)', () => {
  const mdTabela = `
## Calibração

| Bancada | Massa | Rigidez | Período | Freq | Q | Amp | Erro |
| --- | --- | --- | --- | --- | --- | --- | --- |
| B1 | 0.25 | 12.4 | 0.89 | 1.12 | 42 | 0.08 | 0.8 |
| B2 | 0.35 | 15.8 | 0.93 | 1.07 | 38 | 0.09 | 1.1 |
| B3 | 0.50 | 20.1 | 0.99 | 1.01 | 51 | 0.10 | 0.6 |
| B4 | 0.65 | 24.5 | 1.02 | 0.98 | 47 | 0.11 | 0.9 |
| B5 | 0.80 | 28.9 | 1.04 | 0.95 | 39 | 0.12 | 1.4 |
| B6 | 0.95 | 31.2 | 1.09 | 0.91 | 44 | 0.10 | 1.0 |
| B7 | 1.10 | 35.0 | 1.11 | 0.89 | 49 | 0.09 | 0.7 |
`.trim();

  const slideTabela = converterMarkdown(mdTabela).deck.slides[0];
  const resTabela = avaliarEntropiaSlide(slideTabela);
  assert.equal(resTabela.nivel, 'red-flag');

  // Converte a tabela para exibição exclusiva de gráfico (1 série)
  const slideGrafico = {
    ...slideTabela,
    blocks: slideTabela.blocks.map((b) =>
      b.type === 'tabela'
        ? {
            ...b,
            data: { ...b.data, grafico: { ativo: true, visao: 'grafico', tipo: 'barras', colunaX: 0, series: [4] } },
          }
        : b,
    ),
  };
  const resGrafico = avaliarEntropiaSlide(slideGrafico);
  assert.equal(resGrafico.nivel, 'ok');
  assert.ok(
    resGrafico.score < resTabela.score * 0.4,
    `esperado queda forte, veio ${resGrafico.score} vs ${resTabela.score}`,
  );
  assert.equal(resGrafico.contribuintes[0].dimensao, 'imagem');
});

test('heatmap não faz dupla contagem e alivia custo tabular (mais ainda quando ocultarValores=true)', () => {
  const mdTabela = `
## Matriz de Correlação

| Var | A | B | C | D | E |
| --- | --- | --- | --- | --- | --- |
| A | 1.00 | 0.82 | 0.41 | 0.12 | 0.05 |
| B | 0.82 | 1.00 | 0.65 | 0.28 | 0.19 |
| C | 0.41 | 0.65 | 1.00 | 0.74 | 0.33 |
| D | 0.12 | 0.28 | 0.74 | 1.00 | 0.88 |
| E | 0.05 | 0.19 | 0.33 | 0.88 | 1.00 |
`.trim();

  const slideBase = converterMarkdown(mdTabela).deck.slides[0];
  const slideCalorVisivel = {
    ...slideBase,
    blocks: slideBase.blocks.map((b) =>
      b.type === 'tabela' ? { ...b, data: { ...b.data, mapaCalor: { ativo: true, ocultarValores: false } } } : b,
    ),
  };
  const slideCalorOculto = {
    ...slideBase,
    blocks: slideBase.blocks.map((b) =>
      b.type === 'tabela' ? { ...b, data: { ...b.data, mapaCalor: { ativo: true, ocultarValores: true } } } : b,
    ),
  };

  const rBase = avaliarEntropiaSlide(slideBase);
  const rVisivel = avaliarEntropiaSlide(slideCalorVisivel);
  const rOculto = avaliarEntropiaSlide(slideCalorOculto);

  assert.equal(rVisivel.componentes.imagem, 0, 'heatmap com valores visíveis não deve somar imagem duplicada');
  assert.ok(
    rVisivel.componentes.texto < rBase.componentes.texto * 0.85,
    'heatmap visível deve aliviar custo tabular (~20-25%)',
  );
  assert.ok(rVisivel.score < rBase.score, `ativar heatmap não pode piorar score (${rVisivel.score} vs ${rBase.score})`);
  assert.ok(
    rOculto.score < rVisivel.score,
    `ocultarValores deve aliviar ainda mais (${rOculto.score} vs ${rVisivel.score})`,
  );
});

test('atribuição fecha ~100% com estrutura/conflito, escala aberta > 120 e sem circularidade de arquétipo', () => {
  const textoMedio =
    'Conceito fundamental de sistemas dinâmicos aplicados à engenharia mecânica e análise espectral moderna. '.repeat(
      12,
    );
  const textoExtremo = `${textoMedio} `.repeat(2);

  const slideMedio = converterMarkdown(`## Densidade 1\n\n${textoMedio}`).deck.slides[0];
  const slideExtremo = converterMarkdown(`## Densidade 2\n\n${textoExtremo}`).deck.slides[0];

  const rMedio = avaliarEntropiaSlide(slideMedio);
  const rExtremo = avaliarEntropiaSlide(slideExtremo);

  // Escala aberta sem truncamento rígido em 120
  assert.ok(rExtremo.score > 120, `esperado score > 120, veio ${rExtremo.score}`);
  assert.ok(rExtremo.score > rMedio.score, 'ordenação nos extremos deve ser preservada');

  // Soma dos percentuais dos contribuintes fecha ~100% (incluindo estrutura)
  const somaPct = rMedio.contribuintes.reduce((acc, c) => acc + c.percentual, 0);
  assert.ok(somaPct >= 97 && somaPct <= 103, `soma dos percentuais deve ser ~100%, veio ${somaPct}%`);
  assert.ok(rMedio.contribuintes.some((c) => c.dimensao === 'estrutura'));

  // Anti-circularidade: adicionar equação ou tabela a um slide de conteúdo nunca pode baixar o score
  const slideConteudo = converterMarkdown(
    '## Conceito\n\n- Ponto A explicando o mecanismo físico\n- Ponto B detalhando a conservação de energia\n- Ponto C resumindo o comportamento assintótico\n- Ponto D com observação experimental',
  ).deck.slides[0];
  const rConteudo = avaliarEntropiaSlide(slideConteudo);
  assert.equal(rConteudo.arquetipo, 'conteudo');

  const slideComEq = {
    ...slideConteudo,
    blocks: [...slideConteudo.blocks, { id: 'eq-extra', type: 'equacao', data: { latex: 'E = mc^2', legenda: '' } }],
  };
  const rComEq = avaliarEntropiaSlide(slideComEq);
  assert.equal(rComEq.arquetipo, 'tecnico');
  assert.ok(
    rComEq.score >= rConteudo.score,
    `adicionar equação não pode reduzir score (${rComEq.score} < ${rConteudo.score})`,
  );
});

test('geometria real da grade penaliza blocos densos espremidos em área < 0.35 e mede respiro', () => {
  const base = converterMarkdown(
    `## Comparativo\n\n${'Texto denso que precisa de largura adequada para leitura confortável em sala de aula. '.repeat(5)}\n\n- Curto`,
  ).deck.slides[0];
  const blocoTexto = base.blocks.find((b) => b.type === 'texto');
  const blocoLista = base.blocks.find((b) => b.type === 'lista');
  const blocoTitulo = base.blocks.find((b) => b.type === 'titulo');

  const gradeAmpla = {
    colunas: [3, 1],
    linhas: [1, 4],
    areas: [
      [blocoTitulo.id, blocoTitulo.id],
      [blocoTexto.id, blocoLista.id],
    ],
  };
  const gradeEspremida = {
    colunas: [1, 4],
    linhas: [1, 4],
    areas: [
      [blocoTitulo.id, blocoTitulo.id],
      [blocoTexto.id, blocoLista.id],
    ],
  };
  const gradeComRespiro = {
    colunas: [3, 1],
    linhas: [1, 4],
    areas: [
      [blocoTitulo.id, '.'],
      [blocoTexto.id, '.'],
    ],
  };

  const geoEsp = calcularGeometriaGrade({ ...base, grid: gradeEspremida });
  assert.ok((geoEsp.areaPorBloco.get(blocoTexto.id) ?? 1) < 0.35);

  const geoResp = calcularGeometriaGrade({ ...base, grid: gradeComRespiro });
  assert.ok(geoResp.respiroGrade >= 0.24, `esperado respiro >= 0.24, veio ${geoResp.respiroGrade}`);

  const rAmpla = avaliarEntropiaSlide({ ...base, grid: gradeAmpla });
  const rEspremida = avaliarEntropiaSlide({ ...base, grid: gradeEspremida });
  assert.ok(
    rEspremida.componentes.estrutura > rAmpla.componentes.estrutura,
    'bloco denso espremido deve aumentar entropia estrutural',
  );
  assert.ok(rEspremida.score > rAmpla.score);
});

test('refinamentos textuais: formatação inline, bullets longos, código e compressibilidade LZ', () => {
  // 1. Desembrulhar formatação LaTeX/Markdown
  assert.equal(limparFormatacaoInline('\\textbf{energia} e \\emph{força}'), 'energia e força');
  const bLimpo = { id: 't1', type: 'texto', data: { texto: 'energia potencial e força restauradora' } };
  const bFormatado = {
    id: 't2',
    type: 'texto',
    data: { texto: '**energia** \\textbf{potencial} e \\emph{força} *restauradora*' },
  };
  const rLimpo = calcularEntropiaTextoBloco(bLimpo);
  const rFormatado = calcularEntropiaTextoBloco(bFormatado);
  assert.equal(rFormatado.tokens, rLimpo.tokens);
  assert.equal(rFormatado.bits, rLimpo.bits);

  // 2. Bullets longos (média > 18 palavras/item)
  const itensCurtos = ['Ponto curto um', 'Ponto curto dois', 'Ponto curto três', 'Ponto curto quatro'];
  const frase24 =
    'Este item descreve detalhadamente um experimento complexo com medições contínuas de deslocamento velocidade aceleração frequência natural amortecimento crítico e análise de incerteza estatística completa no laboratório';
  const itensLongos = [frase24, frase24, frase24];
  const rCurtos = calcularEntropiaTextoBloco({ id: 'l1', type: 'lista', data: { titulo: '', itens: itensCurtos } });
  const rLongos = calcularEntropiaTextoBloco({ id: 'l2', type: 'lista', data: { titulo: '', itens: itensLongos } });
  assert.ok(rLongos.bits > rCurtos.bits * 2.5);
  assert.match(rLongos.detalhe, /pal\/item/);

  // 3. Código: linhas > 65 chars penalizadas e linhasDestacadas dão crédito leve
  const codCurto = Array.from({ length: 12 }, (_, i) => `const x${i} = calcular(${i});`).join('\n');
  const codLongo = Array.from(
    { length: 12 },
    (_, i) =>
      `const resultadoMuitoExtensoParaProjecao_${i} = calcularIntegracaoNumericaCompleta(valorA, valorB, ${i});`,
  ).join('\n');
  const rCodCurto = calcularEntropiaTextoBloco({
    id: 'c1',
    type: 'codigo',
    data: { codigo: codCurto, linguagem: 'ts' },
  });
  const rCodLongo = calcularEntropiaTextoBloco({
    id: 'c2',
    type: 'codigo',
    data: { codigo: codLongo, linguagem: 'ts' },
  });
  const rCodDestaque = calcularEntropiaTextoBloco({
    id: 'c3',
    type: 'codigo',
    data: { codigo: codLongo, linguagem: 'ts', linhasDestacadas: [3, 4] },
  });
  assert.ok(rCodLongo.bits > rCodCurto.bits, 'linhas > 65 chars devem aumentar carga do código');
  assert.ok(rCodDestaque.bits < rCodLongo.bits, 'linhas destacadas seletivamente devem dar crédito leve');

  // 4. Compressibilidade LZ: texto repetitivo pesa menos que novidade densa
  const repetitivo = Array.from({ length: 40 }, (_, i) => ['alpha', 'beta', 'gamma', 'delta'][i % 4]);
  const inedito = Array.from({ length: 40 }, (_, i) => `termo_${i}`);
  assert.ok(fatorCompressibilidadeLz(repetitivo) < fatorCompressibilidadeLz(inedito));
});

test('refinamentos visuais: ocupacaoQuadrantes, ponderação por área e comparação real', () => {
  // Ruído apenas no quadrante superior esquerdo vs tela inteira
  const w = 80;
  const h = 44;
  const umQuad = criarSolida(w, h);
  for (let y = 2; y < h / 2 - 2; y++) {
    for (let x = 2; x < w / 2 - 2; x++) {
      const i = (y * w + x) * 4;
      const claro = (x + y) % 2 === 0;
      umQuad[i] = claro ? 245 : 15;
      umQuad[i + 1] = claro ? 245 : 15;
      umQuad[i + 2] = claro ? 245 : 15;
    }
  }
  const mSolida = analisarPixelsRgba(criarSolida(w, h), w, h);
  const mUmQuad = analisarPixelsRgba(umQuad, w, h);
  const mQuatroQuads = analisarPixelsRgba(criarXadrezRuidoso(w, h), w, h);

  assert.equal(mSolida.ocupacaoQuadrantes, 0);
  assert.ok(
    mUmQuad.ocupacaoQuadrantes > 0.2 && mUmQuad.ocupacaoQuadrantes < 0.4,
    `esperado ~0.25, veio ${mUmQuad.ocupacaoQuadrantes}`,
  );
  assert.ok(mQuatroQuads.ocupacaoQuadrantes > 0.9);
  assert.ok(mQuatroQuads.cargaVisual > mUmQuad.cargaVisual);

  // Ponderação por área relativa
  const fig = { id: 'f1', type: 'figura', data: { tipo: 'imagem', imagem: 'a.png', alt: '', legenda: '' } };
  const bitsPeq = calcularEntropiaVisualBloco(fig, mQuatroQuads, { areaRelativa: 0.15 }).bits;
  const bitsGra = calcularEntropiaVisualBloco(fig, mQuatroQuads, { areaRelativa: 0.7 }).bits;
  assert.ok(bitsGra > bitsPeq, `área maior deve pesar mais (${bitsGra} vs ${bitsPeq})`);

  // Bloco comparação com métricas reais (`:antes` / `:depois`)
  const slideComp = {
    id: 99,
    layout: 'split',
    square: false,
    category: '',
    number: '01',
    footer: '',
    blocks: [
      { id: 't', type: 'titulo', data: { titulo: 'Antes e Depois', subtitulo: '' } },
      {
        id: 'cmp1',
        type: 'comparacao',
        data: {
          inicial: {
            imagem: 'a.png',
            nome: 'A',
            descricao: '',
            credito: '',
            transformacao: { encaixe: 'conter', ampliacao: 1, deslocamento: { x: 0, y: 0 } },
          },
          revelada: {
            imagem: 'b.png',
            nome: 'B',
            descricao: '',
            credito: '',
            transformacao: { encaixe: 'conter', ampliacao: 1, deslocamento: { x: 0, y: 0 } },
          },
          anotacoes: [],
          revelacao: { direcao: 'vertical', posicaoInicial: 50, modo: 'manual', duracao: 5 },
        },
      },
    ],
    grid: { colunas: [1], linhas: [1, 4], areas: [['t'], ['cmp1']] },
  };
  const rCompLimpa = avaliarEntropiaSlide(slideComp, {
    metricasImagem: new Map([
      ['cmp1:antes', mSolida],
      ['cmp1:depois', mSolida],
    ]),
  });
  const rCompRuidosa = avaliarEntropiaSlide(slideComp, {
    metricasImagem: new Map([
      ['cmp1:antes', mQuatroQuads],
      ['cmp1:depois', mQuatroQuads],
    ]),
  });
  assert.ok(rCompRuidosa.componentes.imagem > rCompLimpa.componentes.imagem * 2.5);
});

test('fragmentação por estados S_1..S_k não dá desconto indevido a um único bloco gigante', () => {
  const parede = converterMarkdown(
    `## Bloco Único Gigante\n\n${'Texto longo sem nenhum outro bloco ou lista fragmentável no mesmo slide de apresentação acadêmica. '.repeat(10)}`,
  ).deck.slides[0];
  const semFrag = avaliarEntropiaSlide({ ...parede, autoFragment: false });
  const comFrag = avaliarEntropiaSlide({ ...parede, autoFragment: true });

  assert.equal(comFrag.etapasFragmentacao, 1);
  assert.equal(comFrag.bitsInstantaneos, semFrag.bitsInstantaneos);
  assert.equal(comFrag.score, semFrag.score);

  // Já uma lista com 6 itens possui 6 etapas e reduz o pico real
  const lista = converterMarkdown('## Passos\n\n- Um\n- Dois\n- Três\n- Quatro\n- Cinco\n- Seis').deck.slides[0];
  const listaSem = avaliarEntropiaSlide({ ...lista, autoFragment: false });
  const listaCom = avaliarEntropiaSlide({ ...lista, autoFragment: true });
  assert.equal(listaCom.etapasFragmentacao, 6);
  assert.ok(listaCom.bitsInstantaneos < listaSem.bitsInstantaneos);
});

test('sugestoes.ts adapta orientações para Modo Fonte ao Vivo (somenteLeitura) e idiomas', () => {
  const parede = converterMarkdown(
    `## Excesso\n\n${'Conteúdo textual muito extenso para caber em um único quadro de projeção em sala de aula. '.repeat(10)}`,
  ).deck.slides[0];
  const resFonte = avaliarEntropiaSlide(parede, { somenteLeitura: true, idioma: 'pt-BR' });
  const sugDividir = resFonte.sugestoes.find((s) => s.codigo === 'dividir-slide');
  assert.ok(sugDividir, 'deve sugerir dividir-slide');
  assert.match(sugDividir.descricao, /---/, 'em somenteLeitura deve orientar a dividir com ---');

  const mdTabela = `
## Tabela Grande

| A | B | C | D | E | F |
| --- | --- | --- | --- | --- | --- |
| 1 | 2 | 3 | 4 | 5 | 6 |
| 7 | 8 | 9 | 10 | 11 | 12 |
| 13 | 14 | 15 | 16 | 17 | 18 |
| 19 | 20 | 21 | 22 | 23 | 24 |
| 25 | 26 | 27 | 28 | 29 | 30 |
`.trim();
  const slideTab = converterMarkdown(mdTabela).deck.slides[0];
  const resTabFonte = avaliarEntropiaSlide(slideTab, { somenteLeitura: true, idioma: 'pt-BR' });
  const sugGraf = resTabFonte.sugestoes.find((s) => s.codigo === 'converter-tabela-grafico');
  assert.ok(sugGraf, 'deve sugerir converter-tabela-grafico');
  assert.match(sugGraf.descricao, /grafico: barras/);

  const resEn = avaliarEntropiaSlide(parede, { somenteLeitura: true, idioma: 'en-US' });
  assert.match(resEn.sugestoes[0].titulo, /Split/i);
});

test('escala tipográfica (global × slide.contentScale) segue curva em U penalizando extremos', () => {
  const slide = converterMarkdown(
    `## Escala\n\n${'Texto de exemplo com densidade moderada para testar escala tipográfica em projeção. '.repeat(5)}`,
  ).deck.slides[0];
  const rNormal = avaliarEntropiaSlide(slide, { escalaConteudo: 1.0 });
  const rGrande = avaliarEntropiaSlide(slide, { escalaConteudo: 1.5 });
  const rPequeno = avaliarEntropiaSlide(slide, { escalaConteudo: 0.7 });
  const rLocalGrande = avaliarEntropiaSlide({ ...slide, contentScale: 1.4 }, { escalaConteudo: 1.0 });

  assert.ok(rGrande.bitsInstantaneos > rNormal.bitsInstantaneos * 1.2, 'zoom 150% deve aumentar carga em > 20%');
  assert.ok(
    rPequeno.bitsInstantaneos > rNormal.bitsInstantaneos * 1.15,
    'fonte reduzida 70% deve penalizar legibilidade',
  );
  assert.ok(
    rLocalGrande.bitsInstantaneos > rNormal.bitsInstantaneos * 1.15,
    'slide.contentScale local deve impactar a entropia',
  );
});

test('cauda baixa: texto curto sem âncora visual vira "simples", mas com fundo animado vira "ok"', () => {
  const plano = {
    id: 501,
    layout: 'single',
    square: false,
    category: '',
    number: '1',
    footer: '',
    blocks: [
      { id: 't1', type: 'titulo', data: { titulo: 'Resumo', subtitulo: '', semSubtitulo: true } },
      { id: 'p1', type: 'texto', data: { texto: 'Um ponto curto em fundo branco.' } },
    ],
  };
  const rPlano = avaliarEntropiaSlide(plano);
  assert.equal(rPlano.temAncoraVisual, false);
  assert.equal(rPlano.nivel, 'simples');
  assert.equal(rPlano.sugestoes[0]?.codigo, 'adicionar-ancora-visual');

  const comFundoAnimado = {
    ...plano,
    blocks: [...plano.blocks, { id: 'bg1', type: 'dinamico', data: { efeito: 'ondas' } }],
  };
  const rAnimado = avaliarEntropiaSlide(comFundoAnimado);
  assert.equal(rAnimado.temAncoraVisual, true);
  assert.equal(rAnimado.nivel, 'ok');
});

test('revelação por linhas em equação aligned reduz entropia proporcionalmente às linhas visíveis', () => {
  const latex = [
    '\\begin{aligned}',
    '1 &= \\int_0^L |\\psi_n(x)|^2\\,dx \\\\',
    '  &= |A|^2 \\int_0^L \\sin^2\\!\\left(\\frac{n\\pi x}{L}\\right)dx \\\\',
    '  &= |A|^2 \\int_0^L \\frac{1 - \\cos(2n\\pi x / L)}{2}\\,dx \\\\',
    '  &= |A|^2\\frac{L}{2} \\\\',
    '  &\\Rightarrow A = \\sqrt{\\frac{2}{L}}',
    '\\end{aligned}',
  ].join('\n');

  const base = (linhasVisiveis) => ({
    id: 502,
    layout: 'coluna',
    square: false,
    category: '',
    number: '1',
    footer: '',
    blocks: [
      { id: 't1', type: 'titulo', data: { titulo: 'Normalização', subtitulo: '', semSubtitulo: true } },
      {
        id: 'eq1',
        type: 'equacao',
        data: { latex, legenda: '', ...(linhasVisiveis !== undefined ? { linhasVisiveis } : {}) },
      },
    ],
  });

  const rTodas = avaliarEntropiaSlide(base(undefined));
  const rCinco = avaliarEntropiaSlide(base(5));
  const rUma = avaliarEntropiaSlide(base(1));
  const rDuas = avaliarEntropiaSlide(base(2));

  assert.equal(rCinco.score, rTodas.score);
  assert.ok(rUma.score < rDuas.score, '1 linha visível deve pesar menos que 2 linhas');
  assert.ok(rDuas.score < rTodas.score, '2 linhas visíveis devem pesar menos que todas as 5');
  assert.ok(rUma.bitsInstantaneos < rTodas.bitsInstantaneos * 0.5, '1/5 linhas deve reduzir fortemente os bits');
  const contribEq = rUma.contribuintes.find((c) => c.blockId === 'eq1');
  assert.ok(
    contribEq?.detalhe.includes('1/5 linhas'),
    `detalhe deve informar fração visível (recebeu: ${contribEq?.detalhe})`,
  );
});

test('código compactado (compacto=true) não conta linhas ocultas nem disputa protagonismo', () => {
  const codigo14 = [
    '# Terceira lei: T = a ** 1.5 (T em anos, a em UA)',
    'planetas = {',
    '    "Mercúrio": 0.387,',
    '    "Vênus": 0.723,',
    '    "Terra": 1.000,',
    '    "Marte": 1.524,',
    '    "Júpiter": 5.203,',
    '    "Saturno": 9.537,',
    '}',
    '',
    'for nome, a in planetas.items():',
    '    T = a ** 1.5',
    '    print(f"{nome:9s} a={a:5.3f} UA  T={T:6.2f} anos")',
  ].join('\n');

  const montarSlide = (compactarSolucao) => ({
    id: 503,
    layout: 'duas-colunas',
    square: false,
    category: '',
    number: '1',
    footer: '',
    grid: {
      colunas: [1, 1],
      linhas: [0.18, 1],
      areas: [
        ['t1', 't1'],
        ['c1', 'c2'],
      ],
    },
    blocks: [
      { id: 't1', type: 'titulo', data: { titulo: 'Calcular períodos com uma potência', subtitulo: '' } },
      {
        id: 'c1',
        type: 'codigo',
        data: { titulo: 'periodos.py', linguagem: 'python', codigo: codigo14, compacto: compactarSolucao },
      },
      {
        id: 'c2',
        type: 'codigo',
        data: { titulo: 'periodos.py', linguagem: 'python', codigo: codigo14, compacto: false },
      },
    ],
  });

  const ambosAbertos = avaliarEntropiaSlide(montarSlide(false));
  const umCompactado = avaliarEntropiaSlide(montarSlide(true));

  assert.ok(
    ambosAbertos.nivel === 'atencao' || ambosAbertos.nivel === 'red-flag',
    `dois códigos abertos devem gerar alerta (score=${ambosAbertos.score}, nivel=${ambosAbertos.nivel})`,
  );
  assert.equal(
    umCompactado.nivel,
    'ok',
    `com 1 código compactado deve ficar sob controle (score=${umCompactado.score})`,
  );
  assert.ok(umCompactado.score < ambosAbertos.score * 0.6, 'compactar deve reduzir fortemente o score');
  assert.ok(
    (umCompactado.tempoVarreduraSeg ?? 0) < (ambosAbertos.tempoVarreduraSeg ?? 0) - 4,
    'linhas ocultas não devem somar ao tempo de varredura',
  );
  assert.ok(
    !umCompactado.sugestoes.some((s) => s.codigo === 'separar-protagonistas'),
    'código compactado não deve disparar guerra de protagonistas',
  );
  const contribOculto = umCompactado.contribuintes.find((c) => c.blockId === 'c1');
  assert.ok(
    contribOculto?.detalhe.includes('código compactado'),
    `detalhe deve sinalizar compactação (recebeu: ${contribOculto?.detalhe})`,
  );
});

test('código com literais homogêneos e termos familiares da aula pesa menos que lógica densa críptica (com monotonicidade)', () => {
  const codigoPlanetas = [
    '# Terceira lei: T = a ** 1.5 (T em anos, a em UA)',
    'planetas = {',
    '    "Mercúrio": 0.387,',
    '    "Vênus": 0.723,',
    '    "Terra": 1.000,',
    '    "Marte": 1.524,',
    '    "Júpiter": 5.203,',
    '    "Saturno": 9.537,',
    '}',
    '',
    'for nome, a in planetas.items():',
    '    T = a ** 1.5',
    '    print(f"{nome:9s} a={a:5.3f} UA  T={T:6.2f} anos")',
  ].join('\n');

  const codigoLogicaCriptica = [
    'def rk4_step(psi_nm, dt_rk4, omega_crit):',
    '    k1_acc = jacobian_inv(psi_nm, omega_crit)',
    '    k2_acc = jacobian_inv(psi_nm + 0.5 * dt_rk4 * k1_acc, omega_crit)',
    '    k3_acc = jacobian_inv(psi_nm + 0.5 * dt_rk4 * k2_acc, omega_crit)',
    '    k4_acc = jacobian_inv(psi_nm + dt_rk4 * k3_acc, omega_crit)',
    '    hess_est = eigen_hess(k1_acc, k2_acc, k3_acc, k4_acc)',
    '    err_norm = bessel_k2(hess_est, dt_rk4)',
    '    if err_norm > 1e-6:',
    '        dt_rk4 = dt_rk4 * 0.5',
    '    psi_next = psi_nm + (dt_rk4 / 6.0) * (k1_acc + 2 * k2_acc + 2 * k3_acc + k4_acc)',
    '    return psi_next, dt_rk4',
  ].join('\n');

  const slideCodigo = (codigo) => ({
    id: 504,
    layout: 'coluna',
    square: false,
    category: '',
    number: '1',
    footer: '',
    blocks: [
      { id: 't1', type: 'titulo', data: { titulo: 'Calcular períodos dos planetas', subtitulo: '' } },
      { id: 'c1', type: 'codigo', data: { titulo: 'exemplo.py', linguagem: 'python', codigo } },
    ],
  });

  const vocabAula = new Map([
    ['mercurio', 2],
    ['venus', 2],
    ['terra', 3],
    ['marte', 3],
    ['jupiter', 2],
    ['saturno', 2],
    ['planetas', 4],
    ['anos', 3],
  ]);

  const rPlanetasSemPriming = avaliarEntropiaSlide(slideCodigo(codigoPlanetas));
  const rPlanetasComPriming = avaliarEntropiaSlide(slideCodigo(codigoPlanetas), { vocabularioAnterior: vocabAula });
  const rLogicaCriptica = avaliarEntropiaSlide(slideCodigo(codigoLogicaCriptica), { vocabularioAnterior: vocabAula });

  assert.ok(
    rPlanetasComPriming.score < rPlanetasSemPriming.score,
    `priming da aula deve aliviar código familiar (${rPlanetasComPriming.score} < ${rPlanetasSemPriming.score})`,
  );
  assert.ok(
    rPlanetasComPriming.score <= rLogicaCriptica.score - 10,
    `dados familiares devem pesar bem menos que lógica críptica (${rPlanetasComPriming.score} vs ${rLogicaCriptica.score})`,
  );

  // Monotonicidade anti-gaming: dicionário gigante de 30 entradas deve crescer monotonicamente
  const dictN = (n) =>
    ['dados = {', ...Array.from({ length: n }, (_, i) => `    "item_${i}": ${(i * 1.1).toFixed(2)},`), '}'].join('\n');
  const r6 = avaliarEntropiaSlide(slideCodigo(dictN(6)));
  const r15 = avaliarEntropiaSlide(slideCodigo(dictN(15)));
  const r30 = avaliarEntropiaSlide(slideCodigo(dictN(30)));
  assert.ok(
    r6.score < r15.score && r15.score < r30.score,
    `monotonicidade quebrada: ${r6.score}, ${r15.score}, ${r30.score}`,
  );
});

test('alertas editoriais orientam a correção e respeitam revelação e escala', () => {
  const avaliar = (blocks, extra = {}) => avaliarEntropiaSlide({ blocks, ...extra });
  const lista = { id: 'l', type: 'lista', data: { itens: ['Medir o tempo', 'Calcular a média', 'Repetir o ensaio'] } };
  const grade = { colunas: [18, 82], linhas: [1], areas: [['l', '.']] };
  const estreita = avaliar([lista], { grid: grade, contentScale: 0.7 });
  assert.equal(estreita.nivel, 'atencao');
  assert.equal(estreita.sugestoes[0].codigo, 'reequilibrar-grade');
  assert.equal(estreita.sugestoes[0].blocoAlvo, 'l');
  assert.equal(avaliar([lista], { contentScale: 0.7 }).nivel, 'ok');

  const item = {
    ...lista,
    data: {
      itens: [
        'Compare o tempo medido em cada volta com o tempo previsto pelo modelo e registre a diferença entre os dois valores no fim de cada ensaio.',
      ],
    },
  };
  assert.deepEqual(
    avaliar([item]).sugestoes.map((s) => s.codigo),
    ['resumir-texto'],
  );
  const indicadores = Array.from({ length: 7 }, (_, i) => ({
    id: 'i' + i,
    type: 'indicador',
    data: { valor: String(i), legenda: 'Massa' },
  }));
  assert.equal(avaliar(indicadores).sugestoes[0].codigo, 'ativar-fragmentacao');
  assert.ok(!avaliar(indicadores, { autoFragment: true }).sugestoes.some((s) => s.codigo === 'ativar-fragmentacao'));

  const latex = String.raw`\begin{aligned}a&=1\\b&=2\\c&=3\\d&=4\\e&=5\end{aligned}`;
  const equacao = { id: 'e', type: 'equacao', data: { latex } };
  assert.equal(avaliar([equacao]).sugestoes[0].codigo, 'quebrar-derivacao');
  assert.equal(avaliar([{ ...equacao, data: { latex, linhasVisiveis: 2 } }]).nivel, 'ok');
  assert.equal(avaliar([{ ...equacao, data: { latex, legenda: 'Valores de cada etapa' } }]).nivel, 'ok');
});

test('termos longos já apresentados não disparam a dica lexical', () => {
  const slide = converterMarkdown(
    '## Espectro\n\nOperadores compactos geram resolventes analíticos cujo espectro discreto determina a evolução unitária do sistema.',
  ).deck.slides[0];
  const novo = avaliarEntropiaSlide(slide, { idioma: 'en-US' });
  assert.equal(novo.sugestoes[0].codigo, 'explicar-termos');
  assert.match(novo.sugestoes[0].titulo, /terms/);
  const anterior = new Map(
    [
      'operadores',
      'compactos',
      'resolventes',
      'analiticos',
      'espectro',
      'discreto',
      'determina',
      'evolucao',
      'unitaria',
    ].map((t) => [t, 1]),
  );
  assert.equal(avaliarEntropiaSlide(slide, { vocabularioAnterior: anterior }).nivel, 'ok');
});

test('captura com instruções simultâneas usa estimativa só enquanto faltam pixels', () => {
  const itens = Array.from({ length: 5 }, (_, i) => 'Confira os valores na linha de número ' + i);
  const slide = {
    blocks: [
      { id: 'f', type: 'figura', data: { imagem: 'a.png', alt: 'Captura de tela' } },
      { id: 'l', type: 'lista', data: { itens } },
    ],
  };
  const r = avaliarEntropiaSlide(slide);
  assert.equal(r.sugestoes[0].codigo, 'separar-imagem');
  const comum = avaliarEntropiaSlide({
    ...slide,
    blocks: [{ id: 'f', type: 'figura', data: { imagem: 'a.png', alt: 'Paisagem' } }, slide.blocks[1]],
  });
  assert.ok(Math.abs(r.componentes.conflito - comum.componentes.conflito - 28) < 0.01);
  const metrica = analisarPixelsRgba(criarSolida(80, 45), 80, 45);
  const medido = avaliarEntropiaSlide(slide, { metricasImagem: new Map([['f', metrica]]) });
  assert.equal(medido.componentes.conflito, comum.componentes.conflito);
  assert.ok(
    !avaliarEntropiaSlide({ ...slide, autoFragment: true }).sugestoes.some((s) => s.titulo.includes('captura')),
  );
});

test('alertas concorrentes, legenda repetida e fonte importada recebem orientações distintas', () => {
  const titulo = { id: 't', type: 'titulo', data: { titulo: 'O período aumenta com o comprimento' } };
  const dica = (...blocks) => avaliarEntropiaSlide({ blocks: [titulo, ...blocks] }).sugestoes[0]?.codigo;
  const aviso = { id: 'a', type: 'caixa', data: { estilo: 'alerta', texto: 'Medir' } };
  assert.equal(dica(aviso, { ...aviso, id: 'b' }), 'priorizar-alerta');
  const fig = { id: 'f', type: 'figura', data: { imagem: 'a.png', legenda: titulo.data.titulo } };
  assert.equal(dica(fig), 'complementar-legenda');
  assert.notEqual(dica({ ...fig, data: { ...fig.data, legenda: 'Escala em segundos' } }), 'complementar-legenda');
  assert.equal(dica({ id: 's', type: 'fonte', data: { codigo: 'x = 1' } }), 'revisar-fonte');
});

test('limita a penalidade de altura ao excesso de carga sem aliviar colunas estreitas', () => {
  const blocks = [
    { id: 'a', type: 'texto', data: { texto: 'Primeira explicação' } },
    { id: 'b', type: 'codigo', data: { codigo: 'print(42)' } },
  ];
  const bitsPorBloco = new Map([
    ['a', 40],
    ['b', 10],
  ]);
  const medir = (grid) => calcularEntropiaEstrutura({ blocks, grid }, { bitsPorBloco });
  const vertical = medir({ colunas: [1], linhas: [1, 4], areas: [['a'], ['b']] });
  const horizontal = medir({ colunas: [1, 4], linhas: [1], areas: [['a', 'b']] });
  // A ocupa 20% da área. Sua parcela seria 10 dos 50 bits, mas contém 40.
  assert.equal(vertical.bitsDesequilibrio, 30);
  const comFigura = calcularEntropiaEstrutura(
    {
      blocks: [blocks[0], { id: 'b', type: 'figura', data: { imagem: 'plot.png' } }],
      grid: { colunas: [1], linhas: [1, 4], areas: [['a'], ['b']] },
    },
    { bitsPorBloco },
  );
  assert.equal(comFigura.bitsDesequilibrio, 92);
  assert.equal(horizontal.bitsDesequilibrio, 92);
  assert.ok(horizontal.bitsAperto > 0);
  assert.equal(medir({ colunas: [1], linhas: [4, 1], areas: [['a'], ['b']] }).bitsDesequilibrio, 0);
});

test('duas linhas de Python com explicações curtas cabem em uma coluna', () => {
  const slide = converterMarkdown(
    [
      '## Converter minutos em segundos',
      'O relógio da bancada mostra minutos, mas o simulador espera a duração em segundos. Cada minuto corresponde a sessenta segundos.',
      '```python\nminutos = 3\nsegundos = minutos * 60\n```',
      'A nova variável guarda cento e oitenta segundos. A duração física continua igual depois da mudança de unidade.',
    ].join('\n\n'),
  ).deck.slides[0];
  assert.ok(slide.blocks.some((b) => b.type === 'codigo'));
  assert.equal(avaliarEntropiaSlide(slide).nivel, 'ok');
});

test('tabela categórica densa pede simplificação sem gráfico numérico', () => {
  const tabela = [
    '## Comparação de métodos',
    '',
    '| Método | Tempo | Estável | Memória |',
    '|---|---|---|---|',
    ...Array.from({ length: 9 }, (_, i) => '| Método ' + i + ' | O(n log n) | Sim | Linear |'),
  ];
  const slide = converterMarkdown(tabela.join('\n')).deck.slides[0];
  const r = avaliarEntropiaSlide(slide);
  assert.equal(r.nivel, 'red-flag');
  assert.ok(r.sugestoes.some((s) => s.codigo === 'simplificar-tabela'));
  assert.ok(!r.sugestoes.some((s) => s.codigo === 'converter-tabela-grafico'));
});

test('quebras no arquivo LaTeX não criam linhas projetadas nem alertas extras', () => {
  function medir(latex) {
    const r = avaliarEntropiaSlide({
      id: 502,
      layout: 'coluna',
      blocks: [
        { id: 't', type: 'titulo', data: { titulo: 'Exemplo', semSubtitulo: true } },
        { id: 'e', type: 'equacao', data: { latex } },
      ],
    });
    return [r.componentes, r.bitsInstantaneos, r.score, r.nivel, r.sugestoes.map((s) => s.codigo)];
  }
  const compacta = '\\begin{aligned}x&=1\\\\y&=2\\\\z&=3\\\\u&=4\\\\v&=5\\end{aligned}';
  const formatada = compacta.replaceAll('&', '&\n').replaceAll('=', '=\r\n');
  assert.deepEqual(medir(formatada), medir(compacta));
  assert.deepEqual(medir('x=\na+\nb'), medir('x=a+b'));
  const matriz = '\\begin{bmatrix}\n1&2\\\\\n3&4\n\\end{bmatrix}';
  const info = calcularEntropiaTextoBloco({ type: 'equacao', data: { latex: matriz } });
  assert.match(info.detalhe, /2 linhas/);
});

test('recuos no LaTeX não criam competição entre duas equações nos cortes de 75 e 85', () => {
  const longa = Array.from({ length: 14 }, (_, i) => 'a_{' + i + '}x^{' + i + '}').join('+') + '=0';
  function medir(latex) {
    const r = avaliarEntropiaSlide({
      id: 2,
      layout: 'coluna',
      blocks: [
        { type: 'titulo', id: 't', data: { titulo: 'Como variam as raízes do polinômio?', semSubtitulo: true } },
        { type: 'equacao', id: 'a', data: { latex } },
        { type: 'equacao', id: 'b', data: { latex: longa } },
      ],
    });
    return { ...r.componentes, score: r.score, nivel: r.nivel, dicas: r.sugestoes.map((s) => s.codigo) };
  }
  const curta = 'x^2+3x+2=0';
  const base = medir(curta);
  for (const n of [74, 75, 84, 85, 100]) {
    assert.deepEqual(medir(curta.replace('=', ' '.repeat(n - curta.length) + '=')), base);
  }
  assert.ok(medir(longa).conflito > base.conflito);
});

test('níveis do deck: recalcular só o que mudou dá o mesmo que recalcular tudo', () => {
  const frase = 'A heterocedasticidade idiossincrática compromete inferências paramétricas convencionais frequentemente utilizadas.';
  const slide = (id, ...blocos) => ({
    id,
    layout: 'stack',
    blocks: blocos.map((b, i) => ({ id: id * 10 + i, ...b })),
    grid: { base: 'stack', colunas: [1], linhas: blocos.map(() => 1), areas: blocos.map((_, i) => [id * 10 + i]) },
  });
  const slides = [
    slide(1, { type: 'titulo', data: { titulo: 'Aula', subtitulo: '' } }),
    slide(2, { type: 'texto', data: { texto: frase } }),
    slide(3, { type: 'codigo', data: { codigo: 'jacobianMatrix = rungeKutta4(estadoInicial)\n'.repeat(12) } }),
    slide(4, { type: 'lista', data: { titulo: 'Itens', itens: ['um', 'dois'] } }),
  ];
  const completo = () =>
    slides.map((s, i) =>
      avaliarEntropiaSlide(s, {
        idioma: 'pt-BR',
        escalaConteudo: 1,
        vocabularioAnterior: i > 0 ? acumularVocabularioAnterior(slides, i) : undefined,
      }).nivel,
    );
  const niveisDoDeck = criarAvaliadorDeNiveis();
  const incremental = () => {
    const niveis = niveisDoDeck(slides, { idioma: 'pt-BR', escalaConteudo: 1 });
    return slides.map((s) => niveis.get(s.id) ?? 'ok');
  };
  assert.deepEqual(incremental(), completo());
  // O título do primeiro slide passa a apresentar os termos usados depois.
  slides[0].blocks[0].data.titulo = frase + ' jacobian matrix runge kutta estado inicial';
  assert.deepEqual(incremental(), completo());
  slides[3].blocks[0].data.itens = Array(30).fill(frase);
  assert.deepEqual(incremental(), completo());
  slides.splice(0, 1);
  assert.deepEqual(incremental(), completo());
});
