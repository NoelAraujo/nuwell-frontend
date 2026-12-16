import type { BlockId, Slide } from '../../types.ts';
import { VAZIO } from '../grade.ts';
import { blocoEhPesado, entropiaShannon } from './modelo.ts';

export interface GeometriaGradeSlide {
  /** Fração de área (0 a 1) ocupada por cada bloco na grade do slide. */
  areaPorBloco: Map<BlockId, number>;
  /** Fração de largura (0 a 1) ocupada por cada bloco na grade do slide. */
  larguraPorBloco: Map<BlockId, number>;
  /** Centro geométrico (cx, cy) normalizado (0..1) de cada bloco na grade. */
  centroPorBloco: Map<BlockId, { x: number; y: number }>;
  /** Fração total da grade ocupada por blocos (0 a 1). */
  ocupacaoGrade: number;
  /** Fração de células vazias (`.`) na grade (0 a 1). */
  respiroGrade: number;
}

export interface OpcoesEntropiaEstrutura {
  /** Carga em nuwell-bits já estimada por bloco (texto + imagem), para detectar blocos densos espremidos. */
  bitsPorBloco?: ReadonlyMap<BlockId, number>;
  /** Geometria pré-calculada da grade (evita recalcular). */
  geometria?: GeometriaGradeSlide;
}

export interface ResultadoEntropiaEstrutura {
  bitsEstrutura: number;
  bitsConflito: number;
  /** Fator de fragmentação legado (mantido para compatibilidade; preferir `avaliarEstadosFragmentacao`). */
  fatorFragmentacao: number;
  blocosPesados: number;
  tiposDistintos: number;
  /** Fração de respiro livre na grade (0 a 1). */
  respiroGrade: number;
  /** Fração de ocupação da grade (0 a 1). */
  ocupacaoGrade: number;
  /** Ids dos blocos densos espremidos em áreas estreitas (`areaRelativa < 0.35`). */
  blocosEspremidos: BlockId[];
  /** Penalidade estrutural total causada por aperto/espremimento na grade. */
  bitsAperto: number;
  /** Divergência KL espacial D_KL(P_info || P_area) entre informação e área na grade (bits). */
  desequilibrioEspacial: number;
  /** Penalidade estrutural causada por desequilíbrio espacial na grade. */
  bitsDesequilibrio: number;
  /** Mapa de área relativa (0 a 1) por bloco. */
  areaPorBloco: Map<BlockId, number>;
}

export interface ResultadoEstadosFragmentacao {
  etapas: number;
  bitsPico: number;
  bitsMedia: number;
  bitsAcumulados: number;
  fatorEfetivo: number;
}

/** Peso de uma faixa da grade; índice ausente ou peso não positivo vale 1 (`fr` mínimo). */
function pesoPositivo(pesos: readonly number[], indice: number): number {
  const peso = pesos[indice] ?? 1;
  return peso > 0 ? peso : 1;
}

/**
 * Calcula a área relativa (0..1) e largura relativa (0..1) de cada bloco a partir
 * de `slide.grid.colunas`, `slide.grid.linhas` e `slide.grid.areas`, além do respiro livre.
 */
