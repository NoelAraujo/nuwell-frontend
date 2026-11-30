export type SlideDimensionUnit = 'px' | 'cm';

export const PIXELS_PER_CENTIMETER = 96 / 2.54;
export const DEFAULT_SLIDE_WIDTH_PX = 1920;
export const DEFAULT_SLIDE_HEIGHT_PX = 1080;
export const MAX_SLIDE_DIMENSION_PX = 100_000;

export interface SlideDimensionPreset {
  id: string;
  labelKey: string;
  widthPx: number;
  heightPx: number;
}

const A4_SHORT_PX = 210 * PIXELS_PER_CENTIMETER;
const A4_LONG_PX = 297 * PIXELS_PER_CENTIMETER;

export const SLIDE_DIMENSION_PRESETS: readonly SlideDimensionPreset[] = [
  { id: '800x600', labelKey: 'settings.preset800x600', widthPx: 800, heightPx: 600 },
  { id: 'hd', labelKey: 'settings.presetHD', widthPx: 1280, heightPx: 720 },
  { id: 'full-hd', labelKey: 'settings.presetFullHD', widthPx: 1920, heightPx: 1080 },
  { id: '2.5k', labelKey: 'settings.preset2_5K', widthPx: 2560, heightPx: 1440 },
  { id: '4k', labelKey: 'settings.preset4K', widthPx: 3840, heightPx: 2160 },
  { id: 'a4-portrait', labelKey: 'settings.presetA4Portrait', widthPx: A4_SHORT_PX, heightPx: A4_LONG_PX },
  { id: 'a4-landscape', labelKey: 'settings.presetA4Landscape', widthPx: A4_LONG_PX, heightPx: A4_SHORT_PX },
];

/** `fallback` é o padrão do eixo pedido (largura por omissão; passe a altura padrão para a altura). */
export function dimensaoEmPixels(value: number, unit: SlideDimensionUnit, fallback = DEFAULT_SLIDE_WIDTH_PX): number {
  const pixels = unit === 'cm' ? value * PIXELS_PER_CENTIMETER : value;
  if (!Number.isFinite(pixels)) return fallback;
  return Math.max(1, Math.min(MAX_SLIDE_DIMENSION_PX, Math.round(pixels * 100) / 100));
}

export function dimensaoNaUnidade(valuePx: number, unit: SlideDimensionUnit): number {
  const value = unit === 'cm' ? valuePx / PIXELS_PER_CENTIMETER : valuePx;
  return unit === 'cm' ? Math.round(value * 100) / 100 : Math.round(value);
}

export function rotuloPreset(widthPx: number, heightPx: number): string {
  const preset = SLIDE_DIMENSION_PRESETS.find(
    (item) => Math.abs(item.widthPx - widthPx) < 0.02 && Math.abs(item.heightPx - heightPx) < 0.02,
  );
  return preset?.id ?? 'custom';
}

export function segundosAteHorario(horario: string, agora = new Date()): number {
  const match = /^(\d{2}):(\d{2})$/.exec(horario);
  if (!match) return 0;
  const horas = Number(match[1]);
  const minutos = Number(match[2]);
  if (horas > 23 || minutos > 59) return 0;

  const termino = new Date(agora);
  termino.setHours(horas, minutos, 0, 0);
  if (termino.getTime() <= agora.getTime()) termino.setDate(termino.getDate() + 1);
  return Math.max(0, Math.ceil((termino.getTime() - agora.getTime()) / 1000));
}
