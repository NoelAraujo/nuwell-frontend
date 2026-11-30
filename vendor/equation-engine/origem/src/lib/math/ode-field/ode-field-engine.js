/**
 * @module ode-field/ode-field-engine
 * @description O motor da figura de campo vetorial: estado, integração,
 * desenho e gestos, sobre três camadas de canvas.
 *
 * Portado da classe `ODEApp` de `mockup/ode_vector_field/app.js`. O que mudou
 * foi só o contorno — todo `getElementById` virou injeção, e tudo que a figura
 * precisa contar para fora (FPS, domínio, legenda, parâmetros) virou callback:
 *
 *   new OdeFieldEngine({
 *     host, heatmapCanvas, particlesCanvas, overlayCanvas,
 *     onFps, onDomainChange, onLegendChange, onSolutionsChange,
 *     onParamsChange, onPausedChange,
 *   })
 *
 * O tema é lido do PRÓPRIO host por `getComputedStyle`, então a figura herda
 * as variáveis do slide em que está, em vez de ler o `<html>`. O ciclo de vida
 * é explícito (`start`/`stop`/`destroy`) porque numa apresentação a animação
 * tem de parar quando o slide sai de vista.
 */

import { ODESystem } from './ode-math.js'
import { ParticleEngine } from './particle-engine.js'
import { computeEvenlySpacedStreamlines } from './streamlines.js'
import { getPaletteColor, hexA } from './palette.js'
import { tsit5Interpolate } from './ode-math.js'
import {
  MAX_CACHED_SPAN,
  MAX_DRAW_POINTS,
  MAX_STEPS,
  MAX_TRANSIT_STEPS,
  TS_H_MAX,
  TS_H_MIN,
  TS_H_START,
  TS_MAX_GROW,
  TS_MAX_SHRINK,
  TS_SAFETY,
  TS_TOL,
} from './solution-cache.js'

// Default time window of the "Resposta no Tempo" view.
const TS_TMAX = 12;

// Adaptive Tsit5 stepping for the picked solutions.
//
// TS_TOL is a DRAWING tolerance, not a physics one: the plot is a few
// hundred pixels tall, so 1e-6 of the state's own magnitude is already
// some four orders of magnitude finer than anything that can be seen.
// Measured against the fixed-step RK4 this replaces, it lands ~5x fewer
// evaluations per curve at better accuracy, because the controller spends
// steps where the solution actually bends instead of spreading them evenly.

                              // re-anchoring beats extending
const HIT_TEST_SAMPLES = 400; // resolution of "did I click on this curve"

// ----------------------------------------------------------------------
// Time view: comets (animated backdrop) + probe + pen
//
// Ported from mockup demo_sonda_caneta.html. Three layers, in order:
//
//   1. COMETS — a grey ensemble drifting along real solutions, respawned
//      by the "low density" rule: when one dies, several candidates are
//      tried and the one furthest from every existing head AND tail wins,
//      so gaps fill themselves without a visible grid.
//   2. PROBE  — hovering shows the local slope plus a ghost of the
//      solution passing through the cursor, before committing to it.
//   3. PEN    — a picked solution is drawn progressively outward FROM the
//      clicked point, so the stroke visibly starts where the user clicked.
//
// Everything grey is backdrop; colour is reserved for what the user
// actually picked, so the two never compete for attention.
// ----------------------------------------------------------------------
const COMET_COUNT = 85;        // ensemble size in the time pane
const COMET_TAIL = 18;         // samples kept per comet tail
const COMET_CANDIDATES = 55;   // tries per respawn for the low-density rule
const PEN_RATE = 0.42;         // fraction of one side drawn per second

// One color per picked solution, cycled. Color is what ties the two panes
// together: the orbit and the x(t) curve of the SAME pick share a color,
// so in the split view which belongs to which is never a guess.
const CURVE_COLORS = ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b'];

// Every stored solution is re-stroked on each frame, so an unbounded list
// is an unbounded per-frame cost — dragging lays down a trail fast.
const MAX_SOLUTIONS = 12;

// Pointer gesture tuning, shared by both panes.
const SEED_SPACING_PX = 34;    // min pointer travel between dragged seeds
const CURVE_HIT_PX = 9;        // click tolerance for "replay this curve"

const PRESETS = {
    logistic: {
        name: 'EDO 1ª Ordem: Crescimento Logístico x(t)',
        fStr: 'a * x * (1 - x / b)',
        gStr: '0',
        is1D: true,
        params: {
            a: { val: 1.0, min: 0.1, max: 3.0, step: 0.1, label: 'Taxa Crescimento (r)' },
            b: { val: 3.0, min: 1.0, max: 6.0, step: 0.5, label: 'Capacidade de Carga (K)' }
        },
        tex: '$$\\frac{dx}{dt} = r x \\left(1 - \\frac{x}{K}\\right)$$',
        states: { x: 'população x(t)' },
        defaultDomain: [-0.5, 4.5, -2, 2]
    },
    exponential: {
        name: 'EDO 1ª Ordem: Decaimento Exponencial x(t)',
        fStr: 'a * x',
        gStr: '0',
        is1D: true,
        params: { a: { val: -0.8, min: -3.0, max: 3.0, step: 0.1, label: 'Constante de Taxa (k)' } },
        tex: '$$\\frac{dx}{dt} = k x$$',
        states: { x: 'quantidade x(t)' },
        defaultDomain: [-3, 3, -2, 2]
    },
    pitchfork1d: {
        name: 'EDO 1ª Ordem: Bifurcação Pitchfork 1D x(t)',
        fStr: 'mu * x - x*x*x',
        gStr: '0',
        is1D: true,
        params: { mu: { val: 1.0, min: -2.0, max: 2.0, step: 0.1, label: 'Parâmetro μ' } },
        tex: '$$\\frac{dx}{dt} = \\mu x - x^3$$',
        states: { x: 'estado x(t)' },
        defaultDomain: [-2.5, 2.5, -2, 2]
    },
    vanderpol: {
        name: 'Oscilador de Van der Pol',
        fStr: 'y',
        gStr: 'mu * (1 - x*x) * y - x',
        isSecondOrder: true,
        params: { mu: { val: 1.5, min: 0.1, max: 5.0, step: 0.1, label: 'Parâmetro μ (Damping)' } },
        tex: '$$\\begin{cases} \\frac{dx}{dt} = y \\\\ \\frac{dy}{dt} = \\mu (1-x^2)y - x \\end{cases}$$',
        states: { x: 'posição x(t)', y: 'velocidade x′(t)' },
        defaultDomain: [-3.5, 3.5, -3.5, 3.5]
    },
    hopf: {
        name: 'Bifurcação de Hopf (Ciclo Limite)',
        fStr: 'x * (mu - x*x - y*y) - y',
        gStr: 'y * (mu - x*x - y*y) + x',
        states: { x: 'coordenada x(t)', y: 'coordenada y(t)' },
        params: { mu: { val: 1.0, min: -1.0, max: 3.0, step: 0.1, label: 'Parâmetro μ (Bifurcação)' } },
        tex: '$$\\begin{cases} \\frac{dx}{dt} = x(\\mu - x^2 - y^2) - y \\\\ \\frac{dy}{dt} = y(\\mu - x^2 - y^2) + x \\end{cases}$$',
        defaultDomain: [-2.5, 2.5, -2.5, 2.5]
    },
    lotka: {
        name: 'Predador-Presa (Lotka-Volterra)',
        fStr: 'alpha * x - beta * x * y',
        gStr: 'delta * x * y - gamma * y',
        params: {
            alpha: { val: 1.0, min: 0.2, max: 2.0, step: 0.1, label: 'Taxa Cresc. Presa (α)' },
            beta: { val: 0.5, min: 0.1, max: 1.5, step: 0.1, label: 'Taxa Predação (β)' },
            gamma: { val: 0.8, min: 0.2, max: 2.0, step: 0.1, label: 'Mortalidade Predador (γ)' },
            delta: { val: 0.4, min: 0.1, max: 1.5, step: 0.1, label: 'Eficiência Predador (δ)' }
        },
        tex: '$$\\begin{cases} \\frac{dx}{dt} = \\alpha x - \\beta x y \\\\ \\frac{dy}{dt} = \\delta x y - \\gamma y \\end{cases}$$',
        states: { x: 'presa x(t)', y: 'predador y(t)' },
        defaultDomain: [0, 5, 0, 5]
    },
    duffing: {
        name: 'Oscilador de Duffing',
        fStr: 'y',
        gStr: 'x - x*x*x - delta * y',
        states: { x: 'posição x(t)', y: 'velocidade x′(t)' },
        isSecondOrder: true,
        params: { delta: { val: 0.25, min: 0.0, max: 1.0, step: 0.05, label: 'Amortecimento (δ)' } },
        tex: '$$\\begin{cases} \\frac{dx}{dt} = y \\\\ \\frac{dy}{dt} = x - x^3 - \\delta y \\end{cases}$$',
        defaultDomain: [-2.5, 2.5, -2.5, 2.5]
    },
    pendulum: {
        name: 'Pêndulo Simples (Espaço de Fase)',
        fStr: 'y',
        gStr: '-sin(x) - b * y',
        isSecondOrder: true,
        params: { b: { val: 0.2, min: 0.0, max: 1.0, step: 0.05, label: 'Atrito do Ar (b)' } },
        tex: '$$\\begin{cases} \\frac{dx}{dt} = y \\\\ \\frac{dy}{dt} = -\\sin(x) - b y \\end{cases}$$',
        states: { x: 'ângulo x(t)', y: 'velocidade angular x′(t)' },
        defaultDomain: [-6.28, 6.28, -4, 4]
    },
    spiral: {
        name: 'Nó / Espiral Atratora',
        fStr: 'a * x + b * y',
        gStr: 'c * x + d * y',
        states: { x: 'estado x(t)', y: 'estado y(t)' },
        params: {
            a: { val: -0.3, min: -2.0, max: 2.0, step: 0.1, label: 'a' },
            b: { val: -1.0, min: -2.0, max: 2.0, step: 0.1, label: 'b' },
            c: { val: 1.0, min: -2.0, max: 2.0, step: 0.1, label: 'c' },
            d: { val: -0.3, min: -2.0, max: 2.0, step: 0.1, label: 'd' }
        },
        tex: '$$\\begin{cases} \\frac{dx}{dt} = a x + b y \\\\ \\frac{dy}{dt} = c x + d y \\end{cases}$$',
        defaultDomain: [-4, 4, -4, 4]
    },
    saddle: {
        name: 'Ponto de Sela Linear',
        fStr: 'x',
        gStr: '-y',
        params: {},
        tex: '$$\\begin{cases} \\frac{dx}{dt} = x \\\\ \\frac{dy}{dt} = -y \\end{cases}$$',
        states: { x: 'estado x(t)', y: 'estado y(t)' },
        defaultDomain: [-3, 3, -3, 3]
    },
    custom: {
        name: 'Equação Personalizada',
        fStr: 'y',
        gStr: '-x + y*(1 - x*x - y*y)',
        states: { x: 'estado x(t)', y: 'estado y(t)' },
        params: {},
        tex: '$$\\begin{cases} \\frac{dx}{dt} = f(x,y) \\\\ \\frac{dy}{dt} = g(x,y) \\end{cases}$$',
        defaultDomain: [-4, 4, -4, 4]
    }
};

export class OdeFieldEngine {
        constructor(options) {
            // Superfícies e host, injetados por quem monta a figura. O motor
            // não procura nada no documento: recebe onde desenhar e onde ler
            // as variáveis de tema.
            this.host = options.host;
            this.canvasHeatmap = options.heatmapCanvas;
            this.canvasParticles = options.particlesCanvas;
            this.canvasOverlay = options.overlayCanvas;
            this.doc = this.host.ownerDocument || document;

            // Avisos para fora — a UI que assina decide o que fazer com eles.
            this.onFps = options.onFps || (() => {});
            this.onDomainChange = options.onDomainChange || (() => {});
            this.onLegendChange = options.onLegendChange || (() => {});
            this.onSolutionsChange = options.onSolutionsChange || (() => {});
            this.onParamsChange = options.onParamsChange || (() => {});
            this.onPausedChange = options.onPausedChange || (() => {});

            this.ctxHeatmap = this.canvasHeatmap.getContext('2d');
            this.ctxParticles = this.canvasParticles.getContext('2d');
            this.ctxOverlay = this.canvasOverlay.getContext('2d');

            // Viewport & Coordinates State
            this.width = 0;
            this.height = 0;
            this.xmin = -4.0;
            this.xmax = 4.0;
            this.ymin = -4.0;
            this.ymax = 4.0;

            // Phase domain captured when a pan gesture starts, so the drag is
            // measured against a fixed origin instead of accumulating.
            this.domainStart = { xmin: -4, xmax: 4, ymin: -4, ymax: 4 };

            // Current Preset & System
            this.currentPresetKey = 'vanderpol';
            this.currentParams = { mu: 1.5 };
            this.fnF = null;
            this.fnG = null;

            // Simulation State
            this.particles = [];
            this.particleCount = 1000;
            this.trailLength = 0.92;
            this.particleSpeed = 1.0;
            this.heatmapOpacity = 0.75;
            this.heatmapPalette = 'bicolor';
            this.isPaused = false;

            // Performance & Mode Settings
            this.powerSaveMode = true;
            this.screenSizeMode = 'compact';
            this.targetFps = 30;
            this.lastRenderTimestamp = 0;

            // Display Toggles
            this.showVectors = true;

            // O campo animado por trás das curvas. Desligado, a figura fica só
            // com a grade, os eixos e as soluções desenhadas — o gráfico y(x)
            // que uma EDO de 1ª ordem costuma pedir num slide. Não confundir
            // com `showVectors`: as setas são desenhadas na camada de overlay e
            // seguem por conta própria.
            this.showFlow = true;
            this.showGrid = true;

            // Picked solutions of the ODE — the SINGLE source of truth shared
            // by both view modes. A state (x0, y0) at instant t0 determines
            // one solution; the phase portrait and the time response are just
            // two projections of it, so both are derived from the same entry.
            // That is what keeps the two modes in correspondence: whatever you
            // pick in one is already there when you switch to the other.
            this.solutions = []; // { x0, y0, t0, color, orbit, series, pen... }
            this.colorSeq = 0;   // cycles CURVE_COLORS across picks

            // The pen redraws each picked curve once and stops. With this on it
            // restarts instead, so the figure keeps moving on a slide.
            this.loopPens = false;

            // Pannable/zoomable window of the time plot, independent of the
            // phase domain. Seeded lazily by ensureTimeSeriesView().
            this.tsView = null;
            this.tsViewWindowOverridden = false;
            this.tsViewStart = null;
            this.phaseAutoDomain = null;
            this.windowBounds = {};
            /** Modo em que `windowBounds` foi aplicado pela última vez. */
            this.windowBoundsMode = null;

            // 'phase' | 'time' | 'split' — see getPanes()
            this.viewMode = 'phase';

            // Animated ensemble of solutions flowing across the time plot,
            // the (t, x)-plane analogue of the phase-space streamlines.
            // Comets (backdrop) + probe (hover) + pen (progressive draw).
            this.showTimeFlow = true;
            this.timeFlow = [];
            this.timeFlowKey = null; // reseed when the window or system changes
            this.showTimeField = true; // grey direction field, when it is well defined

            // Probe state, one per pane: what the pointer is over right now,
            // in that pane's own coordinates. Both are previews only — nothing
            // is committed until a click.
            this.tsHover = null;     // { t, v } over the time plot
            this.phaseHover = null;  // { x, y } over the phase portrait

            // Active pointer gesture, set by the unified interaction layer.
            this.gesture = null;     // { kind: 'seed' | 'pan', pane, ... }

            // Performance & Animation Frame
            this.lastFrameTime = performance.now();
            this.fps = 60;
            this.frameCount = 0;

            // Evenly-spaced streamlines (Jobard-Lefer) instead of the animated
            // particle sprinkler. Off by default so the existing look is the
            // baseline to compare against.
            this.useJobardLefer = false;
            this._streamlineCanvas = null;
            this._streamlineKey = null;

            // Heatmap Offscreen Canvas
            this.offscreenHeatmap = this.doc.createElement('canvas');
            this.offscreenHeatmapCtx = this.offscreenHeatmap.getContext('2d');
            this.heatmapNeedsUpdate = true;

            // Canvas figure ink (grid/axis/trajectory colors), theme-aware
            this.canvasTheme = {};
            this.readCanvasTheme();

            // Per-pane pointer adapters — see makePaneAdapters()
            this.adapters = this.makePaneAdapters();

            this.init();
        }