export function calcularGeometriaGrade(slide: Slide): GeometriaGradeSlide {
  const areaPorBloco = new Map<BlockId, number>();
  const larguraPorBloco = new Map<BlockId, number>();
  const centroPorBloco = new Map<BlockId, { x: number; y: number }>();
  const grade = slide.grid;
  const colunas = grade?.colunas ?? [];
  const linhas = grade?.linhas ?? [];
  const areas = grade?.areas ?? [];

  if (colunas.length === 0 || linhas.length === 0 || areas.length === 0) {
    const n = Math.max(1, slide.blocks.length);
    const padrao = 1 / n;
    for (const b of slide.blocks) {
      areaPorBloco.set(b.id, padrao);
      larguraPorBloco.set(b.id, 1);
      centroPorBloco.set(b.id, { x: 0.5, y: 0.5 });
    }
    return {
      areaPorBloco,
      larguraPorBloco,
      centroPorBloco,
      ocupacaoGrade: slide.blocks.length > 0 ? 1 : 0,
      respiroGrade: slide.blocks.length > 0 ? 0 : 1,
    };
  }

  const somaCol = colunas.reduce((a, b) => a + (b > 0 ? b : 0), 0) || colunas.length;
  const somaLin = linhas.reduce((a, b) => a + (b > 0 ? b : 0), 0) || linhas.length;
  const colsPorBloco = new Map<BlockId, Set<number>>();
  const somaCoordPorBloco = new Map<BlockId, { sx: number; sy: number; sa: number }>();
  let ocupacao = 0;

  let yAcc = 0;
  for (let l = 0; l < areas.length; l++) {
    const pesoL = pesoPositivo(linhas, l);
    const h = pesoL / somaLin;
    const linha = areas[l] ?? [];
    let xAcc = 0;
    for (let c = 0; c < linha.length; c++) {
      const pesoC = pesoPositivo(colunas, c);
      const w = pesoC / somaCol;
      const nome = linha[c];
      if (nome && nome !== VAZIO) {
        const areaCelula = w * h;
        ocupacao += areaCelula;
        areaPorBloco.set(nome, (areaPorBloco.get(nome) ?? 0) + areaCelula);
        const acc = somaCoordPorBloco.get(nome) ?? { sx: 0, sy: 0, sa: 0 };
        acc.sx += (xAcc + w / 2) * areaCelula;
        acc.sy += (yAcc + h / 2) * areaCelula;
        acc.sa += areaCelula;
        somaCoordPorBloco.set(nome, acc);
        let conj = colsPorBloco.get(nome);
        if (!conj) {
          conj = new Set<number>();
          colsPorBloco.set(nome, conj);
        }
        conj.add(c);
      }
      xAcc += w;
    }
    yAcc += h;
  }

  for (const [nome, acc] of somaCoordPorBloco) {
    centroPorBloco.set(nome, acc.sa > 0 ? { x: acc.sx / acc.sa, y: acc.sy / acc.sa } : { x: 0.5, y: 0.5 });
  }

  for (const [nome, conjCols] of colsPorBloco) {
    let somaW = 0;
    for (const c of conjCols) {
      somaW += pesoPositivo(colunas, c) / somaCol;
    }
    larguraPorBloco.set(nome, Math.min(1, somaW));
  }

  // Fallback para blocos não mapeados explicitamente nas células da grade
  const fallback = 1 / Math.max(1, slide.blocks.length);
  for (const b of slide.blocks) {
    if (!areaPorBloco.has(b.id)) areaPorBloco.set(b.id, fallback);
    if (!larguraPorBloco.has(b.id)) larguraPorBloco.set(b.id, 1);
    if (!centroPorBloco.has(b.id)) centroPorBloco.set(b.id, { x: 0.5, y: 0.5 });
  }

  const ocupacaoGrade = Math.max(0, Math.min(1, ocupacao));
  const respiroGrade = Math.max(0, Math.min(1, 1 - ocupacaoGrade));
  return { areaPorBloco, larguraPorBloco, centroPorBloco, ocupacaoGrade, respiroGrade };
}

/**
 * Avalia a complexidade estrutural (Gestalt, heterogeneidade de tipos, geometria real da grade,
 * aperto de blocos densos e respiro) e conflitos de competição entre blocos pesados no mesmo slide.
 */
