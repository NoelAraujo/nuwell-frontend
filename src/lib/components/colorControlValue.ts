import { parseColorWithAlpha, toHex } from '../block-studio/cores.ts';

/**
 * `<input type="color">` só aceita `#rrggbb`. Qualquer outra forma (`#abc`, `#rrggbbaa`,
 * `rgba()`) vira `#000000` quando atribuída crua; converte primeiro e descarta o alfa.
 */
export function valorDoInputCor(color: string): string {
  const parsed = parseColorWithAlpha(color);
  return parsed ? toHex([parsed.r, parsed.g, parsed.b]) : '#000000';
}
