/**
 * @module ode-field/solution-cache
 * @description Uma solução da EDO guardada como lista de PASSOS Tsit5
 * adaptativos — não como amostras.
 *
 * É isso que faz zoom e pan não reintegrarem nada: cada passo carrega seu
 * vetor de estágios, e a saída densa reconstrói qualquer instante dentro dele
 * de graça, em qualquer resolução. Mudar a janela só estende as pontas.
 *
 * Portado de `mockup/ode_vector_field/app.js` (métodos de ODEApp) sem mudança
 * de comportamento. O acoplamento com o app virou um `ctx` explícito:
 *
 *   ctx = { tMin, tMax, vMin, vMax, xmin, xmax, ymin, ymax }
 *
 * — a janela de tempo visível e o domínio do retrato de fase. Quem desenha
 * passa; este módulo não lê DOM nem estado global.
 */

import { tsit5Interpolate } from './ode-math.js'

// ── Controlador do passo adaptativo ──────────────────────────────────────────
export const TS_TOL = 1e-6
export const TS_H_START = 0.1 // primeiro passo de teste; o controlador assume
export const TS_H_MIN = 1e-5 // piso, para uma singularidade não travar o quadro
export const TS_H_MAX = 1.0 // teto, para o interpolante continuar bem alimentado
export const TS_SAFETY = 0.9
export const TS_MAX_GROW = 5.0
export const TS_MAX_SHRINK = 0.2

// ── Limites de cache ─────────────────────────────────────────────────────────
export const MAX_STEPS = 1200 // passos por curva (~10-25 janelas)
export const MAX_CACHED_SPAN = 400 // distância t entre cache e janela que força re-âncora
export const MAX_TRANSIT_STEPS = 40000 // orçamento para atravessar até uma janela distante
export const MAX_DRAW_POINTS = 900 // amostras interpoladas por curva

/**
 * Quantas amostras usar para desenhar um trecho. Uma por pixel é a resposta
 * honesta — menos mostra quinas, mais é trabalho invisível.
 *
 * @param {number} pixelWidth
 * @returns {number}
 */
export function drawSamples(pixelWidth) {
  return Math.max(2, Math.min(MAX_DRAW_POINTS, Math.ceil(pixelWidth)))
}

/**
 * Estado na ponta longe / perto de um passo.
 *
 * Recuperado do interpolante em θ = 1 / θ = 0, o que é exato por construção:
 * os polinômios da saída densa são feitos para cair nas duas pontas do passo.
 */
const endOut = [0, 0]
export function endState(step) {
  tsit5Interpolate(step.x, step.y, step.h, step.k, step.h > 0 ? 1 : 0, endOut)
  return { x: endOut[0], y: endOut[1] }
}

const startOut = [0, 0]
export function startState(step) {
  tsit5Interpolate(step.x, step.y, step.h, step.k, step.h > 0 ? 0 : 1, startOut)
  return { x: startOut[0], y: startOut[1] }
}

/** Instante mais cedo / mais tarde que a solução sabe responder. */
export function solutionTLo(sol) {
  return sol.steps.length ? sol.steps[0].ta : sol.t0
}
export function solutionTHi(sol) {
  return sol.steps.length ? sol.steps[sol.steps.length - 1].tb : sol.t0
}

/**
 * Estado no instante t, a partir do passo que o contém.
 *
 * `hint` é o índice de onde começar a procurar — percorrer a curva em ordem
 * deixa toda consulta depois da primeira a um ou dois passos de distância, e a
 * busca é pulada. Devolve o índice usado, para o chamador realimentar.
 */
export function stateAt(sol, t, out, hint) {
  const steps = sol.steps
  if (!steps.length) {
    out[0] = sol.x0
    out[1] = sol.y0
    return 0
  }

  let i = hint || 0
  if (i >= steps.length) i = steps.length - 1
  if (t < steps[i].ta || t > steps[i].tb) {
    if (i + 1 < steps.length && t >= steps[i + 1].ta && t <= steps[i + 1].tb) {
      i = i + 1
    } else {
      // Busca binária em ta, ordenado por construção.
      let lo = 0
      let hi = steps.length - 1
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1
        if (steps[mid].ta <= t) lo = mid
        else hi = mid - 1
      }
      i = lo
    }
  }

  const st = steps[i]
  let theta = (t - st.t0) / st.h
  if (theta < 0) theta = 0
  else if (theta > 1) theta = 1
  tsit5Interpolate(st.x, st.y, st.h, st.k, theta, out)
  return i
}

/**
 * Percorre [lo, hi] em `n` instantes igualmente espaçados, chamando
 * visit(t, x, y, i). Todo ponto sai do interpolante, então isto não custa
 * nenhuma avaliação de f em nenhum zoom — que é a razão inteira de guardar
 * passos em vez de amostras.
 */
