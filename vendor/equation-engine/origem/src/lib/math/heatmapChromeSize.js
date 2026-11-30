/**
 * @module heatmapChromeSize
 * @description Tamanho da caixa do heatmap inline que substitui uma matriz no slide.
 *
 * Função pura, sem DOM: quem mede o DOM passa as medidas. Isso permite testar o
 * algoritmo isoladamente (veja `heatmapChromeSize.test.ts`) e garante que o runtime
 * vanilla do slide e o renderizador de equação (matrix-heatmap.js) usem exatamente a
 * mesma conta — inclusive a formatação do rótulo (formatHeatmapCellLabel), que os dois
 * também compartilham daqui.
 *
 * Regra principal: o heatmap ocupa a mesma caixa da equação que ele substitui, medida
 * no DOM antes da troca. Assim o slide não muda de layout ao inserir o widget, e a
 * célula herda a proporção da própria matriz original. Sem essa medida (matriz inserida
 * sem equação renderizada), cai numa célula quadrada de tamanho base escalada pelo zoom.
 */

/** Piso da célula quando quem desenha a grade tem piso próprio (renderer de equação). */
export const HEATMAP_CELL_MIN_PX = 24;
/**
 * Piso quando a grade estica para preencher a caixa (Plotly no modo matriz direto):
 * numa matriz de muitas colunas é isso que mantém a célula dentro da largura.
 */
export const HEATMAP_CELL_MIN_STRETCH_PX = 4;
/** Teto da célula: acima disso a matriz vira um mosaico de blocos gigantes. */
export const HEATMAP_CELL_MAX_PX = 80;
/** Célula natural em zoom 1, com rótulos numéricos. */
export const HEATMAP_CELL_BASE_PX = 44;
/** Célula natural em zoom 1, sem rótulos (só cor). */
export const HEATMAP_CELL_BASE_COMPACT_PX = 26;

/**
 * Razão entre a fonte do número e a altura da célula. Medida no KaTeX: o passo de linha
 * da matriz é ~1,45em do contexto e o `.katex` renderiza a 1,21em, então a fonte efetiva
 * dos dígitos é ~0,83 da altura da célula. É isso que faz o número do heatmap sair do
 * mesmo tamanho do número da equação que ele substituiu.
 */
export const HEATMAP_LABEL_HEIGHT_RATIO = 0.83;
/** Largura média de um caractere em relação ao font-size, para o rótulo não vazar. */
export const HEATMAP_LABEL_CHAR_RATIO = 0.62;
export const HEATMAP_LABEL_MIN_PX = 6;
export const HEATMAP_LABEL_MAX_PX = 40;

/**
 * Texto de uma célula do heatmap — o mesmo em qualquer modo (matriz direta ou
 * equação) e usado tanto para desenhar o rótulo quanto para medir quantos dígitos
 * ele ocupa. As duas contas têm que concordar: antes desta função, o runtime
 * (`.toFixed(2)`) e o renderizador de equação (`.toFixed(1)`) formatavam diferente,
 * então o tamanho de fonte calculado a partir da contagem de dígitos de um não
 * correspondia ao texto que o outro desenhava.
 *
 * @param {number} value
 * @param {{ showZero?: boolean }} [options]
 * @returns {string}
 */
export function formatHeatmapCellLabel(value, { showZero = false } = {}) {
  if (Math.abs(value) < 1e-12) return showZero ? '0' : '·';
  return Number.isInteger(value) ? String(value) : Number(value).toFixed(2);
}

/**
 * Tamanho do número dentro da célula: o maior que reproduz a fonte da equação sem
 * vazar da célula.
 *
 * @param {{ cellWidth: number, cellHeight: number, maxLabelChars?: number }} input
 * @returns {number} font-size em px.
 */
export function computeHeatmapLabelFontSize({ cellWidth, cellHeight, maxLabelChars = 1 }) {
  const chars = Math.max(1, maxLabelChars);
  const fromHeight = cellHeight * HEATMAP_LABEL_HEIGHT_RATIO;
  // 0,9 deixa uma folga lateral para o número não encostar na borda da célula.
  const fromWidth = (cellWidth * 0.9) / (chars * HEATMAP_LABEL_CHAR_RATIO);

  return Math.max(
    HEATMAP_LABEL_MIN_PX,
    Math.min(HEATMAP_LABEL_MAX_PX, fromHeight, fromWidth)
  );
}

