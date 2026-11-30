/**
 * @module ode-field/ode-from-candidate
 * @description Transforma um candidato de EDO do `expression-parser` no sistema
 * autônomo 2D que o campo vetorial desenha.
 *
 * Quem sabe ler a equação do slide é o parser do projeto — ele já devolve um
 * `candidate.expr` em sintaxe mathjs. Aqui só se decide **qual estado o plano
 * (x, y) representa**, que é onde mora toda a matemática desta ponte:
 *
 *   1ª ordem autônoma     y' = f(y)        → (x, y) = (y, ·)      x' = f(x), y' = 0
 *   1ª ordem não autônoma y' = f(t, y)     → (x, y) = (t, y)      x' = 1,    y' = f(x, y)
 *   2ª ordem autônoma     y'' = f(y, y')   → (x, y) = (y, y')     x' = y,    y' = f(x, y)
 *
 * A não autônoma de 1ª ordem é autonomizada tomando o próprio tempo como
 * primeira coordenada — e aí o "retrato de fase" É o campo de direções no plano
 * (t, y), que é exatamente a figura que se quer para uma EDO de 1ª ordem.
 *
 * A 2ª ordem NÃO autônoma precisaria de três estados e não cabe no plano; é
 * recusada explicitamente, com motivo, em vez de desenhar uma fatia mentirosa.
 */

// A instância compartilhada do projeto, não uma nova: criar outra duplicaria o
// mathjs inteiro (~5,5 MB) no pacote final.
import { math } from '../mathInstance.ts'

/** Estado de um passo do integrador reaproveitado entre chamadas. */
const scratchScope = {}

/**
 * Compila `expr` numa função numérica dos nomes dados.
 *
 * O escopo é UM objeto reusado entre chamadas em vez de um literal novo: esta é
 * a função mais quente do desenho — toda partícula, toda célula do heatmap e
 * todo estágio da integração passam por ela — e alocar um objeto por chamada
 * custa mais que a conta sendo feita.
 *
 * @param {string} expr sintaxe mathjs
 * @param {string[]} names nomes na ordem dos argumentos
 * @returns {(...args: number[]) => number}
 */
function compileToFunction(expr, names) {
  const node = math.parse(expr).compile()

  // Uma sondagem só, aqui, em vez de try/catch por chamada. Uma expressão
  // aritmética compilada não passa a lançar no meio do caminho; o que lança é
  // um nome desconhecido, e isso aparece já na primeira avaliação.
  try {
    for (const name of names) scratchScope[name] = 1
    const probe = Number(node.evaluate(scratchScope))
    if (!Number.isFinite(probe)) throw new Error('não finito')
  } catch {
    return () => 0
  }

  const scope = {}
  return (...args) => {
    for (let i = 0; i < names.length; i += 1) scope[names[i]] = args[i]
    let value
    try {
      value = Number(node.evaluate(scope))
    } catch {
      return 0
    }
    return Number.isFinite(value) ? value : 0
  }
}

/** A expressão depende mesmo da variável, ou o nome só aparece por acaso? */
function dependsOn(expr, name) {
  let found = false
  try {
    math.parse(expr).traverse((node) => {
      if (node.isSymbolNode && node.name === name) found = true
    })
    return found
  } catch {
    // Parse falhou — normalmente resíduo de LaTeX na expressão. Assumir
    // dependência aqui faz a 2ª ordem ser recusada com "depende de t" quando
    // o real é uma expressão malformada. Cair para uma checagem textual por
    // símbolo isolado, que é o que a pergunta realmente quer saber.
    return new RegExp(`(?<![A-Za-z0-9_])${name}(?![A-Za-z0-9_])`).test(String(expr || ''))
  }
}

