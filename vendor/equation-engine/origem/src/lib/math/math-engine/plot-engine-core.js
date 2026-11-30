import { requirePlotly } from './runtime.js';
import { getBrowserDocument } from '../../browser/platform.ts';

function toRgbaWithOpacity(colorStr, opacity = 0.25) {
  if (!colorStr) return `rgba(0, 0, 0, ${opacity})`;
  if (colorStr.startsWith('rgba') || colorStr.startsWith('rgb')) {
    const matches = colorStr.match(/[\d.]+/g);
    if (matches && matches.length >= 3) {
      return `rgba(${matches[0]}, ${matches[1]}, ${matches[2]}, ${opacity})`;
    }
  }
  if (colorStr.startsWith('#')) {
    let hex = colorStr.substring(1);
    if (hex.length === 3) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }
    if (hex.length === 6) {
      const r = parseInt(hex.substring(0, 2), 16);
      const g = parseInt(hex.substring(2, 4), 16);
      const b = parseInt(hex.substring(4, 6), 16);
      return `rgba(${r}, ${g}, ${b}, ${opacity})`;
    }
  }
  return colorStr;
}

const ACCENTS = {
  blue: {
    light: { rgb: '37, 99, 235', invRgb: '234, 88, 12' }, // Blue vs Orange
    dark: { rgb: '59, 130, 246', invRgb: '251, 146, 60' }
  },
  violet: {
    light: { rgb: '124, 58, 237', invRgb: '232, 162, 42' }, // Violet vs Amber
    dark: { rgb: '167, 139, 250', invRgb: '251, 191, 36' }
  },
  teal: {
    light: { rgb: '15, 118, 110', invRgb: '219, 39, 119' }, // Teal vs Pink
    dark: { rgb: '45, 212, 191', invRgb: '244, 114, 182' }
  },
  green: {
    light: { rgb: '34, 197, 94', invRgb: '219, 39, 119' }, // Green vs Pink/Magenta
    dark: { rgb: '74, 222, 128', invRgb: '244, 114, 182' }
  },
  amber: {
    light: { rgb: '232, 162, 42', invRgb: '124, 58, 237' }, // Amber vs Violet
    dark: { rgb: '251, 191, 36', invRgb: '167, 139, 250' }
  },
  orange: {
    light: { rgb: '234, 88, 12', invRgb: '37, 99, 235' }, // Orange vs Blue
    dark: { rgb: '251, 146, 60', invRgb: '59, 130, 246' }
  },
  red: {
    light: { rgb: '239, 68, 68', invRgb: '15, 118, 110' }, // Red vs Teal
    dark: { rgb: '248, 113, 113', invRgb: '45, 212, 191' }
  },
  pink: {
    light: { rgb: '219, 39, 119', invRgb: '15, 118, 110' }, // Pink vs Teal
    dark: { rgb: '244, 114, 182', invRgb: '45, 212, 191' }
  },
  slate: {
    light: { rgb: '71, 85, 105', invRgb: '234, 88, 12' }, // Slate vs Orange/Amber
    dark: { rgb: '148, 163, 184', invRgb: '251, 146, 60' }
  }
};

