/**
 * @module vector-field/vector-field-from-candidate
 * @description Transforma o candidato `vector_field_2d` do `expression-parser`
 * (ou o par de expressões digitado no modal) no `spec` que o motor desenha.
 *
 * É o análogo de `ode-from-candidate.js` para o campo vetorial: aqui não há
 * matemática nenhuma a decidir — o candidato já traz as duas componentes e as
 * duas variáveis —, só a compilação e a tradução de erro para uma mensagem que
 * o professor entenda.
 */

import { compileVectorField } from './field-expressions.js'

/**
 * @typedef {Object} VectorFieldSpec
 * @property {[string, string]} exprs   `[P, Q]` em sintaxe mathjs, como digitadas
 * @property {[string, string]} vars    variáveis do plano, na ordem `(x, y)`
 * @property {(x: number, y: number) => number} fnP
 * @property {(x: number, y: number) => number} fnQ
 */

/**
 * @param {unknown[]} exprs
 * @param {unknown[]} [vars]
 * @returns {{ spec: VectorFieldSpec } | { error: string }}
 */
export function buildVectorFieldSpec(exprs, vars) {
  const list = Array.isArray(exprs) ? exprs.slice(0, 2) : []
  if (list.length < 2) {
    return { error: 'Um campo vetorial no plano precisa de duas componentes, P(x, y) e Q(x, y).' }
  }

  try {
    const compiled = compileVectorField(list, vars)
    return {
      spec: {
        exprs: [String(list[0] ?? ''), String(list[1] ?? '')],
        vars: compiled.vars,
        fnP: compiled.fnP,
        fnQ: compiled.fnQ,
      },
    }
  } catch (error) {
    return { error: String(error?.message || error) }
  }
}

/**
 * @param {object} candidate saída de `expression-parser` (`vector_field_2d`)
 * @returns {{ spec: VectorFieldSpec } | { error: string }}
 */
export function vectorFieldFromCandidate(candidate) {
  if (!candidate || typeof candidate !== 'object') {
    return { error: 'Equação não reconhecida.' }
  }

  const exprs = Array.isArray(candidate.exprs) ? candidate.exprs : []
  // O candidato 3D tem três componentes e não cabe neste motor — quem decide
  // isso é o roteamento (`vector_field_3d` segue no Plotly), mas uma mensagem
  // honesta aqui evita um campo 2D mentiroso se algo escapar.
  if (exprs.length > 2) {
    return { error: 'Este campo vetorial tem três componentes e não cabe no plano.' }
  }

  const vars =
    Array.isArray(candidate.vars) && candidate.vars.length >= 2
      ? candidate.vars.slice(0, 2)
      : ['x', 'y']

  return buildVectorFieldSpec(exprs, vars)
}