        updateCanvasPaletteAttribute() {
            const viewportBox = this.host;
            const isDark = this.isDarkMode();
            if (this.viewMode === 'time') {
                // Time-only: no heatmap anywhere, so the box itself carries the
                // page theme color. In split mode the phase pane still paints a
                // heatmap, so the CSS default is kept instead.
                this.host.removeAttribute('data-canvas-palette');
                if (viewportBox) {
                    viewportBox.style.background = isDark ? '#0a0d14' : '#ffffff';
                }
            } else {
                // In Phase Portrait mode, the heatmap fills the canvas fully
                this.host.removeAttribute('data-canvas-palette');
                if (viewportBox) {
                    viewportBox.style.background = ''; // Reset to CSS default
                }
            }
            this.readCanvasTheme();
        }

        // "Cor de Fluxo" setting — the streamlines default to the app's accent
        // color; picking white/gray/black instead stamps data-flow-color on the
        // host, which canvas-tokens.css turns into --canvas-flow-*. Independent
        // of the heatmap background palette. It does NOT reach a traced orbit:
        // each solution gets its own color from CURVE_COLORS, and
        // --canvas-trajectory only applies to one that somehow has none.
        applyFlowColorAttribute() {
            if (this.flowColor && this.flowColor !== 'accent') {
                this.host.setAttribute('data-flow-color', this.flowColor);
            } else {
                this.host.removeAttribute('data-flow-color');
            }
            this.readCanvasTheme();
        }

        readCanvasTheme() {
            const style = getComputedStyle(this.host);
            const get = (name, fallback) => (style.getPropertyValue(name) || fallback).trim();
            this.canvasTheme = {
                bg: get('--canvas-bg', '#0c1018'),
                gridLine: get('--canvas-grid-line', 'rgba(255, 255, 255, 0.08)'),
                gridLineStrong: get('--canvas-grid-line-strong', 'rgba(255, 255, 255, 0.25)'),
                axisText: get('--canvas-axis-text', 'rgba(255, 255, 255, 0.35)'),
                flowRgb: get('--canvas-flow-rgb', '255, 255, 255'),
                flowShadow: get('--canvas-flow-shadow', 'rgba(0, 0, 0, 0)'),
                trajectory: get('--canvas-trajectory', '#00f2fe'),
                trajectoryGlow: get('--canvas-trajectory-glow', 'rgba(0, 242, 254, 0.8)'),
                pinMarker: get('--canvas-pin-marker', '#ff007f'),
                inspector: get('--canvas-inspector', '#ffffff'),
                inspectorGlow: get('--canvas-inspector-glow', 'rgba(0, 242, 254, 0.6)'),
                accentBlue: get('--accent-blue', '#2563eb'),
                accentPink: get('--accent-pink', '#e11d48'),
                textMain: get('--text-main', '#1c2333')
            };
            this.onLegendChange(this.legendModel());
            // O fundo/grade só é repintado quando este flag pede — sem ele, uma
            // troca de tema no meio da animação deixava a cor de fundo velha até
            // o próximo gatilho (resize, mudar viewMode) atualizar por acidente.
            this.heatmapNeedsUpdate = true;
        }

        /** Re-lê a tinta do host — para quem troca o TEMA do site, não da figura. */
        refreshTheme() {
            this.readCanvasTheme();
        }

        // O ciclo de vida é de quem monta a figura: start() e destroy(). Não há
        // listener global aqui — quem observa o tamanho do host é o host.
        init() {
            this.setupCanvasInteraction();
            this.handleResize();
            this.updateCanvasPaletteAttribute();
            this.initParticles();
        }

        /**
         * Modos de visualização que fazem sentido para o sistema instalado.
         *
         * Existe para a UI não oferecer uma escolha que o motor vai ignorar.
         */
        availableViewModes() {
            return this.lockedToPhase ? ['phase'] : ['phase', 'time', 'split'];
        }

        /** Começa a animar. Idempotente. */
        start() {
            if (this.rafHandle != null || this.destroyed) return;
            this.lastFrameTime = performance.now();
            const tick = (t) => {
                if (this.destroyed) { this.rafHandle = null; return; }
                this.rafHandle = requestAnimationFrame(tick);
                this.loop(t);
            };
            this.rafHandle = requestAnimationFrame(tick);
        }

        /** Para de animar sem perder estado — retomável por start(). */
        stop() {
            if (this.rafHandle != null) cancelAnimationFrame(this.rafHandle);
            this.rafHandle = null;
        }

        destroy() {
            this.destroyed = true;
            this.stop();
            if (this.teardownInteraction) this.teardownInteraction();
        }

        setScreenSizeMode(mode) {
            this.screenSizeMode = mode;
            this.handleResize();
        }

        /**
         * A legenda como DADOS, não como HTML.
         *
         * O mockup montava `innerHTML` aqui dentro; quem desenha agora é a UI
         * que assina onLegendChange — e é ela que sabe se está em React ou no
         * runtime do slide. O motor só responde o que está na tela.
         *
         * @returns {{ entries: Array<{kind: string, label: string, dashed?: boolean}>, note: string | null }}
         */
        legendModel() {
            const entries = [];
            const names = this.stateLabels();

            // O retrato de fase não entra na legenda com uma amostra de cor: o
            // fluxo e as órbitas se explicam sozinhos na figura.
            //
            // A NOTA, porém, fica sempre: ela não nomeia uma cor, diz o que o
            // plano é — e é justamente isso que não se lê olhando a figura.
            if (this.showsTime) {
                // Cada curva é nomeada pelo que ELA É neste sistema. Na 2ª
                // ordem a nota também diz para onde foi a curva que NÃO está
                // aqui, de modo que a ausência dela se leia como decisão.
                entries.push({ kind: 'curve-x', label: names.x });
                if (!this.showsOnlyX() && names.y) {
                    entries.push({ kind: 'curve-y', label: names.y, dashed: true });
                }
            }

            return { entries, note: names.note, colors: CURVE_COLORS.slice(0, 4) };
        }

        // ------------------------------------------------------------------
        // View panes
        // Each mode lays the same canvas stack out differently: one view fills
        // it, or the two share it side by side. Everything downstream (the
        // coordinate transforms, the renderers, the pointer handlers) works
        // against these rectangles rather than the raw canvas size, which is
        // what lets the split view reuse the exact same code paths.
        // ------------------------------------------------------------------
        get showsPhase() { return this.viewMode !== 'time'; }
        get showsTime() { return this.viewMode !== 'phase'; }

        // Which of three kinds of system is loaded. Nearly everything the time
        // panel decides turns on this one distinction — whether a second curve
        // is plotted, what the curves are called, whether a direction field
        // over (t, x) is even well defined — so it is derived in one place.
        //
        //   '1d'           y is inert; x(t) is the whole state
        //   'second-order' y IS x', the velocity; the phase portrait already
        //                  shows it, as its vertical axis
        //   'coupled'      x and y are two states, each driving the other
        systemKind() {
            // A equação do slide manda; os presets são só os sistemas de exemplo.
            if (this.fieldSpec) {
                // Não autônoma: x É o tempo, então há UMA curva de interesse,
                // a y(t). Tratá-la como acoplada faria o painel desenhar
                // também x(t) — que é a reta t = t, e não diz nada.
                return this.fieldSpec.kind === 'non-autonomous' ? '1d' : this.fieldSpec.kind;
            }
            const preset = PRESETS[this.currentPresetKey];
            if (!!(preset && preset.is1D) ||
                (this.odeSystem && this.odeSystem.gStr.trim() === '0')) return '1d';
            if (!!(preset && preset.isSecondOrder) ||
                (this.odeSystem && this.odeSystem.fStr.trim() === 'y')) return 'second-order';
            return 'coupled';
        }

        // Only a genuinely coupled system has a second curve worth drawing
        // against t. In the other two the second coordinate is either inert or
        // the derivative of the first, which the phase portrait already shows.
        showsOnlyX() { return this.systemKind() !== 'coupled'; }

        // What the plotted coordinates MEAN in the current system. "x(t)" and
        // "y(t)" name the axes but not the physics, and the difference between
        // a companion state, a velocity, and nothing at all is exactly what a
        // reader needs in order to know how to read the panel — so the labels
        // carry the system's own words, plus a note naming the case.
        stateLabels() {
            if (this.fieldSpec) return this.fieldSpec.states;
            const preset = PRESETS[this.currentPresetKey] || {};
            const st = preset.states || {};
            const kind = this.systemKind();
            const x = st.x || 'estado x(t)';

            if (kind === '1d') {
                return { x, y: null, note: 'EDO de 1ª ordem — x(t) é todo o estado' };
            }
            if (kind === 'second-order') {
                return {
                    x, y: null,
                    // Says where the missing curve went, rather than leaving
                    // its absence to be read as an omission.
                    note: `2ª ordem — ${st.y || 'x′(t)'} é o eixo vertical do retrato de fase`
                };
            }
            return {
                x, y: st.y || 'estado y(t)',
                note: 'sistema acoplado — x e y são dois estados, cada um governando o outro'
            };
        }

        getPanes() {
            const full = { x: 0, y: 0, w: this.width, h: this.height };
            if (this.viewMode === 'split') {
                const half = Math.round(this.width / 2);
                return {
                    phase: { x: 0, y: 0, w: half, h: this.height },
                    time: { x: half, y: 0, w: this.width - half, h: this.height }
                };
            }
            if (this.viewMode === 'time') return { phase: null, time: full };
            return { phase: full, time: null };
        }

        phasePane() {
            return this.getPanes().phase || { x: 0, y: 0, w: this.width, h: this.height };
        }

        // Which view the pointer is over — in split mode this, not the current
        // mode, decides what a click/drag/wheel acts on.
        paneAt(mx, my) {
            const panes = this.getPanes();
            const hit = (p) => p && mx >= p.x && mx < p.x + p.w && my >= p.y && my < p.y + p.h;
            if (hit(panes.time)) return 'time';
            if (hit(panes.phase)) return 'phase';
            return null;
        }

        handleResize() {
            const viewportBox = this.host;
            this.width = viewportBox.clientWidth;
            this.height = viewportBox.clientHeight;

            [this.canvasHeatmap, this.canvasParticles, this.canvasOverlay].forEach(c => {
                c.width = this.width;
                c.height = this.height;
            });

            // Adjust ymin/ymax to preserve a 1:1 aspect ratio — measured on the
            // PHASE PANE, not the whole canvas, so the portrait is not squashed
            // when it only owns half the width.
            const pane = this.phasePane();
            const aspect = pane.w / pane.h;
            const xCenter = (this.xmin + this.xmax) / 2;
            const xHalf = (this.xmax - this.xmin) / 2;
            const yCenter = (this.ymin + this.ymax) / 2;
            const yHalf = xHalf / aspect;

            this.ymin = yCenter - yHalf;
            this.ymax = yCenter + yHalf;

            this.heatmapNeedsUpdate = true;
            this.onDomainChange({ xmin: this.xmin, xmax: this.xmax, ymin: this.ymin, ymax: this.ymax });
        }

        // ------------------------------------------------------------------
        // Coordinate Transforms: World (Math) <-> Screen (Pixels)
        // Relative to the phase pane, so the portrait lands in its own half.
        // ------------------------------------------------------------------
        toScreenX(x) {
            const p = this.phasePane();
            return p.x + ((x - this.xmin) / (this.xmax - this.xmin)) * p.w;
        }

        toScreenY(y) {
            const p = this.phasePane();
            return p.y + (1 - (y - this.ymin) / (this.ymax - this.ymin)) * p.h;
        }

        toWorldX(px) {
            const p = this.phasePane();
            return this.xmin + ((px - p.x) / p.w) * (this.xmax - this.xmin);
        }

        toWorldY(py) {
            const p = this.phasePane();
            return this.ymin + (1 - (py - p.y) / p.h) * (this.ymax - this.ymin);
        }

        // ------------------------------------------------------------------
        // System Evaluation & Integration (Delegated to ODESystem)
        // ------------------------------------------------------------------
        evalVector(x, y) {
            return this.odeSystem ? this.odeSystem.evalVector(x, y) : [0, 0];
        }

        rk4Step(x, y, dt) {
            return this.odeSystem ? this.odeSystem.rk4Step(x, y, dt) : [x, y];
        }

        // ------------------------------------------------------------------
        // Presets & UI Controls Setup
        // ------------------------------------------------------------------
        /**
         * Instala a EDO que a figura desenha.
         *
         * Recebe o que `odeFieldFromCandidate` produz a partir da equação do
         * slide: as duas funções de campo já compiladas, o que o plano (x, y)
         * representa, e a condição inicial quando a equação traz uma.
         *
         * Trocar o sistema descarta as curvas escolhidas — elas pertenciam a
         * outro problema, e mantê-las na tela seria uma mentira.
         *
         * @param {import('./ode-from-candidate.js').OdeFieldSpec} spec
         */
        setFieldSpec(spec) {
            if (!spec) return;
            this.fieldSpec = spec;
            this.currentPresetKey = null;

            // Numa EDO de 1ª ordem em t, o plano (t, y) JÁ É a resposta no
            // tempo: o painel de tempo mostraria a mesma curva de novo, com o
            // agravante de plotar a primeira coordenada — que ali é o próprio
            // t. Então esse caso vive só no retrato de fase.
            this.lockedToPhase = spec.kind === 'non-autonomous';
            if (this.lockedToPhase) this.viewMode = 'phase';

            if (!this.odeSystem) this.odeSystem = new ODESystem('0', '0');
            this.odeSystem.setFieldFunctions(spec.fnF, spec.fnG);

            const [xmin, xmax, ymin, ymax] = spec.domain;
            this.xmin = xmin; this.xmax = xmax;
            this.ymin = ymin; this.ymax = ymax;

            this.clearSolutions();
            this.tsView = null;
            this.tsViewWindowOverridden = false;
            this.clearHovers();
            this.heatmapNeedsUpdate = true;
            this.resetParticles();
            this.handleResize();
            this.phaseAutoDomain = {
                xmin: this.xmin, xmax: this.xmax,
                ymin: this.ymin, ymax: this.ymax
            };
            this.applyWindowBounds();
            this.onLegendChange(this.legendModel());

            // A condição inicial da equação já vem desenhada: é a curva de que
            // o slide está falando, e obrigar a clicar para vê-la seria esconder
            // a resposta que a própria equação deu.
            if (spec.seed) {
                this.addSolution(spec.seed.x0, spec.seed.y0, spec.seed.t0);
            }
        }

        loadPreset(key) {
            this.currentPresetKey = key;
            const preset = PRESETS[key];
            if (!preset) return;


            // Set default bounds
            const [xmin, xmax, ymin, ymax] = preset.defaultDomain;
            this.xmin = xmin; this.xmax = xmax;
            this.ymin = ymin; this.ymax = ymax;

            // Set parameters
            this.currentParams = {};
            for (let p in preset.params) {
                this.currentParams[p] = preset.params[p].val;
            }

            // Update ODESystem math module
            if (!this.odeSystem) {
                this.odeSystem = new ODESystem(preset.fStr, preset.gStr, this.currentParams);
            } else {
                this.odeSystem.setEquations(preset.fStr, preset.gStr);
                this.odeSystem.setParams(this.currentParams);
            }

            // A different system means the picked points belong to a different
            // problem entirely — keeping their old curves would be a lie. The
            // time window is reseeded too, since the new preset brings its own
            // domain scale.
            this.clearSolutions();
            this.tsView = null;
            this.clearHovers();

            // Os parâmetros do sistema viram controles pela UI que assina
            // onParamsChange; o motor só publica a descrição deles.
            this.onParamsChange(preset.params || {});

            this.resetParticles();
            this.onLegendChange(this.legendModel());
            this.handleResize();
        }

