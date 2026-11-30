/**
 * @module vector-field/field-expressions
 * @description Compila as duas componentes de um campo vetorial 2D, escritas em
 * sintaxe mathjs, em funções numéricas `(x, y) => number`.
 *
 * O caminho da EDO (`ode-from-candidate.js`) engole a expressão ruim e devolve
 * zeros — lá a equação vem do slide e não há quem conserte. Aqui NÃO: as
 * componentes podem ser digitadas pelo professor no modal do overlay, então um
 * erro de sintaxe precisa virar MENSAGEM, não um campo todo zero sem
 * explicação. A validação acontece uma única vez, na compilação; depois disso a
 * função é a mais quente do desenho — cada partícula, cada estágio do RK4 e cada
 * seta do fundo passam por ela — e não faz nenhuma checagem que possa lançar.
 *
 * O escopo é UM objeto reusado entre chamadas em vez de um literal novo: alocar
 * um objeto por chamada custa mais que a conta sendo feita.
 */

import { math } from '../mathInstance.ts'

/**
 * Pontos de sondagem. Longe da origem de propósito: um campo como o dipolo é
 * singular em (0,0), e sondar ali recusaria uma expressão perfeitamente válida.
 */
const PROBE_POINTS = [
  [0.61, 1.37],
  [-1.13, 0.29],
  [2.7, -1.9],
]

/** As duas variáveis do plano, na ordem dos argumentos das funções devolvidas. */
function normalizeVars(vars) {
  const list = Array.isArray(vars) ? vars.map((name) => String(name || '').trim()) : []
  const first = list[0] || 'x'
  const second = list[1] || 'y'
  return first === second ? ['x', 'y'] : [first, second]
}

/**
 * Compila uma componente, lançando com mensagem legível quando ela não presta.
 *
 * @param {unknown} expr expressão em sintaxe mathjs
 * @param {string[]} names nomes na ordem dos argumentos
 * @param {string} label como o campo chama esta componente (`P`/`Q`)
 * @returns {(x: number, y: number) => number}
 */
function compileComponent(expr, names, label) {
  const source = String(expr ?? '').trim()
  if (!source) throw new Error(`a componente ${label} está vazia.`)

  let node
  try {
    node = math.parse(source).compile()
  } catch (error) {
    throw new Error(`não consegui interpretar ${label}: ${error?.message || error}`)
  }

  const scope = {}
  for (const point of PROBE_POINTS) {
    for (let i = 0; i < names.length; i += 1) scope[names[i]] = point[i]
    try {
      node.evaluate(scope)
    } catch (error) {
      // Símbolo desconhecido, chamada com aridade errada, função inexistente —
      // é aqui que isso aparece, e é aqui que vira mensagem.
      throw new Error(`${label} não pôde ser calculada: ${error?.message || error}`)
    }
  }

  return (...args) => {
    for (let i = 0; i < names.length; i += 1) scope[names[i]] = args[i]
    try {
      const value = Number(node.evaluate(scope))
      return Number.isFinite(value) ? value : 0
    } catch {
      return 0
    }
  }
}

/**
 * Compila o par (P, Q). Lança quando alguma das componentes é inválida.
 *
 * @param {unknown[]} exprs `[P, Q]`
 * @param {string[]} [vars] nomes das variáveis do plano
 * @returns {{ fnP: (x: number, y: number) => number, fnQ: (x: number, y: number) => number, vars: string[] }}
 */
export function compileVectorField(exprs, vars) {
  const list = Array.isArray(exprs) ? exprs : []
  const names = normalizeVars(vars)
  const label = `(${names[0]}, ${names[1]})`
  return {
    fnP: compileComponent(list[0], names, `P${label}`),
    fnQ: compileComponent(list[1], names, `Q${label}`),
    vars: names,
  }
}