export function calcularEntropiaEstrutura(
  slide: Slide,
  opcoes: OpcoesEntropiaEstrutura = {},
): ResultadoEntropiaEstrutura {
  const blocos = slide.blocks;
  const n = blocos.length;
  const geometria = opcoes.geometria ?? calcularGeometriaGrade(slide);
  const { areaPorBloco, larguraPorBloco, ocupacaoGrade, respiroGrade } = geometria;

  if (n <= 1) {
    return {
      bitsEstrutura: n * 4,
      bitsConflito: 0,
      fatorFragmentacao: 1,
      blocosPesados: blocos.filter(blocoEhPesado).length,
      tiposDistintos: n,
      respiroGrade,
      ocupacaoGrade,
      blocosEspremidos: [],
      bitsAperto: 0,
      desequilibrioEspacial: 0,
      bitsDesequilibrio: 0,
      areaPorBloco,
    };
  }

  // Entropia de Shannon dos tipos de bloco (mede heterogeneidade visual)
  const contagemTipos = new Map<string, number>();
  for (const b of blocos) {
    contagemTipos.set(b.type, (contagemTipos.get(b.type) ?? 0) + 1);
  }
  const hTipos = entropiaShannon(contagemTipos.values());
  const tiposDistintos = contagemTipos.size;

  // Diversidade de cores/estilos customizados (aparencia)
  const coresCustom = new Set<string>();
  for (const b of blocos) {
    if (b.aparencia?.corTexto) coresCustom.add(b.aparencia.corTexto);
    if (b.aparencia?.corFundo) coresCustom.add(b.aparencia.corFundo);
  }

  // Paralelismo horizontal na grade: `linhasGrade` foi removido da soma por ser
  // altamente colinear com `num_blocks` (r = +0.949 em 349 slides reais do GitHub).
  const colunasGrade = slide.grid?.colunas?.length ?? 1;
  const complexidadeGrade = Math.max(0, colunasGrade - 2) * 10;

  // Penalidade para blocos densos espremidos em áreas/colunas estreitas
  const rolagemAtiva = Boolean(slide.grid?.rolagem);
  const blocosEspremidos: BlockId[] = [];
  let bitsAperto = 0;
  let colunasEstreitasTexto = 0;
  const itensKL: Array<{ bits: number; area: number }> = [];

  for (const b of blocos) {
    if (b.type === 'titulo') continue;
    const area = areaPorBloco.get(b.id) ?? 1;
    const largura = larguraPorBloco.get(b.id) ?? 1;
    const bitsBloco = opcoes.bitsPorBloco?.get(b.id) ?? (blocoEhPesado(b) ? 65 : 0);

    const codigoCompactado = b.type === 'codigo' && Boolean(b.data.compacto);
    if (bitsBloco > 0 && !codigoCompactado) {
      itensKL.push({ bits: bitsBloco, area: Math.max(0.04, area) });
    }

    const ehTextualOuTabular =
      b.type === 'texto' || b.type === 'lista' || b.type === 'codigo' || b.type === 'tabela' || b.type === 'caixa';
    const denso = bitsBloco >= 40 || blocoEhPesado(b);
    const colunaEstreitaComTexto = ehTextualOuTabular && largura <= 0.36 && bitsBloco >= 20;

    if (colunaEstreitaComTexto) {
      colunasEstreitasTexto += 1;
    }

    if (!denso && !colunaEstreitaComTexto) continue;

    // Com rolagem vertical, só penaliza se estiver espremido horizontalmente
    const metricaEspaco = rolagemAtiva ? largura : Math.min(area, largura);
    if (metricaEspaco <= 0.36) {
      blocosEspremidos.push(b.id);
      const aperto = Math.max(0.2, (0.38 - metricaEspaco) / 0.38); // 0.2..1
      const baseIntensidade = colunaEstreitaComTexto
        ? Math.min(64, Math.max(42, bitsBloco * 0.72))
        : Math.min(38, Math.max(16, bitsBloco * 0.38));
      bitsAperto += aperto * baseIntensidade * (rolagemAtiva ? 0.7 : 1);
    }
  }

  // 3+ colunas estreitas de texto corrido fragmentam a leitura horizontal
  if (colunasEstreitasTexto >= 3) {
    bitsAperto += (colunasEstreitasTexto - 2) * 48;
  }

  // Divergência KL espacial D_KL(P_info || P_area) entre distribuição de informação e distribuição de área:
  // detecta quando um bloco concentra muita informação numa área pequena enquanto outro bloco fica subutilizado,
  // sem punir assimetrias boas (ex.: indicador curto 30% + gráfico grande 70% tem KL ~ 0).
  let desequilibrioEspacial = 0;
  let bitsDesequilibrio = 0;
  if (itensKL.length >= 2) {
    const somaBits = itensKL.reduce((acc, it) => acc + it.bits, 0);
    const somaArea = itensKL.reduce((acc, it) => acc + it.area, 0);
    if (somaBits > 0 && somaArea > 0) {
      let kl = 0;
      let excessoDeCarga = 0;
      let temBlocoSobreComprimido = false;
      for (const it of itensKL) {
        const p = it.bits / somaBits;
        const q = it.area / somaArea;
        excessoDeCarga += Math.max(0, it.bits - q * somaBits);
        if (p > 0.001 && q > 0.001) {
          kl += p * Math.log2(p / q);
        }
        // Só dispara penalidade se houver bloco relevante comprimido (p > 1.35 * q e bits >= 22)
        if (p > q * 1.35 && it.bits >= 22) {
          temBlocoSobreComprimido = true;
        }
      }
      desequilibrioEspacial = Math.max(0, Number(kl.toFixed(3)));
      if (temBlocoSobreComprimido && desequilibrioEspacial > 0.07) {
        // Na sequência explicação + código/fórmula, a altura reservada a um exemplo
        // curto pode dominar a KL. Limite o custo ao excesso sobre a área de cada
        // bloco. Imagens, tabelas e colunas paralelas preservam o custo integral.
        const exemploComentado =
          colunasGrade === 1 &&
          blocos.some((b) => b.type === 'texto') &&
          blocos.some((b) => b.type === 'codigo' || b.type === 'equacao') &&
          blocos.every((b) => b.type === 'titulo' || b.type === 'texto' || b.type === 'codigo' || b.type === 'equacao');
        const teto = exemploComentado ? Math.min(92, excessoDeCarga) : 92;
        bitsDesequilibrio = Math.min(teto, (desequilibrioEspacial - 0.07) * 145);
      }
    }
  }

  // Centro de massa 2D (d_cm): detecta peso morto concentrado num único canto (ex.: 65% da tela vazia de um lado)
  let somaPesoCm = 0;
  let cmX = 0;
  let cmY = 0;
  for (const b of blocos) {
    const centro = geometria.centroPorBloco.get(b.id) ?? { x: 0.5, y: 0.5 };
    const peso = Math.max(1, opcoes.bitsPorBloco?.get(b.id) ?? (areaPorBloco.get(b.id) ?? 0.2) * 100);
    cmX += centro.x * peso;
    cmY += centro.y * peso;
    somaPesoCm += peso;
  }
  const desvioCentroMassa = somaPesoCm > 0 ? Math.hypot(cmX / somaPesoCm - 0.5, cmY / somaPesoCm - 0.5) : 0;
  if (respiroGrade >= 0.25 && desvioCentroMassa > 0.2) {
    bitsDesequilibrio += Math.min(36, (desvioCentroMassa - 0.16) * 120);
  }

  // Crédito moderado por respiro explícito (células vazias `.` na grade),
  // cancelado quando há desequilíbrio espacial ou peso morto concentrado num canto
  const creditoRespiro =
    respiroGrade >= 0.15 && bitsDesequilibrio < 12 && desvioCentroMassa <= 0.18 ? Math.min(12, respiroGrade * 22) : 0;

  // Custo base de coordenar múltiplos blocos simultâneos.
  // Heterogeneidade usa apenas `hTipos` (Shannon): `tiposDistintos` foi removido da soma
  // por colinearidade quase total com `hTipos` (r = +0.963 em 349 slides reais do GitHub).
  const custoBlocos = (n - 1) * 9 + (n > 4 ? (n - 4) * 16 : 0);
  const custoHeterogeneidade = hTipos * 20;
  const custoEstilos = Math.max(0, coresCustom.size - 2) * 8;

  const bitsEstrutura = Math.max(
    4,
    custoBlocos +
      custoHeterogeneidade +
      complexidadeGrade +
      custoEstilos +
      bitsAperto +
      bitsDesequilibrio -
      creditoRespiro,
  );

  // Conflito: 2+ blocos pesados competindo simultaneamente no mesmo quadro
  const blocosPesados = blocos.filter(blocoEhPesado).length;
  let bitsConflito = 0;
  if (blocosPesados >= 2) {
    bitsConflito += (blocosPesados - 1) * 34;
  }

  // Fator legado simplificado (mantido para compatibilidade direta)
  let fatorFragmentacao = 1;
  if (slide.autoFragment === true) {
    const temFragmentavel =
      blocos.filter((b) => b.type !== 'titulo').length >= 2 ||
      blocos.some(
        (b) =>
          (b.type === 'lista' && (b.data.itens?.length ?? 0) >= 2) ||
          (b.type === 'timeline' && (b.data.eventos?.length ?? 0) >= 2),
      );
    fatorFragmentacao = temFragmentavel ? 0.72 : 1;
  } else if (
    blocos.some((b) => b.type === 'timeline' && b.data.revelacao === 'um-a-um' && (b.data.eventos?.length ?? 0) >= 2)
  ) {
    fatorFragmentacao = 0.8;
  }

  return {
    bitsEstrutura,
    bitsConflito,
    fatorFragmentacao,
    blocosPesados,
    tiposDistintos,
    respiroGrade,
    ocupacaoGrade,
    blocosEspremidos,
    bitsAperto,
    desequilibrioEspacial,
    bitsDesequilibrio,
    areaPorBloco,
  };
}

