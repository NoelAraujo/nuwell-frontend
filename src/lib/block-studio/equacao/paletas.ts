/** Categorias do seletor de paleta (mesmas do nuwell-frontend, `PALETTE_CATEGORIES`). */
export type CategoriaPaleta = 'sequencial' | 'divergente' | 'qualitativa';

export interface OpcaoPaleta {
  key: string;
  label: string;
  /** Cores da faixa de prévia, do início ao fim do degradê. */
  colors: string[];
}

export const CATEGORIAS_PALETA: readonly CategoriaPaleta[] = ['sequencial', 'divergente', 'qualitativa'];

const PALETAS_POR_CATEGORIA: Record<CategoriaPaleta, readonly string[]> = {
  sequencial: [
    'monochrome',
    'viridis',
    'magma',
    'plasma',
    'inferno',
    'cividis',
    'ylorrd',
    'greens',
    'reds',
    'copper',
    'hot',
  ],
  divergente: ['bicolor', 'bluered', 'cool', 'spectral', 'rdylbu', 'prgn', 'brbg'],
  qualitativa: ['rainbow', 'jet', 'gnuplot', 'pastel', 'set1', 'paired', 'dark2'],
};

/** Paleta sem categoria conhecida cai em "sequencial": nunca some do seletor. */
export function categoriaDaPaleta(chave: string): CategoriaPaleta {
  return CATEGORIAS_PALETA.find((categoria) => PALETAS_POR_CATEGORIA[categoria].includes(chave)) ?? 'sequencial';
}

const SUFIXO_INVERTIDO = '_reversed';

/** O motor guarda a inversão no próprio valor: `viridis_reversed`. */
export function separarInversao(valor: string): { chave: string; invertido: boolean } {
  const invertido = valor.endsWith(SUFIXO_INVERTIDO);
  return { chave: invertido ? valor.slice(0, -SUFIXO_INVERTIDO.length) : valor, invertido };
}
