/**
 * latex-format.ts — regras de formatação de LaTeX COMPARTILHADAS (F4.0).
 *
 * Fonte única das regras que valem para qualquer LaTeX de **exibição**, venha
 * ele do printer do core (AST → LaTeX) ou da conversão do motor
 * (mathjs → LaTeX, via `toTex`):
 *
 *   - `\left(x\right)` de um único símbolo perde os parênteses
 *     (`\cos\left(t\right)` → `\cos t`), mas preserva quando há soma/lista;
 *   - espaço é REPOSTO quando o argumento de um comando é letra — sem isso
 *     `\cos` + `t` vira `\cost`, comando inexistente (KaTeX vermelho);
 *   - `\exp(…)` → `e^{…}` com casamento de parênteses por contagem (não regex
 *     guloso);
 *   - `\cdot` só sobrevive entre NÚMEROS; `~` (multiplicação do mathjs) some
 *     entre número e símbolo e permanece entre símbolos;
 *   - vocabulário de símbolo: `theta` → `\theta`, `x1` → `x_{1}`.
 *
 * Estas regras viviam dentro de `overlays/plot/candidateTitle.ts` (título da
 * figura). Continuam sendo **apresentação**: nada aqui resolve matemática.
 */

/**
 * Troca `\exp(...)` por `e^{...}` casando o parêntese CERTO.
 *
 * A versão anterior disto era um regex guloso, e num título com dois grupos
 * (`\exp\left(2x\right)\sin\left(3x\right)`) ele engolia o `\right)` do grupo
 * seguinte: saía `e^{2x\right)\sin\left(3x}` e o KaTeX pintava o cabeçalho de
 * vermelho. Aqui o fechamento é encontrado contando os grupos abertos.
 */
export function convertExpToPower(tex: unknown): string {
  const source = String(tex ?? '')
  let out = ''
  let index = 0

  while (index < source.length) {
    if (source.startsWith('\\exp', index)) {
      let cursor = index + 4
      while (cursor < source.length && /\s/.test(source[cursor])) cursor += 1

      if (source.startsWith('\\left(', cursor)) {
        const close = findMatchingRight(source, cursor)
        if (close > cursor) {
          out += `e^{${source.slice(cursor + 6, close)}}`
          index = close + 7
          continue
        }
      } else if (source[cursor] === '(') {
        const close = findMatchingSimpleParen(source, cursor)
        if (close > cursor) {
          out += `e^{${source.slice(cursor + 1, close)}}`
          index = close + 1
          continue
        }
      }
    }
    out += source[index]
    index += 1
  }

  return out
}

/** Índice do `)` que fecha o `(` aberto em `start` (parênteses simples), ou -1. */
function findMatchingSimpleParen(tex: string, start: number): number {
  let depth = 0
  for (let index = start; index < tex.length; index += 1) {
    if (tex[index] === '(') depth += 1
    else if (tex[index] === ')') {
      depth -= 1
      if (depth === 0) return index
    }
  }
  return -1
}

/** Índice do `\right)` que fecha o `\left(` aberto em `start`, ou -1. */
function findMatchingRight(tex: string, start: number): number {
  let depth = 0
  let index = start
  while (index < tex.length) {
    if (tex.startsWith('\\left(', index)) {
      depth += 1
      index += 6
      continue
    }
    if (tex.startsWith('\\right)', index)) {
      depth -= 1
      if (depth === 0) return index
      index += 7
      continue
    }
    index += 1
  }
  return -1
}

/**
 * Há soma/subtração no NÍVEL DE FORA da expressão?
 *
 * Precisa porque `\pm` colado numa soma muda de sentido: `\pm a+b` lê como
 * `(\pm a)+b`, e o certo é `\pm(a+b)`. Um sinal no começo (`-1+\sqrt{…}`) conta
 * como soma; sinais dentro de `{…}` (argumento de `\sqrt`, `\frac`) não.
 */
export function hasTopLevelSum(tex: unknown): boolean {
  const source = String(tex ?? '')
  let depth = 0
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (char === '{') depth += 1
    else if (char === '}') depth = Math.max(0, depth - 1)
    else if (depth === 0 && (char === '+' || char === '-')) {
      if (index === 0) return true
      const previous = source[index - 1]
      // `^`/`_` precedem expoente/índice, não soma; `\` é comando (`\frac`).
      if (previous !== '^' && previous !== '_' && previous !== '\\') return true
    }
  }
  return false
}