const CLASSIC_PALETTES = {
  'viridis': {
    name: 'Viridis',
    colors: ['#440154', '#414487', '#2a788e', '#22a884', '#7ad151', '#fde725']
  },
  'gnuplot': {
    name: 'Gnuplot',
    colors: ['#000000', '#ff0000', '#ffff00', '#5500ff', '#00ffff', '#ffffff']
  },
  'jet': {
    name: 'Jet',
    colors: ['#00007f', '#0000ff', '#007fff', '#00ffff', '#7fff7f', '#ffff00', '#ff7f00', '#ff0000', '#7f0000']
  },
  'hot': {
    name: 'Hot',
    colors: ['#0b0000', '#550000', '#aa0000', '#ff0000', '#ff5500', '#ffaa00', '#ffff00', '#ffff55', '#ffffaa', '#ffffff']
  },
  'cool': {
    name: 'Cool',
    colors: ['#00ffff', '#ff00ff']
  },
  'magma': {
    name: 'Magma',
    colors: ['#000004', '#1b0c41', '#4a0c6b', '#781c6d', '#a52c60', '#cf4049', '#ed6925', '#fb9b06', '#fcfdbf']
  },
  'plasma': {
    name: 'Plasma',
    colors: ['#0d0887', '#46039f', '#7201a8', '#9c179e', '#bd3786', '#d8576b', '#ed7953', '#fb9f3a', '#fdca26', '#f0f921']
  },
  'inferno': {
    name: 'Inferno',
    colors: ['#000004', '#160b39', '#420a68', '#6a176e', '#932667', '#bc3754', '#dd513a', '#f37819', '#fca50a', '#fcfdbf']
  },
  'cividis': {
    name: 'Cividis',
    colors: ['#00204d', '#1f3b6d', '#41578c', '#64749d', '#8992ad', '#afb1be', '#d6d2cf', '#fcedbe']
  },
  'rainbow': {
    name: 'Rainbow',
    colors: ['#ff0000', '#ff7f00', '#ffff00', '#00ff00', '#0000ff', '#4b0082', '#8b00ff']
  },
  'copper': {
    name: 'Copper',
    colors: ['#000000', '#331a0e', '#66351d', '#994f2b', '#cc6a3a', '#ff8549', '#ffa06e', '#ffbb93', '#ffd7b8', '#fff2dd']
  },
  'ylorrd': {
    name: 'YlOrRd',
    colors: ['#ffffcc', '#ffeda0', '#fed976', '#feb24c', '#fd8d3c', '#fc4e2a', '#e31a1c', '#bd0026', '#800026']
  },
  'greens': {
    name: 'Greens',
    colors: ['#f7fcf5', '#9bdb8d', '#55c25d', '#238b45', '#005a32']
  },
  'reds': {
    name: 'Reds',
    colors: ['#fff5f0', '#fcbba1', '#fc9272', '#de2d26', '#a50f15']
  },
  'bluered': {
    name: 'Blue-Red',
    colors: ['#0000ff', '#8888ff', '#ffffff', '#ff8888', '#ff0000']
  },
  'spectral': {
    name: 'Spectral',
    colors: ['#d7191c', '#fdae61', '#ffffbf', '#abdda4', '#2b83ba']
  },
  'rdylbu': {
    name: 'RdYlBu',
    colors: ['#ca0020', '#f4a582', '#f7f7f7', '#92c5de', '#0571b0']
  },
  'prgn': {
    name: 'PRGn',
    colors: ['#762a83', '#af8dc3', '#e7d4e8', '#d9f0d3', '#7fbf7b', '#1b7837']
  },
  'brbg': {
    name: 'BrBG',
    colors: ['#8c510a', '#d8b365', '#f6e8c3', '#c7eae5', '#5ab4ac', '#01665e']
  },
  'pastel': {
    name: 'Pastel',
    colors: ['#fbb4ae', '#b3cde3', '#ccebc5', '#decbe4', '#fed9a6', '#ffffcc']
  },
  'set1': {
    name: 'Set1',
    colors: ['#e41a1c', '#377eb8', '#4daf4a', '#984ea3', '#ff7f00', '#ffff33']
  },
  'paired': {
    name: 'Paired',
    colors: ['#a6cee3', '#1f78b4', '#b2df8a', '#33a02c', '#fb9a99', '#e31a1c']
  },
  'dark2': {
    name: 'Dark2',
    colors: ['#1b9e77', '#d95f02', '#7570b3', '#e7298a', '#66a61e', '#e6ab02']
  }
};

export class AdvancedPlotEngine {
  constructor(container) {
    this.container = container;
    this.settings = {};
  }

  setContainer(container) {
    this.container = container;
  }

  clear() {
    if (this.container) this.container.innerHTML = '';
  }

