/**
 * ode-numerical-solver.js
 *
 * Módulo puro responsável pela resolução numérica de EDOs de 1ª e 2ª ordem
 * utilizando o integrador Tsit5 (Tsitouras 5(4) com controle adaptativo de passo
 * e interpolação densa de 4ª ordem), o mesmo padrão de alta precisão utilizado
 * no espaço de fase do Nuwell.
 *
 * Princípio Clean Code: SRP (Single Responsibility Principle), funções puras,
 * sem dependência de DOM e 100% testáveis isoladamente.
 */

import { requireMath } from '../runtime.js';

// Coeficientes do método Tsitouras 5(4)
const T_C2 = 0.161;
const T_C3 = 0.327;
const T_C4 = 0.9;
const T_C5 = 0.98;
const T_C6 = 1.0;

const T_A21 = 0.161;
const T_A31 = -0.008480655492356989, T_A32 = 0.335480655492357;
const T_A41 = 2.8971530571054935, T_A42 = -6.359448489975075, T_A43 = 4.3622954328695815;
const T_A51 = 5.325864828439257, T_A52 = -11.748883564062828,
      T_A53 = 7.4955393428898365, T_A54 = -0.09249506636175525;
const T_A61 = 5.86145544294642, T_A62 = -12.92096931784711, T_A63 = 8.159367898576159,
      T_A64 = -0.071584973281401, T_A65 = -0.028269050394068383;

const T_B1 = 0.09646076681806523, T_B2 = 0.01, T_B3 = 0.4798896504144996,
      T_B4 = 1.379008574103742, T_B5 = -3.290069515436081, T_B6 = 2.324710524099774;

// Coeficientes do estimador de erro embutido (b - b_hat)
const T_E1 = -0.00178001105222577714, T_E2 = -0.0008164344596567469,
      T_E3 = 0.007880878010261995, T_E4 = -0.1447110071732629,
      T_E5 = 0.5823571654525552, T_E6 = -0.45808210592918697,
      T_E7 = 0.015151515151515152;

// Polinômios de saída densa (dense output) de 4ª ordem para interpolação contínua
const T_R11 = 1.0, T_R12 = -2.763706197274826,
      T_R13 = 2.9132554618219126, T_R14 = -1.0530884977290216;
const T_R22 = 0.13169999999999998, T_R23 = -0.2234, T_R24 = 0.1017;
const T_R32 = 3.9302962368947516, T_R33 = -5.941033872131505, T_R34 = 2.490627285651253;
const T_R42 = -12.411077166933676, T_R43 = 30.33818863028232, T_R44 = -16.548102889244902;
const T_R52 = 37.50931341651104, T_R53 = -88.1789048947664, T_R54 = 47.37952196281928;
const T_R62 = -27.896526289197286, T_R63 = 65.09189467479366, T_R64 = -34.87065786149660;
const T_R72 = 1.5, T_R73 = -4.0, T_R74 = 2.5;

const TOLERANCE = 1e-6;
const H_MIN = 1e-12;
const H_MAX = 0.5;

/**
 * Cria uma função de avaliação f(t, y, v) compilada via mathjs.
 */
function compileOdeFunction(expr, indepVar, depVar, velVar = '__dy__') {
  const math = requireMath();
  let compiled;
  try {
    compiled = math.compile(expr);
  } catch {
    return () => 0;
  }

  const scope = {};
  return (indepVal, depVal, velVal = 0) => {
    scope[indepVar] = indepVal;
    scope[depVar] = depVal;
    scope[velVar] = velVal;
    try {
      const val = Number(compiled.evaluate(scope));
      return Number.isFinite(val) ? val : 0;
    } catch {
      return 0;
    }
  };
}

/**
 * Um passo do método Tsit5 para o sistema de 2ª ordem:
 * dy/dt = v
 * dv/dt = f(t, y, v)
 */