const walkOut = [0, 0]
export function walkSolution(sol, lo, hi, n, visit) {
  const span = hi - lo
  let hint = 0
  for (let i = 0; i < n; i += 1) {
    const t = n === 1 ? lo : lo + (span * i) / (n - 1)
    hint = stateAt(sol, t, walkOut, hint)
    visit(t, walkOut[0], walkOut[1], i)
  }
}

/**
 * O quanto um estado tem de sair de todas as janelas na tela antes da curva
 * ser dada por perdida.
 *
 * Perseguir um estouro até o infinito numérico é deixar o controlador resolver
 * uma singularidade que já está a centenas de telas de distância — trabalho
 * puro por resultado invisível, e numa reversão rígida (Van der Pol para trás)
 * é a maior parte do custo da curva inteira.
 */
export function divergenceBound(ctx) {
  const reach = Math.max(
    Math.abs(ctx.xmin),
    Math.abs(ctx.xmax),
    Math.abs(ctx.ymin),
    Math.abs(ctx.ymax),
    Math.abs(ctx.vMin),
    Math.abs(ctx.vMax)
  )
  return 20 * Math.max(1, reach)
}

/**
 * Marcha de (t, x, y) rumo a targetT com o passo escolhido pelo estimador de
 * erro embutido do Tsit5, chamando emit(step) a cada passo aceito — ou nada,
 * quando um trecho está só sendo ATRAVESSADO em vez de guardado. Essa distinção
 * é o motivo de ser uma função só: re-ancorar precisa atravessar uma lacuna
 * possivelmente enorme até a janela, e guardar essa lacuna é exatamente o que
 * não pode acontecer.
 *
 * O controlador é o PI padrão: aceita quando a estimativa cabe na tolerância, e
 * escala o próximo tamanho por ela — com a estimativa ANTERIOR amortecendo a
 * mudança, que é o que impede o tamanho de oscilar em volta de um trecho ruim.
 *
 * @returns {{ t: number, x: number, y: number, h: number, diverged: boolean }}
 */
export function marchSteps(system, t, x, y, dir, targetT, hStart, maxSteps, emit, ctx) {
  const bound = divergenceBound(ctx)
  let h = Math.abs(hStart || TS_H_START) * dir
  let prevErr = 1
  let taken = 0
  let guard = 0
  const k = new Float64Array(14)
  let [k1x, k1y] = system.evalVector(x, y)

  while ((dir > 0 ? t < targetT : t > targetT) && taken < maxSteps && guard++ < maxSteps * 4) {
    // Nunca passar do alvo: o excedente seria integrado e depois jogado fora
    // ou deixado pendurado além da janela.
    const remaining = targetT - t
    if (Math.abs(h) > Math.abs(remaining)) h = remaining

    // Um vetor de estágios NOVO por passo guardado — ele é a saída densa do
    // passo e pertence a ele. Enquanto só atravessa, um buffer só é reusado,
    // já que nada está sendo guardado.
    const stepK = emit ? new Float64Array(14) : k
    stepK[0] = k1x
    stepK[1] = k1y
    const [nx, ny, ex, ey] = system.tsit5Step(x, y, h, stepK)

    if (
      !Number.isFinite(nx) ||
      !Number.isFinite(ny) ||
      Math.abs(nx) > bound ||
      Math.abs(ny) > bound
    ) {
      return { t, x, y, h: Math.abs(h), diverged: true }
    }

    // Erro relativo ao tamanho do próprio estado, para uma curva que vai a
    // valores grandes não ser cobrada de uma tolerância absoluta inalcançável.
    const sx = TS_TOL + TS_TOL * Math.max(Math.abs(x), Math.abs(nx))
    const sy = TS_TOL + TS_TOL * Math.max(Math.abs(y), Math.abs(ny))
    const err = Math.sqrt(((ex / sx) ** 2 + (ey / sy) ** 2) / 2)

    if (err <= 1 || Math.abs(h) <= TS_H_MIN) {
      if (emit) {
        // (x, y) é o estado em t, e h é sinalizado — junto com stepK isso é
        // tudo que o interpolante precisa. NADA em stepK pode ser tocado
        // depois daqui: k1 é o que b1(θ) multiplica, e sobrescrevê-lo com o
        // estágio FSAL entortaria a curva inteira em silêncio.
        emit({
          ta: h > 0 ? t : t + h,
          tb: h > 0 ? t + h : t,
          t0: t,
          h,
          x,
          y,
          k: stepK,
        })
      }
      t += h
      x = nx
      y = ny
      k1x = stepK[12]
      k1y = stepK[13] // FSAL, para o PRÓXIMO passo
      taken += 1

      const fac =
        TS_SAFETY * Math.pow(Math.max(err, 1e-10), -0.7 / 5) * Math.pow(prevErr, 0.4 / 5)
      h *= Math.min(TS_MAX_GROW, Math.max(TS_MAX_SHRINK, fac))
      prevErr = Math.max(err, 1e-4)
    } else {
      h *= Math.min(1, Math.max(TS_MAX_SHRINK, TS_SAFETY * Math.pow(err, -1 / 5)))
    }

    if (Math.abs(h) < TS_H_MIN) h = TS_H_MIN * dir
    if (Math.abs(h) > TS_H_MAX) h = TS_H_MAX * dir
  }

  return { t, x, y, h: Math.abs(h) || TS_H_START, diverged: false }
}