  getColors() {
    const settings = this.settings || {};
    const isDark = (getBrowserDocument()?.documentElement?.getAttribute('data-theme') || 'light') === 'dark';
    const themeStr = settings.theme || (isDark ? 'dark' : 'light');
    const rawAccentKey = settings.accent || getBrowserDocument()?.documentElement?.getAttribute('data-accent') || 'blue';
    const accentKey = rawAccentKey === 'purple' ? 'violet' : rawAccentKey;
    
    let palette = settings.palette || 'bicolor';
    let reverse = false;
    if (palette.endsWith('_reversed')) {
      reverse = true;
      palette = palette.slice(0, -9);
    }

    let colors;
    if (palette !== 'bicolor' && palette !== 'monochrome' && CLASSIC_PALETTES[palette]) {
      colors = [...CLASSIC_PALETTES[palette].colors];
    } else {
      const accent = ACCENTS[accentKey] || ACCENTS.blue;
      const themeConfig = themeStr === 'dark' ? accent.dark : accent.light;
      const rgb = themeConfig.rgb;
      const invRgb = themeConfig.invRgb;

      if (palette === 'monochrome') {
        colors = [
          `rgba(${rgb}, 1.0)`,
          `rgba(${rgb}, 0.76)`,
          `rgba(${rgb}, 0.52)`,
          `rgba(${rgb}, 0.34)`,
          `rgba(${rgb}, 0.18)`
        ];
      } else { // default bicolor
        colors = [
          `rgba(${rgb}, 1.0)`,
          `rgba(${rgb}, 0.65)`,
          `rgba(${rgb}, 0.35)`,
          `rgba(${invRgb}, 1.0)`,
          `rgba(${invRgb}, 0.65)`,
          `rgba(${invRgb}, 0.35)`
        ];
      }
    }

    if (reverse) {
      colors.reverse();
    }
    return colors;
  }

  getColorscale(colors) {
    const settings = this.settings || {};
    let palette = settings.palette || 'bicolor';
    if (palette.endsWith('_reversed')) {
      palette = palette.slice(0, -9);
    }

    if (palette === 'monochrome') {
      return [
        [0, colors[4 % colors.length]],
        [0.5, colors[2 % colors.length]],
        [1, colors[0]]
      ];
    } else if (palette === 'bicolor') {
      return [
        [0, colors[3 % colors.length]],
        [0.5, colors[1 % colors.length]],
        [1, colors[0]]
      ];
    } else {
      return colors.map((col, idx) => [idx / (colors.length - 1), col]);
    }
  }

  fitYRange(yArr, paddingFactor = 0.12) {
    const valid = (yArr || []).filter((value) => value !== null && Number.isFinite(value));
    if (valid.length === 0) return null;
    const yMin = Math.min(...valid);
    const yMax = Math.max(...valid);
    const spread = yMax - yMin;
    if (spread < 1e-9) return [yMin - 1, yMax + 1];
    const pad = spread * paddingFactor;
    return [yMin - pad, yMax + pad];
  }

  getLegendLayout(title, indep, dep, yRange = null) {
    const yaxis = { title: dep };
    if (yRange) yaxis.range = yRange;
    return {
      title,
      xaxis: { title: indep },
      yaxis,
      legend: {
        orientation: 'h',
        yanchor: 'top',
        y: -0.18,
        xanchor: 'center',
        x: 0.5
      },
      margin: { t: 32, b: 64 }
    };
  }

  getCssVar(name, fallback) {
    const doc = getBrowserDocument();
    if (!doc) return fallback;
    const val = getComputedStyle(doc.documentElement).getPropertyValue(name).trim();
    return val || fallback;
  }

  withAlpha(rgbVarName, alpha, fallbackRgba) {
    const rgb = this.getCssVar(rgbVarName, '');
    return rgb ? `rgba(${rgb}, ${alpha})` : fallbackRgba;
  }