/**
 * Espaço exigido entre um COMANDO e seu argumento: `\cos` + `t` sem separador
 * vira o comando inexistente `\cost` e o KaTeX pinta de vermelho. Argumento que
 * começa com letra recebe `' '`; número (`\cos2`) e comando (`\cos\theta`) já
 * são LaTeX válido sozinhos.
 *
 * Regra compartilhada: o compactador (`unwrapAtomicParens`) e o printer
 * (`latex-printer.ts`) usam a MESMA decisão.
 */
export function commandArgumentSpace(argument: string): string {
  return /^[a-zA-Z]/.test(argument) ? ' ' : ''
}

/**
 * Remove parênteses que embrulham um ÁTOMO: `\cos\left(\theta\right)` →
 * `\cos\theta`, `\left(\frac{x^2}{9}\right)` → `\frac{x^2}{9}`. Parênteses com
 * soma ou lista dentro (`\left(x-1\right)`, `\left(a,b\right)`) ficam.
 *
 * Exceção importante: parêntese de ARGUMENTO de função com produto dentro
 * (`\sin\left(3x\right)`) não pode virar `\sin3x` — lê-se `\sin(3)\cdot x`.
 *
 * E quando o argumento é uma LETRA, o espaço depois do comando é reposto:
 * `\cos\left(t\right)` → `\cos t` (sem ele sairia `\cost`, comando inexistente).
 */
export function unwrapAtomicParens(tex: unknown): string {
  const source = String(tex ?? '')
  let out = ''
  let index = 0

  while (index < source.length) {
    if (source.startsWith('\\left(', index)) {
      const close = findMatchingRight(source, index)
      if (close > index) {
        const inner = unwrapAtomicParens(source.slice(index + 6, close))
        const isAtom = !hasTopLevelSum(inner) && !inner.includes(',')
        const isSingleToken = /^\s*(?:\\[a-zA-Z]+|[a-zA-Z0-9])\s*$/.test(inner)
        const followsCommand = /\\[a-zA-Z]+$/.test(out)
        // Letra SOLTA antes do parêntese (`f(x)`, `x(2)`) pode ser aplicação de
        // função: tirar o parêntese mudaria o sentido, então fica.
        const followsBareLetter = /[a-zA-Z]$/.test(out) && !followsCommand
        // Dígito antes de parêntese com dígito dentro (`2(3)`) colaria em `23`.
        const gluesWithDigit = /[0-9]$/.test(out) && /^[0-9]/.test(inner.trim())
        // Um `^`/`_` logo depois do `)` age sobre o GRUPO inteiro:
        // `\left(2x\right)^{2}` não é `2x^{2}`. Átomo de um só token pode sair
        // (`\left(x\right)^{2}` → `x^{2}`), o resto fica.
        const followedByScript = source[close + 7] === '^' || source[close + 7] === '_'

        if (
          isAtom &&
          !followsBareLetter &&
          !gluesWithDigit &&
          (isSingleToken || (!followsCommand && !followedByScript))
        ) {
          // Depois de um comando de função, argumento que começa com LETRA
          // precisa de espaço (`\cos` + `t` sem separador viraria `\cost`).
          const space = followsCommand ? commandArgumentSpace(inner) : ''
          out += `${space}${inner}`
        } else {
          out += `\\left(${inner}\\right)`
        }
        index = close + 7
        continue
      }
    }
    out += source[index]
    index += 1
  }

  return out
}

/** Envolve em parênteses apenas quando a soma no topo exigiria. */
export function parenthesizeTopLevelSum(tex: string): string {
  return hasTopLevelSum(tex) ? `\\left(${tex}\\right)` : tex
}

const GREEK_NAMES = new Set([
  'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'iota',
  'kappa', 'lambda', 'mu', 'nu', 'xi', 'pi', 'rho', 'sigma', 'tau', 'upsilon',
  'phi', 'chi', 'psi', 'omega', 'varphi', 'vartheta',
])

/**
 * Nome de variável em LaTeX: `x1` → `x_{1}` (índice, não "x vezes 1") e
 * `theta` → `\theta`.
 */
export function variableSymbol(name: unknown): string {
  const raw = String(name ?? '').trim()
  if (!raw) return ''
  const indexed = raw.match(/^([a-zA-Z])(\d+)$/)
  if (indexed) return `${indexed[1]}_{${indexed[2]}}`
  const greek = raw.match(/^([a-zA-Z]+)$/)?.[1]
  if (greek && GREEK_NAMES.has(greek)) return `\\${greek}`
  return raw
}

