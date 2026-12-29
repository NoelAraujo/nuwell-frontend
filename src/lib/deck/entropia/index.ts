import { contrastRatio } from '../../block-studio/cores.ts';
import type { Block, BlockId, Slide } from '../../types.ts';
import { diagnosticarSlide } from './diagnosticos.ts';
import { avaliarEstadosFragmentacao, calcularEntropiaEstrutura, calcularGeometriaGrade } from './estrutura.ts';
import { calcularEntropiaVisualBloco } from './imagem.ts';
import { normalizarPalavraLexical } from './lexicoFrequencia.ts';
import {
  classificarArquetipoSlide,
  LIMIARES_POR_ARQUETIPO,
  slideTemAncoraVisual,
  type ContribuicaoBloco,
  type MetricasImagemEntropia,
  type NivelAlertaEntropia,
  type ResultadoEntropiaSlide,
} from './modelo.ts';
import { avaliarOratoriaEDesign, type ResultadoOratoriaDesign } from './oratoria.ts';
import { gerarSugestoes } from './sugestoes.ts';
import { calcularEntropiaTextoBloco, calcularLixTexto, limparFormatacaoInline } from './texto.ts';

export * from './modelo.ts';
export * from './texto.ts';
export * from './imagem.ts';
export * from './estrutura.ts';
export * from './lexicoFrequencia.ts';
export * from './oratoria.ts';
export * from './sugestoes.ts';
export * from './otimizadorGuloso.ts';

export interface OpcoesAvaliacaoEntropia {
  idioma?: 'pt-BR' | 'en-US';
  /**
   * Métricas visuais de imagem (via canvas) indexadas por `block.id`
   * (ou `${block.id}:antes` / `${block.id}:depois` para blocos `comparacao`).
   */
  metricasImagem?: ReadonlyMap<BlockId, MetricasImagemEntropia>;
  /** Escala de conteúdo ativa (ex.: 1.5 = 150%). Ampliação reduz o respiro disponível. */
  escalaConteudo?: number;
  /** Quando true (Modo Fonte ao Vivo), sugestões orientam edições diretas em Markdown/LaTeX. */
  somenteLeitura?: boolean;
  /** Vocabulário acumulado dos slides anteriores (palavra → contagem) para calcular D_JS inter-slide. */
  vocabularioAnterior?: ReadonlyMap<string, number>;
}

type ContribuicaoBruta = Omit<ContribuicaoBloco, 'percentual'>;

// Normalizar as palavras é a parte cara; o mesmo texto dá sempre o mesmo resultado.
const termosPorTexto = new Map<string, ReadonlyMap<string, number>>();
const LIMITE_DE_TEXTOS = 2000;

export function coletarTermosSlide(slide: Slide): ReadonlyMap<string, number> {
  const textos: string[] = [];
  for (const b of slide.blocks) {
    if (b.type === 'titulo') textos.push(b.data.titulo, b.data.subtitulo);
    else if (b.type === 'texto') textos.push(b.data.texto);
    else if (b.type === 'lista') textos.push(b.data.titulo, ...(b.data.itens ?? []));
    else if (b.type === 'caixa') textos.push(b.data.titulo, b.data.texto);
    else if (b.type === 'citacao') textos.push(b.data.texto);
    else if (b.type === 'equacao' || b.type === 'figura') textos.push(b.data.legenda);
    else if (b.type === 'tabela') textos.push(...(b.data.cabecalhos ?? []), ...(b.data.linhas ?? []).flat());
  }
  const junto = textos.filter(Boolean).join(' ');
  const pronto = termosPorTexto.get(junto);
  if (pronto) return pronto;
  const mapa = new Map<string, number>();
  const limpo = limparFormatacaoInline(junto.replace(/\$[^$]+\$/g, ' ')).replace(/[^\p{L}\p{N}]+/gu, ' ');
  for (const raw of limpo.split(/\s+/)) {
    const w = normalizarPalavraLexical(raw);
    if (w.length >= 3) mapa.set(w, (mapa.get(w) ?? 0) + 1);
  }
  if (termosPorTexto.size >= LIMITE_DE_TEXTOS) termosPorTexto.clear();
  termosPorTexto.set(junto, mapa);
  return mapa;
}

/**
 * Acumula o vocabulário normalizado de todos os slides anteriores (`0 .. indiceAtual - 1`)
 * de um deck, para uso em novidade inter-slide ($D_{\mathrm{JS}}$) e *priming* de código.
 */