function tsit5Step2nd(f, t, y, v, dt, kY, kV) {
  const k1y = kV[0];
  const k1v = f(t, y, v);
  kY[0] = k1y;
  kV[0] = k1v;

  const y2 = y + dt * T_A21 * k1y;
  const v2 = v + dt * T_A21 * k1v;
  const k2y = v2;
  const k2v = f(t + dt * T_C2, y2, v2);
  kY[1] = k2y;
  kV[1] = k2v;

  const y3 = y + dt * (T_A31 * k1y + T_A32 * k2y);
  const v3 = v + dt * (T_A31 * k1v + T_A32 * k2v);
  const k3y = v3;
  const k3v = f(t + dt * T_C3, y3, v3);
  kY[2] = k3y;
  kV[2] = k3v;

  const y4 = y + dt * (T_A41 * k1y + T_A42 * k2y + T_A43 * k3y);
  const v4 = v + dt * (T_A41 * k1v + T_A42 * k2v + T_A43 * k3v);
  const k4y = v4;
  const k4v = f(t + dt * T_C4, y4, v4);
  kY[3] = k4y;
  kV[3] = k4v;

  const y5 = y + dt * (T_A51 * k1y + T_A52 * k2y + T_A53 * k3y + T_A54 * k4y);
  const v5 = v + dt * (T_A51 * k1v + T_A52 * k2v + T_A53 * k3v + T_A54 * k4v);
  const k5y = v5;
  const k5v = f(t + dt * T_C5, y5, v5);
  kY[4] = k5y;
  kV[4] = k5v;

  const y6 = y + dt * (T_A61 * k1y + T_A62 * k2y + T_A63 * k3y + T_A64 * k4y + T_A65 * k5y);
  const v6 = v + dt * (T_A61 * k1v + T_A62 * k2v + T_A63 * k3v + T_A64 * k4v + T_A65 * k5v);
  const k6y = v6;
  const k6v = f(t + dt * T_C6, y6, v6);
  kY[5] = k6y;
  kV[5] = k6v;

  const nextY = y + dt * (T_B1 * k1y + T_B2 * k2y + T_B3 * k3y + T_B4 * k4y + T_B5 * k5y + T_B6 * k6y);
  const nextV = v + dt * (T_B1 * k1v + T_B2 * k2v + T_B3 * k3v + T_B4 * k4v + T_B5 * k5v + T_B6 * k6v);

  const k7y = nextV;
  const k7v = f(t + dt, nextY, nextV);
  kY[6] = k7y;
  kV[6] = k7v;

  const errY = dt * (T_E1 * k1y + T_E2 * k2y + T_E3 * k3y + T_E4 * k4y + T_E5 * k5y + T_E6 * k6y + T_E7 * k7y);
  const errV = dt * (T_E1 * k1v + T_E2 * k2v + T_E3 * k3v + T_E4 * k4v + T_E5 * k5v + T_E6 * k6v + T_E7 * k7v);

  return { nextY, nextV, errY, errV };
}

/**
 * Um passo do método Tsit5 para EDO de 1ª ordem:
 * dy/dt = f(t, y)
 */
function tsit5Step1st(f, t, y, dt, kY) {
  const k1 = f(t, y);
  kY[0] = k1;

  const k2 = f(t + dt * T_C2, y + dt * T_A21 * k1);
  kY[1] = k2;

  const k3 = f(t + dt * T_C3, y + dt * (T_A31 * k1 + T_A32 * k2));
  kY[2] = k3;

  const k4 = f(t + dt * T_C4, y + dt * (T_A41 * k1 + T_A42 * k2 + T_A43 * k3));
  kY[3] = k4;

  const k5 = f(t + dt * T_C5, y + dt * (T_A51 * k1 + T_A52 * k2 + T_A53 * k3 + T_A54 * k4));
  kY[4] = k5;

  const k6 = f(t + dt * T_C6, y + dt * (T_A61 * k1 + T_A62 * k2 + T_A63 * k3 + T_A64 * k4 + T_A65 * k5));
  kY[5] = k6;

  const nextY = y + dt * (T_B1 * k1 + T_B2 * k2 + T_B3 * k3 + T_B4 * k4 + T_B5 * k5 + T_B6 * k6);
  const k7 = f(t + dt, nextY);
  kY[6] = k7;

  const errY = dt * (T_E1 * k1 + T_E2 * k2 + T_E3 * k3 + T_E4 * k4 + T_E5 * k5 + T_E6 * k6 + T_E7 * k7);
  return { nextY, errY };
}