/**
 * Descarta os passos mais distantes da janela visível quando o cache fica
 * comprido. É conveniência, não registro: a ponta longe é justamente aquela de
 * que o usuário vem se afastando.
 */
export function trimSteps(sol, ctx) {
  const steps = sol.steps
  if (steps.length <= MAX_STEPS) return
  while (steps.length > MAX_STEPS) {
    const headDist = ctx.tMin - steps[0].tb
    const tailDist = steps[steps.length - 1].ta - ctx.tMax
    if (headDist >= tailDist) steps.shift()
    else steps.pop()
  }
}

/** Estende uma ponta do cache até cobrir targetT. */
export function extendSteps(system, sol, dir, targetT, ctx) {
  const deadKey = dir > 0 ? 'deadFwd' : 'deadBwd'
  if (sol[deadKey] || !system) return

  const steps = sol.steps
  let t
  let x
  let y
  if (!steps.length) {
    t = sol.t0
    x = sol.x0
    y = sol.y0
  } else if (dir > 0) {
    const last = steps[steps.length - 1]
    t = last.tb
    ;({ x, y } = endState(last))
  } else {
    const first = steps[0]
    t = first.ta
    ;({ x, y } = startState(first))
  }

  if (dir > 0 ? targetT <= t : targetT >= t) return
  const room = MAX_STEPS - steps.length
  if (room <= 0) return

  const hKey = dir > 0 ? 'hFwd' : 'hBwd'
  const grown = []
  const res = marchSteps(system, t, x, y, dir, targetT, sol[hKey], room, (st) => grown.push(st), ctx)

  if (res.diverged) sol[deadKey] = true
  if (!grown.length) return
  sol[hKey] = res.h

  if (dir > 0) {
    for (const st of grown) steps.push(st)
  } else {
    grown.reverse()
    sol.steps = grown.concat(steps)
  }
  trimSteps(sol, ctx)
}

/**
 * Reintegra [tMin, tMax] partindo do estado-âncora. O trânsito da âncora até a
 * janela é integrado mas NÃO guardado — só o que a janela mostra fica.
 */
export function rebuildSolutionAround(system, sol, tMin, tMax, ctx) {
  if ((sol.deadFwd && sol.deadBwd) || !system) return

  // Atravessa a lacuna entre a âncora e a janela guardando NADA. Este é o
  // único ponto que precisa correr longe — possivelmente centenas de janelas —
  // então tem orçamento próprio e não emite passo nenhum.
  let t = sol.t0
  let x = sol.x0
  let y = sol.y0
  const target = tMin > sol.t0 ? tMin : tMax < sol.t0 ? tMax : sol.t0

  if (target !== t) {
    const res = marchSteps(
      system,
      t,
      x,
      y,
      target > t ? 1 : -1,
      target,
      TS_H_START,
      MAX_TRANSIT_STEPS,
      null,
      ctx
    )
    // Nunca chegou — ou divergiu no caminho, ou a janela está mais longe do
    // que vale travar um quadro. Manter o cache velho é melhor que trocá-lo
    // por nada.
    if (res.diverged || Math.abs(res.t - target) > 1e-6) return
    t = res.t
    x = res.x
    y = res.y
  }

  // Re-ancora o cache no estado a que chegamos. t0/x0/y0 NÃO são tocados: são
  // a escolha do usuário, e o marcador da semente e a origem da caneta ainda
  // são medidos a partir deles.
  sol.steps = []
  sol.hFwd = TS_H_START
  sol.hBwd = TS_H_START
  sol.deadFwd = false
  sol.deadBwd = false

  const fwd = []
  const rf = marchSteps(system, t, x, y, +1, tMax, TS_H_START, MAX_STEPS, (st) => fwd.push(st), ctx)
  if (rf.diverged) sol.deadFwd = true
  sol.hFwd = rf.h
  sol.steps = fwd

  const bwd = []
  const rb = marchSteps(
    system,
    t,
    x,
    y,
    -1,
    tMin,
    TS_H_START,
    MAX_STEPS - fwd.length,
    (st) => bwd.push(st),
    ctx
  )
  if (rb.diverged) sol.deadBwd = true
  sol.hBwd = rb.h
  bwd.reverse()
  sol.steps = bwd.concat(fwd)
}

