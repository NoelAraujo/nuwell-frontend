/** Referências persistentes permitidas, sem aceitar variáveis CSS arbitrárias. */
export type TipoPaletaHarmonica = 'text' | 'background' | 'annotation';
export function referenciaCorHarmonica(tipo: TipoPaletaHarmonica, indice: number): string {
  return `var(--harmonia-${tipo}-${indice})`;
}
export function lerCorHarmonica(valor: unknown): { tipo: TipoPaletaHarmonica; indice: number } | null {
  if (typeof valor !== 'string') return null;
  const match = /^var\(--harmonia-(text|background|annotation)-([0-3])\)$/.exec(valor);
  return match ? { tipo: match[1] as TipoPaletaHarmonica, indice: Number(match[2]) } : null;
}