/** Slide sem etapas reais de revelação: tudo aparece de uma vez, sem desconto. */
function resultadoSemEtapas(bits: number): ResultadoEstadosFragmentacao {
  return { etapas: 1, bitsPico: bits, bitsMedia: bits, bitsAcumulados: bits, fatorEfetivo: 1 };
}

/**
 * Avalia a sequência de estados S_1, ..., S_k de revelação progressiva (`autoFragment` ou
 * `timeline` com `revelacao: 'um-a-um'`), retornando o pico instantâneo, a média e a carga acumulada.
 *
 * Um único bloco gigante (ex.: parágrafo ou código sem sub-etapas) gera k = 1 e NÃO ganha desconto indevido.
 * Listas com múltiplos itens ou múltiplos blocos fragmentados reduzem o pico real.
 */
export function avaliarEstadosFragmentacao(
  slide: Slide,
  bitsPorBloco: ReadonlyMap<BlockId, number>,
  bitsEstrutura: number,
  bitsConflito: number,
): ResultadoEstadosFragmentacao {
  const somaBlocos = Array.from(bitsPorBloco.values()).reduce((a, b) => a + b, 0);
  const bitsAcumulados = somaBlocos + bitsEstrutura + bitsConflito;

  if (bitsAcumulados <= 0) {
    return resultadoSemEtapas(0);
  }

  const autoFrag = slide.autoFragment === true;
  const timelineUmAUm = slide.blocks.find(
    (b) => b.type === 'timeline' && b.data.revelacao === 'um-a-um' && (b.data.eventos?.length ?? 0) >= 2,
  );

  if (!autoFrag && !timelineUmAUm) {
    return resultadoSemEtapas(bitsAcumulados);
  }

  // Peso residual de unidades já reveladas em etapas anteriores (já processadas pelo público)
  const PESO_RESIDUAL = 0.45;
  let bitsSempreVisiveis = 0;
  const unidades: number[] = [];

  if (autoFrag) {
    for (const b of slide.blocks) {
      const bits = bitsPorBloco.get(b.id) ?? 0;
      if (b.type === 'titulo') {
        bitsSempreVisiveis += bits;
        continue;
      }
      if (b.type === 'lista' && (b.data.itens?.length ?? 0) >= 2) {
        const m = b.data.itens.length;
        const porItem = bits / m;
        for (let i = 0; i < m; i++) unidades.push(porItem);
      } else if (b.type === 'timeline' && (b.data.eventos?.length ?? 0) >= 2) {
        const m = b.data.eventos.length;
        const porEvento = bits / m;
        for (let i = 0; i < m; i++) unidades.push(porEvento);
      } else {
        unidades.push(bits);
      }
    }
  } else if (timelineUmAUm && timelineUmAUm.type === 'timeline') {
    for (const b of slide.blocks) {
      const bits = bitsPorBloco.get(b.id) ?? 0;
      if (b.id === timelineUmAUm.id && b.type === 'timeline') {
        const m = b.data.eventos.length;
        const porEvento = bits / m;
        for (let i = 0; i < m; i++) unidades.push(porEvento);
      } else {
        bitsSempreVisiveis += bits;
      }
    }
  }

  // Se não há pelo menos 2 etapas reais, tudo aparece de uma vez → zero desconto indevido
  if (unidades.length <= 1) {
    return resultadoSemEtapas(bitsAcumulados);
  }

  const k = unidades.length;
  let acumuladoAnterior = 0;
  let bitsPico = 0;
  let somaEstados = 0;

  for (let i = 0; i < k; i++) {
    const atual = unidades[i]!;
    const progresso = (i + 1) / k;
    const estEtapa = bitsEstrutura * (0.45 + 0.45 * progresso);
    const confEtapa = bitsConflito * (0.35 + 0.35 * progresso);
    const cargaEtapa = bitsSempreVisiveis + atual + acumuladoAnterior * PESO_RESIDUAL + estEtapa + confEtapa;
    if (cargaEtapa > bitsPico) bitsPico = cargaEtapa;
    somaEstados += cargaEtapa;
    acumuladoAnterior += atual;
  }

  // Nunca ultrapassa a carga acumulada sem fragmentação
  bitsPico = Math.min(bitsAcumulados, bitsPico);
  const bitsMedia = somaEstados / k;
  const fatorEfetivo = bitsAcumulados > 0 ? bitsPico / bitsAcumulados : 1;

  return {
    etapas: k,
    bitsPico,
    bitsMedia,
    bitsAcumulados,
    fatorEfetivo,
  };
}