/**
 * @typedef {Object} HeatmapChromeSizeInput
 * @property {number} rows Linhas da matriz.
 * @property {number} cols Colunas da matriz.
 * @property {number} [zoom] Zoom do slide (1 = 100%).
 * @property {number} [availableWidth] Largura do bloco que contém a equação. 0 = sem limite.
 * @property {number} [maxHeight] Altura máxima da caixa.
 * @property {number} [overheadX] Padding + borda horizontais entre a caixa e a grade.
 * @property {number} [overheadY] Idem, vertical.
 * @property {number} [innerPadding] Folga interna do renderer de equação.
 * @property {boolean} [hideLabels] Sem rótulos → célula base menor.
 * @property {boolean} [allowStretch] A grade estica para preencher a caixa (piso menor).
 * @property {number} [targetWidth] Largura da equação substituída — vira a largura da
 * GRADE, não da caixa: a moldura do widget (que no slide só aparece no hover) fica por
 * fora, senão ela roubaria área dos números.
 * @property {number} [targetHeight] Idem, altura.
 */

/**
 * @typedef {Object} HeatmapChromeSize
 * @property {number} width Largura da caixa.
 * @property {number} height Altura da caixa.
 * @property {number} cellWidth Largura de uma célula da grade.
 * @property {number} cellHeight Altura de uma célula da grade.
 * @property {number} cell Menor dimensão da célula — serve para escalar o rótulo.
 * @property {boolean} followsEquation Se o tamanho veio da equação medida. Quando vem,
 * não há teto de altura: a equação também não tem, e um teto faria o heatmap parar de
 * crescer antes dela.
 */

/**
 * @param {HeatmapChromeSizeInput} input
 * @returns {HeatmapChromeSize | null}
 */
export function computeHeatmapChromeSize({
  rows,
  cols,
  zoom = 1,
  availableWidth = 0,
  maxHeight = Infinity,
  overheadX = 0,
  overheadY = 0,
  innerPadding = 0,
  hideLabels = false,
  allowStretch = false,
  targetWidth = 0,
  targetHeight = 0,
}) {
  if (!(rows > 0) || !(cols > 0)) return null;

  const frameX = overheadX + innerPadding;
  const frameY = overheadY + innerPadding;
  const widthLimit = availableWidth > 0 ? availableWidth : Infinity;

  const toSize = (width, height, followsEquation) => ({
    width,
    height,
    followsEquation,
    cellWidth: Math.max(0, width - frameX) / cols,
    cellHeight: Math.max(0, height - frameY) / rows,
    cell: Math.min(Math.max(0, width - frameX) / cols, Math.max(0, height - frameY) / rows),
  });

  // ── Caminho principal: a grade ocupa a mesma área da equação ──
  if (targetWidth > 0 && targetHeight > 0) {
    // A moldura é fixa e fica por fora, então quando a caixa estoura os limites quem
    // encolhe é a grade — proporcionalmente, para a matriz não distorcer.
    const shrink = Math.min(
      1,
      (widthLimit - frameX) / targetWidth,
      (maxHeight - frameY) / targetHeight
    );
    const scale = shrink > 0 ? shrink : 1;

    return toSize(targetWidth * scale + frameX, targetHeight * scale + frameY, true);
  }

  // ── Sem equação medida: célula quadrada de tamanho base ──
  const factor = Math.min(Math.max(Number.isFinite(zoom) ? zoom : 1, 0.5), 5);
  const baseCell = hideLabels ? HEATMAP_CELL_BASE_COMPACT_PX : HEATMAP_CELL_BASE_PX;
  const minCell = allowStretch ? HEATMAP_CELL_MIN_STRETCH_PX : HEATMAP_CELL_MIN_PX;

  const widthBudget = availableWidth > 0 ? availableWidth - frameX : Infinity;
  const heightBudget = maxHeight - frameY;

  const cell = Math.max(
    minCell,
    Math.min(HEATMAP_CELL_MAX_PX, baseCell * factor, widthBudget / cols, heightBudget / rows)
  );

  // A caixa nunca passa da largura disponível: se a célula bateu no piso, o
  // excedente rola dentro da caixa em vez de estourar o slide.
  return toSize(Math.min(widthLimit, cols * cell + frameX), rows * cell + frameY, false);
}