/**
 * Avalia a interpolação densa do Tsit5 em theta in [0, 1] no interior do passo.
 */
function interpolateTsit5(y, dt, kY, theta) {
  const t2 = theta * theta, t3 = t2 * theta, t4 = t3 * theta;
  const b1 = theta * T_R11 + t2 * T_R12 + t3 * T_R13 + t4 * T_R14;
  const b2 = t2 * T_R22 + t3 * T_R23 + t4 * T_R24;
  const b3 = t2 * T_R32 + t3 * T_R33 + t4 * T_R34;
  const b4 = t2 * T_R42 + t3 * T_R43 + t4 * T_R44;
  const b5 = t2 * T_R52 + t3 * T_R53 + t4 * T_R54;
  const b6 = t2 * T_R62 + t3 * T_R63 + t4 * T_R64;
  const b7 = t2 * T_R72 + t3 * T_R73 + t4 * T_R74;

  return y + dt * (b1 * kY[0] + b2 * kY[1] + b3 * kY[2] + b4 * kY[3] +
                   b5 * kY[4] + b6 * kY[5] + b7 * kY[6]);
}

/**
 * Marcha adaptativa Tsit5 para 2ª ordem integrando de tStart a tEnd.
 */
function marchTsit5_2nd(f, tStart, yStart, vStart, tEnd, sampleCount = 100) {
  const pointsX = [];
  const pointsY = [];

  const dir = tEnd >= tStart ? 1 : -1;
  const totalDist = Math.abs(tEnd - tStart);
  if (totalDist < 1e-9) {
    return { x: [tStart], y: [yStart] };
  }

  let t = tStart;
  let y = yStart;
  let v = vStart;
  let dt = dir * Math.min(H_MAX, Math.max(0.01, totalDist / 40));

  const kY = new Float64Array(7);
  const kV = new Float64Array(7);
  kV[0] = v;

  pointsX.push(t);
  pointsY.push(y);

  let guard = 0;
  const maxGuard = 2500;

  while ((dir > 0 ? t < tEnd : t > tEnd) && guard++ < maxGuard) {
    const rem = tEnd - t;
    if (Math.abs(dt) > Math.abs(rem)) dt = rem;

    const { nextY, nextV, errY, errV } = tsit5Step2nd(f, t, y, v, dt, kY, kV);

    if (!Number.isFinite(nextY) || Math.abs(nextY) > 1e8) break;

    const scaleY = TOLERANCE + TOLERANCE * Math.max(Math.abs(y), Math.abs(nextY));
    const scaleV = TOLERANCE + TOLERANCE * Math.max(Math.abs(v), Math.abs(nextV));
    const err = Math.sqrt(0.5 * ((errY / scaleY) ** 2 + (errV / scaleV) ** 2));

    if (err <= 1 || Math.abs(dt) <= H_MIN) {
      // Passo aceito: amostrar pontos com a saída densa Tsit5 se o passo for longo
      const subSamples = Math.max(1, Math.min(6, Math.round(Math.abs(dt) / (totalDist / sampleCount))));
      for (let s = 1; s <= subSamples; s++) {
        const theta = s / subSamples;
        const sampT = t + theta * dt;
        const sampY = interpolateTsit5(y, dt, kY, theta);
        pointsX.push(sampT);
        pointsY.push(sampY);
      }

      t += dt;
      y = nextY;
      v = nextV;
      kV[0] = nextV; // FSAL

      // Ajuste de passo adaptativo (controlador padrão PI amortecido)
      const factor = Math.min(2.0, Math.max(0.2, 0.9 * Math.pow(Math.max(err, 1e-4), -0.2)));
      dt = dt * factor;
      if (Math.abs(dt) > H_MAX) dt = dir * H_MAX;
    } else {
      // Passo rejeitado: encolher o passo e tentar novamente
      const factor = Math.max(0.1, 0.9 * Math.pow(err, -0.25));
      dt = dt * factor;
      if (Math.abs(dt) < H_MIN) dt = dir * H_MIN;
    }
  }

  return { x: pointsX, y: pointsY };
}

