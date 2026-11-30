/**
 * @module ode-field/ode-math
 * @description Núcleo numérico do campo vetorial de EDO: compilação de
 * expressões, RK4 e Tsit5 com saída densa.
 *
 * Portado de `mockup/ode_vector_field/ode-math.js` sem mudança de
 * comportamento — só o empacotamento saiu de IIFE-sobre-window para ESM. É
 * deliberadamente livre de DOM: quem desenha passa as medidas.
 */

import { traceFallback } from '../../monitoring/monitor';
import { compilarExpressaoAritmetica } from '../seguranca/avaliador-aritmetico.js';

/**
 * Compiles an expression into a raw function of (x, y) plus the nine
 * parameter slots. Callers bind the parameters via bindMathFunction().
 */
/**
 * Catálogo fixo de funções e constantes. Não há `Math[...]` dinâmico nem
 * tradução de texto para código: o avaliador só reconhece estes nomes.
 *
 * `e` minúsculo é a grafia que sai do LaTeX (e^{-t}); `E` é a do mockup.
 */
const FUNCOES_MATEMATICAS = {
    sinh: { aridade: 1, aplicar: Math.sinh },
    cosh: { aridade: 1, aplicar: Math.cosh },
    tanh: { aridade: 1, aplicar: Math.tanh },
    asin: { aridade: 1, aplicar: Math.asin },
    acos: { aridade: 1, aplicar: Math.acos },
    atan2: { aridade: 2, aplicar: Math.atan2 },
    atan: { aridade: 1, aplicar: Math.atan },
    sin: { aridade: 1, aplicar: Math.sin },
    cos: { aridade: 1, aplicar: Math.cos },
    tan: { aridade: 1, aplicar: Math.tan },
    exp: { aridade: 1, aplicar: Math.exp },
    log2: { aridade: 1, aplicar: Math.log2 },
    log10: { aridade: 1, aplicar: Math.log10 },
    log: { aridade: 1, aplicar: Math.log },
    sqrt: { aridade: 1, aplicar: Math.sqrt },
    cbrt: { aridade: 1, aplicar: Math.cbrt },
    abs: { aridade: 1, aplicar: Math.abs },
    sign: { aridade: 1, aplicar: Math.sign },
    floor: { aridade: 1, aplicar: Math.floor },
    ceil: { aridade: 1, aplicar: Math.ceil },
    round: { aridade: 1, aplicar: Math.round },
    trunc: { aridade: 1, aplicar: Math.trunc },
    min: { aridade: -1, aplicar: Math.min },
    max: { aridade: -1, aplicar: Math.max },
    pow: { aridade: 2, aplicar: Math.pow },
    hypot: { aridade: -1, aplicar: Math.hypot },
};

const CONSTANTES_MATEMATICAS = { PI: Math.PI, pi: Math.PI, E: Math.E, e: Math.E };
const VARIAVEIS_ODE = ['x', 'y', 'mu', 'alpha', 'beta', 'gamma', 'delta', 'a', 'b', 'c', 'd'];

/**
 * Compila a expressão da EDO para `(args) => number` por whitelist.
 *
 * Correção Nuwell (motor-seg): o código anterior montava
 * `new Function('x','y',…, "'use strict'; return (" + clean + ");")`. O
 * saneamento não era whitelist: `x); globalThis.__pwned=1; (x` executava
 * JavaScript vindo de um deck. Agora só números, variáveis, constantes e as
 * funções acima são aceitos; o resto lança `ErroSegurancaMotor`.
 *
 * Mantém a assinatura histórica (11 argumentos) via `bindMathFunction`.
 */
export function parseMathFunction(exprStr) {
    try {
        return compilarExpressaoAritmetica(exprStr, {
            variaveis: VARIAVEIS_ODE,
            constantes: CONSTANTES_MATEMATICAS,
            funcoes: FUNCOES_MATEMATICAS,
        });
    } catch (error) {
        traceFallback('parseMathFunction', error, { exprStr });
        throw error;
    }
}

const ZERO_FIELD = function() { return 0; };