export function acumularVocabularioAnterior(slides: readonly Slide[], indiceAtual: number): Map<string, number> {
  const acumulado = new Map<string, number>();
  const limite = Math.min(indiceAtual, slides.length);
  for (let i = 0; i < limite; i++) {
    const termos = coletarTermosSlide(slides[i]!);
    for (const [w, qtd] of termos) {
      acumulado.set(w, (acumulado.get(w) ?? 0) + qtd);
    }
  }
  return acumulado;
}

/**
 * Calcula a Divergência de Jensen-Shannon temporal D_JS(P_t || P_{1..t-1}) em bits (0..1)
 * entre o vocabulário do slide atual e o acumulado dos slides anteriores da mesma aula.
 */
export function calcularNovidadeInterSlide(slide: Slide, vocabularioAnterior: ReadonlyMap<string, number>): number {
  const atual = coletarTermosSlide(slide);
  if (atual.size === 0 || vocabularioAnterior.size === 0) return 0;
  let totA = 0;
  let totP = 0;
  for (const c of atual.values()) totA += c;
  for (const c of vocabularioAnterior.values()) totP += c;
  if (totA === 0 || totP === 0) return 0;

  const vocab = new Set<string>([...atual.keys(), ...vocabularioAnterior.keys()]);
  let js = 0;
  for (const w of vocab) {
    const p = (atual.get(w) ?? 0) / totA;
    const q = (vocabularioAnterior.get(w) ?? 0) / totP;
    const m = 0.5 * (p + q);
    if (p > 0) js += 0.5 * p * Math.log2(p / m);
    if (q > 0) js += 0.5 * q * Math.log2(q / m);
  }
  return Number(Math.max(0, Math.min(1, js)).toFixed(3));
}

/**
 * Impedância contínua de canal (Shannon–Hartley / Legge 1987): sob contraste r < 4.5:1,
 * a capacidade de leitura cai como log2(r) / log2(4.5), elevando o custo por bit textual.
 */
function calcularImpedanciaContraste(
  bloco: Block,
  slide: Slide,
  bitsTexto: number,
  en: boolean,
): { fator: number; detalhe: string; baixoContraste: boolean } {
  const corTexto = bloco.aparencia?.corTexto?.trim().toLowerCase();
  const corFundo = bloco.aparencia?.corFundo?.trim().toLowerCase();
  if ((!corTexto && !corFundo) || bitsTexto <= 0) return { fator: 1, detalhe: '', baixoContraste: false };
  const fg = corTexto || '#0f172a';
  const bg = corFundo || slide.fundo?.cor?.trim().toLowerCase() || '#ffffff';
  const ratio = contrastRatio(fg, bg);
  if (ratio >= 4.5) return { fator: 1, detalhe: '', baixoContraste: false };
  const fator = Math.min(8, Math.pow(Math.log2(4.5) / Math.log2(Math.max(1.12, ratio)), 1.25));
  const detalhe = en ? ` · contrast ${ratio.toFixed(1)}:1` : ` · contraste ${ratio.toFixed(1)}:1`;
  return { fator, detalhe, baixoContraste: true };
}

function avaliarBlocosDoSlide(
  slide: Slide,
  areaPorBloco: ReadonlyMap<BlockId, number>,
  termosFamiliares: ReadonlySet<string>,
  metricasMapa: ReadonlyMap<BlockId, MetricasImagemEntropia> | undefined,
  fatorImagemFocoUnico: number,
  en: boolean,
) {
  let somaTexto = 0;
  let somaImagem = 0;
  const bitsPorBloco = new Map<BlockId, number>();
  const blocosBaixoContraste: BlockId[] = [];
  const contribuicoesBrutas: ContribuicaoBruta[] = [];

  for (const bloco of slide.blocks) {
    const areaRelativa = areaPorBloco.get(bloco.id);
    const areaArredondada = areaRelativa !== undefined ? Math.round(areaRelativa * 100) / 100 : undefined;
    const resTexto = calcularEntropiaTextoBloco(bloco, termosFamiliares);
    const contraste = calcularImpedanciaContraste(bloco, slide, resTexto.bits, en);
    if (contraste.baixoContraste) blocosBaixoContraste.push(bloco.id);

    const bitsTextoBloco = resTexto.bits * contraste.fator;
    const metricasAntes =
      bloco.type === 'comparacao'
        ? (metricasMapa?.get(`${bloco.id}:antes`) ?? metricasMapa?.get(`${bloco.id}:inicial`))
        : undefined;
    const metricasDepois =
      bloco.type === 'comparacao'
        ? (metricasMapa?.get(`${bloco.id}:depois`) ?? metricasMapa?.get(`${bloco.id}:revelada`))
        : undefined;
    const resVisual = calcularEntropiaVisualBloco(bloco, metricasMapa?.get(bloco.id), {
      areaRelativa,
      metricasAntes,
      metricasDepois,
    });
    const bitsImg = resVisual.bits * fatorImagemFocoUnico;

    somaTexto += bitsTextoBloco;
    somaImagem += bitsImg;
    bitsPorBloco.set(bloco.id, bitsTextoBloco + bitsImg);

    if (bitsTextoBloco > 0) {
      contribuicoesBrutas.push({
        blockId: bloco.id,
        tipo: bloco.type,
        dimensao: 'texto',
        bits: bitsTextoBloco,
        detalhe: `${resTexto.detalhe}${contraste.detalhe}`,
        areaRelativa: areaArredondada,
      });
    }
    if (bitsImg > 0) {
      contribuicoesBrutas.push({
        blockId: bloco.id,
        tipo: bloco.type,
        dimensao: 'imagem',
        bits: bitsImg,
        detalhe: resVisual.detalhe,
        areaRelativa: areaArredondada,
      });
    }
  }

  return { somaTexto, somaImagem, bitsPorBloco, blocosBaixoContraste, contribuicoesBrutas };
}

