/**
 * Shared utility: builds a 7-stop diverging heatmap color scale
 * from the user's configured accent color (data-accent).
 *
 * Positive poles use the accent color; negative poles use its complement.
 * This keeps heatmaps visually consistent with Plotly figures.
 */

const ACCENTS = {
  blue:   { light: { rgb: '37, 99, 235',   invRgb: '234, 88, 12'   }, dark: { rgb: '59, 130, 246',  invRgb: '251, 146, 60'  } },
  violet: { light: { rgb: '124, 58, 237',  invRgb: '232, 162, 42'  }, dark: { rgb: '167, 139, 250', invRgb: '251, 191, 36'  } },
  teal:   { light: { rgb: '15, 118, 110',  invRgb: '219, 39, 119'  }, dark: { rgb: '45, 212, 191',  invRgb: '244, 114, 182' } },
  green:  { light: { rgb: '34, 197, 94',   invRgb: '219, 39, 119'  }, dark: { rgb: '74, 222, 128',  invRgb: '244, 114, 182' } },
  amber:  { light: { rgb: '232, 162, 42',  invRgb: '124, 58, 237'  }, dark: { rgb: '251, 191, 36',  invRgb: '167, 139, 250' } },
  orange: { light: { rgb: '234, 88, 12',   invRgb: '37, 99, 235'   }, dark: { rgb: '251, 146, 60',  invRgb: '59, 130, 246'  } },
  red:    { light: { rgb: '239, 68, 68',   invRgb: '15, 118, 110'  }, dark: { rgb: '248, 113, 113', invRgb: '45, 212, 191'  } },
  pink:   { light: { rgb: '219, 39, 119',  invRgb: '15, 118, 110'  }, dark: { rgb: '244, 114, 182', invRgb: '45, 212, 191'  } },
  slate:  { light: { rgb: '71, 85, 105',   invRgb: '234, 88, 12'   }, dark: { rgb: '148, 163, 184', invRgb: '251, 146, 60'  } },
};

function rgbStrToHex(rgbStr) {
  const parts = rgbStr.split(',').map((s) => parseInt(s.trim(), 10));
  return '#' + parts.map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, '0')).join('');
}

function mixRgb(rgbStr, factor) {
  const parts = rgbStr.split(',').map((s) => parseInt(s.trim(), 10));
  const mixed = parts.map((c) => Math.round(c + (255 - c) * factor));
  return '#' + mixed.map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, '0')).join('');
}

/**
 * Scientific color scales for heatmap palette selection.
 * Each key maps to a Plotly-compatible [[position, hexColor], ...] scale.
 */