/**
 * Binds an expression to a FIXED set of parameter values, producing a
 * two-argument f(x, y).
 *
 * This is the hot path of the whole app: every integration stage, every
 * particle, every heatmap cell goes through it. Reading the nine parameters
 * off an object on each call — which is what happens when params are passed
 * in — costs more than the arithmetic being evaluated. They change only
 * when a slider moves, so they are read here, once, and closed over.
 *
 * The expression is likewise probed ONCE, here, rather than being wrapped
 * in a try/catch per call: a compiled arithmetic expression cannot throw on
 * some inputs and not others, so an expression that survives the probe is
 * safe to call bare. (A custom equation naming an unknown symbol throws on
 * its first call — that is what the probe catches.) The finiteness guard
 * stays, since overflow to Infinity is a genuine runtime outcome.
 */
export function bindMathFunction(exprStr, params) {
    let compiled;
    try {
        compiled = parseMathFunction(exprStr);
    } catch (error) {
        // Entrada hostil/inválida não vira campo: o chamador recebe o campo
        // zero, como antes, mas nada foi executado.
        traceFallback('bindMathFunction', error, { exprStr });
        return ZERO_FIELD;
    }

    const p = params || {};
    const mu = p.mu || 0, alpha = p.alpha || 0, beta = p.beta || 0,
          gamma = p.gamma || 0, delta = p.delta || 0,
          a = p.a || 0, b = p.b || 0, c = p.c || 0, d = p.d || 0;

    // Buffer reutilizado: um array por expressão compilada, não por chamada.
    const args = new Float64Array(11);
    args[0] = 0.5; args[1] = 0.5;
    args[2] = mu; args[3] = alpha; args[4] = beta; args[5] = gamma;
    args[6] = delta; args[7] = a; args[8] = b; args[9] = c; args[10] = d;
    try {
        compiled(args);
    } catch (error) {
        traceFallback('bindMathFunction', error, { exprStr });
        return ZERO_FIELD;
    }

    return function(x, y) {
        args[0] = x;
        args[1] = y;
        const v = compiled(args);
        return v === v && v !== Infinity && v !== -Infinity ? v : 0;
    };
}

/* ======================================================================
   Tsit5 — Tsitouras 5(4), the workhorse of DifferentialEquations.jl
   ======================================================================
   Three properties are used here, and each earns its place:

     5th order      far more accurate per step than RK4, so the step can
                    be much longer for the same (visual) accuracy;
     embedded 4(5)  the difference between the two solutions is a free
                    estimate of the local error, which drives the step
                    size instead of a step chosen by guesswork;
     dense output   a 4th-order interpolant over each step, evaluated
                    with NO further calls to f. This is what decouples
                    integration from drawing: a curve is integrated once,
                    coarsely, and can then be re-sampled at any zoom.

   Seven stages, but FSAL (First Same As Last) — the last stage of a step
   is the first of the next, so a run costs six evaluations per step.
   ====================================================================== */
const T_A21 = 0.161;
const T_A31 = -0.008480655492356989, T_A32 = 0.335480655492357;
const T_A41 = 2.8971530571054935, T_A42 = -6.359448489975075, T_A43 = 4.3622954328695815;
const T_A51 = 5.325864828439257, T_A52 = -11.748883564062828,
      T_A53 = 7.4955393428898365, T_A54 = -0.09249506636175525;
const T_A61 = 5.86145544294642, T_A62 = -12.92096931784711, T_A63 = 8.159367898576159,
      T_A64 = -0.071584973281401, T_A65 = -0.028269050394068383;
const T_B1 = 0.09646076681806523, T_B2 = 0.01, T_B3 = 0.4798896504144996,
      T_B4 = 1.379008574103742, T_B5 = -3.290069515436081, T_B6 = 2.324710524099774;
// b - b̂ : contracts the 5th-order solution against the embedded 4th-order
// one. Its size IS the local error estimate.
const T_E1 = -0.00178001105222577714, T_E2 = -0.0008164344596567469,
      T_E3 = 0.007880878010261995, T_E4 = -0.1447110071732629,
      T_E5 = 0.5823571654525552, T_E6 = -0.45808210592918697,
      T_E7 = 0.015151515151515152;
// Dense-output polynomials, b_i(θ) = θ·r_i1 + θ²·r_i2 + θ³·r_i3 + θ⁴·r_i4.
// By construction b_i(0) = 0 and b_i(1) = b_i, so the interpolant lands
// exactly on both ends of the step.
const T_R11 = 1.0, T_R12 = -2.763706197274826,
      T_R13 = 2.9132554618219126, T_R14 = -1.0530884977290216;