function avaliarConflitoVisualETextual(
  slide: Slide,
  somaImagem: number,
  somaTexto: number,
  metricasImagem: ReadonlyMap<BlockId, MetricasImagemEntropia> | undefined,
) {
  let conflitoExtra = 0;
  let temImagemOffTopic = false;
  // Sem pixels, só presumir competição quando o autor identifica uma captura
  // e há instruções extensas visíveis de uma vez. Não acumular os dois critérios.
  const listaDeInstrucoes =
    !slide.autoFragment &&
    slide.blocks.find(
      (b) =>
        b.type === 'lista' &&
        (b.data.itens?.length ?? 0) >= 5 &&
        b.data.itens.join(' ').trim().split(/\s+/).length >= 35,
    );
  const capturaComInstrucoes =
    listaDeInstrucoes &&
    slide.blocks.some(
      (b) =>
        b.type === 'figura' &&
        !metricasImagem?.has(b.id) &&
        /\b(?:print|screenshot|captura de (?:tela|ecrã))(?=\P{L}|$)/iu.test([b.data.alt, b.data.legenda].join(' ')),
    );
  if ((somaImagem >= 65 && somaTexto >= 75) || capturaComInstrucoes) conflitoExtra += 28;
  if (metricasImagem) {
    for (const b of slide.blocks) {
      const m = metricasImagem.get(b.id);
      if (m?.probOffTopic !== undefined && m.probOffTopic >= 0.65) {
        conflitoExtra += 34;
        temImagemOffTopic = true;
        break;
      }
    }
  }
  return { conflitoExtra, temImagemOffTopic, listaDeInstrucoes, capturaComInstrucoes: Boolean(capturaComInstrucoes) };
}

/**
 * Curva em U para escala tipográfica efetiva (global × slide.contentScale):
 * - 0.90..1.10: faixa neutra (1.0)
 * - > 1.10: ampliação consome respiro e aperta a grade (+26% em 150%)
 * - < 0.90: fonte reduzida demais compromete leitura em projeção (+18% em 70%)
 */
function calcularFatorEscalaTipografica(escala: number): number {
  if (escala > 1.1) return 1 + (escala - 1.1) * 0.65;
  if (escala < 0.9) return 1 + (0.9 - escala) * 0.9;
  return 1;
}

function anexarContribuicoesGlobais(
  contribuicoesBrutas: ContribuicaoBruta[],
  slide: Slide,
  est: ReturnType<typeof calcularEntropiaEstrutura>,
  orat: ResultadoOratoriaDesign,
  bitsOratoriaPonderado: number,
  bitsConflito: number,
  conflitoExtra: number,
  temImagemOffTopic: boolean,
  en: boolean,
): void {
  if (est.bitsEstrutura > 0) {
    const detalheAperto =
      est.bitsDesequilibrio >= 15
        ? en
          ? ', unbalanced layout'
          : ', grade desequilibrada'
        : est.blocosEspremidos.length > 0
          ? en
            ? `, ${est.blocosEspremidos.length} cramped`
            : `, ${est.blocosEspremidos.length} espremido${est.blocosEspremidos.length > 1 ? 's' : ''}`
          : '';
    contribuicoesBrutas.push({
      blockId: '',
      tipo: 'estrutura',
      dimensao: 'estrutura',
      bits: est.bitsEstrutura,
      detalhe: en
        ? `layout (${slide.blocks.length} blocks · ${est.tiposDistintos} types${detalheAperto})`
        : `grade (${slide.blocks.length} blocos · ${est.tiposDistintos} tipos${detalheAperto})`,
    });
  }

  if (bitsConflito > 0) {
    const detalheConflito = temImagemOffTopic
      ? en
        ? 'off-topic image (seductive detail)'
        : 'imagem fora do tema (detalhe sedutor)'
      : orat.resumoMotivo && bitsOratoriaPonderado >= est.bitsConflito
        ? orat.resumoMotivo
        : conflitoExtra > 0 && est.blocosPesados >= 2
          ? en
            ? 'dense blocks + busy visual competing'
            : 'blocos densos e visual competindo'
          : conflitoExtra > 0
            ? en
              ? 'busy visual competing with dense text'
              : 'imagem densa competindo com texto'
            : en
              ? `${est.blocosPesados} dense blocks competing`
              : `${est.blocosPesados} blocos densos competindo`;
    contribuicoesBrutas.push({
      blockId: '',
      tipo: 'conflito',
      dimensao: 'conflito',
      bits: bitsConflito,
      detalhe: detalheConflito,
    });
  }
}