/**
 * `\cdot` é dispensável quando o que vem depois é SÍMBOLO ou comando
 * (`25\cdot\sqrt{…}` → `25\sqrt{…}`, `2\cdot x` → `2x`), mas é necessário
 * quando liga dois números (`2\cdot 3`, `5\cdot{2}^{x}`): sem ele lê-se
 * `2 3` / `52^{x}`.
 *
 * A regra anterior era `/\\cdot\s*(?![0-9])/`, e o `\s*` voltava atrás para
 * casar: em `\frac{3}{4}\cdot 5` o `\cdot` era apagado e sobrava
 * `\frac{3}{4} 5`.
 */
function dropRedundantCdot(tex: string): string {
  return tex.replace(/\\cdot\s*(?=[a-zA-Z\\])/g, (_match, offset: number, whole: string) => {
    // Depois de um COMANDO (`\pi\cdot r`) o espaço é obrigatório: sem ele sai o
    // comando inexistente `\pir`. Depois de dígito ou de `}` o `\cdot` sai
    // limpo (`2\cdot x` → `2x`, `\frac{1}{2}\cdot x` → `\frac{1}{2}x`).
    return /\\[a-zA-Z]+$/.test(whole.slice(0, offset)) ? ' ' : ''
  })
}

/**
 * Ajustes puramente cosméticos de um LaTeX já gerado, deixando-o em UMA linha.
 *
 * O mathjs escreve `t` como unidade (`\mathrm{t}`) e embrulha toda letra solta em
 * chaves (`{ x}^{2}`). Nenhum dos dois é LaTeX necessário — mas a chave de
 * ARGUMENTO de comando (`\sqrt{x}`, `\frac{x}{y}`) não pode sair: a guarda
 * `(?<![a-zA-Z])` preserva tudo que vem logo depois do comando.
 */
export function compactLatex(tex: unknown): string {
  return unwrapAtomicParens(
    dropRedundantCdot(
      convertExpToPower(String(tex ?? ''))
        .replace(/\\mathrm\{([a-zA-Z])\}/g, '$1')
        .replace(/(?<![a-zA-Z])\{\s*([a-zA-Z])\s*\}/g, '$1')
        .replace(/\{\s+/g, '{')
        .replace(/\s+\}/g, '}')
        .replace(/\\left\(\s+/g, '\\left(')
        .replace(/\s+\\right\)/g, '\\right)'),
    )
      // Espaço depois de sinal: em título só ocupa largura (`2x+ y` → `2x+y`).
      .replace(/-\s+(?=[a-zA-Z\\])/g, '-')
      .replace(/\+\s+(?=[a-zA-Z\\])/g, '+')
      // `~` é o espaço de multiplicação implícita do mathjs: mantém o espaço
      // entre símbolos (`\sin3~x`), mas some entre número e símbolo (`2~x` → `2x`).
      .replace(/~\s+/g, '~')
      .replace(/(\d)~(?=[a-zA-Z\\])/g, '$1'),
  )
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Remove parênteses EXTERNOS redundantes em volta da equação inteira:
 * `((y = x^2))` → `y = x^2`.
 *
 * Vive aqui (e não em `math-engine/latex-cleaner.js`, de onde veio) porque é uma
 * regra de TEXTO LaTeX compartilhada: o classificador e o validador a aplicam
 * na entrada crua antes de decidir o tipo, e ela é independente do `parseLatex`
 * legado — era a última coisa de produção presa ao `latex-cleaner.js`.
 *
 * Só remove quando o parêntese fecha no ÚLTIMO caractere: `(x+1)(x-1)` e
 * `(x) + (y)` ficam como estão, porque ali cada parêntese pertence a um fator
 * (ou já é a expressão toda).
 */
export function unwrapRedundantOuterParens(text: unknown): string {
  let source = String(text ?? '').trim()

  while (source.startsWith('(') && source.endsWith(')')) {
    let depth = 0
    let closesAtEnd = false
    for (let index = 0; index < source.length; index += 1) {
      if (source[index] === '(') depth += 1
      else if (source[index] === ')') {
        depth -= 1
        if (depth === 0) {
          closesAtEnd = index === source.length - 1
          break
        }
      }
    }
    if (!closesAtEnd) break
    source = source.slice(1, -1).trim()
  }

  return source
}
