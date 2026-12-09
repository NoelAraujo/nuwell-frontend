import {
  HEATMAP_PALETTES,
  type HeatmapPalette,
} from '../../../../vendor/equation-engine/origem/src/lib/math/shared/heatmap-palettes.ts';
import {
  INTENSIDADE_CALOR_MAX,
  INTENSIDADE_CALOR_MIN,
  PADROES_TABELA,
  type EscalaCalorTabela,
  type MapaCalorTabela,
} from './modelo.ts';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface IntervaloNumerico {
  min: number;
  max: number;
}

export interface IntervalosCalor {
  global: IntervaloNumerico | null;
  porColuna: Map<number, IntervaloNumerico>;
  porLinha: Map<number, IntervaloNumerico>;
}

export interface EstiloCelulaCalor {
  background: string;
  color: string;
  forca: number;
}

export interface MetadadosLegendaCalor {
  minFormatado: string;
  medioFormatado: string;
  maxFormatado: string;
  gradienteCss: string;
  escala: EscalaCalorTabela;
}

const SUFIXO_INVERTIDO = '_reversed';

function clampCanal(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(255, Math.round(v)));
}

export function parseCssColor(valor: string): RgbColor | null {
  const fonte = String(valor || '').trim();
  const hex = fonte.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const raw =
      hex[1]!.length === 3
        ? hex[1]!
            .split('')
            .map((c) => `${c}${c}`)
            .join('')
        : hex[1]!;
    return {
      r: clampCanal(Number.parseInt(raw.slice(0, 2), 16)),
      g: clampCanal(Number.parseInt(raw.slice(2, 4), 16)),
      b: clampCanal(Number.parseInt(raw.slice(4, 6), 16)),
    };
  }
  const rgb = fonte.match(/^rgba?\(([^)]+)\)$/i);
  if (!rgb) return null;
  const partes = rgb[1]!
    .split(',')
    .slice(0, 3)
    .map((p) => clampCanal(Number.parseFloat(p)));
  return partes.length >= 3 ? { r: partes[0]!, g: partes[1]!, b: partes[2]! } : null;
}

export function rgbParaCss(cor: RgbColor): string {
  return `rgb(${cor.r}, ${cor.g}, ${cor.b})`;
}

export function mixColors(inicio: RgbColor, fim: RgbColor, fator: number): RgbColor {
  const f = Math.max(0, Math.min(1, fator));
  return {
    r: clampCanal(inicio.r + (fim.r - inicio.r) * f),
    g: clampCanal(inicio.g + (fim.g - inicio.g) * f),
    b: clampCanal(inicio.b + (fim.b - inicio.b) * f),
  };
}

function luminanciaRelativa(cor: RgbColor): number {
  const canal = (bruto: number) => {
    const c = clampCanal(bruto) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(cor.r) + 0.7152 * canal(cor.g) + 0.0722 * canal(cor.b);
}

export function razaoContraste(a: RgbColor, b: RgbColor): number {
  const la = luminanciaRelativa(a);
  const lb = luminanciaRelativa(b);
  const [claro, escuro] = la > lb ? [la, lb] : [lb, la];
  return (claro + 0.05) / (escuro + 0.05);
}

/** Seleciona texto escuro ou claro com melhor contraste WCAG 2.1 sobre `fundo`. */
export function pickAccessibleTextColor(fundo: RgbColor): string {
  const claro: RgbColor = { r: 255, g: 255, b: 255 };
  const escuro: RgbColor = { r: 15, g: 23, b: 42 };
  return razaoContraste(fundo, claro) >= razaoContraste(fundo, escuro) ? '#ffffff' : '#0f172a';
}

export function resolverStopsPaleta(paletaKey: string | undefined, corBase?: string): RgbColor[] {
  const chaveRaw = paletaKey || PADROES_TABELA.paletaCalor;
  const invertido = chaveRaw.endsWith(SUFIXO_INVERTIDO);
  const baseKey = invertido ? chaveRaw.slice(0, -SUFIXO_INVERTIDO.length) : chaveRaw;

  let stops: RgbColor[] = [];
  if (baseKey === 'monochrome' && corBase) {
    const alvo = parseCssColor(corBase) ?? { r: 37, g: 103, b: 121 };
    const baixo: RgbColor = { r: 243, g: 246, b: 249 };
    stops = [baixo, mixColors(baixo, alvo, 0.5), alvo];
  } else {
    const encontrada: HeatmapPalette | undefined = HEATMAP_PALETTES.find((p) => p.key === baseKey);
    if (encontrada) {
      stops = encontrada.colors.map((c) => parseCssColor(c)).filter((c): c is RgbColor => c !== null);
    }
  }
  if (!stops.length) {
    const alvo = parseCssColor(corBase || '#256779') ?? { r: 37, g: 103, b: 121 };
    stops = [{ r: 243, g: 246, b: 249 }, alvo];
  }
  return invertido ? [...stops].reverse() : stops;
}

export function interpolarPaleta(stops: RgbColor[], normalizado: number): RgbColor {
  if (stops.length === 1) return stops[0]!;
  const n = Math.max(0, Math.min(1, normalizado));
  const idx = n * (stops.length - 1);
  const inf = Math.floor(idx);
  const sup = Math.min(stops.length - 1, Math.ceil(idx));
  return mixColors(stops[inf]!, stops[sup]!, idx - inf);
}

/** Formata número curto PT-BR compartilhado entre legendas de heatmap e gráficos. */
export function formatarNumeroCurto(n: number, locale = 'pt-BR'): string {
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) >= 1000 && Number.isInteger(n)) return n.toLocaleString(locale);
  return Number(n.toPrecision(4)).toLocaleString(locale);
}