const T_R22 = 0.13169999999999998, T_R23 = -0.2234, T_R24 = 0.1017;
const T_R32 = 3.9302962368947516, T_R33 = -5.941033872131505, T_R34 = 2.490627285651253;
const T_R42 = -12.411077166933676, T_R43 = 30.33818863028232, T_R44 = -16.548102889244902;
const T_R52 = 37.50931341651104, T_R53 = -88.1789048947664, T_R54 = 47.37952196281928;
const T_R62 = -27.896526289197286, T_R63 = 65.09189467479366, T_R64 = -34.87065786149660;
const T_R72 = 1.5, T_R73 = -4.0, T_R74 = 2.5;

/**
 * State at t0 + θ·h inside a step, from that step's stage vector.
 * Costs no evaluation of f at all — pure polynomial in θ.
 */
export function tsit5Interpolate(x, y, h, k, theta, out) {
    const t2 = theta * theta, t3 = t2 * theta, t4 = t3 * theta;
    const b1 = theta * T_R11 + t2 * T_R12 + t3 * T_R13 + t4 * T_R14;
    const b2 = t2 * T_R22 + t3 * T_R23 + t4 * T_R24;
    const b3 = t2 * T_R32 + t3 * T_R33 + t4 * T_R34;
    const b4 = t2 * T_R42 + t3 * T_R43 + t4 * T_R44;
    const b5 = t2 * T_R52 + t3 * T_R53 + t4 * T_R54;
    const b6 = t2 * T_R62 + t3 * T_R63 + t4 * T_R64;
    const b7 = t2 * T_R72 + t3 * T_R73 + t4 * T_R74;
    out[0] = x + h * (b1 * k[0] + b2 * k[2] + b3 * k[4] + b4 * k[6] +
                      b5 * k[8] + b6 * k[10] + b7 * k[12]);
    out[1] = y + h * (b1 * k[1] + b2 * k[3] + b3 * k[5] + b4 * k[7] +
                      b5 * k[9] + b6 * k[11] + b7 * k[13]);
    return out;
}

/**
 * ODESystem: Pure Mathematical Model for 2D Systems of Differential Equations
 */
export class ODESystem {
    constructor(fStr = 'y', gStr = '-x', params = {}) {
        this.fStr = fStr;
        this.gStr = gStr;
        this.params = { ...params };
        this.injected = null;
        this.rebind();
    }

    setEquations(fStr, gStr) {
        this.fStr = fStr;
        this.gStr = gStr;
        this.injected = null;
        this.rebind();
    }

    setParams(params) {
        this.params = { ...this.params, ...params };
        this.rebind();
    }

    // The parameters are baked into the field functions, so anything that
    // changes them has to come through here. It is cheap — one whitelist
    // compile per equation — and it happens on a slider drag, not in a loop.
    rebind() {
        if (this.injected) {
            this.fnF = this.injected.fnF;
            this.fnG = this.injected.fnG;
            return;
        }
        this.fnF = bindMathFunction(this.fStr, this.params);
        this.fnG = bindMathFunction(this.gStr, this.params);
    }

    /**
     * Usa funções de campo prontas em vez de compilar expressões daqui.
     *
     * É por aqui que entra a equação REAL do slide: quem sabe lê-la é o
     * expression-parser do projeto, e ele já entrega um nó mathjs compilado.
     * `parseMathFunction` continua servindo aos sistemas de exemplo, que são
     * strings escritas à mão.
     *
     * @param {(x: number, y: number) => number} fnF  dx/dt
     * @param {(x: number, y: number) => number} fnG  dy/dt
     */
    setFieldFunctions(fnF, fnG) {
        this.injected = { fnF, fnG };
        this.rebind();
    }

    /**
     * Evaluates vector (u, v) = (dx/dt, dy/dt) at position (x, y)
     */
    evalVector(x, y) {
        return [this.fnF(x, y), this.fnG(x, y)];
    }