  getOfficialVizScale() {
    const isDark = (getBrowserDocument()?.documentElement?.getAttribute('data-theme') || 'light') === 'dark';
    return [
      [0, this.getCssVar('--viz-neg-strong', isDark ? '#f2a17f' : '#b85c38')],
      [0.18, this.getCssVar('--viz-neg-mid', isDark ? '#d98a6a' : '#d9886a')],
      [0.34, this.getCssVar('--viz-neg-soft', isDark ? '#4a2b24' : '#f4c6b8')],
      [0.5, this.getCssVar('--viz-zero', isDark ? '#20282d' : '#f3f5f7')],
      [0.66, this.getCssVar('--viz-pos-soft', isDark ? '#173c39' : '#bfede4')],
      [0.82, this.getCssVar('--viz-pos-mid', isDark ? '#7ce6d4' : '#45c2af')],
      [1, this.getCssVar('--viz-pos-strong', isDark ? '#3ed6bf' : '#0f9d8a')]
    ];
  }

  getPlotTheme() {
    const isDark = (getBrowserDocument()?.documentElement?.getAttribute('data-theme') || 'light') === 'dark';
    const colors = this.getColors();
    const primary = colors[0];
    const info = colors[3 % colors.length];
    const success = colors[0];
    const danger = colors[3 % colors.length];
    const warning = '#f59e0b';
    const surface = this.getCssVar('--color-surface', isDark ? '#121624' : '#ffffff');
    const background = this.getCssVar('--color-background', isDark ? '#0b1020' : '#f8fafc');
    const text = this.getCssVar('--color-text', isDark ? '#e0e0f0' : '#0f172a');
    const textSecondary = this.getCssVar('--color-text-secondary', isDark ? '#9ba0c0' : '#334155');
    const border = this.getCssVar('--color-border', isDark ? '#252839' : '#e2e8f0');
    
    // Grid/Zero line dynamic CSS variable tokens matching our new theme standards
    const grid = this.getCssVar('--chart-grid', isDark ? 'rgba(255, 255, 255, 0.2)' : 'rgba(15, 23, 42, 0.2)');
    const zero = this.getCssVar('--chart-zeroline', isDark ? 'rgba(255, 255, 255, 0.35)' : 'rgba(15, 23, 42, 0.35)');
    const contourColor = this.getCssVar('--chart-3d-contour', isDark ? 'rgba(48, 70, 121, 0.2)' : 'rgba(15, 23, 42, 0.45)');
    
    const showGrid = this.settings.showGrid !== false;
    const showLegend = this.settings.showLegend !== false;
    const showSurfaceGrid = this.settings.showSurfaceGrid !== false;
    const showAxisLabels = this.settings.showAxisLabels !== false;
    const showColorbar = this.settings.showColorbar !== false;

    const officialVizScale = this.getColorscale(colors);

    return {
      isDark,
      primary,
      info,
      success,
      danger,
      warning,
      surface,
      background,
      text,
      textSecondary,
      border,
      grid,
      zero,
      contourColor,
      showGrid,
      showLegend,
      showSurfaceGrid,
      showAxisLabels,
      showColorbar,
      positiveFill: toRgbaWithOpacity(colors[2 % colors.length] || colors[0], 0.35),
      negativeFill: toRgbaWithOpacity(colors[5 % colors.length] || colors[3 % colors.length], 0.35),
      lineSoft: colors[1 % colors.length] || colors[0],
      lineStrong: colors[0],
      arrow: colors[0],
      arrowDark: isDark ? 'rgba(6, 12, 22, 0.95)' : 'rgba(15, 23, 42, 0.9)',
      arrowLight: isDark ? 'rgba(248, 250, 252, 0.92)' : 'rgba(255, 255, 255, 0.92)',
      streamDark: isDark ? 'rgba(6, 12, 22, 0.78)' : 'rgba(15, 23, 42, 0.7)',
      streamLight: isDark ? 'rgba(248, 250, 252, 0.9)' : 'rgba(255, 255, 255, 0.9)',
      colorway: colors,
      sequentialScale: officialVizScale,
      heatScale: officialVizScale
    };
  }

