/**
 * Particionamento contíguo de texto/lista. O custo visual aproxima o espaço
 * ocupado; o custo sintático conta palavras e marcadores de oração. São
 * heurísticas para ordenar propostas, não uma análise gramatical validada.
 */

export type IdiomaParticao = 'pt-BR' | 'en-US';

export interface ResultadoParticao<T> {
  grupos: T[][];
  /** Maior carga relativa (1 = média ideal); métrica proxy, sem unidade física. */
  cargaMaxima: number;
  /** Soma dos sinais léxicos de dependência em todas as fronteiras escolhidas. */
  riscoDeCoesao: number;
}

export interface CargaUnidade {
  visual: number;
  sintatica: number;
}

interface Estado {
  risco: number;
  dispersaoVisual: number;
  dispersaoSintatica: number;
  cortes: number[];
}

/** Diferença abaixo da qual duas métricas em ponto flutuante contam como empate. */
const TOLERANCIA = 1e-9;

const MARCADORES_ORACAO: Record<IdiomaParticao, RegExp> = {
  'pt-BR':
    /\b(?:que|porque|embora|quando|enquanto|conforme|caso|se|como|para\s+que|desde\s+que|antes\s+que|depois\s+que|ainda\s+que|uma\s+vez\s+que|apesar\s+de|visto\s+que)\b/giu,
  'en-US':
    /\b(?:that|because|although|when|while|whereas|unless|if|since|as|so\s+that|before|after|even\s+though|once)\b/giu,
};

const MARCADORES_CONDICAO_EXCECAO: Record<IdiomaParticao, RegExp> = {
  'pt-BR': /\b(?:se|caso|exceto|a menos que|desde que|a não ser que|somente se)\b/giu,
  'en-US': /\b(?:if|unless|except|except when|only if|provided that|as long as)\b/giu,
};

const MARCADORES_NEGACAO: Record<IdiomaParticao, RegExp> = {
  'pt-BR': /\b(?:não|nunca|nem|jamais|nenhum|nenhuma|sem)\b/giu,
  'en-US': /\b(?:not|never|neither|no|none|without)\b/giu,
};

const CONECTIVOS_DE_DEPENDENCIA: Record<IdiomaParticao, RegExp> = {
  'pt-BR':
    /^(?:portanto|por isso|consequentemente|contudo|porém|entretanto|mas|além disso|assim|nesse sentido|em seguida|por outro lado|porque|pois|logo|todavia)\b/iu,
  'en-US':
    /^(?:therefore|as a result|consequently|however|but|moreover|thus|in this sense|then|on the other hand|because|since|so|yet)\b/iu,
};

const REFERENCIAS: Record<IdiomaParticao, RegExp> = {
  'pt-BR':
    /^(?:isso|isto|aquilo|esse|essa|esses|essas|este|esta|estes|estas|aquele|aquela|ele|ela|eles|elas|seu|sua|seus|suas|tal|tais|o mesmo|a mesma)\b/iu,
  'en-US': /^(?:this|that|these|those|it|they|he|she|its|their|such|the same)\b/iu,
};

const CONDICIONAIS_NO_INICIO: Record<IdiomaParticao, RegExp> = {
  'pt-BR': /^(?:se|caso|quando|enquanto|exceto|salvo|desde que|a menos que|a não ser que)\b/iu,
  'en-US': /^(?:if|unless|when|while|except|provided that|as long as)\b/iu,
};

