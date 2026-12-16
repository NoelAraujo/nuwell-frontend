import type { Block } from '../../types.ts';
import { entropiaShannon, type MetricasImagemEntropia } from './modelo.ts';

const BINS_LUMINANCIA = 32;
const BINS_MATIZ = 12;
// Intervalos de 8 níveis separam detalhes fracos e mantêm no primeiro intervalo
// o ruído de luminância de até ±3 em fundo uniforme (pico de 3√5 ≈ 6,71).
const BINS_GRADIENTE = 32;
const LIMIAR_BORDA = 28; // magnitude de gradiente (0..255) para contar como borda visível

/**
 * Analisa uma matriz RGBA (preferencialmente já reduzida para <= 160×90) e retorna:
 * - Entropia de Shannon do histograma de luminância (0..5 bits)
 * - Entropia de Shannon do histograma cromático (0..4.58 bits)
 * - Entropia de Shannon do histograma de gradientes Sobel 3×3 (0..5 bits)
 * - Densidade de bordas (0..1)
 * - `cargaVisual` (0..1): combina histograma + gradiente espacial de forma que
 *   um degradê suave tenha carga baixa, enquanto prints/diagramas lotados tenham carga alta.
 */
export function analisarPixelsRgba(rgba: Uint8ClampedArray, largura: number, altura: number): MetricasImagemEntropia {
  const totalPixels = largura * altura;
  if (totalPixels <= 0 || rgba.length < totalPixels * 4) {
    return {
      entropiaLuminancia: 0,
      entropiaCromatica: 0,
      entropiaGradiente: 0,
      densidadeBordas: 0,
      cargaVisual: 0,
      ocupacaoQuadrantes: 0,
    };
  }

  const luma = new Float32Array(totalPixels);
  const histLuma = new Uint32Array(BINS_LUMINANCIA);
  // 12 matizes × 2 faixas de saturação (média/alta) + 1 bin acromático = 25 bins
  const histCor = new Uint32Array(BINS_MATIZ * 2 + 1);

  for (let i = 0; i < totalPixels; i++) {
    const off = i * 4;
    const r = rgba[off]!;
    const g = rgba[off + 1]!;
    const b = rgba[off + 2]!;
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    luma[i] = y;

    const binL = Math.min(BINS_LUMINANCIA - 1, Math.floor((y / 256) * BINS_LUMINANCIA));
    histLuma[binL]! += 1;

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const delta = maxC - minC;
    const sat = maxC === 0 ? 0 : delta / maxC;
    if (sat < 0.14 || maxC < 20) {
      histCor[BINS_MATIZ * 2]! += 1;
    } else {
      let hue = 0;
      if (delta > 0) {
        if (maxC === r) hue = ((g - b) / delta + (g < b ? 6 : 0)) / 6;
        else if (maxC === g) hue = ((b - r) / delta + 2) / 6;
        else hue = ((r - g) / delta + 4) / 6;
      }
      const binH = Math.min(BINS_MATIZ - 1, Math.floor(hue * BINS_MATIZ));
      const faixaSat = sat >= 0.5 ? 1 : 0;
      histCor[binH * 2 + faixaSat]! += 1;
    }
  }

  // Operador Sobel 3×3 para gradiente espacial (distingue degradê suave de detalhes/ruído)
  // e ocupação por quadrantes 2×2 (distingue detalhe isolado em um canto de poluição na tela toda)
  const histGrad = new Uint32Array(BINS_GRADIENTE);
  const bordasQuad = new Uint32Array(4);
  const amostrasQuad = new Uint32Array(4);
  const meioX = largura / 2;
  const meioY = altura / 2;
  let bordas = 0;
  let amostrasGrad = 0;

  for (let y = 1; y < altura - 1; y++) {
    const rowPrev = (y - 1) * largura;
    const rowCurr = y * largura;
    const rowNext = (y + 1) * largura;
    const qy = y >= meioY ? 2 : 0;
    for (let x = 1; x < largura - 1; x++) {
      const gx =
        -luma[rowPrev + x - 1]! +
        luma[rowPrev + x + 1]! -
        2 * luma[rowCurr + x - 1]! +
        2 * luma[rowCurr + x + 1]! -
        luma[rowNext + x - 1]! +
        luma[rowNext + x + 1]!;
      const gy =
        -luma[rowPrev + x - 1]! -
        2 * luma[rowPrev + x]! -
        luma[rowPrev + x + 1]! +
        luma[rowNext + x - 1]! +
        2 * luma[rowNext + x]! +
        luma[rowNext + x + 1]!;
      const sobel = Math.hypot(gx, gy) / 4;
      // Diferença direta para o vizinho cobre padrões de alta frequência (1px) onde Sobel 3×3 anula simetria
      const diffViz = Math.hypot(luma[rowCurr + x + 1]! - luma[rowCurr + x]!, luma[rowNext + x]! - luma[rowCurr + x]!);
      const mag = Math.min(255, Math.max(sobel, diffViz * 0.75));
      const binG = Math.min(BINS_GRADIENTE - 1, Math.floor((mag / 256) * BINS_GRADIENTE));
      histGrad[binG]! += 1;
      const quad = qy + (x >= meioX ? 1 : 0);
      amostrasQuad[quad]! += 1;
      if (mag >= LIMIAR_BORDA) {
        bordas += 1;
        bordasQuad[quad]! += 1;
      }
      amostrasGrad += 1;
    }
  }

  let somaQuad = 0;
  for (let q = 0; q < 4; q++) {
    const totalQ = amostrasQuad[q]!;
    if (totalQ > 0) {
      const densQ = bordasQuad[q]! / totalQ;
      somaQuad += Math.min(1, densQ / 0.12);
    }
  }
  const ocupacaoQuadrantes = somaQuad / 4;

  const entropiaLuminancia = entropiaShannon(histLuma);
  const entropiaCromatica = entropiaShannon(histCor);
  const entropiaGradiente = entropiaShannon(histGrad);
  const densidadeBordas = amostrasGrad > 0 ? bordas / amostrasGrad : 0;

  // Normalizações (0..1)
  const normLuma = Math.min(1, entropiaLuminancia / Math.log2(BINS_LUMINANCIA));
  const normCor = Math.min(1, entropiaCromatica / Math.log2(BINS_MATIZ * 2 + 1));
  const normGrad = Math.min(1, entropiaGradiente / Math.log2(BINS_GRADIENTE));
  const normBordas = Math.min(1, densidadeBordas / 0.35);

  // Combinação espacial-tonal:
  // O gradiente/borda atua como modulador da entropia tonal — se não há bordas (degradê suave
  // ou cor sólida), a carga visual permanece baixa mesmo com alta entropia de luminância!
  const fatorEspacial = (0.55 * normBordas + 0.45 * normGrad) * (0.85 + 0.15 * ocupacaoQuadrantes);
  const fatorTonal = 0.6 * normLuma + 0.4 * normCor;
  const cargaVisual = Math.max(
    0,
    Math.min(1, fatorEspacial * 0.72 + fatorTonal * fatorEspacial * 0.28 + fatorTonal * 0.08),
  );

  return {
    entropiaLuminancia,
    entropiaCromatica,
    entropiaGradiente,
    densidadeBordas,
    cargaVisual,
    ocupacaoQuadrantes,
  };
}