  applyThemeLayout(layout = {}) {
    const theme = this.getPlotTheme();
    const zoom = this.settings.zoom || 1;

    const layoutFont = layout.font || {};
    const mainFontSize = layoutFont.size ? Math.round(layoutFont.size * zoom) : Math.round(12 * zoom);

    const layoutLegendFont = (layout.legend && layout.legend.font) || {};
    const legendFontSize = layoutLegendFont.size ? Math.round(layoutLegendFont.size * zoom) : Math.round(11 * zoom);

    const merged = {
      autosize: true,
      paper_bgcolor: theme.surface,
      plot_bgcolor: theme.surface,
      font: {
        color: theme.text,
        ...layoutFont,
        size: mainFontSize
      },
      colorway: theme.colorway,
      showlegend: theme.showLegend,
      legend: {
        orientation: 'h',
        yanchor: 'top',
        y: -0.18,
        xanchor: 'center',
        x: 0.5,
        ...(layout.legend || {}),
        font: {
          size: legendFontSize,
          color: theme.textSecondary,
          ...layoutLegendFont,
          size: legendFontSize
        }
      },
      margin: {
        b: Math.round(64 * zoom),
        ...(layout.margin || {})
      },
      ...layout
    };

    // Suppress Plotly title when title is rendered externally:
    // - For inline figure panels via nmh-inline-figure-title
    // - For the overlay via PlotView header row
    const isInlineFigure = this.container?.classList?.contains('nmh-inline-figure-plot');
    if (isInlineFigure) {
      delete merged.title;
    }

    if (merged.xaxis) {
      const axisFont = merged.xaxis.font || {};
      const axisFontSize = axisFont.size ? Math.round(axisFont.size * zoom) : undefined;
      const tickFont = merged.xaxis.tickfont || {};
      const tickFontSize = tickFont.size ? Math.round(tickFont.size * zoom) : undefined;
      const titleFont = (merged.xaxis.title && merged.xaxis.title.font) || {};
      const titleFontSize = titleFont.size ? Math.round(titleFont.size * zoom) : undefined;

      merged.xaxis = {
        showgrid: theme.showGrid,
        gridcolor: theme.grid,
        zeroline: theme.showGrid,
        zerolinecolor: theme.zero,
        linecolor: theme.border,
        tickfont: {
          color: theme.textSecondary,
          ...tickFont,
          ...(tickFontSize ? { size: tickFontSize } : {})
        },
        title: merged.xaxis.title,
        ...merged.xaxis,
        showticklabels: theme.showAxisLabels,
        ...(axisFontSize ? { font: { ...axisFont, size: axisFontSize } } : {})
      };
      if (merged.xaxis.title && typeof merged.xaxis.title === 'object') {
        merged.xaxis.title = {
          ...merged.xaxis.title,
          ...(titleFontSize ? { font: { ...titleFont, size: titleFontSize } } : {})
        };
      }
    }

    if (merged.yaxis) {
      const axisFont = merged.yaxis.font || {};
      const axisFontSize = axisFont.size ? Math.round(axisFont.size * zoom) : undefined;
      const tickFont = merged.yaxis.tickfont || {};
      const tickFontSize = tickFont.size ? Math.round(tickFont.size * zoom) : undefined;
      const titleFont = (merged.yaxis.title && merged.yaxis.title.font) || {};
      const titleFontSize = titleFont.size ? Math.round(titleFont.size * zoom) : undefined;

      merged.yaxis = {
        showgrid: theme.showGrid,
        gridcolor: theme.grid,
        zeroline: theme.showGrid,
        zerolinecolor: theme.zero,
        linecolor: theme.border,
        tickfont: {
          color: theme.textSecondary,
          ...tickFont,
          ...(tickFontSize ? { size: tickFontSize } : {})
        },
        title: merged.yaxis.title,
        ...merged.yaxis,
        showticklabels: theme.showAxisLabels,
        ...(axisFontSize ? { font: { ...axisFont, size: axisFontSize } } : {})
      };
      if (merged.yaxis.title && typeof merged.yaxis.title === 'object') {
        merged.yaxis.title = {
          ...merged.yaxis.title,
          ...(titleFontSize ? { font: { ...titleFont, size: titleFontSize } } : {})
        };
      }
    }
    if (merged.scene) {
      const scene = { ...merged.scene };
      const axisNames = ['xaxis', 'yaxis', 'zaxis'];
      axisNames.forEach((axisName) => {
        if (!scene[axisName]) scene[axisName] = {};
        scene[axisName] = {
          backgroundcolor: theme.surface,
          showgrid: theme.showGrid,
          gridcolor: theme.grid,
          zeroline: theme.showGrid,
          zerolinecolor: theme.zero,
          linecolor: theme.border,
          color: theme.textSecondary,
          ...scene[axisName],
          showticklabels: theme.showAxisLabels
        };
      });
      merged.scene = scene;
    }
    if (merged.polar) {
      merged.polar = {
        bgcolor: theme.surface,
        radialaxis: {
          showgrid: theme.showGrid,
          gridcolor: theme.grid,
          linecolor: theme.border,
          tickfont: { color: theme.textSecondary },
          ...(merged.polar.radialaxis || {})
        },
        angularaxis: {
          showgrid: theme.showGrid,
          gridcolor: theme.grid,
          linecolor: theme.border,
          tickfont: { color: theme.textSecondary },
          ...(merged.polar.angularaxis || {})
        },
        ...merged.polar
      };
    }

    // Enforce 1:1 aspect ratio: when enabled, add scaleanchor so x and y axes
    // share the same scale.  When disabled, remove constraints for independent scaling.
    const enforce1to1 = this.settings.enforce1to1 !== false;
    if (enforce1to1) {
      // Add scaleanchor on 2D cartesian axes (skip polar/scene).
      // Only add if neither axis already has a scaleanchor (avoid circular refs).
      if (merged.xaxis && merged.yaxis && !merged.polar && !merged.scene) {
        if (!merged.xaxis.scaleanchor && !merged.yaxis.scaleanchor) {
          merged.xaxis.scaleanchor = 'y';
          merged.xaxis.scaleratio = 1;
        }
      }
    } else {
      if (merged.xaxis) {
        delete merged.xaxis.scaleanchor;
        delete merged.xaxis.constrain;
        delete merged.xaxis.scaleratio;
      }
      if (merged.yaxis) {
        delete merged.yaxis.scaleanchor;
        delete merged.yaxis.constrain;
        delete merged.yaxis.scaleratio;
      }
    }

    return merged;
  }