/**
 * Marcha adaptativa Tsit5 para 1ª ordem integrando de tStart a tEnd.
 */
function marchTsit5_1st(f, tStart, yStart, tEnd, sampleCount = 100) {
  const pointsX = [];
  const pointsY = [];

  const dir = tEnd >= tStart ? 1 : -1;
  const totalDist = Math.abs(tEnd - tStart);
  if (totalDist < 1e-9) {
    return { x: [tStart], y: [yStart] };
  }

  let t = tStart;
  let y = yStart;
  let dt = dir * Math.min(H_MAX, Math.max(0.01, totalDist / 40));

  const kY = new Float64Array(7);

  pointsX.push(t);
  pointsY.push(y);

  let guard = 0;
  const maxGuard = 2500;

  while ((dir > 0 ? t < tEnd : t > tEnd) && guard++ < maxGuard) {
    const rem = tEnd - t;
    if (Math.abs(dt) > Math.abs(rem)) dt = rem;

    const { nextY, errY } = tsit5Step1st(f, t, y, dt, kY);

    if (!Number.isFinite(nextY) || Math.abs(nextY) > 1e8) break;

    const scaleY = TOLERANCE + TOLERANCE * Math.max(Math.abs(y), Math.abs(nextY));
    const err = Math.abs(errY) / scaleY;

    if (err <= 1 || Math.abs(dt) <= H_MIN) {
      const subSamples = Math.max(1, Math.min(6, Math.round(Math.abs(dt) / (totalDist / sampleCount))));
      for (let s = 1; s <= subSamples; s++) {
        const theta = s / subSamples;
        const sampT = t + theta * dt;
        const sampY = interpolateTsit5(y, dt, kY, theta);
        pointsX.push(sampT);
        pointsY.push(sampY);
      }

      t += dt;
      y = nextY;

      const factor = Math.min(2.0, Math.max(0.2, 0.9 * Math.pow(Math.max(err, 1e-4), -0.2)));
      dt = dt * factor;
      if (Math.abs(dt) > H_MAX) dt = dir * H_MAX;
    } else {
      const factor = Math.max(0.1, 0.9 * Math.pow(err, -0.25));
      dt = dt * factor;
      if (Math.abs(dt) < H_MIN) dt = dir * H_MIN;
    }
  }

  return { x: pointsX, y: pointsY };
}

/**
 * Resolve numericamente uma EDO de 2ª ordem via Tsit5 (Tsitouras 5(4)):
 * y'' = f(indep, dep, y')
 *
 * @param {object} options
 * @param {string} options.expr Expressão isolada do RHS com __dy__ como derivada
 * @param {string} [options.indepVar='x']
 * @param {string} [options.depVar='y']
 * @param {object|null} [options.ic=null] Condições iniciais { t0, y0, dy0 }
 * @param {[number, number]} [options.domain] Intervalo [min, max]
 * @returns {{ x: number[], y: number[], indepVar: string, depVar: string, ic: object, isDefaultIc: boolean }}
 */
