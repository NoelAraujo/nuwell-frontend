/** Referências persistentes permitidas, sem aceitar variáveis CSS arbitrárias. */
export const TIPOS_PALETA_HARMONICA = ['text', 'background', 'annotation', 'wheel'] as const;
/** `wheel`: tons da roda das cores, para distinguir coisas; os outros são variações do próprio destaque. */
export type TipoPaletaHarmonica = (typeof TIPOS_PALETA_HARMONICA)[number];
export function referenciaCorHarmonica(tipo: TipoPaletaHarmonica, indice: number): string {
  return `var(--harmonia-${tipo}-${indice})`;
}
export function lerCorHarmonica(valor: unknown): { tipo: TipoPaletaHarmonica; indice: number } | null {
  if (typeof valor !== 'string') return null;
  const match = /^var\(--harmonia-(text|background|annotation|wheel)-([0-3])\)$/.exec(valor);
  return match ? { tipo: match[1] as TipoPaletaHarmonica, indice: Number(match[2]) } : null;
}