/**
 * @typedef {Object} OdeFieldSpec
 * @property {(x: number, y: number) => number} fnF  dx/dt
 * @property {(x: number, y: number) => number} fnG  dy/dt
 * @property {'1d' | 'non-autonomous' | 'second-order'} kind
 * @property {[string, string]} axisLabels  rótulos dos eixos x e y do plano
 * @property {{ indep: string, dep: string }} vars  como a EQUAÇÃO chama suas variáveis
 * @property {{ x: string, y: string | null, note: string }} states  o que as coordenadas SÃO
 * @property {[number, number, number, number]} domain  [xmin, xmax, ymin, ymax]
 * @property {{ x0: number, y0: number, t0: number } | null} seed  condição inicial, se houver
 */

/**
 * @param {object} candidate saída de `expression-parser` (ode_1st_order | ode_2nd_order)
 * @returns {{ spec: OdeFieldSpec } | { error: string }}
 */
export function odeFieldFromCandidate(candidate) {
  if (!candidate || !candidate.expr) return { error: 'Equação não reconhecida.' }

  const dep = candidate.depVar || 'y'
  const indep = candidate.indepVar || 't'
  const ic = candidate.ic || null

  if (candidate.type === 'ode_1st_order') {
    const autonomous = !dependsOn(candidate.expr, indep)

    if (autonomous) {
      // x é a própria variável dependente; y fica inerte.
      const f = compileToFunction(candidate.expr, [dep])
      return {
        spec: {
          fnF: (x) => f(x),
          fnG: () => 0,
          kind: '1d',
          axisLabels: [dep, `${dep}'`],
          vars: { indep, dep },
          states: {
            x: `${dep}(${indep})`,
            y: null,
            note: `EDO de 1ª ordem — ${dep}(${indep}) é todo o estado`,
          },
          domain: [-4, 4, -4, 4],
          seed: ic && ic.hasY0 ? { x0: ic.y0, y0: 0, t0: ic.t0 } : null,
        },
      }
    }

    // Autonomização: o tempo vira a primeira coordenada, e o plano (x, y) passa
    // a ser o plano (t, y) — o campo de direções clássico da 1ª ordem.
    const f = compileToFunction(candidate.expr, [indep, dep])
    return {
      spec: {
        fnF: () => 1,
        fnG: (x, y) => f(x, y),
        kind: 'non-autonomous',
        axisLabels: [indep, dep],
        vars: { indep, dep },
        states: {
          // A curva é a solução; o eixo horizontal é a variável independente.
          // Nomear a primeira coordenada de "tempo t" fazia a legenda anunciar
          // t(t) — e chamá-la de tempo mente quando a equação diz `dy/dx`.
          x: `${dep}(${indep})`,
          y: null,
          note: `EDO de 1ª ordem em ${indep} — o plano já É a curva ${dep}(${indep}): campo de direções (${indep}, ${dep})`,
        },
        domain: [-1, 9, -4, 4],
        seed: ic && ic.hasY0 ? { x0: ic.t0, y0: ic.y0, t0: ic.t0 } : null,
      },
    }
  }

  if (candidate.type === 'ode_2nd_order') {
    if (dependsOn(candidate.expr, indep)) {
      return {
        error:
          `Esta EDO de 2ª ordem depende de ${indep} explicitamente, então o estado ` +
          `é (${indep}, ${dep}, ${dep}′) — três dimensões, que não cabem num plano.`,
      }
    }

    // Estado (x, y) = (y, y'). É a convenção do próprio motor para 2ª ordem.
    const f = compileToFunction(candidate.expr, [indep, dep, '__dy__'])
    return {
      spec: {
        fnF: (_x, y) => y,
        fnG: (x, y) => f(0, x, y),
        kind: 'second-order',
        axisLabels: [dep, `${dep}'`],
        vars: { indep, dep },
        states: {
          x: `posição ${dep}(${indep})`,
          y: `velocidade ${dep}′(${indep})`,
          note: `2ª ordem — ${dep}′(${indep}) é o eixo vertical do retrato de fase`,
        },
        domain: [-4, 4, -4, 4],
        seed:
          ic && ic.hasY0
            ? { x0: ic.y0, y0: ic.hasDy0 ? ic.dy0 : 0, t0: ic.t0 }
            : null,
      },
    }
  }

  return { error: `Tipo de EDO não suportado: ${candidate.type}` }
}