export function solveOde2ndOrderTsit5({
  expr,
  indepVar = 'x',
  depVar = 'y',
  ic = null,
  domain = null
}) {
  const f = compileOdeFunction(expr, indepVar, depVar, '__dy__');

  // `isDefaultIc` responde por QUAL valor foi fabricado: é `y0` (o `dy0` sem
  // informação vira 0, que é honesto). Antes a 2ª ordem só marcava default se
  // NADA tivesse sido lido, então um PVI com apenas `y'(0)` usava y0=1 e ainda
  // mentia na legenda dizendo que o IC era real.
  const isDefaultIc = !ic || ic.y0 == null;
  const x0 = ic?.t0 ?? (ic?.y0Time ?? (ic?.dy0Time ?? 0));
  const y0 = ic?.y0 ?? 1;
  const v0 = ic?.dy0 ?? 0;

  let xMin;
  let xMax;
  if (Array.isArray(domain) && domain.length >= 2 && Number.isFinite(domain[0]) && Number.isFinite(domain[1])) {
    xMin = Math.min(domain[0], domain[1]);
    xMax = Math.max(domain[0], domain[1]);
  } else if (isDefaultIc) {
    // Sem IC real não há "para onde voltar": marchar para trás a partir de um
    // ponto fabricado explode em EDOs instáveis (`y' = 6 − 3y` com y(0)=1 dá
    // y(−5) = −3,27e6) e o eixo Y autoscalado esmaga o trecho útil num pico.
    // A janela default vai só para frente, como faz o overlay de campo.
    xMin = x0;
    xMax = x0 + (indepVar === 't' ? 10 : 5);
  } else if (indepVar === 't') {
    xMin = Math.min(x0, 0);
    xMax = Math.max(x0 + 10, 10);
  } else {
    xMin = x0 - 5;
    xMax = x0 + 5;
  }

  // Integração bidirecional adaptativa via Tsit5
  const forward = xMax > x0 ? marchTsit5_2nd(f, x0, y0, v0, xMax) : { x: [x0], y: [y0] };
  const backward = xMin < x0 ? marchTsit5_2nd(f, x0, y0, v0, xMin) : { x: [], y: [] };

  // Reverter a marcha para trás (que partiu de x0 para xMin)
  backward.x.reverse();
  backward.y.reverse();

  // Remover x0 duplicado na fronteira
  if (backward.x.length > 0) {
    backward.x.pop();
    backward.y.pop();
  }

  return {
    x: [...backward.x, ...forward.x],
    y: [...backward.y, ...forward.y],
    indepVar,
    depVar,
    ic: { t0: x0, y0, dy0: v0 },
    isDefaultIc
  };
}

/**
 * Resolve numericamente uma EDO de 1ª ordem via Tsit5 (Tsitouras 5(4)):
 * y' = f(indep, dep)
 *
 * @param {object} options
 * @param {string} options.expr Expressão isolada do RHS
 * @param {string} [options.indepVar='x']
 * @param {string} [options.depVar='y']
 * @param {object|null} [options.ic=null]
 * @param {[number, number]} [options.domain]
 * @returns {{ x: number[], y: number[], indepVar: string, depVar: string, ic: object, isDefaultIc: boolean }}
 */
export function solveOde1stOrderTsit5({
  expr,
  indepVar = 'x',
  depVar = 'y',
  ic = null,
  domain = null
}) {
  const f = compileOdeFunction(expr, indepVar, depVar);

  const isDefaultIc = !ic || ic.y0 == null;
  const x0 = ic?.t0 ?? (ic?.y0Time ?? 0);
  const y0 = ic?.y0 ?? 1;

  let xMin;
  let xMax;
  if (Array.isArray(domain) && domain.length >= 2 && Number.isFinite(domain[0]) && Number.isFinite(domain[1])) {
    xMin = Math.min(domain[0], domain[1]);
    xMax = Math.max(domain[0], domain[1]);
  } else if (isDefaultIc) {
    // Ver `solveOde2ndOrderTsit5`: com IC fabricado a janela default é só para
    // frente — marchar para trás é o que produzia o pico de −3,27e6.
    xMin = x0;
    xMax = x0 + (indepVar === 't' ? 10 : 5);
  } else if (indepVar === 't') {
    xMin = Math.min(x0, 0);
    xMax = Math.max(x0 + 10, 10);
  } else {
    xMin = x0 - 5;
    xMax = x0 + 5;
  }

  const forward = xMax > x0 ? marchTsit5_1st(f, x0, y0, xMax) : { x: [x0], y: [y0] };
  const backward = xMin < x0 ? marchTsit5_1st(f, x0, y0, xMin) : { x: [], y: [] };

  backward.x.reverse();
  backward.y.reverse();

  if (backward.x.length > 0) {
    backward.x.pop();
    backward.y.pop();
  }

  return {
    x: [...backward.x, ...forward.x],
    y: [...backward.y, ...forward.y],
    indepVar,
    depVar,
    ic: { t0: x0, y0 },
    isDefaultIc
  };
}

// Aliases para retrocompatibilidade
export const solveOde2ndOrderRK4 = solveOde2ndOrderTsit5;
export const solveOde1stOrderRK4 = solveOde1stOrderTsit5;