const CAUDA_INCOMPLETA: Record<IdiomaParticao, RegExp> = {
  'pt-BR': /(?:[,;:]|\b(?:que|de|do|da|dos|das|para|por|com|em|no|na|nos|nas|e|ou|mas|se|porque))\s*["'»”’)]*$/iu,
  'en-US': /(?:[,;:]|\b(?:that|of|to|for|with|in|on|and|or|but|if|because|although))\s*["'»”’)]*$/iu,
};

function ocorrencias(texto: string, regex: RegExp): number {
  regex.lastIndex = 0;
  return [...texto.matchAll(regex)].length;
}

function palavras(texto: string): string[] {
  return texto.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) ?? [];
}

function cargaDaUnidade(texto: string, idioma: IdiomaParticao): CargaUnidade {
  const limpo = texto.replace(/\s+/gu, ' ').trim();
  const totalPalavras = palavras(limpo).length;
  const marcadoresOracao = ocorrencias(limpo, MARCADORES_ORACAO[idioma]);
  const condicoesOuExcecoes = ocorrencias(limpo, MARCADORES_CONDICAO_EXCECAO[idioma]);
  const negacoes = ocorrencias(limpo, MARCADORES_NEGACAO[idioma]);
  const pontuacaoDeOracao = ocorrencias(limpo, /[,;:—]/gu);
  return {
    visual: Math.max(1, [...limpo].length),
    // A unidade adicional torna uma oração subordinada, condição/exceção ou
    // negação visível ao balanceamento sem fingir ser uma árvore sintática.
    sintatica: Math.max(
      1,
      totalPalavras + 2 * marcadoresOracao + 2 * condicoesOuExcecoes + negacoes + pontuacaoDeOracao,
    ),
  };
}

/** Sinais que alimentam o particionador, expostos para auditoria e oráculos. */
export function estimarCargaUnidade(texto: string, idioma: IdiomaParticao = 'pt-BR'): Readonly<CargaUnidade> {
  return cargaDaUnidade(texto, idioma);
}

/**
 * Penalidade explicável entre unidades vizinhas. Quanto maior, menos desejável
 * a fronteira. Uma fronteira arriscada continua disponível se K a exigir.
 */
export function medirRiscoFronteira(esquerda: string, direita: string, idioma: IdiomaParticao = 'pt-BR'): number {
  const fim = esquerda.trim();
  const inicio = direita.trim();
  if (!fim || !inicio) return Number.POSITIVE_INFINITY;

  let risco = 0;
  if (/[,:;—-]["'»”’)]*$/u.test(fim)) risco += 20;
  const fimSemPontuacaoFinal = fim.replace(/[.!?…]["'»”’)}\]]*$/u, '').trimEnd();
  if (CAUDA_INCOMPLETA[idioma].test(fimSemPontuacaoFinal)) risco += 24;
  if (CONDICIONAIS_NO_INICIO[idioma].test(inicio)) risco += 18;
  if (CONECTIVOS_DE_DEPENDENCIA[idioma].test(inicio)) risco += 12;
  if (REFERENCIAS[idioma].test(inicio)) risco += 10;
  // Segmentação de sentença normalmente termina em pontuação. Se não terminar,
  // a fronteira pode ter sido criada por parágrafo ou texto mal pontuado.
  if (!/[.!?…]["'»”’)}\]]*$/u.test(fim)) risco += 8;
  return risco;
}

type ConstrutorSegmenter = new (
  locales?: string | string[],
  options?: { granularity: 'sentence' },
) => { segment(input: string): Iterable<{ segment: string }> };

/** Divide cada parágrafo em frases reconhecidas, preservando todos os bytes e
 * os delimitadores originais. Retorna null se não puder reconstruir a entrada. */
export function segmentarTexto(texto: string, idioma: IdiomaParticao): string[] | null {
  if (!texto.trim()) return null;
  const construtor = (Intl as unknown as { Segmenter?: ConstrutorSegmenter }).Segmenter;
  const segmenter = construtor ? new construtor(idioma, { granularity: 'sentence' }) : null;
  const partes = texto.split(/(\r\n\r\n|\n\n)/u);
  const unidades: string[] = [];

  for (let indice = 0; indice < partes.length; indice += 2) {
    const paragrafo = partes[indice] ?? '';
    const separador = partes[indice + 1] ?? '';
    if (!paragrafo.trim()) return null;
    const frases = segmenter ? [...segmenter.segment(paragrafo)].map((item) => item.segment) : [paragrafo];
    if (!frases.length || frases.join('') !== paragrafo || frases.some((frase) => !frase.trim())) return null;
    frases[frases.length - 1] = `${frases.at(-1)!}${separador}`;
    unidades.push(...frases);
  }
  return unidades.length > 1 && unidades.join('') === texto ? unidades : null;
}

function compararCortes(a: readonly number[], b: readonly number[]): number {
  const tamanho = Math.min(a.length, b.length);
  for (let indice = 0; indice < tamanho; indice++) {
    if (a[indice] !== b[indice]) return a[indice]! - b[indice]!;
  }
  return a.length - b.length;
}

function melhorEstado(a: Estado | undefined, b: Estado): boolean {
  if (!a) return true;
  if (Math.abs(a.risco - b.risco) > TOLERANCIA) return b.risco < a.risco;
  if (Math.abs(a.dispersaoVisual - b.dispersaoVisual) > TOLERANCIA) return b.dispersaoVisual < a.dispersaoVisual;
  if (Math.abs(a.dispersaoSintatica - b.dispersaoSintatica) > TOLERANCIA)
    return b.dispersaoSintatica < a.dispersaoSintatica;
  return compararCortes(a.cortes, b.cortes) < 0;
}

/**
 * Procura uma partição contígua globalmente ótima para K slides. A primeira
 * etapa minimiza a maior carga relativa visual/sintática; a segunda escolhe,
 * entre os ótimos, as fronteiras de menor risco e menor dispersão.
 */
export function particionarUnidades<T extends string>(
  unidades: readonly T[],
  quantidade: number,
  idioma: IdiomaParticao = 'pt-BR',
  maxUnidadesPorGrupo = Number.POSITIVE_INFINITY,
): ResultadoParticao<T> | null {
  const n = unidades.length;
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > n || !(maxUnidadesPorGrupo >= 1)) return null;

  const cargas = unidades.map((unidade) => cargaDaUnidade(unidade, idioma));
  const prefixoVisual = [0];
  const prefixoSintatico = [0];
  for (const carga of cargas) {
    prefixoVisual.push(prefixoVisual.at(-1)! + carga.visual);
    prefixoSintatico.push(prefixoSintatico.at(-1)! + carga.sintatica);
  }
  const visualMedio = prefixoVisual[n]! / quantidade;
  const sintaticoMedio = prefixoSintatico[n]! / quantidade;
  const cargasGrupo = (inicio: number, fim: number) => ({
    visual: (prefixoVisual[fim]! - prefixoVisual[inicio]!) / visualMedio,
    sintatica: (prefixoSintatico[fim]! - prefixoSintatico[inicio]!) / sintaticoMedio,
  });
  const cargaGrupo = (inicio: number, fim: number) => {
    const carga = cargasGrupo(inicio, fim);
    return Math.max(carga.visual, carga.sintatica);
  };

  /** Visita cada trecho [inicio, fim) que pode ser o `grupos`-ésimo grupo, em ordem crescente de fim e início. */
  const paraCadaTrecho = (grupos: number, visitar: (inicio: number, fim: number) => void) => {
    const menorFim = grupos;
    const maiorFim = n - (quantidade - grupos);
    for (let fim = menorFim; fim <= maiorFim; fim++) {
      const menorInicio = Math.max(grupos - 1, fim - maxUnidadesPorGrupo);
      for (let inicio = menorInicio; inicio < fim; inicio++) visitar(inicio, fim);
    }
  };

  const melhorMaiorCarga = Array.from({ length: quantidade + 1 }, () =>
    Array<number>(n + 1).fill(Number.POSITIVE_INFINITY),
  );
  melhorMaiorCarga[0]![0] = 0;
  for (let grupos = 1; grupos <= quantidade; grupos++) {
    paraCadaTrecho(grupos, (inicio, fim) => {
      const anterior = melhorMaiorCarga[grupos - 1]![inicio]!;
      if (!Number.isFinite(anterior)) return;
      const valor = Math.max(anterior, cargaGrupo(inicio, fim));
      if (valor < melhorMaiorCarga[grupos]![fim]!) melhorMaiorCarga[grupos]![fim] = valor;
    });
  }
  const cargaMaxima = melhorMaiorCarga[quantidade]![n]!;
  if (!Number.isFinite(cargaMaxima)) return null;

  const estados = Array.from({ length: quantidade + 1 }, () => Array<Estado | undefined>(n + 1));
  estados[0]![0] = { risco: 0, dispersaoVisual: 0, dispersaoSintatica: 0, cortes: [] };
  for (let grupos = 1; grupos <= quantidade; grupos++) {
    paraCadaTrecho(grupos, (inicio, fim) => {
      const anterior = estados[grupos - 1]![inicio];
      if (!anterior || cargaGrupo(inicio, fim) > cargaMaxima + TOLERANCIA) return;
      const carga = cargasGrupo(inicio, fim);
      const risco = inicio === 0 ? 0 : medirRiscoFronteira(unidades[inicio - 1]!, unidades[inicio]!, idioma);
      const candidato: Estado = {
        risco: anterior.risco + risco,
        dispersaoVisual: anterior.dispersaoVisual + (carga.visual - 1) ** 2,
        dispersaoSintatica: anterior.dispersaoSintatica + (carga.sintatica - 1) ** 2,
        cortes: inicio === 0 ? anterior.cortes : [...anterior.cortes, inicio],
      };
      if (melhorEstado(estados[grupos]![fim], candidato)) estados[grupos]![fim] = candidato;
    });
  }

  const escolhido = estados[quantidade]![n];
  if (!escolhido) return null;
  const limites = [...escolhido.cortes, n];
  const grupos: T[][] = [];
  let inicio = 0;
  for (const fim of limites) {
    grupos.push(unidades.slice(inicio, fim) as T[]);
    inicio = fim;
  }
  return { grupos, cargaMaxima, riscoDeCoesao: escolhido.risco };
}
