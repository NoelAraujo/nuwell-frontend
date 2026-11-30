/**
 * format.ts — formatação NUMÉRICA e de LaTeX de exibição (dono único).
 *
 * Existiam DUAS cópias destas funções: esta (tipada, mas sem nenhum consumidor)
 * e `modules/gaussian/gaussian-formatting.ts` (com `@ts-nocheck`, usada de
 * verdade). Agora as duas pontas vêm daqui; o módulo do gauss ficou só com o
 * `renderMath` (KaTeX). Ver REFACTORING.md (Fase 7, parser-refactor — fechado).
 *
 * Vem para cá o que é decisão de EXIBIÇÃO — como mostrar um número (fração ou
 * decimal) — e não de matemática: nada aqui calcula, só formata. É o par
 * "número" do que `parse/latex-format.ts` faz com o texto LaTeX.
 */
export const MODE_FRACTION = 'fraction'
export const MODE_DECIMAL = 'decimal'

const EPS = 1e-10

function approxZero(value: number) {
  return Math.abs(value) < EPS
}

function gcd(a: number, b: number) {
  let x = Math.abs(a)
  let y = Math.abs(b)
  while (y !== 0) {
    const temp = y
    y = x % y
    x = temp
  }
  return x || 1
}

/** Fração exata (até 1e-4 de tolerância, denominador no máximo 1000), ou null. */
function toFractionParts(x: number) {
  if (approxZero(x)) return { n: 0, d: 1 }
  const sign = x < 0 ? -1 : 1
  const abs = Math.abs(x)
  if (Number.isInteger(abs)) return { n: sign * abs, d: 1 }
  const rounded = Math.round(abs * 1e6) / 1e6
  for (let denominator = 1; denominator <= 1000; denominator += 1) {
    const numerator = rounded * denominator
    const near = Math.round(numerator)
    if (near !== 0 && Math.abs(numerator - near) < 1e-4) {
      const divisor = gcd(near, denominator)
      return { n: sign * (near / divisor), d: denominator / divisor }
    }
  }
  return null
}

export function formatDecimal(x: number) {
  if (approxZero(x)) return '0'
  if (Number.isInteger(x)) return String(x)
  const rounded = Math.round(x * 1e4) / 1e4
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(3)
}

/**
 * Número curto para EXIBIÇÃO: inteiro sem casas decimais, senão arredondado em
 * até `digits` casas — sem zeros à direita (`0.5`, não `0.500`).
 *
 * Existia copiado em quatro lugares (motor do determinante, dois overlays da
 * região viável e o simplex), cada um com a sua tolerância: a regra é a mesma, é
 * o número de casas que muda. Aqui a decisão fica num lugar só.
 */
export function formatCompactNumber(value: number, digits = 3): string {
  if (!Number.isFinite(value)) return String(value ?? '?')
  const factor = 10 ** digits
  const rounded = Math.round(value * factor) / factor
  return Object.is(rounded, -0) ? '0' : String(rounded)
}

export function formatFraction(x: number) {
  const parts = toFractionParts(x)
  if (!parts) return formatDecimal(x)
  if (parts.d === 1) return String(parts.n)
  return `${parts.n}/${parts.d}`
}

export function formatNumLatex(x: number) {
  const parts = toFractionParts(x)
  if (!parts) return formatDecimal(x)
  if (parts.d === 1) return String(parts.n)
  if (parts.n < 0) return `-\\frac{${Math.abs(parts.n)}}{${parts.d}}`
  return `\\frac{${parts.n}}{${parts.d}}`
}

export function latexToPlain(expr: string, mode: string) {
  const base = String(expr || '')
    .replace(/\\left|\\right/g, '')
    .replace(/\\cdot/g, '*')
    .replace(/\\leftrightarrow/g, '↔')
    .replace(/\\leftarrow/g, '←')
    .replace(/\\text\{([^}]+)\}/g, '$1')
    .replace(/_\{(\d+)\}/g, '$1')
    .replace(/_([0-9]+)/g, '$1')

  const fracExpanded = base.replace(/(-?)\\d?frac\{([^}]+)\}\{([^}]+)\}/g, (_, sign, a, b) => {
    if (mode === MODE_DECIMAL) {
      const na = Number(String(a).replace(/[^0-9.-]/g, ''))
      const nb = Number(String(b).replace(/[^0-9.-]/g, ''))
      if (Number.isFinite(na) && Number.isFinite(nb) && !approxZero(nb)) {
        const value = (sign === '-' ? -1 : 1) * (na / nb)
        return formatDecimal(value)
      }
    }
    return `${sign}${a}/${b}`
  })

  return fracExpanded.replace(/\s+/g, ' ').trim()
}

/**
 * Troca frações NUMÉRICAS pelo decimal equivalente (`\frac{1}{2}` → `0.5`).
 *
 * Só mexe quando numerador e denominador são números: `\frac{x}{2}` fica como
 * está, senão o modo decimal destruiria a expressão.
 */
export function latexToDecimalTex(expr: string) {
  return String(expr || '').replace(
    /(-?)\\d?frac\{(-?\d+(?:\.\d+)?)\}\{(-?\d+(?:\.\d+)?)\}/g,
    (_, sign, a, b) => {
      const na = Number(a)
      const nb = Number(b)
      if (!Number.isFinite(na) || !Number.isFinite(nb) || approxZero(nb)) {
        return `${sign}\\frac{${a}}{${b}}`
      }
      const value = (sign === '-' ? -1 : 1) * (na / nb)
      return formatDecimal(value)
    },
  )
}