/** Resolve quais colunas numéricas participam do mapa de calor. */
export function resolverColunasCalor(
  calor: MapaCalorTabela | null | undefined,
  colunasNumericas: number[],
  totalColunas: number,
): number[] {
  if (!calor?.ativo) return [];
  const escolhidas = calor.colunas?.length ? calor.colunas : colunasNumericas;
  return escolhidas.filter((c) => c >= 0 && c < totalColunas);
}

/** Resolve o intervalo aplicável à célula conforme a escala ativa. */
export function intervaloDaCelula(
  intervalos: IntervalosCalor | null,
  colunasCalorSet: Set<number>,
  escala: EscalaCalorTabela | undefined,
  rowIndex: number,
  colIndex: number,
): IntervaloNumerico | null {
  if (!intervalos || !colunasCalorSet.has(colIndex)) return null;
  const modo = escala ?? PADROES_TABELA.escalaCalor;
  if (modo === 'global') return intervalos.global;
  if (modo === 'linha') return intervalos.porLinha.get(rowIndex) ?? null;
  return intervalos.porColuna.get(colIndex) ?? null;
}

function atualizarIntervalo(atual: IntervaloNumerico | undefined, valor: number): IntervaloNumerico {
  if (!atual) return { min: valor, max: valor };
  return {
    min: valor < atual.min ? valor : atual.min,
    max: valor > atual.max ? valor : atual.max,
  };
}

/** Calcula intervalos global, por coluna e por linha em um único passe sobre a matriz. */
export function calcularIntervalosCalor(
  linhas: string[][],
  colunasParticipantes: number[],
  parseNumero: (valor: unknown) => number,
): IntervalosCalor {
  let global: IntervaloNumerico | null = null;
  const porColuna = new Map<number, IntervaloNumerico>();
  const porLinha = new Map<number, IntervaloNumerico>();

  for (let r = 0; r < linhas.length; r++) {
    const linha = linhas[r];
    if (!linha) continue;
    let ivLinha: IntervaloNumerico | undefined;
    for (const col of colunasParticipantes) {
      const n = parseNumero(linha[col]);
      if (!Number.isFinite(n)) continue;
      global = atualizarIntervalo(global ?? undefined, n);
      porColuna.set(col, atualizarIntervalo(porColuna.get(col), n));
      ivLinha = atualizarIntervalo(ivLinha, n);
    }
    if (ivLinha) porLinha.set(r, ivLinha);
  }

  return { global, porColuna, porLinha };
}

/** Intensidade efetiva (0–1) da cor sobre o branco, já limitada à faixa persistida. */
function fatorIntensidade(config: MapaCalorTabela | undefined): number {
  const bruta = config?.intensidade ?? PADROES_TABELA.intensidadeCalor;
  return Math.max(INTENSIDADE_CALOR_MIN, Math.min(INTENSIDADE_CALOR_MAX, bruta)) / 100;
}

/** Calcula cor de fundo, cor de texto WCAG e força para uma célula do mapa de calor. */
export function estiloCelulaMapaCalor(
  valor: string,
  intervalo: IntervaloNumerico | null | undefined,
  config: MapaCalorTabela | undefined,
  parseNumero: (valor: unknown) => number,
  stopsPreResolvidos?: RgbColor[],
): EstiloCelulaCalor | null {
  if (!config?.ativo || !intervalo) return null;
  const n = parseNumero(valor);
  if (!Number.isFinite(n)) return null;

  const span = intervalo.max - intervalo.min;
  const normalizado = span === 0 ? 0.5 : Math.max(0, Math.min(1, (n - intervalo.min) / span));
  const stops = stopsPreResolvidos ?? resolverStopsPaleta(config.paleta, config.cor);
  const corPura = interpolarPaleta(stops, normalizado);

  const fundo = mixColors({ r: 255, g: 255, b: 255 }, corPura, fatorIntensidade(config));
  const color = pickAccessibleTextColor(fundo);
  const forca = Math.round(normalizado * 100);

  return { background: rgbParaCss(fundo), color, forca };
}

/** Gera metadados da legenda do mapa de calor (mín, médio, máx e gradiente CSS). */
export function legendaMapaCalor(
  intervaloGlobal: IntervaloNumerico | null,
  config: MapaCalorTabela | undefined,
  locale?: string,
): MetadadosLegendaCalor | null {
  if (!config?.ativo || !intervaloGlobal) return null;
  const stops = resolverStopsPaleta(config.paleta, config.cor);
  const intensidade = fatorIntensidade(config);
  const cores = stops.map((cor) => rgbParaCss(mixColors({ r: 255, g: 255, b: 255 }, cor, intensidade)));
  const gradienteCss = cores
    .map((c, i) => `${c} ${cores.length === 1 ? 0 : Math.round((i / (cores.length - 1)) * 100)}%`)
    .join(', ');
  const meio = (intervaloGlobal.min + intervaloGlobal.max) / 2;
  return {
    minFormatado: formatarNumeroCurto(intervaloGlobal.min, locale),
    medioFormatado: formatarNumeroCurto(meio, locale),
    maxFormatado: formatarNumeroCurto(intervaloGlobal.max, locale),
    gradienteCss: `linear-gradient(90deg, ${gradienteCss})`,
    escala: config.escala ?? PADROES_TABELA.escalaCalor,
  };
}