  plot(data, layout = {}, config) {
    const Plotly = requirePlotly();
    return Plotly.newPlot(this.container, data, this.applyThemeLayout(layout), config);
  }

  executePlot(candidate) {
    this.clear();
    this.settings = candidate.settings || {};
    const dispatch = {
      line_2d: () => this.line2D(candidate),
      surface_3d: () => this.surface3D(candidate),
      surface_3d_pm: () => this.surface3DPlusMinus(candidate),
      contour_map: () => this.contourMap(candidate),
      polar: () => this.polar(candidate),
      parametric_2d: () => this.parametric2D(candidate),
      parametric_3d: () => this.parametric3D(candidate),
      vector_field_2d: () => this.vectorField2D(candidate),
      vector_field_3d: () => this.vectorField3D(candidate),
      ode_1st_order: () => this.ode1stOrder(candidate),
      ode_2nd_order: () => this.ode2ndOrder(candidate),
      pde_heat: () => this.pdeHeat(candidate),
      definite_integral: () => this.definiteIntegral(candidate),
      indefinite_integral: () => this.indefiniteIntegral(candidate),
      parametric_surface_3d: () => this.parametricSurface3D(candidate),
      linear_constraint: () => this.linearConstraint(candidate)
    };
    if (!dispatch[candidate.type]) throw new Error('Tipo nao suportado: ' + candidate.type);
    return dispatch[candidate.type]();
  }
}