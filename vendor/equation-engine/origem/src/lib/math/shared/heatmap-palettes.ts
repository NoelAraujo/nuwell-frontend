/**
 * Shared heatmap palette definitions.
 *
 * Single source of truth for palette keys, labels and preview swatch colors.
 * Used by both the React overlay (HeatmapView) and the vanilla-JS in-slide
 * runtime (slidesMathDetectionRuntime).
 */

export interface HeatmapPalette {
  key: string
  label: string
  /** 2–9 hex colours used for the gradient swatch preview */
  colors: string[]
}

export const HEATMAP_PALETTES: HeatmapPalette[] = [
  {
    key: 'bicolor',
    label: 'Bicromático',
    colors: ['#b85c38', '#f4c6b8', '#f3f5f7', '#bfede4', '#0f9d8a'],
  },
  {
    key: 'monochrome',
    label: 'Monocromático',
    colors: ['#1e3a5f', '#2563eb', '#60a5fa', '#bfdbfe'],
  },
  {
    key: 'viridis',
    label: 'Viridis',
    colors: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'],
  },
  {
    key: 'gnuplot',
    label: 'Gnuplot',
    colors: ['#000000', '#ff0000', '#ffff00', '#5500ff', '#00ffff', '#ffffff'],
  },
  {
    key: 'plasma',
    label: 'Plasma',
    colors: ['#0d0887', '#5b02a3', '#9c179e', '#ed7953', '#fdb42f'],
  },
  {
    key: 'inferno',
    label: 'Inferno',
    colors: ['#000004', '#420a68', '#932667', '#dd513a', '#fca50a'],
  },
  { key: 'magma', label: 'Magma', colors: ['#000004', '#2c105c', '#711f81', '#b63679', '#ee605e'] },
  {
    key: 'cividis',
    label: 'Cividis',
    colors: ['#00224e', '#123570', '#3b496c', '#a59c74', '#fdea45'],
  },
  { key: 'jet', label: 'Jet', colors: ['#00007f', '#00bfff', '#00ff00', '#ffff00', '#ff0000'] },
  { key: 'hot', label: 'Hot', colors: ['#000000', '#e60000', '#ffa500', '#ffff00', '#ffffff'] },
  { key: 'cool', label: 'Cool', colors: ['#00ffff', '#ff00ff'] },
  {
    key: 'rainbow',
    label: 'Rainbow',
    colors: ['#ff0000', '#ffff00', '#00ff00', '#0088ff', '#8800ff'],
  },
  { key: 'copper', label: 'Copper', colors: ['#000000', '#774422', '#cc8844', '#ffcc99'] },
  {
    key: 'ylorrd',
    label: 'YlOrRd',
    colors: ['#ffffcc', '#fed976', '#fd8d3c', '#e31a1c', '#b10026'],
  },
  {
    key: 'bluered',
    label: 'Blue-Red',
    colors: ['#0000ff', '#8888ff', '#ffffff', '#ff8888', '#ff0000'],
  },
  {
    key: 'greens',
    label: 'Greens',
    colors: ['#f7fcf5', '#9bdb8d', '#55c25d', '#238b45', '#005a32'],
  },
  { key: 'reds', label: 'Reds', colors: ['#fff5f0', '#fcbba1', '#fc9272', '#de2d26', '#a50f15'] },
  // Diverging
  {
    key: 'spectral',
    label: 'Spectral',
    colors: ['#d7191c', '#fdae61', '#ffffbf', '#abdda4', '#2b83ba'],
  },
  {
    key: 'rdylbu',
    label: 'RdYlBu',
    colors: ['#ca0020', '#f4a582', '#f7f7f7', '#92c5de', '#0571b0'],
  },
  {
    key: 'prgn',
    label: 'PRGn (Roxo-Verde)',
    colors: ['#762a83', '#af8dc3', '#e7d4e8', '#d9f0d3', '#7fbf7b', '#1b7837'],
  },
  {
    key: 'brbg',
    label: 'BrBG (Marrom-Teal)',
    colors: ['#8c510a', '#d8b365', '#f6e8c3', '#c7eae5', '#5ab4ac', '#01665e'],
  },
  // Qualitative
  {
    key: 'pastel',
    label: 'Pastel',
    colors: ['#fbb4ae', '#b3cde3', '#ccebc5', '#decbe4', '#fed9a6', '#ffffcc'],
  },
  {
    key: 'set1',
    label: 'Set 1',
    colors: ['#e41a1c', '#377eb8', '#4daf4a', '#984ea3', '#ff7f00', '#ffff33'],
  },
  {
    key: 'paired',
    label: 'Paired',
    colors: ['#a6cee3', '#1f78b4', '#b2df8a', '#33a02c', '#fb9a99', '#e31a1c'],
  },
  {
    key: 'dark2',
    label: 'Dark 2',
    colors: ['#1b9e77', '#d95f02', '#7570b3', '#e7298a', '#66a61e', '#e6ab02'],
  },
]

/** Build a CSS linear-gradient string from a palette's preview colors. */
export function paletteGradient(colors: string[]): string {
  return colors.map((c, i) => `${c} ${(i / (colors.length - 1)) * 100}%`).join(', ')
}