        // ==================================================================
        // Unified pointer interaction
        //
        // The two panes used to carry three separate control paths: a popover
        // with a confirm button in the phase portrait, a direct click in the
        // time plot, and two unrelated hover readouts. They are the SAME
        // gestures over different coordinates, so everything that differs is
        // pushed into a per-pane adapter and the gesture logic below is
        // written once, for both.
        //
        // Every adapter answers the same questions:
        //   dataAt(px, py)    where is the pointer, in this pane's own coords
        //                     (null outside the pane's plot box)
        //   pixelAt(data)     and back, for pixel-space distance tests
        //   setHover(data)    what the probe should preview
        //   seed(data)        commit the solution through that point
        //   solutionAt(data)  is a picked curve already under the pointer
        //   panStart/panBy    shift-drag navigation
        //   zoomAt            wheel navigation
        // ==================================================================
        makePaneAdapters() {
            const app = this;

            return {
                phase: {
                    name: 'phase',
                    dataAt(px, py) {
                        const p = app.phasePane();
                        if (!p || px < p.x || px > p.x + p.w || py < p.y || py > p.y + p.h) return null;
                        return { x: app.toWorldX(px), y: app.toWorldY(py) };
                    },
                    pixelAt(d) { return [app.toScreenX(d.x), app.toScreenY(d.y)]; },
                    setHover(d) { app.phaseHover = d; },
                    seed(d) {
                        // An orbit has no preferred origin of time, so the picked
                        // state can be placed at any instant. It is anchored at
                        // the MIDDLE of the visible time window so the pen opens
                        // outward from a visible point — anchoring at the left
                        // edge would make the stroke merely sweep in from the
                        // border, losing the link to what was just clicked.
                        const v = app.ensureTimeSeriesView();
                        app.addSolution(d.x, d.y, (v.tMin + v.tMax) / 2);
                    },
                    solutionAt(d, tolPx) {
                        const [px, py] = this.pixelAt(d);
                        return app.nearestSolution(px, py, tolPx,
                            (t, x, y) => [[app.toScreenX(x), app.toScreenY(y)]]);
                    },
                    panStart() {
                        app.domainStart = {
                            xmin: app.xmin, xmax: app.xmax,
                            ymin: app.ymin, ymax: app.ymax
                        };
                    },
                    panBy(dx, dy) {
                        const p = app.phasePane();
                        const start = app.domainStart;
                        const sx = (start.xmax - start.xmin) / p.w;
                        const sy = (start.ymax - start.ymin) / p.h;
                        app.xmin = start.xmin - dx * sx;
                        app.xmax = start.xmax - dx * sx;
                        app.ymin = start.ymin + dy * sy;
                        app.ymax = start.ymax + dy * sy;
                        app.heatmapNeedsUpdate = true;
                        app.updateHUDDomain();
                    },
                    zoomAt(px, py, factor) {
                        const wx = app.toWorldX(px), wy = app.toWorldY(py);
                        app.xmin = wx + (app.xmin - wx) * factor;
                        app.xmax = wx + (app.xmax - wx) * factor;
                        app.ymin = wy + (app.ymin - wy) * factor;
                        app.ymax = wy + (app.ymax - wy) * factor;
                        app.heatmapNeedsUpdate = true;
                        app.updateHUDDomain();
                    }
                },

                time: {
                    name: 'time',
                    dataAt(px, py) {
                        // The margins around the plot box are not data, so a
                        // pointer over the axis labels probes nothing.
                        const s = app._tsPlotScale;
                        if (!s) return null;
                        if (px < s.padL || px > s.padL + s.pw ||
                            py < s.padT || py > s.padT + s.ph) return null;
                        return { t: app.tsPixelToTime(px), v: app.tsPixelToValue(py) };
                    },
                    pixelAt(d) {
                        const s = app._tsPlotScale;
                        if (!s) return [0, 0];
                        return [
                            s.padL + ((d.t - s.tMin) / s.tSpan) * s.pw,
                            s.padT + s.ph - ((d.v - s.vMin) / s.vSpan) * s.ph
                        ];
                    },
                    setHover(d) { app.tsHover = d; },
                    seed(d) {
                        // A click here fixes only one number, but a phase state
                        // needs two. The companion coordinate is carried over
                        // from the last pick (or the domain default), so the
                        // orbit shown in the phase portrait is well defined.
                        app.addSolution(d.v, app.timeCompanionY(), d.t);
                    },
                    solutionAt(d, tolPx) {
                        const s = app._tsPlotScale;
                        if (!s) return null;
                        const [px, py] = this.pixelAt(d);
                        const X = (t) => s.padL + ((t - s.tMin) / s.tSpan) * s.pw;
                        const Y = (v) => s.padT + s.ph - ((v - s.vMin) / s.vSpan) * s.ph;
                        // Both drawn curves of a solution are clickable, so
                        // clicking the y(t) branch reanimates its pick too.
                        const onlyX = app.showsOnlyX();
                        return app.nearestSolution(px, py, tolPx, (t, x, y) => onlyX
                            ? [[X(t), Y(x)]]
                            : [[X(t), Y(x)], [X(t), Y(y)]]);
                    },
                    panStart() { app.tsViewStart = { ...app.ensureTimeSeriesView() }; },
                    panBy(dx, dy) {
                        const s = app._tsPlotScale, start = app.tsViewStart;
                        if (!s || !start) return;
                        const dT = (dx / s.pw) * s.tSpan;
                        const dV = (dy / s.ph) * s.vSpan;
                        app.setTimeSeriesView({
                            tMin: start.tMin - dT, tMax: start.tMax - dT,
                            vMin: start.vMin + dV, vMax: start.vMax + dV
                        });
                    },
                    zoomAt(px, py, factor) { app.zoomTimeSeriesAt(px, py, factor); }
                }
            };
        }

        // Nearest picked solution to a pixel, or null. `project` maps one
        // series sample to the pixel(s) it is drawn at — the only thing that
        // differs between an orbit (x, y) and a time curve (t, x).
        nearestSolution(px, py, tolPx, project) {
            const v = this.ensureTimeSeriesView();
            let best = null, bestD = tolPx;
            for (const sol of this.solutions) {
                // Only what is actually STROKED is clickable. The cache covers
                // stretches outside the time window, and in the phase pane
                // their (x, y) still lands inside the visible plane — so
                // walking the whole cache would hit invisible curve.
                const span = this.penSpan(sol, v.tMin, v.tMax);
                if (!span) continue;
                this.walkSolution(sol, span.lo, span.hi, HIT_TEST_SAMPLES, (t, x, y) => {
                    for (const [qx, qy] of project(t, x, y)) {
                        const d = Math.hypot(qx - px, qy - py);
                        if (d < bestD) { bestD = d; best = sol; }
                    }
                });
            }
            return best;
        }

        clearHovers() { this.phaseHover = null; this.tsHover = null; }

        setupCanvasInteraction() {
            const overlay = this.canvasOverlay;
            const at = (e) => {
                const r = overlay.getBoundingClientRect();
                return [e.clientX - r.left, e.clientY - r.top];
            };
            // In the split view it is the pane under the pointer, not the
            // active mode, that decides what a gesture acts on.
            const adapterAt = (mx, my) => {
                const name = this.paneAt(mx, my);
                return name ? this.adapters[name] : null;
            };

            overlay.addEventListener('pointerdown', (e) => {
                if (e.button !== 0 && e.button !== 1) return;
                if (e.button === 1) e.preventDefault(); // no autoscroll
                const [mx, my] = at(e);
                const adapter = adapterAt(mx, my);
                const data = adapter && adapter.dataAt(mx, my);
                if (!data) return;

                overlay.setPointerCapture(e.pointerId);

                // The plain left button belongs to the curves, as in the
                // sonda+caneta demo; navigation moves to Shift (or the middle
                // button), which is what keeps both behaviours available.
                if (e.shiftKey || e.button === 1) {
                    adapter.panStart();
                    this.gesture = {
                        kind: 'pan', pane: adapter.name,
                        startX: e.clientX, startY: e.clientY
                    };
                    overlay.classList.add('is-panning');
                    this.clearHovers();
                    return;
                }

                this.gesture = { kind: 'seed', pane: adapter.name, lastSeed: [mx, my] };

                // Clicking ON an existing curve REANIMATES that one, instead of
                // stacking a near-identical curve on top of it.
                const hit = adapter.solutionAt(data, CURVE_HIT_PX);
                if (hit) this.replaySolution(hit);
                else adapter.seed(data);
            });

            overlay.addEventListener('pointermove', (e) => {
                const [mx, my] = at(e);
                const g = this.gesture;
                // A gesture belongs to the pane it STARTED in, so crossing the
                // split divider mid-drag never hands control to the other view.
                const adapter = g ? this.adapters[g.pane] : adapterAt(mx, my);
                if (!adapter) { this.clearHovers(); return; }

                if (g && g.kind === 'pan') {
                    adapter.panBy(e.clientX - g.startX, e.clientY - g.startY);
                    this.clearHovers(); // panning is not probing
                    return;
                }

                const data = adapter.dataAt(mx, my);
                this.clearHovers();
                if (data) adapter.setHover(data);

                // Dragging lays down a TRAIL of curves, but only once the
                // pointer has travelled far enough — otherwise a short drag
                // would stack dozens of curves over the same solution.
                if (g && g.kind === 'seed' && data) {
                    const d = Math.hypot(mx - g.lastSeed[0], my - g.lastSeed[1]);
                    if (d > SEED_SPACING_PX) {
                        adapter.seed(data);
                        g.lastSeed = [mx, my];
                    }
                }
            });

            const endGesture = (e) => {
                this.gesture = null;
                overlay.classList.remove('is-panning');
                if (e && e.pointerId != null && overlay.hasPointerCapture(e.pointerId)) {
                    overlay.releasePointerCapture(e.pointerId);
                }
            };
            overlay.addEventListener('pointerup', endGesture);
            overlay.addEventListener('pointercancel', endGesture);
            overlay.addEventListener('pointerleave', () => {
                if (!this.gesture) this.clearHovers();
            });

            overlay.addEventListener('dblclick', () => this.clearSolutions());

            overlay.addEventListener('wheel', (e) => {
                e.preventDefault();
                const [mx, my] = at(e);
                const adapter = adapterAt(mx, my);
                if (adapter) adapter.zoomAt(mx, my, e.deltaY < 0 ? 0.9 : 1.1);
            }, { passive: false });

            // Teclado no DOCUMENTO do host, não no window global, e guardado
            // para poder ser removido: numa apresentação existem várias
            // figuras, e cada uma levar o Z e o Espaço de todas seria um bug.
            const onKeyDown = (e) => {
                // Nunca roubar uma tecla de um controle em que se está digitando
                if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
                if (!this.host.isConnected) return;
                if (e.key === 'z' || e.key === 'Z') this.undoSolution();
                if (e.code === 'Space') {
                    e.preventDefault();
                    this.setPaused(!this.isPaused);
                }
            };
            this.doc.addEventListener('keydown', onKeyDown);

            this.teardownInteraction = () => {
                this.doc.removeEventListener('keydown', onKeyDown);
            };
        }

        /**
         * Avança exatamente um quadro, com a animação pausada.
         *
         * Só faz sentido pausado: correndo, o próprio laço já avança. Na vista
         * lado a lado os dois painéis andam juntos, senão eles sairiam de
         * sincronia a cada clique.
         */
        stepFrame() {
            if (!this.isPaused) return;
            const dt = 1 / 60;
            if (this.showsTime) this.updateTimeFlow(dt);
            if (this.showsPhase) this.updateParticles(0.016);
            this.advanceSolutionPens(dt);
        }

        /** Pausa/retoma, avisando quem desenha o botão. */
        setPaused(paused) {
            this.isPaused = !!paused;
            this.onPausedChange(this.isPaused);
        }

        // ------------------------------------------------------------------
        // Particle Engine Initialization & Updates
        // ------------------------------------------------------------------
        initParticles() {
            if (!this.particleEngine) {
                this.particleEngine = new ParticleEngine(this.particleCount, [this.xmin, this.xmax, this.ymin, this.ymax]);
            } else {
                this.particleEngine.setBounds([this.xmin, this.xmax, this.ymin, this.ymax]);
                this.particleEngine.setCount(this.particleCount);
            }
        }

        resetParticles() {
            this.ctxParticles.clearRect(0, 0, this.width, this.height);
            this.initParticles();
        }

        // ------------------------------------------------------------------
        // Evenly-Spaced Streamlines (Jobard & Lefer 1997) — alternative to the
        // animated particle sprinkler. The lines are static, so they are
        // rasterised once into an offscreen canvas and merely blitted each
        // frame; recomputing only happens when the picture would actually
        // change (pane size, domain, or the vector field itself).
        // ------------------------------------------------------------------
        streamlineCacheKey() {
            const p = this.phasePane();
            const params = JSON.stringify(this.currentParams);
            return [
                Math.round(p.w), Math.round(p.h),
                this.xmin.toFixed(4), this.xmax.toFixed(4),
                this.ymin.toFixed(4), this.ymax.toFixed(4),
                this.odeSystem ? this.odeSystem.fStr : '',
                this.odeSystem ? this.odeSystem.gStr : '',
                params,
                this.canvasTheme.flowRgb
            ].join('|');
        }

        rebuildStreamlinesIfNeeded() {
            if (!this.odeSystem || typeof computeEvenlySpacedStreamlines !== 'function') return;

            const key = this.streamlineCacheKey();
            if (key === this._streamlineKey && this._streamlineCanvas) return;

            const pane = this.phasePane();
            const w = Math.max(1, Math.round(pane.w));
            const h = Math.max(1, Math.round(pane.h));

            // World -> screen scale factors differ per axis whenever the pane
            // is not square in domain units, so the field has to be converted
            // component-wise; feeding raw (u, v) would shear every streamline.
            const sx = w / (this.xmax - this.xmin);
            const sy = h / (this.ymax - this.ymin);

            const fieldAt = (px, py) => {
                const wx = this.xmin + (px / w) * (this.xmax - this.xmin);
                const wy = this.ymax - (py / h) * (this.ymax - this.ymin);
                const [u, v] = this.odeSystem.evalVector(wx, wy);
                if (!isFinite(u) || !isFinite(v)) return null;
                return [u * sx, -v * sy]; // canvas y grows downward
            };

            const dSep = 14;
            const lines = computeEvenlySpacedStreamlines({
                width: w, height: h,
                dSep,
                dTestRatio: 0.5,
                stepSize: dSep * 0.25,
                fieldAt,
                maxLines: 2000
            });

            const cv = this._streamlineCanvas || (this._streamlineCanvas = this.doc.createElement('canvas'));
            if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
            const c = cv.getContext('2d');
            c.clearRect(0, 0, w, h);
            c.lineCap = 'round';
            c.lineJoin = 'round';

            // Speed still reads: the line is tinted by |v| at its midpoint,
            // so fast and slow regions stay distinguishable without the
            // motion cue the animated particles provided.
            const rgb = this.canvasTheme.flowRgb || '255, 255, 255';
            lines.forEach(pts => {
                const mid = Math.floor(pts.length / 4) * 2;
                const wx = this.xmin + (pts[mid] / w) * (this.xmax - this.xmin);
                const wy = this.ymax - (pts[mid + 1] / h) * (this.ymax - this.ymin);
                const [u, v] = this.odeSystem.evalVector(wx, wy);
                const norm = Math.min(1, Math.atan(Math.hypot(u, v) / 1.6) / (Math.PI * 0.45));

                c.beginPath();
                c.moveTo(pts[0], pts[1]);
                for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);

                if (this.canvasTheme.flowShadow && this.canvasTheme.flowShadow !== 'rgba(0, 0, 0, 0)') {
                    c.strokeStyle = this.canvasTheme.flowShadow;
                    c.lineWidth = 2.4;
                    c.stroke();
                }
                c.strokeStyle = `rgba(${rgb}, ${(0.35 + norm * 0.5).toFixed(2)})`;
                c.lineWidth = 1.3;
                c.stroke();
            });