/**
 * Cresce a solução até cobrir [tMin, tMax], integrando SÓ o que falta e
 * retomando do estado da ponta que precisa esticar.
 *
 * Pan e zoom não custam nada sobre o trecho já calculado, e nada é descartado:
 * o que sai de vista fica no cache, então voltar o encontra ainda lá.
 */
export function ensureSolutionCovers(system, sol, tMin, tMax, ctx) {
  if (!system) return

  if (!sol.steps.length) {
    extendSteps(system, sol, +1, Math.max(tMax, sol.t0), ctx)
    extendSteps(system, sol, -1, Math.min(tMin, sol.t0), ctx)
    return
  }

  // Depois de um pan longo, ou de "Resetar Zoom" vindo de longe, o trecho
  // entre o cache e o visível pode ser maior do que o cache aguenta. Esticar
  // ficaria sem espaço e deixaria a curva parando no ar, então o movimento
  // honesto é re-ancorar.
  const gap =
    Math.max(0, solutionTLo(sol) - tMin) + Math.max(0, tMax - solutionTHi(sol))
  if (gap > MAX_CACHED_SPAN) {
    rebuildSolutionAround(system, sol, tMin, tMax, ctx)
    return
  }

  extendSteps(system, sol, -1, tMin, ctx)
  extendSteps(system, sol, +1, tMax, ctx)
}

/**
 * Calcula AS DUAS projeções da única solução que passa pelo estado (x0, y0) no
 * instante t0. Elas saem do mesmo problema de integração, então a órbita do
 * retrato de fase e a curva x(t)/y(t) da resposta no tempo descrevem
 * garantidamente a mesma solução — é essa a correspondência entre os modos.
 */
export function computeSolution(system, x0, y0, t0, ctx) {
  const sol = {
    x0,
    y0,
    t0,
    steps: [],
    // Último passo aceito em cada direção, para retomar a extensão no tamanho
    // em que o controlador já tinha se acomodado, em vez de tatear de novo.
    hFwd: TS_H_START,
    hBwd: TS_H_START,
    // Marcado quando uma ponta foge para o infinito, para uma solução
    // divergida não ser retentada a cada quadro.
    deadFwd: false,
    deadBwd: false,
    // Progresso da caneta em cada direção, 0..1 — fração daquele lado da
    // JANELA VISÍVEL, não do que está em cache. Ver penSpan().
    penFwd: 0,
    penBwd: 0,
    penDone: false,
  }

  ensureSolutionCovers(system, sol, ctx.tMin, ctx.tMax, ctx)
  return sol
}

/**
 * O trecho de TEMPO que a caneta alcançou, recortado na janela visível. Os dois
 * painéis fazem esta mesma pergunta, então a caneta significa o mesmo em cada.
 *
 * Cada lado preenche no mesmo tempo de relógio, então o alcance de um lado é
 * fração DAQUELE LADO DA JANELA — medi-lo contra o que está em cache faria a
 * animação desacelerar toda vez que o pan alongasse o cache.
 */
export function penSpan(sol, tMin, tMax) {
  const fwd = sol.penFwd != null ? sol.penFwd : 1
  const bwd = sol.penBwd != null ? sol.penBwd : 1
  const reachF = sol.t0 + fwd * Math.max(0, tMax - sol.t0)
  const reachB = sol.t0 - bwd * Math.max(0, sol.t0 - tMin)

  // Recortar na janela cobre a âncora que saiu da tela, onde um lado só
  // responde por tudo que se vê. Recortar no que está em CACHE cobre a curva
  // que morreu antes de chegar na borda.
  const lo = Math.max(tMin, reachB, solutionTLo(sol))
  const hi = Math.min(tMax, reachF, solutionTHi(sol))
  // Igual é aceito, não rejeitado: no quadro em que a curva é escolhida a
  // caneta tem comprimento zero, e é aí que a ponta já deve aparecer no ponto
  // que acabou de ser clicado.
  if (!(hi >= lo)) return null

  return {
    lo,
    hi,
    // A ponta só é desenhada onde a caneta ainda avança PARA DENTRO da janela;
    // onde já passou da borda não há frente em movimento para marcar.
    tipF: fwd < 1 && reachF < tMax,
    tipB: bwd < 1 && reachB > tMin,
  }
}