const SCIENTIFIC_SCALES = {
  viridis: [
    [0, '#440154'], [0.13, '#482878'], [0.25, '#3e4989'],
    [0.38, '#31688e'], [0.5, '#26828e'], [0.63, '#1f9e89'],
    [0.75, '#35b779'], [0.88, '#6ece58'], [1, '#fde725'],
  ],
  plasma: [
    [0, '#0d0887'], [0.13, '#3b049a'], [0.25, '#7201a8'],
    [0.38, '#a31ea1'], [0.5, '#cb4679'], [0.63, '#ed7953'],
    [0.75, '#fb9f3a'], [0.88, '#f7b949'], [1, '#f0f921'],
  ],
  inferno: [
    [0, '#000004'], [0.13, '#160b39'], [0.25, '#420a68'],
    [0.38, '#6a176e'], [0.5, '#932667'], [0.63, '#bc3754'],
    [0.75, '#dd513a'], [0.88, '#f37819'], [1, '#fcffa4'],
  ],
  magma: [
    [0, '#000004'], [0.13, '#180f3d'], [0.25, '#440f76'],
    [0.38, '#721f81'], [0.5, '#9e2f7f'], [0.63, '#cd4071'],
    [0.75, '#f1605d'], [0.88, '#fd9668'], [1, '#fcfdbf'],
  ],
  cividis: [
    [0, '#00224e'], [0.13, '#0a3366'], [0.25, '#1d4870'],
    [0.38, '#345870'], [0.5, '#4d656d'], [0.63, '#686c68'],
    [0.75, '#858570'], [0.88, '#a49e6a'], [1, '#fdea45'],
  ],
  jet: [
    [0, '#00007f'], [0.13, '#0000ff'], [0.25, '#007fff'],
    [0.38, '#00ffff'], [0.5, '#00ff00'], [0.63, '#7fff00'],
    [0.75, '#ffff00'], [0.88, '#ff7f00'], [1, '#ff0000'],
  ],
  hot: [
    [0, '#000000'], [0.33, '#e60000'], [0.66, '#ffa500'],
    [0.83, '#ffff00'], [1, '#ffffff'],
  ],
  cool: [
    [0, '#00ffff'], [1, '#ff00ff'],
  ],
  rainbow: [
    [0, '#ff0000'], [0.17, '#ff8800'], [0.33, '#ffff00'],
    [0.5, '#00ff00'], [0.67, '#0088ff'], [0.83, '#8800ff'], [1, '#ff0000'],
  ],
  copper: [
    [0, '#000000'], [0.25, '#774422'], [0.5, '#cc8844'],
    [0.75, '#ffcc99'], [1, '#ffe6cc'],
  ],
  ylorrd: [
    [0, '#ffffcc'], [0.14, '#ffeda0'], [0.29, '#fed976'],
    [0.43, '#feb24c'], [0.57, '#fd8d3c'], [0.71, '#fc4e2a'],
    [0.86, '#e31a1c'], [1, '#b10026'],
  ],
  bluered: [
    [0, '#0000ff'], [0.13, '#4444ff'], [0.25, '#8888ff'],
    [0.38, '#ccccff'], [0.5, '#ffffff'], [0.63, '#ffcccc'],
    [0.75, '#ff8888'], [0.88, '#ff4444'], [1, '#ff0000'],
  ],
  greens: [
    [0, '#f7fcf5'], [0.2, '#d5efcf'], [0.4, '#9bdb8d'],
    [0.6, '#55c25d'], [0.8, '#238b45'], [1, '#005a32'],
  ],
  reds: [
    [0, '#fff5f0'], [0.17, '#fee0d2'], [0.33, '#fcbba1'],
    [0.5, '#fc9272'], [0.67, '#fb6a4a'], [0.83, '#de2d26'], [1, '#a50f15'],
  ],
  gnuplot: [
    [0, '#000000'], [0.2, '#ff0000'], [0.4, '#ffff00'],
    [0.6, '#5500ff'], [0.8, '#00ffff'], [1, '#ffffff'],
  ],
  spectral: [
    [0, '#d7191c'], [0.25, '#fdae61'], [0.5, '#ffffbf'], [0.75, '#abdda4'], [1, '#2b83ba']
  ],
  rdylbu: [
    [0, '#ca0020'], [0.25, '#f4a582'], [0.5, '#f7f7f7'], [0.75, '#92c5de'], [1, '#0571b0']
  ],
  prgn: [
    [0, '#762a83'], [0.2, '#af8dc3'], [0.4, '#e7d4e8'], [0.6, '#d9f0d3'], [0.8, '#7fbf7b'], [1, '#1b7837']
  ],
  brbg: [
    [0, '#8c510a'], [0.2, '#d8b365'], [0.4, '#f6e8c3'], [0.6, '#c7eae5'], [0.8, '#5ab4ac'], [1, '#01665e']
  ],
  pastel: [
    [0, '#fbb4ae'], [0.2, '#b3cde3'], [0.4, '#ccebc5'], [0.6, '#decbe4'], [0.8, '#fed9a6'], [1, '#ffffcc']
  ],
  set1: [
    [0, '#e41a1c'], [0.2, '#377eb8'], [0.4, '#4daf4a'], [0.6, '#984ea3'], [0.8, '#ff7f00'], [1, '#ffff33']
  ],
  paired: [
    [0, '#a6cee3'], [0.2, '#1f78b4'], [0.4, '#b2df8a'], [0.6, '#33a02c'], [0.8, '#fb9a99'], [1, '#e31a1c']
  ],
  dark2: [
    [0, '#1b9e77'], [0.2, '#d95f02'], [0.4, '#7570b3'], [0.6, '#e7298a'], [0.8, '#66a61e'], [1, '#e6ab02']
  ],
};