    /**
     * RK4 step: (x, y) -> (nx, ny) over dt. Kept for the throwaway
     * integrations — particles, comets, streamlines — which take a single
     * step per frame, never revisit it, and so have nothing to gain from
     * an error estimate or an interpolant.
     */
    rk4Step(x, y, dt) {
        const f = this.fnF, g = this.fnG;

        const k1x = f(x, y), k1y = g(x, y);
        const k2x = f(x + 0.5 * dt * k1x, y + 0.5 * dt * k1y),
              k2y = g(x + 0.5 * dt * k1x, y + 0.5 * dt * k1y);
        const k3x = f(x + 0.5 * dt * k2x, y + 0.5 * dt * k2y),
              k3y = g(x + 0.5 * dt * k2x, y + 0.5 * dt * k2y);
        const k4x = f(x + dt * k3x, y + dt * k3y),
              k4y = g(x + dt * k3x, y + dt * k3y);

        return [x + (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x),
                y + (dt / 6) * (k1y + 2 * k2y + 2 * k3y + k4y)];
    }

    /**
     * One Tsit5 step from (x, y) over dt (either sign).
     *
     * `k` is a Float64Array(14) holding the seven stages interleaved as
     * (x, y) pairs. On entry k[0..1] must already be f(x, y) — on exit
     * k[12..13] is f at the new point, which is f at the start of the NEXT
     * step (FSAL), so a caller marching forward copies it into k[0..1] and
     * pays six evaluations per step instead of seven.
     *
     * The array is filled in place and kept by the caller: it is exactly
     * what tsit5Interpolate() needs to reconstruct any instant inside this
     * step later, at any resolution, for free.
     *
     * Returns [nx, ny, errX, errY] — the last two being the embedded
     * estimate of this step's local error.
     */
    tsit5Step(x, y, dt, k) {
        const f = this.fnF, g = this.fnG;
        const k1x = k[0], k1y = k[1];

        let ax = x + dt * T_A21 * k1x, ay = y + dt * T_A21 * k1y;
        const k2x = f(ax, ay), k2y = g(ax, ay);

        ax = x + dt * (T_A31 * k1x + T_A32 * k2x);
        ay = y + dt * (T_A31 * k1y + T_A32 * k2y);
        const k3x = f(ax, ay), k3y = g(ax, ay);

        ax = x + dt * (T_A41 * k1x + T_A42 * k2x + T_A43 * k3x);
        ay = y + dt * (T_A41 * k1y + T_A42 * k2y + T_A43 * k3y);
        const k4x = f(ax, ay), k4y = g(ax, ay);

        ax = x + dt * (T_A51 * k1x + T_A52 * k2x + T_A53 * k3x + T_A54 * k4x);
        ay = y + dt * (T_A51 * k1y + T_A52 * k2y + T_A53 * k3y + T_A54 * k4y);
        const k5x = f(ax, ay), k5y = g(ax, ay);

        ax = x + dt * (T_A61 * k1x + T_A62 * k2x + T_A63 * k3x + T_A64 * k4x + T_A65 * k5x);
        ay = y + dt * (T_A61 * k1y + T_A62 * k2y + T_A63 * k3y + T_A64 * k4y + T_A65 * k5y);
        const k6x = f(ax, ay), k6y = g(ax, ay);

        const nx = x + dt * (T_B1 * k1x + T_B2 * k2x + T_B3 * k3x +
                             T_B4 * k4x + T_B5 * k5x + T_B6 * k6x);
        const ny = y + dt * (T_B1 * k1y + T_B2 * k2y + T_B3 * k3y +
                             T_B4 * k4y + T_B5 * k5y + T_B6 * k6y);
        const k7x = f(nx, ny), k7y = g(nx, ny);

        k[2] = k2x;  k[3] = k2y;  k[4] = k3x;  k[5] = k3y;
        k[6] = k4x;  k[7] = k4y;  k[8] = k5x;  k[9] = k5y;
        k[10] = k6x; k[11] = k6y; k[12] = k7x; k[13] = k7y;

        return [nx, ny,
            dt * (T_E1 * k1x + T_E2 * k2x + T_E3 * k3x + T_E4 * k4x +
                  T_E5 * k5x + T_E6 * k6x + T_E7 * k7x),
            dt * (T_E1 * k1y + T_E2 * k2y + T_E3 * k3y + T_E4 * k4y +
                  T_E5 * k5y + T_E6 * k6y + T_E7 * k7y)];
    }
}