export interface OpcoesEntropiaVisualBloco {
  /** Fração de área ocupada pelo bloco na grade (0 a 1). */
  areaRelativa?: number;
  /** Métricas da imagem inicial/antes em blocos `comparacao`. */
  metricasAntes?: MetricasImagemEntropia;
  /** Métricas da imagem revelada/depois em blocos `comparacao`. */
  metricasDepois?: MetricasImagemEntropia;
}

/** Pondera carga visual pela área relativa na grade (referência ~0.5 => fator ~1.0). */
function fatorAreaVisual(areaRelativa: number | undefined): number {
  if (areaRelativa === undefined || !Number.isFinite(areaRelativa)) return 1;
  const a = Math.max(0.05, Math.min(1, areaRelativa));
  return 0.55 + 0.65 * Math.sqrt(a);
}

/**
 * Estima a carga visual (em nuwell-bits) de blocos visuais (imagem, TikZ, comparação, gráfico, 3D).
 * Aceita métricas de imagem pré-calculadas via canvas (`metricasImagem`), com fallback heurístico puro.
 */
export function calcularEntropiaVisualBloco(
  block: Block,
  metricasImagem?: MetricasImagemEntropia,
  opcoes: OpcoesEntropiaVisualBloco = {},
): { bits: number; detalhe: string } {
  const fatorArea = fatorAreaVisual(opcoes.areaRelativa);

  if (block.type === 'figura') {
    if (block.data.mermaid) {
      const linhas = block.data.mermaid.split('\n').filter((linha) => linha.trim()).length;
      const nos = (block.data.mermaid.match(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g) ?? []).length;
      const bits = Math.min(120, 16 + linhas * 1.8 + nos * 2.2);
      return { bits, detalhe: `diagrama Mermaid (${linhas} linhas, ${nos} rótulos)` };
    }
    if (block.data.tikz) {
      const comandos = (block.data.tikz.match(/\\(?:draw|fill|filldraw|node|path|shade|plot|addplot)\b/g) ?? []).length;
      const nos = (block.data.tikz.match(/\\node\b|node\s*(?:\[|\{)/g) ?? []).length;
      const bits = Math.min(120, 16 + comandos * 3.2 + nos * 2.5);
      return { bits, detalhe: `diagrama TikZ (${comandos} primitivas, ${nos} rótulos)` };
    }
    if (block.data.figuraModelo) {
      const n = block.data.figuraModelo.elementos.filter((e) => !e.oculto).length;
      const bits = Math.min(120, 14 + n * 3);
      return { bits, detalhe: `figura vetorial (${n} elementos)` };
    }
    if (metricasImagem) {
      // Escala ponderada pela área relativa na grade:
      // miniatura pesa menos que print ocupando 60% do quadro
      const bits = (10 + metricasImagem.cargaVisual * 110) * fatorArea;
      const pctBorda = Math.round(metricasImagem.densidadeBordas * 100);
      return {
        bits,
        detalhe: `imagem (H=${metricasImagem.entropiaLuminancia.toFixed(1)}b, bordas=${pctBorda}%)`,
      };
    }
    return { bits: 32 * fatorArea, detalhe: 'imagem' };
  }

  if (block.type === 'comparacao') {
    const mAntes = opcoes.metricasAntes;
    const mDepois = opcoes.metricasDepois;
    const anotacoes = block.data.anotacoes?.length ?? 0;
    const custoAnotacoes = anotacoes * 3;
    const bitsPelaCarga = (cargaVisual: number) => (16 + cargaVisual * 115) * fatorArea + custoAnotacoes;
    if (mAntes && mDepois) {
      const maior = Math.max(mAntes.cargaVisual, mDepois.cargaVisual);
      const menor = Math.min(mAntes.cargaVisual, mDepois.cargaVisual);
      const bits = bitsPelaCarga(0.65 * maior + 0.35 * menor);
      const pctBorda = Math.round(((mAntes.densidadeBordas + mDepois.densidadeBordas) / 2) * 100);
      return {
        bits,
        detalhe: `comparação de 2 imagens (bordas=${pctBorda}%)`,
      };
    }
    const mUnica = mAntes ?? mDepois ?? metricasImagem;
    if (mUnica) {
      const bits = bitsPelaCarga(mUnica.cargaVisual);
      const pctBorda = Math.round(mUnica.densidadeBordas * 100);
      return {
        bits,
        detalhe: `comparação de imagens (bordas=${pctBorda}%)`,
      };
    }
    return { bits: 48 * fatorArea + custoAnotacoes, detalhe: 'comparação de 2 imagens' };
  }

  if (block.type === 'objeto3d') {
    const rotulos = block.data.rotulos?.length ?? 0;
    return { bits: 36 + rotulos * 6, detalhe: `modelo 3D (${rotulos} rótulos)` };
  }

  if (block.type === 'dispositivo') {
    return { bits: 34, detalhe: `dispositivo (${block.data.aparelho})` };
  }

  if (block.type === 'tabela') {
    const graf = block.data.grafico;
    const visaoGraf = graf?.ativo ? (graf.visao ?? 'grafico') : 'tabela';
    if (visaoGraf === 'grafico' || visaoGraf === 'ambos') {
      const numSeries = Math.max(1, graf?.series?.length ?? 1);
      const numPontos = block.data.linhas?.length ?? 0;
      const custoValores = graf?.mostrarValores ? numSeries * numPontos * 0.9 : 0;
      const bits = Math.min(130, 26 + numSeries * 11 + Math.min(20, numPontos) * 1.6 + custoValores);
      return {
        bits,
        detalhe: `gráfico ${graf?.tipo ?? 'barras'} (${numSeries} série${numSeries > 1 ? 's' : ''}, ${numPontos} pontos)`,
      };
    }
    if (block.data.mapaCalor?.ativo) {
      // Com valores visíveis, o custo já está contabilizado (com alívio) em `texto.ts` — sem dupla contagem.
      if (!block.data.mapaCalor.ocultarValores) {
        return { bits: 0, detalhe: '' };
      }
      const cols = block.data.cabecalhos?.length ?? 0;
      const rows = block.data.linhas?.length ?? 0;
      const bits = Math.min(55, 12 + Math.sqrt(Math.max(1, rows * cols)) * 3.2);
      return { bits, detalhe: `mapa de calor (${rows}×${cols})` };
    }
  }

  return { bits: 0, detalhe: '' };
}