            this._streamlineKey = key;
            this._streamlineCount = lines.length;
        }

        renderStreamlines() {
            this.rebuildStreamlinesIfNeeded();
            if (!this._streamlineCanvas) return;
            const pane = this.phasePane();
            const ctx = this.ctxParticles;
            ctx.clearRect(0, 0, this.width, this.height);
            ctx.drawImage(this._streamlineCanvas, pane.x, pane.y);
        }

        updateParticles(dt) {
            if (!this.particleEngine || !this.odeSystem) return;
            this.particleEngine.setSpeedMultiplier(this.particleSpeed);
            this.particleEngine.setBounds([this.xmin, this.xmax, this.ymin, this.ymax]);
            this.particleEngine.update(
                dt,
                (x, y, effDt) => this.odeSystem.rk4Step(x, y, effDt),
                (x, y) => this.odeSystem.evalVector(x, y)
            );
        }

        renderParticles() {
            const ctx = this.ctxParticles;
            const pane = this.phasePane();

            // Fading trail effect using destination-out (fades particle trails to transparent without obscuring heatmap)
            ctx.save();
            ctx.globalCompositeOperation = 'destination-out';
            ctx.fillStyle = `rgba(0, 0, 0, ${Math.max(0.05, 1 - this.trailLength)})`;
            ctx.fillRect(0, 0, this.width, this.height);
            ctx.restore();

            // Streamlines are clipped to the phase pane: particles live in
            // world coordinates and would otherwise trail across the divider
            // into the time plot's half.
            ctx.save();
            ctx.beginPath();
            ctx.rect(pane.x, pane.y, pane.w, pane.h);
            ctx.clip();

            const bucketCount = 10;
            const buckets = Array.from({ length: bucketCount }, () => []);
            const particlesList = this.particleEngine ? this.particleEngine.particles : [];

            // Group particle line segments into 10 color buckets to reduce stroke calls from 3000 to 10!
            particlesList.forEach(p => {
                if (p.prevX === undefined) return;

                const sx1 = this.toScreenX(p.prevX);
                const sy1 = this.toScreenY(p.prevY);
                const sx2 = this.toScreenX(p.x);
                const sy2 = this.toScreenY(p.y);

                const normSpeed = Math.min(1.0, (p.speed || 0) / 4.0);
                const bIdx = Math.min(bucketCount - 1, Math.floor(normSpeed * bucketCount));

                buckets[bIdx].push(sx1, sy1, sx2, sy2);
            });

            // Parse the shadow token into rgb + a max alpha so the halo can be
            // scaled PER BUCKET below (fixed-alpha halo would out-weigh the
            // faint low-speed buckets — alpha as low as ~0.28 — and the dark
            // rim reads as "gray" instead of the chosen flow color showing
            // through, which is exactly the bug reported against 'white').
            const shadowMatch = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)/.exec(this.canvasTheme.flowShadow || '');
            const shadowMaxAlpha = shadowMatch ? parseFloat(shadowMatch[4] ?? '1') : 0;
            const hasShadow = shadowMaxAlpha > 0;
            const shadowRgb = hasShadow ? `${shadowMatch[1]}, ${shadowMatch[2]}, ${shadowMatch[3]}` : null;

            // Pass 1: Halo stroke outline, capped below the line's own alpha
            // per bucket so it can never look darker/more prominent than the
            // flow color itself (Fast 2D stroke without expensive GPU shadowBlur)
            if (hasShadow) {
                ctx.lineWidth = 2;
                for (let b = 0; b < bucketCount; b++) {
                    const coords = buckets[b];
                    if (coords.length === 0) continue;

                    const normVal = (b + 0.5) / bucketCount;
                    const lineAlpha = 0.25 + normVal * 0.6;
                    const haloAlpha = Math.min(shadowMaxAlpha, lineAlpha * 0.6);

                    ctx.strokeStyle = `rgba(${shadowRgb}, ${haloAlpha.toFixed(2)})`;
                    ctx.beginPath();
                    for (let i = 0; i < coords.length; i += 4) {
                        ctx.moveTo(coords[i], coords[i + 1]);
                        ctx.lineTo(coords[i + 2], coords[i + 3]);
                    }
                    ctx.stroke();
                }
            }

            // Pass 2: Main white flow lines (Native Canvas 2D speed, 60 FPS solid across all palettes)
            ctx.lineWidth = 1.3;
            for (let b = 0; b < bucketCount; b++) {
                const coords = buckets[b];
                if (coords.length === 0) continue;

                const normVal = (b + 0.5) / bucketCount;
                const alpha = 0.25 + normVal * 0.6;

                ctx.strokeStyle = `rgba(${this.canvasTheme.flowRgb}, ${alpha.toFixed(2)})`;
                ctx.beginPath();

                for (let i = 0; i < coords.length; i += 4) {
                    ctx.moveTo(coords[i], coords[i + 1]);
                    ctx.lineTo(coords[i + 2], coords[i + 3]);
                }
                ctx.stroke();
            }

            ctx.restore(); // end phase-pane clip
        }

        // ------------------------------------------------------------------
        // Heatmap Background Engine (Optimized Grid)
        // ------------------------------------------------------------------
        renderHeatmap() {
            if (!this.heatmapNeedsUpdate) return;
            this.heatmapNeedsUpdate = false;

            // Sampled at the phase pane's aspect ratio, then stretched over
            // exactly that pane — in the split view it must not spill into the
            // time plot's half.
            const pane = this.phasePane();
            const gridW = 100; // Smooth grid size for texture generation
            const gridH = Math.max(1, Math.round(gridW * (pane.h / pane.w)));

            if (this.offscreenHeatmap.width !== gridW || this.offscreenHeatmap.height !== gridH) {
                this.offscreenHeatmap.width = gridW;
                this.offscreenHeatmap.height = gridH;
            }

            const ctx = this.offscreenHeatmapCtx;
            const imgData = ctx.createImageData(gridW, gridH);
            const data = imgData.data;

            let idx = 0;
            for (let gy = 0; gy < gridH; gy++) {
                const wy = this.ymin + (1 - gy / gridH) * (this.ymax - this.ymin);
                for (let gx = 0; gx < gridW; gx++) {
                    const wx = this.xmin + (gx / gridW) * (this.xmax - this.xmin);
                    const [u, v] = this.evalVector(wx, wy);
                    const speed = Math.sqrt(u*u + v*v);
                    const normSpeed = Math.min(1.0, Math.atan(speed / 1.6) / (Math.PI * 0.45));

                    const [r, g, b] = getPaletteColor(this.heatmapPalette, normSpeed);
                    data[idx]     = r;
                    data[idx + 1] = g;
                    data[idx + 2] = b;
                    data[idx + 3] = Math.round(this.heatmapOpacity * 255);
                    idx += 4;
                }
            }

            ctx.putImageData(imgData, 0, 0);

            // Draw to main heatmap canvas with smooth scaling
            this.ctxHeatmap.clearRect(0, 0, this.width, this.height);
            this.ctxHeatmap.imageSmoothingEnabled = true;
            this.ctxHeatmap.imageSmoothingQuality = 'high';
            this.ctxHeatmap.drawImage(this.offscreenHeatmap, pane.x, pane.y, pane.w, pane.h);
        }

        // ------------------------------------------------------------------
        // Picked Solutions — shared by both view modes
        // ------------------------------------------------------------------

        // ==================================================================
        // The solution cache
        //
        // A picked solution is stored as a list of Tsit5 STEPS, not as sampled
        // points. Each step keeps its stage vector, which is all the dense
        // output needs to reconstruct any instant inside that step — so the
        // curve is integrated once, adaptively and coarsely, and then drawn at
        // whatever resolution the current zoom asks for, without ever calling
        // f again.
        //
        // Three things fall out of that, and each was a problem before:
        //   · zooming in no longer shows the corners of a polyline, because
        //     the samples are generated where the pixels are;
        //   · panning integrates only the stretch that is genuinely new,
        //     resuming from the state at the end rather than from the anchor;
        //   · the step size is chosen by the embedded error estimate rather
        //     than fixed, so a stiff stretch gets small steps and a placid one
        //     gets large ones — measured at ~5x fewer evaluations than the
        //     fixed-step RK4 this replaces, at better accuracy.
        //
        // A step covers [ta, tb] and carries (t0, h, x, y, k): the state (x, y)
        // holds at t0, h is SIGNED, and the interpolant runs over θ = (t−t0)/h
        // in [0, 1]. Backward steps are stored with h < 0 and t0 = tb, which is
        // what lets extension run in both directions without re-integrating a
        // step just to flip its parameterisation.
        // ==================================================================

        // Computes BOTH projections of the single solution passing through the
        // state (x0, y0) at instant t0. They come from the same integration
        // problem, so the orbit drawn in the phase portrait and the x(t)/y(t)
        // curve drawn in the time response are guaranteed to describe the very
        // same solution — that is the correspondence between the two modes.
        computeSolution(x0, y0, t0) {
            const sol = {
                x0, y0, t0,
                steps: [],
                // Last accepted step size in each direction, so resuming an
                // extension continues at the size the controller had settled
                // on instead of probing from scratch.
                hFwd: TS_H_START,
                hBwd: TS_H_START,
                // Set once an end has run off to infinity, so a diverged
                // solution is not re-attempted on every frame.
                deadFwd: false,
                deadBwd: false,
                // Pen progress in each direction, 0..1 — a fraction of that
                // side of the VISIBLE window, not of what is cached. See
                // penSpan(): the cache outgrows the window, the pen must not.
                penFwd: 0,
                penBwd: 0,
                penDone: false
            };

            const view = this.ensureTimeSeriesView();
            this.ensureSolutionCovers(sol, view.tMin, view.tMax);
            return sol;
        }

        // Earliest and latest instant a solution can currently answer for.
        solutionTLo(sol) { return sol.steps.length ? sol.steps[0].ta : sol.t0; }
        solutionTHi(sol) { return sol.steps.length ? sol.steps[sol.steps.length - 1].tb : sol.t0; }

        // State at instant t, from the step containing it. `hint` is the index
        // to start looking from — walking a curve in order makes every lookup
        // after the first a step or two away, so the search is skipped.
        // Returns the index used, for the caller to feed back in.
        stateAt(sol, t, out, hint) {
            const steps = sol.steps;
            if (!steps.length) { out[0] = sol.x0; out[1] = sol.y0; return 0; }

            let i = hint || 0;
            if (i >= steps.length) i = steps.length - 1;
            if (t < steps[i].ta || t > steps[i].tb) {
                if (i + 1 < steps.length && t >= steps[i + 1].ta && t <= steps[i + 1].tb) {
                    i = i + 1;
                } else {
                    // Binary search on ta, which is sorted by construction.
                    let lo = 0, hi = steps.length - 1;
                    while (lo < hi) {
                        const mid = (lo + hi + 1) >> 1;
                        if (steps[mid].ta <= t) lo = mid; else hi = mid - 1;
                    }
                    i = lo;
                }
            }

            const st = steps[i];
            let theta = (t - st.t0) / st.h;
            if (theta < 0) theta = 0; else if (theta > 1) theta = 1;
            tsit5Interpolate(st.x, st.y, st.h, st.k, theta, out);
            return i;
        }

        // Walks [lo, hi] at `n` evenly spaced instants, calling
        // visit(t, x, y, i). Every point is produced by the interpolant, so
        // this costs no evaluation of f at any zoom level — which is the whole
        // reason the steps are cached instead of the samples.
        walkSolution(sol, lo, hi, n, visit) {
            const out = this._walkOut || (this._walkOut = [0, 0]);
            const span = hi - lo;
            let hint = 0;
            for (let i = 0; i < n; i++) {
                const t = n === 1 ? lo : lo + (span * i) / (n - 1);
                hint = this.stateAt(sol, t, out, hint);
                visit(t, out[0], out[1], i);
            }
        }

        // How many samples to draw a stretch with. One per pixel is the honest
        // answer — fewer shows corners, more is invisible work — bounded so a
        // very wide pane cannot make a frame expensive.
        drawSamples(pixelWidth) {
            return Math.max(2, Math.min(MAX_DRAW_POINTS, Math.ceil(pixelWidth)));
        }

        // Grows a solution to cover [tMin, tMax], integrating ONLY what is
        // missing and resuming from the state at the end that needs extending.
        // Panning or zooming therefore costs nothing over the stretch already
        // computed, and nothing is discarded: what scrolls out of view stays
        // cached, so coming back finds it still there.
        ensureSolutionCovers(sol, tMin, tMax) {
            if (!this.odeSystem) return;

            if (!sol.steps.length) {
                this.extendSteps(sol, +1, Math.max(tMax, sol.t0));
                this.extendSteps(sol, -1, Math.min(tMin, sol.t0));
                return;
            }

            // After a long pan, or "Resetar Zoom" from far away, the stretch
            // between what is cached and what is now visible can be longer than
            // the cache can hold. Extending would then run out of room and
            // leave the curve stopping in mid air, so the honest move is to
            // re-anchor: drop the cache and re-integrate the window starting
            // from the clicked state, the one thing always known exactly. It is
            // reached only when the view has jumped clean off the curve.
            const gap = Math.max(0, this.solutionTLo(sol) - tMin) +
                        Math.max(0, tMax - this.solutionTHi(sol));
            if (gap > MAX_CACHED_SPAN) {
                this.rebuildSolutionAround(sol, tMin, tMax);
                return;
            }

            this.extendSteps(sol, -1, tMin);
            this.extendSteps(sol, +1, tMax);
        }

        // Marches the solution from (t, x, y) toward targetT with the step size
        // chosen by Tsit5's embedded error estimate, calling emit(step) for
        // each accepted step — or nothing, when a stretch is only being
        // CROSSED rather than kept. That distinction is why this is one
        // function: re-anchoring has to cross a possibly enormous gap to reach
        // the window, and storing that gap is exactly what must not happen.
        //
        // The controller is the standard PI one: a step is accepted when the
        // estimate is within tolerance, and the next size is scaled by that
        // estimate — with the PREVIOUS estimate damping the change, which is
        // what stops the size from oscillating around a rough patch.
        //
        // Returns { t, x, y, h, diverged } — the state reached, the step size
        // to resume at, and whether it ran off to infinity on the way.
        marchSteps(t, x, y, dir, targetT, hStart, maxSteps, emit) {
            const sys = this.odeSystem;
            const bound = this.divergenceBound();
            let h = Math.abs(hStart || TS_H_START) * dir;
            let prevErr = 1, taken = 0, guard = 0;
            const k = new Float64Array(14);
            let k1x, k1y;
            [k1x, k1y] = sys.evalVector(x, y);

            while ((dir > 0 ? t < targetT : t > targetT) &&
                   taken < maxSteps && guard++ < maxSteps * 4) {

                // Never overshoot the target: the extra would be integrated and
                // then either thrown away or left dangling past the window.
                const remaining = targetT - t;
                if (Math.abs(h) > Math.abs(remaining)) h = remaining;

                // A fresh stage vector per KEPT step — it is the step's dense
                // output and belongs to it. While only crossing, one buffer is
                // reused, since nothing is being kept.
                const stepK = emit ? new Float64Array(14) : k;
                stepK[0] = k1x; stepK[1] = k1y;
                const [nx, ny, ex, ey] = sys.tsit5Step(x, y, h, stepK);

                if (!isFinite(nx) || !isFinite(ny) ||
                    Math.abs(nx) > bound || Math.abs(ny) > bound) {
                    return { t, x, y, h: Math.abs(h), diverged: true };
                }

                // Error relative to the size of the state itself, so a curve
                // running out to large values is not held to an absolute
                // tolerance it could never meet.
                const sx = TS_TOL + TS_TOL * Math.max(Math.abs(x), Math.abs(nx));
                const sy = TS_TOL + TS_TOL * Math.max(Math.abs(y), Math.abs(ny));
                const err = Math.sqrt((((ex / sx) ** 2) + ((ey / sy) ** 2)) / 2);

                if (err <= 1 || Math.abs(h) <= TS_H_MIN) {
                    if (emit) {
                        // (x, y) is the state at t, and h is signed — together
                        // with stepK that is everything the interpolant needs.
                        // Nothing in stepK may be touched after this point: k1
                        // is what b1(θ) multiplies, and overwriting it with the
                        // FSAL stage would silently bend the whole curve.
                        emit({
                            ta: h > 0 ? t : t + h,
                            tb: h > 0 ? t + h : t,
                            t0: t, h, x, y, k: stepK
                        });
                    }
                    t += h;
                    x = nx; y = ny;
                    k1x = stepK[12]; k1y = stepK[13];   // FSAL, into the NEXT step
                    taken++;

                    const fac = TS_SAFETY * Math.pow(Math.max(err, 1e-10), -0.7 / 5) *
                                Math.pow(prevErr, 0.4 / 5);
                    h *= Math.min(TS_MAX_GROW, Math.max(TS_MAX_SHRINK, fac));
                    prevErr = Math.max(err, 1e-4);
                } else {
                    h *= Math.min(1, Math.max(TS_MAX_SHRINK,
                        TS_SAFETY * Math.pow(err, -1 / 5)));
                }

                if (Math.abs(h) < TS_H_MIN) h = TS_H_MIN * dir;
                if (Math.abs(h) > TS_H_MAX) h = TS_H_MAX * dir;
            }

            return { t, x, y, h: Math.abs(h) || TS_H_START, diverged: false };
        }

        // How far outside every window on screen a state has to get before the
        // curve is called gone. Chasing a blow-up all the way to numerical
        // infinity means letting the step controller resolve a singularity that
        // is already hundreds of screens off — pure work for an invisible
        // result, and on a stiff reversal (Van der Pol backwards) it is most of
        // the cost of the whole curve.
        divergenceBound() {
            const v = this.ensureTimeSeriesView();
            const reach = Math.max(
                Math.abs(this.xmin), Math.abs(this.xmax),
                Math.abs(this.ymin), Math.abs(this.ymax),
                Math.abs(v.vMin), Math.abs(v.vMax));
            return 20 * Math.max(1, reach);
        }

        // Grows one end of a cached solution until it covers targetT.
        extendSteps(sol, dir, targetT) {
            const deadKey = dir > 0 ? 'deadFwd' : 'deadBwd';
            if (sol[deadKey] || !this.odeSystem) return;

            const steps = sol.steps;
            let t, x, y;
            if (!steps.length) {
                t = sol.t0; x = sol.x0; y = sol.y0;
            } else if (dir > 0) {
                const last = steps[steps.length - 1];
                t = last.tb;
                ({ x, y } = this.endState(last));
            } else {
                const first = steps[0];
                t = first.ta;
                ({ x, y } = this.startState(first));
            }

            if (dir > 0 ? targetT <= t : targetT >= t) return;
            const room = MAX_STEPS - steps.length;
            if (room <= 0) return;

            const hKey = dir > 0 ? 'hFwd' : 'hBwd';
            const grown = [];
            const res = this.marchSteps(t, x, y, dir, targetT, sol[hKey], room,
                (st) => grown.push(st));

            if (res.diverged) sol[deadKey] = true;
            if (!grown.length) return;
            sol[hKey] = res.h;

            if (dir > 0) {
                for (const st of grown) steps.push(st);
            } else {
                grown.reverse();
                sol.steps = grown.concat(steps);
            }
            this.trimSteps(sol);
        }

        // The state at a step's far / near end. Recovered from the interpolant
        // at θ = 1 / θ = 0, which is exact by construction rather than an
        // approximation — the dense-output polynomials are built to land on
        // both ends of the step.
        endState(step) {
            const out = this._endOut || (this._endOut = [0, 0]);
            tsit5Interpolate(step.x, step.y, step.h, step.k, step.h > 0 ? 1 : 0, out);
            return { x: out[0], y: out[1] };
        }
        startState(step) {
            const out = this._startOut || (this._startOut = [0, 0]);
            tsit5Interpolate(step.x, step.y, step.h, step.k, step.h > 0 ? 0 : 1, out);
            return { x: out[0], y: out[1] };
        }

        // Drops steps furthest from the visible window when the cache runs
        // long. It is a convenience, not a record: the far end is precisely
        // what the user has been panning away from.
        trimSteps(sol) {
            const steps = sol.steps;
            if (steps.length <= MAX_STEPS) return;
            const v = this.ensureTimeSeriesView();
            while (steps.length > MAX_STEPS) {
                const headDist = v.tMin - steps[0].tb;
                const tailDist = steps[steps.length - 1].ta - v.tMax;
                if (headDist >= tailDist) steps.shift(); else steps.pop();
            }
        }

        // Re-integrates [tMin, tMax] starting from the anchor state. The
        // transit from the anchor to the window is integrated but not stored —
        // only what the window can show is kept.
        rebuildSolutionAround(sol, tMin, tMax) {
            if (sol.deadFwd && sol.deadBwd || !this.odeSystem) return;

            // Cross the gap between the anchor and the window keeping NOTHING.
            // This is the one place that has to run far — possibly hundreds of
            // windows' worth of steps — so it gets its own budget, and emits no
            // steps, instead of being squeezed into the cache's step cap.
            let { t, x, y } = { t: sol.t0, x: sol.x0, y: sol.y0 };
            const target = tMin > sol.t0 ? tMin : (tMax < sol.t0 ? tMax : sol.t0);

            if (target !== t) {
                const res = this.marchSteps(t, x, y, target > t ? 1 : -1, target,
                    TS_H_START, MAX_TRANSIT_STEPS, null);
                // Never arrived — either it diverged on the way or the window
                // is further off than is worth stalling a frame for. Keeping
                // the old cache beats replacing it with nothing.
                if (res.diverged || Math.abs(res.t - target) > 1e-6) return;
                t = res.t; x = res.x; y = res.y;
            }

            // Re-anchor the cache on the state we arrived at. t0/x0/y0 are NOT
            // touched: they are the user's pick, and the seed marker and the
            // pen's origin are still measured from them.
            sol.steps = [];
            sol.hFwd = sol.hBwd = TS_H_START;
            sol.deadFwd = sol.deadBwd = false;

            const fwd = [];
            const rf = this.marchSteps(t, x, y, +1, tMax, TS_H_START, MAX_STEPS,
                (st) => fwd.push(st));
            if (rf.diverged) sol.deadFwd = true;
            sol.hFwd = rf.h;
            sol.steps = fwd;

            const bwd = [];
            const rb = this.marchSteps(t, x, y, -1, tMin, TS_H_START,
                MAX_STEPS - fwd.length, (st) => bwd.push(st));
            if (rb.diverged) sol.deadBwd = true;
            sol.hBwd = rb.h;
            bwd.reverse();
            sol.steps = bwd.concat(fwd);
        }

        // Brings every picked solution up to the visible time window. Called
        // once per frame: it is a no-op whenever the window has not moved past
        // what is already cached, which is the common case.
        coverSolutions() {
            if (!this.odeSystem) return;
            const v = this.ensureTimeSeriesView();
            for (const sol of this.solutions) {
                this.ensureSolutionCovers(sol, v.tMin, v.tMax);
            }
        }

        // The stretch of TIME the pen has reached, clipped to the visible
        // window. Both panes ask this same question, so the pen means the same
        // thing in each.
        //
        // Each side fills in the same wall-clock time, so a side's reach is a
        // fraction of THAT SIDE OF THE WINDOW — measuring it against what is
        // cached instead would make the animation slow down every time panning
        // made the cache longer.
        penSpan(sol, tMin, tMax) {
            const fwd = sol.penFwd != null ? sol.penFwd : 1;
            const bwd = sol.penBwd != null ? sol.penBwd : 1;
            const reachF = sol.t0 + fwd * Math.max(0, tMax - sol.t0);
            const reachB = sol.t0 - bwd * Math.max(0, sol.t0 - tMin);

            // Clipping to the window also covers the case of an anchor panned
            // off screen, where one side alone accounts for everything visible.
            // Clipping to what is CACHED covers a curve that died before
            // reaching the edge.
            const lo = Math.max(tMin, reachB, this.solutionTLo(sol));
            const hi = Math.min(tMax, reachF, this.solutionTHi(sol));
            // Equal is kept, not rejected: on the frame a curve is picked the
            // pen has zero length, and that is when its tip should already be
            // visible at the point just clicked.
            if (!(hi >= lo)) return null;

            return {
                lo, hi,
                // A tip is only drawn where the pen is still advancing INTO the
                // window; where it has already run past the edge there is no
                // moving front to mark.
                tipF: fwd < 1 && reachF < tMax,
                tipB: bwd < 1 && reachB > tMin
            };
        }

        // Advances the pen on every picked solution — in BOTH panes, since the
        // orbit and the time curve of a pick are drawn by the same pen. Both
        // directions grow at the same rate from the anchor, so the stroke
        // opens symmetrically around the point that was clicked.
        advanceSolutionPens(dt) {
            const rate = PEN_RATE * (this.particleSpeed || 1.0);
            for (const s of this.solutions) {
                if (s.penDone) continue;
                s.penFwd = Math.min(1, (s.penFwd || 0) + dt * rate);
                s.penBwd = Math.min(1, (s.penBwd || 0) + dt * rate);
                if (s.penFwd >= 1 && s.penBwd >= 1) {
                    if (this.loopPens) { s.penFwd = 0; s.penBwd = 0; }
                    else s.penDone = true;
                }
            }
        }

        // Registers a solution picked in either pane. t0 is the instant the
        // given state occurs at — the middle of the time window for a
        // phase-space pick (an orbit has no preferred origin of time), or the
        // clicked time for a time-view pick.
        addSolution(x0, y0, t0 = 0) {
            if (!this.odeSystem) return;
            const sol = this.computeSolution(x0, y0, t0);
            sol.color = CURVE_COLORS[this.colorSeq++ % CURVE_COLORS.length];
            this.solutions.push(sol);

            if (this.solutions.length > MAX_SOLUTIONS) {
                this.solutions.splice(0, this.solutions.length - MAX_SOLUTIONS);
            }
        }

        // Restarts the pen on one curve. Clicking a curve that is already on
        // screen redraws it rather than stacking a near-duplicate on top.
        replaySolution(sol) {
            sol.penFwd = 0;
            sol.penBwd = 0;
            sol.penDone = false;
        }

        replayAllSolutions() {
            for (const s of this.solutions) this.replaySolution(s);
        }

        undoSolution() {
            this.solutions.pop();
            // Back to an empty figure, so the next pick starts the color cycle
            // over instead of continuing from wherever it left off.
            if (!this.solutions.length) this.colorSeq = 0;
        }

        clearSolutions() {
            this.solutions = [];
            this.colorSeq = 0;
        }

        // The picked states stay valid when the vector field changes (new
        // preset or parameter), but their curves no longer do — re-integrate.
        // The color rides along: it identifies the PICK, not the curve.
        recomputeSolutions() {
            if (!this.odeSystem) return;
            this.solutions = this.solutions.map(s =>
                Object.assign(this.computeSolution(s.x0, s.y0, s.t0), { color: s.color }));
        }

        // ------------------------------------------------------------------
        // Time plot: comets + probe + pen
        //
        // The phase-space streamlines work because the vector field foliates
        // the (x, y) plane. The (t, value) plane is foliated too — through
        // every point passes exactly one solution — so an ensemble of
        // solutions drifting left-to-right is the honest analogue: each comet
        // IS a solution of the system, not decoration.
        //
        // The projection caveat drives the whole design here. For a genuinely
        // 1-D system (g = 0) the slope at (t, x) is dx/dt = f(x), a single
        // number, so a direction field and a hover preview are exact. For a
        // 2-D system the on-screen slope also depends on the OFF-SCREEN y, so
        // no honest arrow can be drawn at an arbitrary (t, x): there the grid
        // is suppressed and the probe borrows y from the current pick — the
        // same companion rule the time pane's seed() adapter uses, so what is
        // previewed and what is committed agree.
        // ------------------------------------------------------------------

        // True when the on-screen slope is determined by the plotted value
        // alone — the condition for the direction field to be meaningful.
        timeFieldIsWellDefined() {
            return this.systemKind() === '1d';
        }

        // For a 2-D system the on-screen slope also depends on the off-screen
        // y, so the grid is a SLICE of the field at one fixed y (the companion
        // of the current pick) rather than the whole story. Still exact — every
        // arrow really is dx/dt at that (x, y) — but it shifts when the pick
        // changes, so it gets a caption saying which slice is on display.
        timeFieldSliceLabel() {
            if (this.timeFieldIsWellDefined()) return null;
            const ref = this.solutions[this.solutions.length - 1];
            if (ref && ref.steps.length) return 'campo ao longo da solução escolhida';
            return `campo em y = ${this.timeCompanionY().toFixed(2)}`;
        }

        // True when every arrow in the grid would come out with the same
        // slope. Second-order presets are exactly this case before anything
        // is picked: dx/dt = y, and with y frozen the field is constant.
        timeFieldSliceIsDegenerate(scale) {
            if (this.timeFieldIsWellDefined()) return false;
            const ref = this.solutions[this.solutions.length - 1];
            if (ref && ref.steps.length) return false; // y varies with t

            // Sample the plotted axis: if dx/dt does not move, the grid is flat.
            const t = scale.tMin + scale.tSpan * 0.5;
            const y = this.timeCompanionY();
            let lo = Infinity, hi = -Infinity;
            for (let i = 0; i < 6; i++) {
                const v = scale.vMin + (i / 5) * scale.vSpan;
                const [u] = this.evalVector(v, y);
                if (!isFinite(u)) continue;
                lo = Math.min(lo, u); hi = Math.max(hi, u);
            }
            return !(hi - lo > 1e-9);
        }

        // The companion coordinate for a state shown at value `v`. For 1-D
        // systems y is inert; otherwise it comes from the most recent pick so
        // that what the time view previews matches the orbit the phase view
        // would draw.
        timeCompanionY() {
            if (this.timeFieldIsWellDefined()) return 0;
            const last = this.solutions[this.solutions.length - 1];
            return last ? last.y0 : (this.ymin + (this.ymax - this.ymin) * 0.3);
        }

        // Companion y to use AT INSTANT t. For a second-order system the
        // plotted x and its companion are the same solution's position and
        // velocity, so freezing y at one number makes dx/dt = y constant and
        // the whole grid collapses into parallel arrows. Following the
        // reference solution's y(t) instead keeps the slice informative: each
        // column shows the slope the system really has at that instant.
        timeCompanionYAt(t) {
            if (this.timeFieldIsWellDefined()) return 0;

            const ref = this.solutions[this.solutions.length - 1];
            if (!ref || !ref.steps.length) return this.timeCompanionY();
            // The dense output answers for the exact instant, not the nearest
            // stored sample — the reference solution is no longer on a grid.
            if (t < this.solutionTLo(ref) || t > this.solutionTHi(ref)) {
                return this.timeCompanionY();
            }
            const out = this._companionOut || (this._companionOut = [0, 0]);
            this.stateAt(ref, t, out, this._companionHint || 0);
            return out[1];
        }

        // Unit direction IN PIXELS of the solution through (t, value). The
        // slope dx/dt is a ratio of world units, so it must be converted to
        // pixels BEFORE normalising or the arrow points wrong whenever the
        // two axes have different scales (which is always, here).
        timeDirAt(t, value, scale) {
            const [u] = this.evalVector(value, this.timeCompanionYAt(t));
            const sx = scale.pw / scale.tSpan;
            const sy = scale.ph / scale.vSpan;
            const dx = sx, dy = -u * sy;
            const m = Math.hypot(dx, dy) || 1;
            return [dx / m, dy / m];
        }

        // One RK4 step of the plotted coordinate, carrying its companion along
        // so 2-D systems advance as the real system rather than a fiction.
        timeStep(t, value, y, dt) {
            const [nx, ny] = this.rk4Step(value, y, dt);
            return [nx, ny];
        }

        // --- comets -------------------------------------------------------

        // Distance normalised by the visible window: t and value live on
        // different scales, so raw distance would let the wider axis dominate.
        tsDist2(a, b, view) {
            const dt = (a.t - b.t) / (view.tMax - view.tMin);
            const dv = (a.v - b.v) / (view.vMax - view.vMin);
            return dt * dt + dv * dv;
        }

        tsRandomPos(view) {
            return {
                t: view.tMin + Math.random() * (view.tMax - view.tMin) * 0.96,
                v: view.vMin + Math.random() * (view.vMax - view.vMin)
            };
        }

        // Low-density respawn: try several candidates, keep the one furthest
        // from every existing head AND tail sample. Sampling the tails too
        // matters — without it comets are born on top of live trails.
        tsSparsePosition(view) {
            let best = null, bestScore = -1;
            for (let i = 0; i < COMET_CANDIDATES; i++) {
                const c = this.tsRandomPos(view);
                let score = Infinity;
                for (const p of this.timeFlow) {
                    score = Math.min(score, this.tsDist2(c, { t: p.t, v: p.v }, view));
                    for (let z = 0; z < p.trail.length; z += 4) {
                        score = Math.min(score, this.tsDist2(c, { t: p.trail[z][0], v: p.trail[z][1] }, view));
                    }
                }
                if (score > bestScore) { bestScore = score; best = c; }
            }
            return best || this.tsRandomPos(view);
        }

        spawnComet(p, view, initial) {
            const q = this.tsSparsePosition(view);
            p.t = q.t;
            p.v = q.v;
            p.y = this.timeCompanionY();
            // Staggered births: without this the whole ensemble lights up
            // together and the backdrop pulses in blocks.
            p.age = initial ? Math.random() * 2.7 - 0.35 : -0.40;
            p.life = 2.6 + Math.random() * 2.2;
            p.out = false;
            p.outAge = 0;
            p.trail = [];
            p.r = 1 + Math.random() * 1.2;
            return p;
        }

        seedTimeFlow(view) {
            const pane = this.getPanes().time;
            if (!pane || !this.odeSystem) { this.timeFlow = []; return; }

            this.timeFlow = [];
            for (let i = 0; i < COMET_COUNT; i++) {
                this.timeFlow.push(this.spawnComet({ trail: [] }, view, true));
            }
            this.timeFlowKey = this.timeFlowSignature(view);
        }

        timeFlowSignature(view) {
            return [
                view.tMin.toFixed(4), view.tMax.toFixed(4),
                view.vMin.toFixed(4), view.vMax.toFixed(4),
                this.currentPresetKey
            ].join('|');
        }

        tsCometAlpha(p) {
            const smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
            if (p.out) return 1 - smooth(p.outAge / 0.42);
            return smooth((p.age + 0.4) / 0.52) * smooth((p.life - p.age) / 0.6);
        }

        updateTimeFlow(frameDt) {
            if (!this.showTimeFlow || !this.showsTime || !this.odeSystem) return;

            const view = this.ensureTimeSeriesView();
            if (this.timeFlowKey !== this.timeFlowSignature(view)) this.seedTimeFlow(view);
            if (this.timeFlow.length === 0) return;

            const tSpan = view.tMax - view.tMin;
            const dt = Math.min(0.05, frameDt);

            for (const p of this.timeFlow) {
                p.age += dt;
                if (p.out) {
                    p.outAge += dt;
                    if (p.outAge > 0.43) this.spawnComet(p, view, false);
                    continue;
                }
                if (p.age < 0) continue;

                // Step scaled by the local slope (saturated) so a comet speeds
                // up where the field is strong without blowing up where it
                // diverges.
                const [u] = this.evalVector(p.v, p.y);
                const mag = Math.abs(u) / (1 + Math.abs(u));
                const h = dt * (this.particleSpeed || 1.0) * (0.18 + 1.55 * mag) * tSpan / 4.8;

                const oldT = p.t, oldV = p.v;
                [p.v, p.y] = this.timeStep(p.t, p.v, p.y, h);
                p.t += h;

                if (isFinite(p.v)) p.trail.push([p.t, p.v]);
                if (p.trail.length > COMET_TAIL) p.trail.shift();

                const mt = 0.03 * tSpan;
                const mv = 0.06 * (view.vMax - view.vMin);
                const gone = !isFinite(p.v) || p.t > view.tMax + mt
                    || p.v < view.vMin - mv || p.v > view.vMax + mv
                    || p.age > p.life;
                if (gone) { p.out = true; p.outAge = 0; p.t = oldT; p.v = oldV; }
            }
        }

        // Grey backdrop: fading tail plus a dot marking where the comet is.
        // The direction reads from the tail, which thins out behind it.
        drawTimeFlow(ctx, toPlotX, toPlotY, theme) {
            if (!this.showTimeFlow || this.timeFlow.length === 0) return;

            // The backdrop steps aside once the user has curves of their own.
            const dim = this.solutions.length ? 0.62 : 1;
            const rgb = theme.fieldRgb;

            ctx.lineCap = 'round';
            for (const p of this.timeFlow) {
                const a = this.tsCometAlpha(p) * dim;
                if (a < 0.004 || p.trail.length < 2) continue;

                for (let i = 1; i < p.trail.length; i++) {
                    const k = i / (p.trail.length - 1);
                    const al = a * (0.03 + 0.62 * k * k);
                    if (al < 0.015) continue;
                    ctx.strokeStyle = `rgba(${rgb}, ${al.toFixed(3)})`;
                    ctx.lineWidth = 0.55 + 2 * k;
                    ctx.beginPath();
                    ctx.moveTo(toPlotX(p.trail[i - 1][0]), toPlotY(p.trail[i - 1][1]));
                    ctx.lineTo(toPlotX(p.trail[i][0]), toPlotY(p.trail[i][1]));
                    ctx.stroke();
                }

                const [u] = this.evalVector(p.v, p.y);
                const mag = Math.abs(u) / (1 + Math.abs(u));
                ctx.fillStyle = `rgba(${rgb}, ${(a * (0.45 + 0.5 * mag)).toFixed(3)})`;
                ctx.beginPath();
                ctx.arc(toPlotX(p.t), toPlotY(p.v), 1.5 + p.r * 0.75, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.lineCap = 'butt';
        }

        // --- direction field ----------------------------------------------

        // Grid shape and arrow length of the time-plot direction field, in one
        // place: the static grid draws it and the probe's tangent is sized as a
        // multiple of it, so the two can never drift out of proportion. Same
        // figures as the sonda+caneta demo (density 15, arrow 0.78 of a cell).
        timeFieldGeometry(scale) {
            const n = 15;
            const m = Math.max(4, Math.round(n * scale.ph / scale.pw * 1.35));
            return { n, m, len: Math.min(scale.pw / n, scale.ph / n) * 0.78 };
        }

        // Static grey grid, drawn only where the slope is actually determined
        // by what is on screen (1-D), or the slice at the companion y (2-D).
        drawTimeDirectionField(ctx, scale, theme) {
            if (!this.showTimeField || !this.odeSystem) return;
            // A degenerate slice draws a grid of identical parallel arrows,
            // which carries no information — better to draw nothing until
            // there is a reference solution to slice along.
            if (this.timeFieldSliceIsDegenerate(scale)) return;

            const { n, m, len } = this.timeFieldGeometry(scale);
            // Comets already carry the motion, so the static grid sits well
            // back — two layers of grey arrows at equal weight fight.
            const base = (this.solutions.length ? 0.55 : 1) * (this.showTimeFlow ? 0.52 : 1);
            const color = `rgba(${theme.fieldRgb}, ${(0.62 * base).toFixed(3)})`;

            for (let i = 0; i < n; i++) {
                for (let j = 0; j < m; j++) {
                    const t = scale.tMin + (i + 0.5) / n * scale.tSpan;
                    const v = scale.vMin + (j + 0.5) / m * scale.vSpan;
                    const [ux, uy] = this.timeDirAt(t, v, scale);
                    this.drawFieldArrow(ctx,
                        scale.padL + ((t - scale.tMin) / scale.tSpan) * scale.pw,
                        scale.padT + scale.ph - ((v - scale.vMin) / scale.vSpan) * scale.ph,
                        ux, uy, len, color, 1.5);
                }
            }
        }

        drawFieldArrow(ctx, px, py, ux, uy, len, color, width, headScale = 1) {
            const hx = px + ux * len / 2, hy = py + uy * len / 2;
            const bx = px - ux * len / 2, by = py - uy * len / 2;
            ctx.strokeStyle = color;
            ctx.fillStyle = color;
            ctx.lineWidth = width;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(bx, by);
            ctx.lineTo(hx, hy);
            ctx.stroke();
            const hs = Math.min(len * 0.42, 5.5) * headScale;
            const a = Math.atan2(uy, ux);
            ctx.beginPath();
            ctx.moveTo(hx, hy);
            ctx.lineTo(hx - hs * Math.cos(a - 0.45), hy - hs * Math.sin(a - 0.45));
            ctx.lineTo(hx - hs * Math.cos(a + 0.45), hy - hs * Math.sin(a + 0.45));
            ctx.closePath();
            ctx.fill();
        }

        // --- probe --------------------------------------------------------

        // Hover readout: the solution that WOULD be picked here, as a dashed
        // ghost, plus the local tangent and a numeric label. Uses the same
        // integrator and dense output a real pick does, so what is previewed is
        // exactly what clicking commits.
        drawTimeProbe(ctx, scale, theme) {
            const hov = this.tsHover;
            if (!hov) return;

            const toPlotX = (t) => scale.padL + ((t - scale.tMin) / scale.tSpan) * scale.pw;
            const toPlotY = (v) => scale.padT + scale.ph - ((v - scale.vMin) / scale.vSpan) * scale.ph;

            const y0 = this.timeCompanionY();

            ctx.save();
            ctx.beginPath();
            ctx.rect(scale.padL, scale.padT, scale.pw, scale.ph);
            ctx.clip();

            ctx.strokeStyle = theme.probeGhost;
            ctx.lineWidth = 2;
            ctx.setLineDash([7, 5]);
            ctx.beginPath();
            this.walkPreview(hov.v, y0, hov.t, scale.tMin, scale.tMin + scale.tSpan,
                this.drawSamples(scale.pw), (t, x, y, i) => {
                    const px = toPlotX(t), py = toPlotY(x);
                    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
                });
            ctx.stroke();
            ctx.setLineDash([]);

            // The probe's tangent is the field arrow, stretched — sized off the
            // same geometry so it reads as "this cell, magnified".
            const [ux, uy] = this.timeDirAt(hov.t, hov.v, scale);
            const hx = toPlotX(hov.t), hy = toPlotY(hov.v);
            const len = this.timeFieldGeometry(scale).len * 2.2;
            this.drawFieldArrow(ctx, hx, hy, ux, uy, len, theme.probeInk, 2.4, 1.2);
            ctx.fillStyle = theme.probeInk;
            ctx.beginPath();
            ctx.arc(hx, hy, 3.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            // Numeric label, flipped inward near the right/top edges so it
            // never runs off the plot.
            const [slope] = this.evalVector(hov.v, y0);
            const label = `t=${hov.t.toFixed(2)}  x=${hov.v.toFixed(2)}  dx/dt=${slope.toFixed(2)}`;
            ctx.font = '11px "Fira Code", monospace';
            const wBox = ctx.measureText(label).width + 14;
            let bx = hx + 14, by = hy - 26;
            if (bx + wBox > scale.padL + scale.pw) bx = hx - 14 - wBox;
            if (by < scale.padT) by = hy + 14;

            ctx.fillStyle = theme.labelBg;
            ctx.strokeStyle = theme.probeGhost;
            ctx.lineWidth = 1;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(bx, by, wBox, 21, 5);
            else ctx.rect(bx, by, wBox, 21);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = theme.title;
            ctx.textAlign = 'left';
            ctx.fillText(label, bx + 7, by + 14.5);
            ctx.textAlign = 'left';
        }

        // Walks the solution through (t0, x0, y0) across [tMin, tMax] at `n`
        // evenly spaced instants, calling visit(t, x, y, i).
        //
        // This is the probes' preview: it runs the SAME integrator and the same
        // dense output a real pick does, so what is previewed is exactly what
        // clicking commits. It is deliberately not cached — the hover point
        // moves every frame, so there is nothing to hit — but being adaptive it
        // still costs about a fifth of the fixed-step march it replaces.
        walkPreview(x0, y0, t0, tMin, tMax, n, visit) {
            if (!(tMax > tMin) || !this.odeSystem) return;

            const probe = {
                x0, y0, t0,
                steps: [],
                hFwd: TS_H_START, hBwd: TS_H_START,
                deadFwd: false, deadBwd: false,
                penFwd: 1, penBwd: 1, penDone: true
            };
            this.ensureSolutionCovers(probe, tMin, tMax);
            if (!probe.steps.length) return;

            // A curve that diverged mid-window is previewed only as far as it
            // actually got, rather than being drawn flat to the edge.
            const lo = Math.max(tMin, this.solutionTLo(probe));
            const hi = Math.min(tMax, this.solutionTHi(probe));
            if (!(hi > lo)) return;

            this.walkSolution(probe, lo, hi, n, visit);
        }

        // Independent view window of the time plot, so it can be panned and
        // zoomed like the phase portrait. Seeded from the phase domain the
        // first time it is needed (and by "Resetar Zoom").
        ensureTimeSeriesView(force = false) {
            if (this.tsView && (!force || this.tsViewWindowOverridden)) return this.tsView;

            const showOnlyX = this.showsOnlyX();

            const vLo = showOnlyX ? this.xmin : Math.min(this.xmin, this.ymin);
            const vHi = showOnlyX ? this.xmax : Math.max(this.xmax, this.ymax);
            const margin = Math.max(1e-6, vHi - vLo) * 0.1;

            this.tsView = { tMin: 0, tMax: TS_TMAX, vMin: vLo - margin, vMax: vHi + margin };
            return this.tsView;
        }

        // Pans/zooms the time plot. Nothing is re-integrated here: the picked
        // solutions are cached on a fixed grid of t, so a new window is either
        // already covered (zooming in, panning back over ground already
        // walked) or covered by extending an end — which coverSolutions()
        // does, lazily, on the next frame.
        setTimeSeriesView(next) {
            this.tsView = next;
        }

        /**
         * Applies the overlay's axis window. Blank or missing values restore
         * the same automatic bounds used before the field was edited.
         * `window` frames the panels; it never changes the integrated data.
         *
         * Reaplica **só quando a janela (ou o modo) mudou**: o container chama
         * isto a CADA mudança de configuração, e reaplicar a janela vazia num
         * simples "mostrar grade" devolveria o retrato de fase ao domínio
         * automático — apagando o pan que o professor acabou de fazer.
         */
        setWindowBounds(config) {
            const next = {
                windowXMin: config.windowXMin,
                windowXMax: config.windowXMax,
                windowYMin: config.windowYMin,
                windowYMax: config.windowYMax,
                phaseXMin: config.phaseXMin,
                phaseXMax: config.phaseXMax,
                phaseYMin: config.phaseYMin,
                phaseYMax: config.phaseYMax,
            };
            const changed = Object.keys(next).some(
                (key) => this.windowBounds[key] !== next[key]
            );
            const modeChanged = this.windowBoundsMode !== this.viewMode;
            this.windowBounds = next;
            this.windowBoundsMode = this.viewMode;
            if (!changed && !modeChanged) return;
            this.applyWindowBounds();
        }

        applyWindowBounds() {
            if (!this.phaseAutoDomain) return;

            const numberOrAutomatic = (value) => {
                if (value === undefined || value === null || value === '') return null;
                const number = Number(value);
                return Number.isFinite(number) ? number : null;
            };
            const bounds = {
                xmin: numberOrAutomatic(this.windowBounds.windowXMin),
                xmax: numberOrAutomatic(this.windowBounds.windowXMax),
                ymin: numberOrAutomatic(this.windowBounds.windowYMin),
                ymax: numberOrAutomatic(this.windowBounds.windowYMax),
            };
            // `window*` era a única janela antes dos painéis serem separados.
            // Mantê-la como fallback do retrato preserva configurações antigas;
            // os novos `phase*` vencem quando os dois estiverem presentes.
            const phaseBounds = {
                xmin: numberOrAutomatic(this.windowBounds.phaseXMin) ?? bounds.xmin,
                xmax: numberOrAutomatic(this.windowBounds.phaseXMax) ?? bounds.xmax,
                ymin: numberOrAutomatic(this.windowBounds.phaseYMin) ?? bounds.ymin,
                ymax: numberOrAutomatic(this.windowBounds.phaseYMax) ?? bounds.ymax,
            };
            const mode = this.viewMode;
            const affectsPhase = mode === 'phase' || mode === 'split';
            const affectsTime = mode === 'time' || mode === 'split';

            if (affectsPhase) {
                const automatic = this.phaseAutoDomain;
                this.xmin = phaseBounds.xmin ?? automatic.xmin;
                this.xmax = phaseBounds.xmax ?? automatic.xmax;
                this.ymin = phaseBounds.ymin ?? automatic.ymin;
                this.ymax = phaseBounds.ymax ?? automatic.ymax;
                this.heatmapNeedsUpdate = true;
                this.resetParticles();
                this.onDomainChange({ xmin: this.xmin, xmax: this.xmax, ymin: this.ymin, ymax: this.ymax });
            }

            if (affectsTime) {
                this.tsViewWindowOverridden = false;
                this.tsView = null;
                const automatic = this.ensureTimeSeriesView();
                this.tsView = {
                    tMin: bounds.xmin ?? automatic.tMin,
                    tMax: bounds.xmax ?? automatic.tMax,
                    vMin: bounds.ymin ?? automatic.vMin,
                    vMax: bounds.ymax ?? automatic.vMax,
                };
                this.tsViewWindowOverridden = Object.values(bounds).some((value) => value !== null);
                this.timeFlowKey = null;
            }
        }

        // Pixel <-> data conversions for the time plot, using the layout the
        // last render cached. Unclamped: panning/zooming is free to address
        // points outside the current window.
        tsPixelToTime(px) {
            const s = this._tsPlotScale;
            if (!s) return 0;
            return s.tMin + ((px - s.padL) / s.pw) * s.tSpan;
        }

        tsPixelToValue(py) {
            const s = this._tsPlotScale;
            if (!s) return 0;
            return s.vMin + (1 - (py - s.padT) / s.ph) * s.vSpan;
        }

        // Wheel zoom on the time plot, anchored at the cursor so the point
        // under the pointer stays put — same feel as the phase portrait.
        zoomTimeSeriesAt(px, py, factor) {
            const view = this.ensureTimeSeriesView();
            const tAt = this.tsPixelToTime(px);
            const vAt = this.tsPixelToValue(py);

            this.setTimeSeriesView({
                tMin: tAt + (view.tMin - tAt) * factor,
                tMax: tAt + (view.tMax - tAt) * factor,
                vMin: vAt + (view.vMin - vAt) * factor,
                vMax: vAt + (view.vMax - vAt) * factor
            });
        }

        // ------------------------------------------------------------------
        // Overlay Rendering (Grid, Vector Arrows, Synoptic Badges, Orbits)
        // ------------------------------------------------------------------
        renderOverlay() {
            const ctx = this.ctxOverlay;
            ctx.clearRect(0, 0, this.width, this.height);

            if (this.showsPhase) this.renderPhaseOverlay(ctx);
            if (this.showsTime) this.renderTimeSeriesPlot(ctx);

            // Divider between the two panes, so the split reads as two figures
            if (this.viewMode === 'split') {
                const panes = this.getPanes();
                ctx.strokeStyle = this.canvasTheme.gridLineStrong;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(panes.time.x + 0.5, 0);
                ctx.lineTo(panes.time.x + 0.5, this.height);
                ctx.stroke();
            }
        }

        renderPhaseOverlay(ctx) {
            // Everything here is confined to the phase pane, so in the split
            // view the grid, arrows and orbits stop at the divider instead of
            // running under the time plot.
            const pane = this.phasePane();
            const left = pane.x, top = pane.y;
            const right = pane.x + pane.w, bottom = pane.y + pane.h;

            ctx.save();
            ctx.beginPath();
            ctx.rect(left, top, pane.w, pane.h);
            ctx.clip();

            // 1. Cartesian Grid & Axes
            if (this.showGrid) {
                ctx.strokeStyle = this.canvasTheme.gridLine;
                ctx.lineWidth = 1;
                ctx.font = '10px Fira Code';
                ctx.fillStyle = this.canvasTheme.axisText;

                const stepX = (this.xmax - this.xmin) / 8;
                for (let x = Math.ceil(this.xmin / stepX) * stepX; x <= this.xmax; x += stepX) {
                    const sx = this.toScreenX(x);
                    ctx.beginPath();
                    ctx.moveTo(sx, top);
                    ctx.lineTo(sx, bottom);
                    ctx.stroke();
                    ctx.fillText(x.toFixed(1), sx + 4, bottom - 10);
                }

                const stepY = (this.ymax - this.ymin) / 8;
                for (let y = Math.ceil(this.ymin / stepY) * stepY; y <= this.ymax; y += stepY) {
                    const sy = this.toScreenY(y);
                    ctx.beginPath();
                    ctx.moveTo(left, sy);
                    ctx.lineTo(right, sy);
                    ctx.stroke();
                    ctx.fillText(y.toFixed(1), left + 8, sy - 4);
                }

                // Main Axes (X=0 and Y=0)
                const sAxisX = this.toScreenX(0);
                const sAxisY = this.toScreenY(0);
                ctx.strokeStyle = this.canvasTheme.gridLineStrong;
                ctx.lineWidth = 1.5;

                ctx.beginPath();
                ctx.moveTo(sAxisX, top); ctx.lineTo(sAxisX, bottom);
                ctx.moveTo(left, sAxisY); ctx.lineTo(right, sAxisY);
                ctx.stroke();
            }

            // 2. Vector Grid Arrows
            if (this.showVectors) {
                const cols = 22;
                const rows = Math.round(cols * (pane.h / pane.w));
                const dx = (this.xmax - this.xmin) / cols;
                const dy = (this.ymax - this.ymin) / rows;

                ctx.strokeStyle = this.canvasTheme.gridLineStrong;
                ctx.fillStyle = this.canvasTheme.gridLineStrong;
                ctx.lineWidth = 1;

                for (let i = 0; i <= cols; i++) {
                    const wx = this.xmin + i * dx;
                    for (let j = 0; j <= rows; j++) {
                        const wy = this.ymin + j * dy;
                        const [u, v] = this.evalVector(wx, wy);
                        const len = Math.hypot(u, v);
                        if (len < 1e-4) continue;

                        const angle = Math.atan2(-v, u); // Canvas inverted Y
                        const sx = this.toScreenX(wx);
                        const sy = this.toScreenY(wy);
                        const arrowLen = Math.min(18, Math.max(6, len * 5));

                        ctx.save();
                        ctx.translate(sx, sy);
                        ctx.rotate(angle);

                        ctx.beginPath();
                        ctx.moveTo(0, 0);
                        ctx.lineTo(arrowLen, 0);
                        ctx.lineTo(arrowLen - 4, -3);
                        ctx.moveTo(arrowLen, 0);
                        ctx.lineTo(arrowLen - 4, 3);
                        ctx.stroke();

                        ctx.restore();
                    }
                }
            }

            // 3. The hover probe, under the picked curves so a preview never
            // hides a committed solution — the same layering the time pane uses.
            this.drawPhaseProbe(ctx);

            // 4. Picked solutions, as orbits (the same list the time view draws
            // as x(t)/y(t) — see this.solutions), in the same per-curve color
            // and drawn by the same pen: the stroke grows outward from the
            // clicked point instead of appearing whole.
            //
            // ctx.shadowBlur is deliberately avoided here: it is a full
            // software blur over the stroke's bounding box, redone from
            // scratch on every call, and with several long orbits spanning
            // the canvas that alone dragged this down to ~12 FPS. A wider,
            // translucent stroke underneath gives the same glow far cheaper.
            const tsView = this.ensureTimeSeriesView();
            // An orbit can wander far more than the time window is wide, so it
            // is sampled against the pane's diagonal rather than its width.
            const nOrbit = this.drawSamples(Math.hypot(pane.w, pane.h));
            const st = this._phaseState || (this._phaseState = [0, 0]);

            this.solutions.forEach((sol, idx) => {
                // The orbit is the (x, y) shadow of the same cached steps the
                // time view reads as x(t) — one integration, two projections.
                const span = this.penSpan(sol, tsView.tMin, tsView.tMax);
                if (!span) return;

                const isMain = idx === this.solutions.length - 1;
                const color = sol.color || this.canvasTheme.trajectory;
                ctx.globalAlpha = isMain ? 1.0 : 0.45;

                // The pen has reached a contiguous stretch of time around the
                // anchor, so one path covers it — the two halves meet there.
                // Every point comes from the dense output, placed where the
                // pixels are: zooming in gives a finer curve, not a coarser one.
                const path = new Path2D();
                this.walkSolution(sol, span.lo, span.hi, nOrbit, (t, x, y, i) => {
                    const sx = this.toScreenX(x), sy = this.toScreenY(y);
                    if (i === 0) path.moveTo(sx, sy); else path.lineTo(sx, sy);
                });

                ctx.strokeStyle = hexA(color, 0.3);
                ctx.lineWidth = isMain ? 6 : 4;
                ctx.stroke(path);

                ctx.strokeStyle = color;
                ctx.lineWidth = isMain ? 2.5 : 1.5;
                ctx.stroke(path);

                // The glowing pen tip, while the stroke is still growing. Once
                // a curve is complete the tips are dropped: a permanent marker
                // on a finished orbit would just be visual noise.
                const tip = (t) => {
                    this.stateAt(sol, t, st, 0);
                    const sx = this.toScreenX(st[0]), sy = this.toScreenY(st[1]);
                    ctx.fillStyle = hexA(color, 0.3);
                    ctx.beginPath();
                    ctx.arc(sx, sy, isMain ? 7.5 : 5.5, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = color;
                    ctx.beginPath();
                    ctx.arc(sx, sy, isMain ? 3.5 : 2.5, 0, Math.PI * 2);
                    ctx.fill();
                };
                if (span.tipF) tip(span.hi);
                if (span.tipB) tip(span.lo);

                // Seed marker: the initial condition, exactly where it was
                // clicked. Ringed in the curve's own color so it reads as
                // belonging to that orbit.
                const spx = this.toScreenX(sol.x0), spy = this.toScreenY(sol.y0);
                ctx.strokeStyle = color;
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                ctx.arc(spx, spy, isMain ? 5.2 : 4, 0, Math.PI * 2);
                ctx.stroke();
                ctx.fillStyle = this.canvasTheme.pinMarker;
                ctx.beginPath();
                ctx.arc(spx, spy, isMain ? 2.6 : 2, 0, Math.PI * 2);
                ctx.fill();
            });
            ctx.globalAlpha = 1.0;

            // 5. Nothing picked yet: say what a click does. It yields while the
            // pointer is over the pane, where the probe label already speaks.
            if (!this.solutions.length && !this.phaseHover) {
                ctx.fillStyle = this.canvasTheme.axisText;
                ctx.font = '13px "Inter", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('Clique em qualquer ponto para traçar a órbita que passa por ele',
                    pane.x + pane.w / 2, pane.y + 28);
                ctx.textAlign = 'left';
            }

            ctx.restore(); // end phase-pane clip
        }

        // Hover readout for the phase portrait — the mirror of drawTimeProbe.
        // A dashed ghost of the orbit that WOULD be picked here, the local
        // velocity vector, and the numbers the confirmation popover used to
        // show. It runs the same integrator a real pick does, so what is
        // previewed is exactly what clicking commits.
        drawPhaseProbe(ctx) {
            const hov = this.phaseHover;
            if (!hov || !this.odeSystem) return;

            const pane = this.phasePane();
            const theme = this.getTimeSeriesPaletteColors();
            const view = this.ensureTimeSeriesView();

            ctx.strokeStyle = theme.probeGhost;
            ctx.lineWidth = 2;
            ctx.setLineDash([7, 5]);
            ctx.beginPath();
            this.walkPreview(hov.x, hov.y, (view.tMin + view.tMax) / 2, view.tMin, view.tMax,
                this.drawSamples(Math.hypot(pane.w, pane.h)), (t, x, y, i) => {
                    const sx = this.toScreenX(x), sy = this.toScreenY(y);
                    if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
                });
            ctx.stroke();
            ctx.setLineDash([]);

            // Local velocity, normalised IN PIXELS: (u, v) is a ratio of world
            // units, so converting before normalising is what makes the arrow
            // lie along the orbit when the two axes differ in scale.
            const [u, v] = this.evalVector(hov.x, hov.y);
            const hx = this.toScreenX(hov.x), hy = this.toScreenY(hov.y);
            const dx = u * (pane.w / (this.xmax - this.xmin));
            const dy = -v * (pane.h / (this.ymax - this.ymin));
            const m = Math.hypot(dx, dy);
            if (m > 1e-9) {
                const len = Math.min(pane.w, pane.h) * 0.075;
                this.drawFieldArrow(ctx, hx, hy, dx / m, dy / m, len, theme.probeInk, 2.4, 1.2);
            }
            ctx.fillStyle = theme.probeInk;
            ctx.beginPath();
            ctx.arc(hx, hy, 3.2, 0, Math.PI * 2);
            ctx.fill();

            // The numeric readout, in a label that flips inward near the edges
            // of the pane so it never runs off the plot.
            const lines = [
                `x=${hov.x.toFixed(2)}   y=${hov.y.toFixed(2)}`,
                `x'=${u.toFixed(2)}   y'=${v.toFixed(2)}`,
                `|v|=${Math.hypot(u, v).toFixed(2)}   θ=${(Math.atan2(v, u) * 180 / Math.PI).toFixed(1)}°`
            ];
            ctx.font = '11px "Fira Code", monospace';
            const wBox = Math.max(...lines.map(l => ctx.measureText(l).width)) + 14;
            const hBox = 16 * lines.length + 8;
            let bx = hx + 14, by = hy - hBox - 8;
            if (bx + wBox > pane.x + pane.w) bx = hx - 14 - wBox;
            if (by < pane.y) by = hy + 14;

            ctx.fillStyle = theme.labelBg;
            ctx.strokeStyle = theme.probeGhost;
            ctx.lineWidth = 1;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(bx, by, wBox, hBox, 5);
            else ctx.rect(bx, by, wBox, hBox);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = theme.title;
            ctx.textAlign = 'left';
            lines.forEach((l, i) => ctx.fillText(l, bx + 7, by + 17 + i * 16));
        }

        isDarkMode() {
            const themeAttr = this.host.closest('[data-theme]')?.getAttribute('data-theme')
                || this.doc.documentElement.getAttribute('data-theme');
            if (themeAttr) return themeAttr === 'dark';
            return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        }

        getTimeSeriesPaletteColors() {
            const isDark = this.isDarkMode();
            const canvasBg = isDark ? '#0a0d14' : '#ffffff';

            // Fallback ink for a curve with no color of its own (only reached
            // by a solution restored from an older state). Picked curves carry
            // their own color from CURVE_COLORS, so the heatmap palette no
            // longer decides how the time response is drawn.
            const [rX, gX, bX] = getPaletteColor(this.heatmapPalette, 0.2);
            const colorX = `rgb(${rX}, ${gX}, ${bX})`;

            if (!isDark) {
                return {
                    bg: canvasBg,
                    cardBg: 'rgba(255, 255, 255, 0.95)',
                    border: 'rgba(15, 23, 42, 0.12)',
                    title: '#0f172a',
                    grid: 'rgba(15, 23, 42, 0.08)',
                    text: '#475569',
                    zeroLine: 'rgba(15, 23, 42, 0.35)',
                    // Flow streaks use a neutral ink rather than a palette
                    // color: the palette can land on a pale tone that vanishes
                    // against the card, and a neutral backdrop reads better
                    // under the picked curves anyway.
                    flowRgb: '51, 65, 85',
                    // Backdrop ink: comets and the static direction field share
                    // one grey so they read as a single background layer.
                    fieldRgb: '110, 122, 140',
                    probeGhost: 'rgba(47, 109, 246, 0.38)',
                    probeInk: 'rgba(47, 109, 246, 0.95)',
                    labelBg: 'rgba(255, 255, 255, 0.94)',
                    colorX
                };
            } else {
                return {
                    bg: canvasBg,
                    cardBg: 'rgba(15, 23, 42, 0.92)',
                    border: 'rgba(255, 255, 255, 0.15)',
                    title: '#38bdf8',
                    grid: 'rgba(255, 255, 255, 0.08)',
                    text: '#94a3b8',
                    zeroLine: 'rgba(255, 255, 255, 0.25)',
                    flowRgb: '203, 213, 225',
                    fieldRgb: '168, 178, 196',
                    probeGhost: 'rgba(143, 180, 255, 0.42)',
                    probeInk: 'rgba(143, 180, 255, 0.95)',
                    labelBg: 'rgba(15, 23, 42, 0.94)',
                    colorX
                };
            }
        }

        renderTimeSeriesPlot(ctx) {
            if (!this.odeSystem) return;

            const showOnlyX = this.showsOnlyX();
            const theme = this.getTimeSeriesPaletteColors();

            // The plot occupies its own pane, which is the whole canvas in
            // time-only mode and the right half in the split view. Its opaque
            // background is what hides the heatmap/particle layers underneath.
            const pane = this.getPanes().time || { x: 0, y: 0, w: this.width, h: this.height };

            ctx.save();
            ctx.beginPath();
            ctx.rect(pane.x, pane.y, pane.w, pane.h);
            ctx.clip();
            ctx.fillStyle = theme.bg;
            ctx.fillRect(pane.x, pane.y, pane.w, pane.h);

            const view = this.ensureTimeSeriesView();

            // Only the solutions actually picked are plotted, and they come
            // from the shared this.solutions list — the same entries the phase
            // portrait draws as orbits. No synthetic "family" of neighbours is
            // invented, and the series are read from the cache computed in
            // computeSolution() rather than re-integrated on every frame.
            const allSeries = this.solutions.map((sol, i) => ({
                anchor: sol,
                main: i === this.solutions.length - 1
            }));

            // Margins are measured inside the pane, so the plot box lands in
            // the right half in split mode instead of spanning the canvas.
            const mL = 60, mR = 40, mT = 50, mB = 45;
            const padL = pane.x + mL;
            const padT = pane.y + mT;
            const pw = pane.w - mL - mR;
            const ph = pane.h - mT - mB;

            if (pw < 100 || ph < 80) {
                ctx.restore();
                return;
            }

            // Inner plot card area
            ctx.fillStyle = theme.cardBg;
            ctx.fillRect(padL - 15, padT - 35, pw + 30, ph + 65);
            ctx.strokeStyle = theme.border;
            ctx.lineWidth = 1;
            ctx.strokeRect(padL - 15, padT - 35, pw + 30, ph + 65);

            // Header title, in the system's own vocabulary: "Presa x(t) e
            // Predador y(t)" tells a reader what the two curves are, where
            // "x(t) e y(t)" only repeated the axis names back at them.
            const names = this.stateLabels();
            const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);
            ctx.fillStyle = theme.title;
            ctx.font = 'bold 13px "Space Grotesk", sans-serif';
            ctx.fillText(
                'Resposta no Tempo — ' + capitalize(names.y ? `${names.x} e ${names.y}` : names.x),
                padL, padT - 15);

            // Both axes come from the pannable/zoomable view window, never
            // auto-fit to the plotted curves: an auto-fit axis would rescale
            // whenever a new pick changed the curves' amplitude, making the
            // point just clicked visually jump to a different pixel.
            const tSpan = Math.max(1e-6, view.tMax - view.tMin);
            const vSpan = Math.max(1e-6, view.vMax - view.vMin);

            const toPlotX = (t) => padL + ((t - view.tMin) / tSpan) * pw;
            const toPlotY = (val) => padT + ph - ((val - view.vMin) / vSpan) * ph;

            // Cached so pointer handlers can invert pixels back into (t, value)
            // without redoing this layout.
            this._tsPlotScale = {
                padL, padT, pw, ph,
                tMin: view.tMin, tSpan,
                vMin: view.vMin, vSpan
            };

            // Grid lines (clipped to the plot box so panning doesn't bleed out)
            ctx.save();
            ctx.beginPath();
            ctx.rect(padL, padT, pw, ph);
            ctx.clip();

            ctx.strokeStyle = theme.grid;
            ctx.fillStyle = theme.text;
            ctx.font = '10px "Fira Code", monospace';

            const tTicks = 6;
            for (let i = 0; i <= tTicks; i++) {
                const t = view.tMin + (i / tTicks) * tSpan;
                const px = toPlotX(t);
                ctx.beginPath();
                ctx.moveTo(px, padT);
                ctx.lineTo(px, padT + ph);
                ctx.stroke();
            }
            ctx.restore();

            // Tick labels live outside the clip, under the plot box
            ctx.fillStyle = theme.text;
            ctx.font = '10px "Fira Code", monospace';
            for (let i = 0; i <= tTicks; i++) {
                const t = view.tMin + (i / tTicks) * tSpan;
                ctx.fillText(t.toFixed(1) + 's', toPlotX(t) - 8, padT + ph + 16);
            }

            // Zero line
            const py0 = toPlotY(0);
            if (py0 >= padT && py0 <= padT + ph) {
                ctx.strokeStyle = theme.zeroLine;
                ctx.beginPath();
                ctx.moveTo(padL, py0);
                ctx.lineTo(padL + pw, py0);
                ctx.stroke();
            }

            // Animated ensemble of solutions drifting across the plot — the
            // backdrop, drawn under the picked curves and shown even before
            // anything has been picked.
            ctx.save();
            ctx.beginPath();
            ctx.rect(padL, padT, pw, ph);
            ctx.clip();
            // Static grey grid first, comets over it.
            this.drawTimeDirectionField(ctx, this._tsPlotScale, theme);
            this.drawTimeFlow(ctx, toPlotX, toPlotY, theme);
            ctx.restore();

            // For 2-D systems the grid is one slice of the field; say which,
            // so nobody reads it as the whole picture.
            const sliceLabel = this.showTimeField ? this.timeFieldSliceLabel() : null;
            if (sliceLabel) {
                ctx.fillStyle = theme.text;
                ctx.font = '10px "Fira Code", monospace';
                ctx.textAlign = 'right';
                ctx.fillText(sliceLabel, padL + pw, padT - 8);
                ctx.textAlign = 'left';
            }

            // The probe sits above the backdrop but below the picked curves,
            // so a preview never hides a committed solution.
            this.drawTimeProbe(ctx, this._tsPlotScale, theme);

            // Nothing is fabricated: with no picks there is simply no curve.
            if (allSeries.length === 0) {
                // The hint would collide with the probe label, so it yields
                // while the pointer is actually over the plot.
                if (!this.tsHover) {
                    ctx.fillStyle = theme.text;
                    ctx.font = '13px "Inter", sans-serif';
                    ctx.textAlign = 'center';
                    // At the top, out of the field's way — the middle of the
                    // plot is exactly where the direction field is densest.
                    ctx.fillText(
                        'Clique em qualquer ponto para traçar a solução que passa por ele',
                        padL + pw / 2, padT + 24
                    );
                    ctx.textAlign = 'left';
                }
                ctx.restore();
                return;
            }

            // Draw every picked solution. Halo + solid stroke (no shadowBlur,
            // which re-blurs the path's bounding box every frame). The latest
            // pick is full strength; earlier ones fade back into context.
            // Only the stretch the pen has reached is stroked, and only the
            // part of it inside the window — the cache holds more than that.
            // One sample per pixel of plot width: the dense output places them
            // exactly where they are drawn, so a deep zoom yields a finer curve
            // rather than the corners of a grid computed for another scale.
            const nDraw = this.drawSamples(pw);
            const st = this._tsState || (this._tsState = [0, 0]);

            // Curves are clipped to the plot box: after zooming in, parts of a
            // solution legitimately fall outside the visible window.
            ctx.save();
            ctx.beginPath();
            ctx.rect(padL, padT, pw, ph);
            ctx.clip();

            allSeries.forEach((s) => {
                const span = this.penSpan(s.anchor, view.tMin, view.tMax);
                if (!span) return;
                ctx.globalAlpha = s.main ? 1.0 : 0.4;

                // One color per PICK, the same one its orbit carries in the
                // phase pane. x(t) and y(t) are two projections of that single
                // solution, so they share the color and are told apart by the
                // dash — using two different hues instead would suggest two
                // unrelated curves.
                const color = s.anchor.color || theme.colorX;

                // Both curves come from ONE walk: the cache lookup and the
                // interpolation are shared, only the projection differs.
                const pathX = new Path2D();
                const pathY = showOnlyX ? null : new Path2D();
                this.walkSolution(s.anchor, span.lo, span.hi, nDraw, (t, x, y, i) => {
                    const px = toPlotX(t);
                    if (i === 0) pathX.moveTo(px, toPlotY(x)); else pathX.lineTo(px, toPlotY(x));
                    if (pathY) {
                        if (i === 0) pathY.moveTo(px, toPlotY(y)); else pathY.lineTo(px, toPlotY(y));
                    }
                });

                ctx.strokeStyle = hexA(color, 0.3);
                ctx.lineWidth = s.main ? 6 : 4;
                ctx.stroke(pathX);
                ctx.strokeStyle = color;
                ctx.lineWidth = s.main ? 2.8 : 1.6;
                ctx.stroke(pathX);

                if (pathY) {
                    ctx.setLineDash([7, 5]);
                    ctx.strokeStyle = hexA(color, 0.3);
                    ctx.lineWidth = s.main ? 6 : 4;
                    ctx.stroke(pathY);
                    ctx.strokeStyle = color;
                    ctx.lineWidth = s.main ? 2.8 : 1.6;
                    ctx.stroke(pathY);
                    ctx.setLineDash([]);
                }

                // Glowing pen tips while the stroke is still growing. Once a
                // curve is complete the tips are dropped: a permanent marker
                // on a finished curve would just be visual noise.
                const tip = (t) => {
                    this.stateAt(s.anchor, t, st, 0);
                    const px = toPlotX(t);
                    const dot = (py) => {
                        ctx.fillStyle = hexA(color, 0.3);
                        ctx.beginPath();
                        ctx.arc(px, py, s.main ? 7.5 : 5.5, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.fillStyle = color;
                        ctx.beginPath();
                        ctx.arc(px, py, s.main ? 3.5 : 2.5, 0, Math.PI * 2);
                        ctx.fill();
                    };
                    dot(toPlotY(st[0]));
                    if (!showOnlyX) dot(toPlotY(st[1]));
                };
                if (span.tipF) tip(span.hi);
                if (span.tipB) tip(span.lo);
            });

            ctx.globalAlpha = 1.0;
            ctx.restore(); // end curve clip

            // Anchor markers — the exact points that were clicked. Each curve
            // passes through its own by construction (the anchor is where the
            // integration starts),
            // so these double as visible confirmation of each selection.
            allSeries.forEach(s => {
                const ax = toPlotX(s.anchor.t0);
                const ay = toPlotY(s.anchor.x0);
                if (ax < padL || ax > padL + pw || ay < padT || ay > padT + ph) return;

                ctx.globalAlpha = s.main ? 1.0 : 0.45;
                if (s.main) {
                    ctx.strokeStyle = theme.zeroLine;
                    ctx.setLineDash([3, 4]);
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    ctx.moveTo(ax, padT);
                    ctx.lineTo(ax, padT + ph);
                    ctx.stroke();
                    ctx.setLineDash([]);
                }

                // Same marker the phase pane draws on the orbit: ringed in the
                // pick's color, so the two panes agree on what was clicked.
                ctx.strokeStyle = s.anchor.color || theme.colorX;
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                ctx.arc(ax, ay, s.main ? 5.2 : 4, 0, Math.PI * 2);
                ctx.stroke();
                ctx.fillStyle = this.canvasTheme.pinMarker;
                ctx.beginPath();
                ctx.arc(ax, ay, s.main ? 2.6 : 2, 0, Math.PI * 2);
                ctx.fill();
            });
            ctx.globalAlpha = 1.0;

            ctx.restore();
        }

        // ------------------------------------------------------------------
        // Main Animation Loop (Throttled for Performance)
        // ------------------------------------------------------------------
        loop(currentTime) {
            // Quem agenda o próximo quadro é `start()`, e SÓ ele: o handle que
            // ele guarda é o que `stop()` e `destroy()` cancelam. Este método
            // também se reagendava, por um handle que ninguém guardava — cada
            // quadro deixava uma cadeia órfã a mais rodando, o custo subia sem
            // teto, e um motor destruído seguia pintando nos mesmos canvases:
            // a figura do slide ignorava o "desligar o fluxo" e o botão de
            // pausa, porque os dois falavam com o motor vivo e quem desenhava
            // era o zumbi.
            if (this.destroyed) return;

            const frameInterval = 1000 / (this.targetFps || 30);
            const elapsed = currentTime - this.lastRenderTimestamp;

            if (this.powerSaveMode && elapsed < frameInterval - 2) return;

            const dt = (currentTime - (this.lastRenderTimestamp || currentTime)) / 1000;
            this.lastRenderTimestamp = currentTime;

            // Calculate FPS
            this.frameCount++;
            if (this.frameCount % 10 === 0) {
                this.fps = dt > 0 ? Math.round(1 / dt) : this.targetFps;
                this.onFps(isNaN(this.fps) ? this.targetFps : this.fps);
            }

            // Jobard-Lefer draws static lines: no particle state to advance.
            if (!this.isPaused && this.showsPhase && this.showFlow && !this.useJobardLefer) {
                this.updateParticles(dt || 0.033);
            }
            if (!this.isPaused && this.showsTime) {
                this.updateTimeFlow(dt || 0.033);
            }
            // The pen draws the picked solutions in BOTH panes, so it advances
            // regardless of the active mode.
            if (!this.isPaused) {
                this.advanceSolutionPens(dt || 0.033);
            }
            // Extend the cached samples to whatever the time window now shows.
            // A no-op unless panning/zooming moved past what was computed.
            this.coverSolutions();

            if (!this.showsPhase || !this.showFlow) {
                // Nada desenha nas camadas de heatmap/partículas — seja porque
                // o painel de fase não está à vista, seja porque o fluxo foi
                // desligado. Nos dois casos basta apagá-las uma vez na entrada;
                // repetir isso a cada quadro era desperdício puro.
                if (!this._underlaysCleared) {
                    this.ctxHeatmap.clearRect(0, 0, this.width, this.height);
                    this.ctxParticles.clearRect(0, 0, this.width, this.height);
                    this._underlaysCleared = true;
                }
            } else {
                // Voltando de uma das duas ausências: o que estava pintado foi
                // apagado da tela, e `renderHeatmap` desiste quando acha que o
                // cache ainda vale.
                if (this._underlaysCleared) this.heatmapNeedsUpdate = true;
                this._underlaysCleared = false;
                this.renderHeatmap();
                if (this.useJobardLefer) this.renderStreamlines();
                else this.renderParticles();
            }

            this.renderOverlay();
        }
}