/** All available heatmap palette keys for external consumers. */
export const HEATMAP_PALETTE_KEYS = ['bicolor', 'monochrome', ...Object.keys(SCIENTIFIC_SCALES)];

/**
 * Returns a 7-stop diverging color scale as [[position, hexColor], ...].
 *
 * Layout: inv(dark) → inv(mid) → inv(soft) → zero → soft → mid → dark
 *
 * @param {string} [accentName] – e.g. 'blue', 'teal'. Falls back to reading
 *                                data-accent from <html>, defaulting to 'blue'.
 */
export function getAccentHeatmapScale(accentName) {
  let key = accentName;
  if (!key && typeof document !== 'undefined') {
    key = document.documentElement.getAttribute('data-accent') || 'blue';
  }
  if (key === 'purple') key = 'violet';

  const accent = ACCENTS[key] || ACCENTS.blue;
  const isDark = typeof document !== 'undefined'
    && document.documentElement.getAttribute('data-theme') === 'dark';
  const themeConfig = isDark ? accent.dark : accent.light;

  const posRgb = themeConfig.rgb;   // accent
  const negRgb = themeConfig.invRgb; // complement
  const zeroColor = isDark ? '#20282d' : '#f3f5f7';

  return [
    [0,    rgbStrToHex(negRgb)],
    [0.18, mixRgb(negRgb, 0.25)],
    [0.34, mixRgb(negRgb, 0.6)],
    [0.5,  zeroColor],
    [0.66, mixRgb(posRgb, 0.6)],
    [0.82, mixRgb(posRgb, 0.25)],
    [1,    rgbStrToHex(posRgb)],
  ];
}

/**
 * Returns the heatmap color scale for a given palette key.
 * If paletteKey is 'bicolor' or unrecognized, falls back to the
 * accent-based diverging scale.
 *
 * @param {string} paletteKey – e.g. 'viridis', 'magma', 'bicolor'
 * @returns {Array<[number, string]>} Plotly-compatible colorscale
 */
export function getHeatmapPaletteScale(paletteKey) {
  let key = paletteKey || 'bicolor';
  let reverse = false;
  if (key.endsWith('_reversed')) {
    reverse = true;
    key = key.slice(0, -9);
  }

  let scale;
  if (key === 'bicolor') {
    scale = getAccentHeatmapScale();
  } else if (key === 'monochrome') {
    let accentKey;
    if (typeof document !== 'undefined') {
      accentKey = document.documentElement.getAttribute('data-accent') || 'blue';
    }
    if (accentKey === 'purple') accentKey = 'violet';
    const accent = ACCENTS[accentKey] || ACCENTS.blue;
    const isDark = typeof document !== 'undefined'
      && document.documentElement.getAttribute('data-theme') === 'dark';
    const themeConfig = isDark ? accent.dark : accent.light;
    const posRgb = themeConfig.rgb;
    const zeroColor = isDark ? '#20282d' : '#f3f5f7';
    scale = [
      [0, zeroColor],
      [0.5, mixRgb(posRgb, 0.45)],
      [1, rgbStrToHex(posRgb)],
    ];
  } else {
    scale = SCIENTIFIC_SCALES[key] || getAccentHeatmapScale();
  }

  if (reverse) {
    const colors = scale.map((s) => s[1]).reverse();
    return scale.map((s, idx) => [s[0], colors[idx]]);
  }
  return scale;
}
