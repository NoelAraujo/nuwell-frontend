/**
 * Rótulos canônicos de proporção do slide (16:9, 4:3, 1:1) e a tolerância
 * usada para reconhecê-los. Só funções e constantes puras.
 */

/** Proporções exatas que ganham rótulo canônico em vez do decimal. */
export const PROPORCOES_CANONICAS: readonly (readonly [proporcao: number, rotulo: string])[] = [
  [16 / 9, '16:9'],
  [4 / 3, '4:3'],
  [1, '1:1'],
];
export const TOLERANCIA_DA_PROPORCAO = 0.001;

export function rotuloDaProporcao(proporcao: number, locale: string): string {
  const canonica = PROPORCOES_CANONICAS.find(([valor]) => Math.abs(proporcao - valor) < TOLERANCIA_DA_PROPORCAO);
  return canonica ? canonica[1] : `${proporcao.toLocaleString(locale, { maximumFractionDigits: 2 })}:1`;
}
