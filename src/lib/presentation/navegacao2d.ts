/**
 * Navegação 2D para apresentações com sub-slides verticais (compatível com Reveal.js).
 *
 * Um slide com `subslide: true` pertence à pilha vertical do slide principal
 * imediatamente anterior (o índice 0 nunca é sub-slide).
 *
 * - Horizontal (`←` / `→`): salta entre colunas principais (sempre entrando no topo `row = 0`).
 * - Vertical (`↑` / `↓`): percorre sub-slides dentro da coluna atual.
 * - Linear (`Espaço`): percorre todos os slides na ordem de leitura.
 */

export interface SlideNavegavel {
  subslide?: boolean;
}

export interface Posicao2D {
  /** Índice plano do slide na lista visível. */
  flatIndex: number;
  /** Coluna horizontal (0-based). */
  col: number;
  /** Linha vertical dentro da coluna (0 = slide principal, >= 1 = sub-slide). */
  row: number;
  /** Total de colunas horizontais no deck. */
  totalCols: number;
  /** Total de slides na coluna atual (1 quando não há sub-slides). */
  totalRowsInCol: number;
  /** Rótulo legível: "2" quando coluna tem 1 slide, "2.1" / "2.2" quando tem pilha vertical. */
  rotulo: string;
  podeSubir: boolean;
  podeDescer: boolean;
  podeEsquerda: boolean;
  podeDireita: boolean;
}

export interface MapaNavegacao2D {
  /** Cada coluna guarda os índices planos dos slides que pertencem a ela. */
  colunas: number[][];
  /** Mapa rápido flatIndex → { col, row }. */
  porIndice: Array<{ col: number; row: number }>;
  /** Verdadeiro se pelo menos uma coluna possuir sub-slides verticais. */
  temSubslides: boolean;
}

export function construirMapa2D(slides: readonly SlideNavegavel[]): MapaNavegacao2D {
  const colunas: number[][] = [];
  const porIndice: Array<{ col: number; row: number }> = [];
  let temSubslides = false;

  for (let i = 0; i < slides.length; i += 1) {
    const ehSub = Boolean(slides[i]?.subslide) && colunas.length > 0;
    if (ehSub) {
      const col = colunas.length - 1;
      const row = colunas[col]!.length;
      colunas[col]!.push(i);
      porIndice[i] = { col, row };
      temSubslides = true;
    } else {
      const col = colunas.length;
      colunas.push([i]);
      porIndice[i] = { col, row: 0 };
    }
  }

  return { colunas, porIndice, temSubslides };
}

export function posicao2D(mapa: MapaNavegacao2D, flatIndex: number): Posicao2D {
  const coord = mapa.porIndice[flatIndex] ?? { col: 0, row: 0 };
  const coluna = mapa.colunas[coord.col] ?? [0];
  const totalCols = mapa.colunas.length;
  const totalRowsInCol = coluna.length;
  const rotulo = totalRowsInCol > 1 ? `${coord.col + 1}.${coord.row + 1}` : `${coord.col + 1}`;

  return {
    flatIndex,
    col: coord.col,
    row: coord.row,
    totalCols,
    totalRowsInCol,
    rotulo,
    podeSubir: coord.row > 0,
    podeDescer: coord.row < totalRowsInCol - 1,
    podeEsquerda: coord.col > 0,
    podeDireita: coord.col < totalCols - 1,
  };
}

/** Move para a coluna anterior (`-1`) ou próxima (`+1`), entrando no topo da coluna (`row = 0`). */
export function moverHorizontal(mapa: MapaNavegacao2D, flatIndex: number, delta: -1 | 1): number {
  if (!mapa.colunas.length) return 0;
  const coord = mapa.porIndice[flatIndex] ?? { col: 0, row: 0 };
  const nextCol = Math.max(0, Math.min(mapa.colunas.length - 1, coord.col + delta));
  return mapa.colunas[nextCol]![0]!;
}

/** Move para cima (`-1`) ou para baixo (`+1`) dentro da mesma coluna vertical. */
export function moverVertical(mapa: MapaNavegacao2D, flatIndex: number, delta: -1 | 1): number {
  if (!mapa.colunas.length) return 0;
  const coord = mapa.porIndice[flatIndex] ?? { col: 0, row: 0 };
  const coluna = mapa.colunas[coord.col]!;
  const nextRow = Math.max(0, Math.min(coluna.length - 1, coord.row + delta));
  return coluna[nextRow]!;
}

/** Move linearmente pela sequência completa de slides (usado por `Espaço`). */
export function moverLinear(totalSlides: number, flatIndex: number, delta: -1 | 1): number {
  if (totalSlides <= 0) return 0;
  return Math.max(0, Math.min(totalSlides - 1, flatIndex + delta));
}