/**
 * Avalia a `nuwell-entropy` de um slide completo, retornando pontuação em escala aberta,
 * nível de alerta, decomposição por dimensão, ranking completo de contribuintes (somando ~100%)
 * e sugestões acionáveis.
 */
export function avaliarEntropiaSlide(slide: Slide, opcoes: OpcoesAvaliacaoEntropia = {}): ResultadoEntropiaSlide {
  const idioma = opcoes.idioma ?? 'pt-BR';
  const en = idioma === 'en-US';
  const arquetipo = classificarArquetipoSlide(slide);
  const limiares = LIMIARES_POR_ARQUETIPO[arquetipo];
  const escalaGlobal =
    opcoes.escalaConteudo !== undefined && Number.isFinite(opcoes.escalaConteudo) ? opcoes.escalaConteudo : 1;
  const escalaLocal = slide.contentScale !== undefined && Number.isFinite(slide.contentScale) ? slide.contentScale : 1;
  const escala = Math.max(0.5, Math.min(2.5, escalaGlobal * escalaLocal));
  const geometria = calcularGeometriaGrade(slide);

  // Imagem sozinha (capa ou foco-unico) tem peso visual reduzido porque é o único foco de atenção
  const fatorImagemFocoUnico = arquetipo === 'capa' || arquetipo === 'foco-unico' ? 0.55 : 1.0;

  // Termos já ancorados na aula (slides anteriores) ou no próprio slide (título, caixas, tabelas...)
  const termosFamiliares = new Set<string>(coletarTermosSlide(slide).keys());
  if (opcoes.vocabularioAnterior) {
    for (const w of opcoes.vocabularioAnterior.keys()) termosFamiliares.add(normalizarPalavraLexical(w));
  }

  const avalBlocos = avaliarBlocosDoSlide(
    slide,
    geometria.areaPorBloco,
    termosFamiliares,
    opcoes.metricasImagem,
    fatorImagemFocoUnico,
    en,
  );
  let { somaTexto } = avalBlocos;
  const { somaImagem, bitsPorBloco, blocosBaixoContraste, contribuicoesBrutas } = avalBlocos;

  const est = calcularEntropiaEstrutura(slide, { bitsPorBloco, geometria });
  const orat = avaliarOratoriaEDesign(slide, idioma);

  // Crédito de sinalização seletiva (Mayer): reduz levemente o custo de leitura
  if (orat.creditoSinalizacao > 0 && somaTexto > 0) {
    somaTexto = Math.max(0, somaTexto - orat.creditoSinalizacao);
  }

  const { conflitoExtra, temImagemOffTopic, listaDeInstrucoes, capturaComInstrucoes } = avaliarConflitoVisualETextual(
    slide,
    somaImagem,
    somaTexto,
    opcoes.metricasImagem,
  );
  const bitsOratoriaPonderado = orat.bitsOratoria * 0.65;
  const bitsConflito = est.bitsConflito + conflitoExtra + bitsOratoriaPonderado;

  anexarContribuicoesGlobais(
    contribuicoesBrutas,
    slide,
    est,
    orat,
    bitsOratoriaPonderado,
    bitsConflito,
    conflitoExtra,
    temImagemOffTopic,
    en,
  );

  const frag = avaliarEstadosFragmentacao(slide, bitsPorBloco, est.bitsEstrutura, bitsConflito);
  const fatorEscala = calcularFatorEscalaTipografica(escala);
  const bitsTotais = (somaTexto + somaImagem + est.bitsEstrutura + bitsConflito) * fatorEscala;
  const bitsInstantaneos = frag.bitsPico * fatorEscala;
  const bitsMediaEtapas = frag.bitsMedia * fatorEscala;

  // Escala aberta (sem truncamento rígido em 120) para preservar ordenação nos extremos
  const score = Math.round((bitsInstantaneos / limiares.bitsReferencia) * 100);
  const temAncoraVisual = slideTemAncoraVisual(slide);
  let nivel: NivelAlertaEntropia =
    score >= limiares.redFlag
      ? 'red-flag'
      : score >= limiares.atencao
        ? 'atencao'
        : limiares.minimo > 0 && score < limiares.minimo && !temAncoraVisual && slide.blocks.length > 0
          ? 'simples'
          : 'ok';
  // Uma lista de dois ou mais itens é aula, não slide vazio. O pico da revelação
  // pode cair abaixo do mínimo de conteúdo (B10) sem o slide ser subestimulado.
  if (nivel === 'simples' && orat.listaComEtapas) nivel = 'ok';

  const diagnosticos = diagnosticarSlide(slide, orat, geometria.larguraPorBloco, escala, opcoes.vocabularioAnterior, en);
  if (capturaComInstrucoes && listaDeInstrucoes) {
    diagnosticos.unshift({
      codigo: 'separar-imagem',
      titulo: en ? 'Separate the screenshot from the instructions' : 'Separar a captura das instruções',
      descricao: en
        ? 'Show the screenshot first, then reveal the steps one at a time.'
        : 'Mostre a captura primeiro e revele as instruções uma de cada vez.',
      blocoAlvo: listaDeInstrucoes.id,
    });
  }
  const alertaEditorial =
    (nivel === 'ok' || nivel === 'simples') && (blocosBaixoContraste.length > 0 || diagnosticos.length > 0);
  if (alertaEditorial) nivel = 'atencao';

  const denominador = Math.max(1, somaTexto + somaImagem + est.bitsEstrutura + bitsConflito);
  const contribuintes: ContribuicaoBloco[] = contribuicoesBrutas
    .sort((a, b) => b.bits - a.bits)
    .map((item) => ({
      ...item,
      bits: Math.round(item.bits * 10) / 10,
      percentual: Math.round((item.bits / denominador) * 100),
    }));

  const sugestoes = gerarSugestoes(slide, contribuintes, nivel, est.bitsEstrutura, bitsConflito, {
    idioma,
    somenteLeitura: opcoes.somenteLeitura,
    diagnosticos,
    alertaEditorial,
    blocosEspremidos: est.blocosEspremidos,
    score,
    sugerirMoverParaNotas: orat.sugerirMoverParaNotas,
    tempoVarreduraSeg: orat.tempoVarreduraSeg,
    objetosSimultaneos: orat.objetosSimultaneos,
    protagonistas: orat.protagonistas,
    bitsDesequilibrio: est.bitsDesequilibrio,
    blocosBaixoContraste,
  });

  const textoCorridoSlide = slide.blocks
    .filter((b) => b.type === 'texto' || b.type === 'caixa' || b.type === 'citacao')
    .map((b) => b.data.texto)
    .join(' ');
  const lixLegibilidade =
    textoCorridoSlide.trim().split(/\s+/).length >= 12 ? calcularLixTexto(textoCorridoSlide) : undefined;
  const novidadeInterSlide = opcoes.vocabularioAnterior
    ? calcularNovidadeInterSlide(slide, opcoes.vocabularioAnterior)
    : undefined;

  return {
    arquetipo,
    score,
    bitsTotais: Math.round(bitsTotais * 10) / 10,
    bitsInstantaneos: Math.round(bitsInstantaneos * 10) / 10,
    etapasFragmentacao: frag.etapas,
    bitsMediaEtapas: Math.round(bitsMediaEtapas * 10) / 10,
    respiroGrade: Math.round(est.respiroGrade * 100) / 100,
    tempoVarreduraSeg: orat.tempoVarreduraSeg,
    objetosSimultaneos: orat.objetosSimultaneos,
    ehSlidument: orat.ehSlidument,
    temAncoraVisual,
    ...(lixLegibilidade !== undefined ? { lixLegibilidade } : {}),
    ...(novidadeInterSlide !== undefined ? { novidadeInterSlide } : {}),
    nivel,
    componentes: {
      texto: Math.round(somaTexto * 10) / 10,
      imagem: Math.round(somaImagem * 10) / 10,
      estrutura: Math.round(est.bitsEstrutura * 10) / 10,
      conflito: Math.round(bitsConflito * 10) / 10,
    },
    contribuintes,
    sugestoes,
  };
}
