/**
 * Formatação de números para o passo a passo do sistema linear: fração exata ou decimal,
 * e o LaTeX equivalente. Mesma regra do modal de Eliminação Gaussiana do nuwell-frontend
 * (`math/shared/format.ts`), para os números aparecerem iguais nos dois editores.
 */

export type ModoNumero = 'fracao' | 'decimal';

const EPS = 1e-10;
export const quaseZero = (valor: number): boolean => Math.abs(valor) < EPS;

function mdc(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const resto = x % y;
    x = y;
    y = resto;
  }
  return x || 1;
}

/** Fração exata (tolerância 1e-4, denominador até 1000), ou `null` se não houver. */
function partesDaFracao(x: number): { n: number; d: number } | null {
  if (quaseZero(x)) return { n: 0, d: 1 };
  const sinal = x < 0 ? -1 : 1;
  const abs = Math.abs(x);
  if (Number.isInteger(abs)) return { n: sinal * abs, d: 1 };
  const arredondado = Math.round(abs * 1e6) / 1e6;
  for (let d = 1; d <= 1000; d += 1) {
    const numerador = arredondado * d;
    const perto = Math.round(numerador);
    if (perto !== 0 && Math.abs(numerador - perto) < 1e-4) {
      const divisor = mdc(perto, d);
      return { n: sinal * (perto / divisor), d: d / divisor };
    }
  }
  return null;
}

export function formatarDecimal(x: number): string {
  if (quaseZero(x)) return '0';
  if (Number.isInteger(x)) return String(x);
  const arredondado = Math.round(x * 1e4) / 1e4;
  return Number.isInteger(arredondado) ? String(arredondado) : arredondado.toFixed(3);
}

export function formatarFracao(x: number): string {
  const partes = partesDaFracao(x);
  if (!partes) return formatarDecimal(x);
  return partes.d === 1 ? String(partes.n) : `${partes.n}/${partes.d}`;
}

/** O número na notação escolhida; valor não finito vira `?`. */
export function formatarNumero(x: number, modo: ModoNumero): string {
  if (!Number.isFinite(x)) return '?';
  return modo === 'decimal' ? formatarDecimal(x) : formatarFracao(x);
}

/** O número em LaTeX (`\frac{1}{2}`; `-\frac{3}{2}`). */
export function numeroLatex(x: number): string {
  const partes = partesDaFracao(x);
  if (!partes) return formatarDecimal(x);
  if (partes.d === 1) return String(partes.n);
  return partes.n < 0 ? `-\\frac{${Math.abs(partes.n)}}{${partes.d}}` : `\\frac{${partes.n}}{${partes.d}}`;
}

/** Frações NUMÉRICAS viram decimal (`\frac{1}{2}` → `0.5`); `\frac{x}{2}` fica como está. */
export function latexParaDecimal(latex: string): string {
  return latex.replace(
    /(-?)\\d?frac\{(-?\d+(?:\.\d+)?)\}\{(-?\d+(?:\.\d+)?)\}/g,
    (_inteiro, sinal: string, a: string, b: string) => {
      const na = Number(a);
      const nb = Number(b);
      if (!Number.isFinite(na) || !Number.isFinite(nb) || quaseZero(nb)) return `${sinal}\\frac{${a}}{${b}}`;
      return formatarDecimal((sinal === '-' ? -1 : 1) * (na / nb));
    },
  );
}
