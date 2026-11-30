/**
 * @module vector-field/vector-field-engine
 * @description Campo vetorial 2D animado: partículas integradas sobre o campo
 * (Tsit5, o MESMO integrador das curvas do overlay de EDO — ver `tsit5Step`),
 * trilha que desbota, fundo com grade e setas coloridas por intensidade.
 *
 * Portado da implementação de referência do mockup
 * (`mockup/vector-field-animated/index.html`). O que mudou, e por quê:
 *
 *   - **O tamanho vem do host, não de um quadrado fixo.** O mockup desenhava um
 *     canvas quadrado e centrado; aqui a janela preenche a caixa disponível, e a
 *     proporção 1:1 é mantida ajustando a MEIA-ALTURA do domínio ao formato da
 *     caixa (mesma solução do motor de EDO, em `ode-field-engine.js`). Sem isso
 *     a figura ficaria com tarjas: o overlay é largo e o slide também.
 *   - **Passo por tempo real, não por quadro.** O mockup usava `dt = 0.016`
 *     fixo, então a velocidade dependia do FPS. Aqui o dt sai do relógio (com
 *     teto, para uma aba que voltou do segundo plano não dar um salto).
 *   - **Passo proporcional à janela**, e não absoluto: o deslocamento por quadro
 *     é o mesmo em pixels em qualquer zoom (ver `Particle.step`).
 *   - **A tinta sai dos tokens do projeto**, lidos do próprio host com
 *     `getComputedStyle` — a figura acompanha tema e acento, como as demais.
 *   - **Setas do fundo em células quadradas** mesmo com a caixa retangular, e
 *     rótulos numéricos nos eixos, que o frontend usa em toda figura.
 *
 * O que NÃO mudou: a física. Equações de movimento, passo adaptativo por
 * velocidade, as quatro condições de renascimento (velocidade nula, saída da
 * janela, partícula presa na mesma célula, idade) e a cor por velocidade são as
 * do mockup, sem reajuste.
 */

import { getPaletteColor } from '../ode-field/palette.js'
import { ODESystem } from '../ode-field/ode-math.js'
import { computeEvenlySpacedStreamlines } from '../ode-field/streamlines.js'

/** Divisões da grade quando nada foi escolhido. */
const GRID_DIVISIONS = 10
/** Piso do alfa do desbote: abaixo disso a trilha nunca some de vez. */
const MIN_TRAIL_ALPHA = 0.04
/**
 * Tempo de vida de uma partícula, em quadros — e ele é de CADA UMA, sorteado
 * entre estes limites, não um teto comum.
 *
 * É o que faz a figura viver. Com um teto único, o enxame inteiro nasce junto,
 * anda em lockstep e morre no MESMO quadro: a tela pulsa em blocos e o fluxo
 * parece parado — que é exatamente o sintoma de "todos os pontos fixos". A EDO
 * faz assim (`particle-engine.js`: `maxAge = 100 + random*200`) e o efeito é o
 * de trajetórias que aparecem, correm e somem o tempo todo.
 */
const LIFE_MIN_FRAMES = 100
const LIFE_SPREAD_FRAMES = 200
/**
 * Variedade de velocidade por partícula. Sem ela todas avançam exatamente o
 * mesmo tanto por quadro, e um enxame em lockstep lê como um padrão rígido.
 */
const SPEED_SCALE_MIN = 0.8
const SPEED_SCALE_MAX = 1.2
/** Quantos quadros na MESMA célula antes de considerar a partícula presa. */
const STUCK_LIMIT = 40
/** Lado da célula de "presa", como fração do domínio. */
const STUCK_CELL_RATIO = 0.02
/** Abaixo disto a velocidade é ruído numérico, não movimento. */
const SPEED_FLOOR = 1e-7
/**
 * Alvo de deslocamento da partícula, em unidades de mundo por segundo, NA JANELA
 * DE REFERÊNCIA (±4) — o valor do mockup.
 *
 * O que importa é que ele é uma FRAÇÃO DA JANELA, e não um valor absoluto: o
 * alvo escala com o domínio, então o deslocamento em PIXELS fica o mesmo em
 * qualquer zoom. Com valor absoluto, dar zoom aumentava o passo em pixels na
 * mesma proporção (a 8×, ~10 px por quadro) e o rastro virava pontilhado.
 */
const TRAVEL_PER_SECOND_AT_REFERENCE = 0.35
const REFERENCE_DOMAIN = 4
/**
 * Quantas vezes o alvo de um quadro a partícula pode andar DE FATO antes de o
 * passo ser refeito menor.
 *
 * O alvo vale para o campo no PONTO DE PARTIDA. Perto de uma singularidade o
 * campo cresce DENTRO do passo (|F| ~ 1/r² no dipolo) e o deslocamento real
 * estoura: medido, um punhado de partículas desenhava segmentos de 8 a 44 px num
 * quadro, e era isso que aparecia como riscos radiais saindo da origem. 3× é
 * folga para a variação normal do campo e muito abaixo do que se lê como salto.
 */
const FRAME_OVERSHOOT_LIMIT = 3
/** Tentativas de encolher o passo antes de desistir e renascer a partícula. */
const FRAME_OVERSHOOT_ATTEMPTS = 4
/** Faixa de referência da cor por velocidade (a do mockup). */
const SPEED_REF_MIN = 0.3
const SPEED_REF_MAX = 8
/**
 * Faixas de cor do rastro. O segmento de cada partícula é agrupado numa delas e
 * o traço sai por faixa: 1400 `strokeStyle` por quadro viram 8 — e a cor por
 * velocidade continua a mesma.
 */
const SPEED_BUCKETS = 8
/**
 * Candidatos sorteados no renascimento por baixa densidade: fica o ponto mais
 * vazio. É o que repõe partícula nas regiões que o campo esvaziou (todo atrator
 * limpa a vizinhança), em vez de todo mundo renascer amontoado.
 */
const SPAWN_CANDIDATES = 12
/** Resolução do mapa de ocupação que mede "vazio" (colunas; as linhas seguem a caixa). */
const DENSITY_COLS = 16
/** Alfa das setas do campo estático. */
const FIELD_ARROW_ALPHA = 0.38
/**
 * Linhas de corrente (Jobard–Lefer). Os parâmetros são os da EDO
 * (`ode-field-engine.js`): separação de 14 px, passo de um quarto dela e teste
 * de proximidade em metade — é o que dá espaçamento uniforme.
 */
const STREAMLINE_SEPARATION_PX = 14
const STREAMLINE_MAX_LINES = 2000
const STREAMLINE_WIDTH = 1.3
/** Teto da contagem de linhas, para o aviso de estatística não mentir. */
const STREAMLINE_SPEED_SCALE = 1.6
/** Amostras de cor da legenda. */
const LEGEND_SAMPLES = 8
/** Tetos do domínio (meia-largura da janela, em unidades de mundo). */
export const MIN_DOMAIN = 0.3
export const MAX_DOMAIN = 30
/** Teto do passo de integração, em segundos: cobre um quadro de 20 FPS. */
const MAX_STEP_SECONDS = 0.05

const FALLBACK_THEME = {
  bg: '#ffffff',
  gridLine: 'rgba(15, 23, 42, 0.08)',
  gridLineStrong: 'rgba(15, 23, 42, 0.22)',
  axisText: 'rgba(15, 23, 42, 0.55)',
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function readToken(style, name, fallback) {
  const value = style.getPropertyValue(name)
  return (value && value.trim()) || fallback
}

/** Passo "redondo" (1, 2 ou 5 × 10^k) que rende algo perto de `target` divisões. */
function niceStep(span, target) {
  const raw = span / Math.max(1, target)
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const normalized = raw / magnitude
  const factor = normalized <= 1.5 ? 1 : normalized <= 3.5 ? 2 : normalized <= 7.5 ? 5 : 10
  return factor * magnitude
}

/**
 * Uma partícula do enxame. Guarda o estado que o integrador precisa — e a
 * PRÓPRIA expectativa de vida, que é o que faz o fluxo parecer vivo.
 */
class Particle {
  constructor(engine) {
    this.engine = engine
    this.respawn(true)
  }

  /**
   * Nasce de novo: posição (uniforme no primeiro povoamento, no ponto mais
   * vazio depois), tempo de vida e velocidade próprios.
   *
   * `prevX/prevY` acompanham a posição nova: o quadro do nascimento não pode
   * ligar o rastro antigo ao novo, senão cada renascimento risca a figura de
   * ponta a ponta.
   *
   * @param {boolean} initial povoamento inicial: distribui uniforme em vez de
   *   procurar vazio — no primeiro quadro ainda não há enxame para medir.
   */
  respawn(initial = false) {
    const engine = this.engine
    const [x, y] = engine.spawnPosition(initial)
    this.x = x
    this.y = y
    this.prevX = x
    this.prevY = y
    this.age = 0
    this.speed = 0
    this.maxAge = LIFE_MIN_FRAMES + Math.floor(Math.random() * LIFE_SPREAD_FRAMES)
    // Nascimentos escalonados: sem isto todo o enxame chega ao fim da vida no
    // mesmo quadro e a tela renasce em bloco.
    if (initial) this.age = Math.floor(Math.random() * this.maxAge)
    this.speedScale = SPEED_SCALE_MIN + Math.random() * (SPEED_SCALE_MAX - SPEED_SCALE_MIN)
    this.stuckCounter = 0
    this.lastCellKey = null
  }

  /**
   * Um passo de Tsit5 sobre o campo, com o passo normalizado pela velocidade e
   * pela JANELA.
   *
   * Duas coisas seguram o desenho, e as duas são relativas:
   *
   *   - `travelPerSecond / speed` faz o deslocamento por quadro ser o ALVO,
   *     independente de quão forte é o campo. É a compensação 1/|F|: perto de um
   *     polo a partícula anda o mesmo tanto que longe dele;
   *   - o alvo é uma fração do domínio (`TRAVEL_PER_SECOND_AT_REFERENCE`), e não
   *     um valor absoluto. Sem isso o passo em PIXELS crescia com o zoom — a 8×
   *     cada quadro pulava ~10 px e o rastro virava uma linha pontilhada. Era o
   *     defeito relatado;
   *   - o teto `domain / 25` segura o campo FRACO, onde o alvo pediria um passo
   *     grande demais e a partícula cruzaria a janela de uma vez.
   *
   * Não há PISO, e isso é deliberado: um piso no passo quebra a compensação
   * 1/|F| exatamente onde ela mais importa — era ele que transformava um campo
   * forte num risco atravessando a figura.
   *
   * Como o domínio em x e em y mantêm a MESMA escala em pixels (a meia-altura
   * sai de `domain / aspect`, ver `handleResize`), o alvo em x já vale para o
   * deslocamento em y: o passo não depende do formato da caixa.
   *
   * O passo continua sendo UM por quadro, ditado pelo desenho (≈1 px). A
   * estimativa de erro que o Tsit5 devolve é descartada de propósito: usá-la
   * significaria escolher o passo pela tolerância, e num laço de tempo real isso
   * é custo por partícula sem teto. Ver `tsit5Step` no motor.
   */
  step(dt) {
    const engine = this.engine
    this.age += 1
    if (this.age > this.maxAge) {
      engine.countRespawn()
      this.respawn()
      return
    }

    const [u1, v1] = engine.evalField(this.x, this.y)
    const speed = Math.hypot(u1, v1)
    if (speed < SPEED_FLOOR || !Number.isFinite(speed)) {
      engine.countRespawn()
      this.respawn()
      return
    }

    const travelPerSecond =
      TRAVEL_PER_SECOND_AT_REFERENCE *
      (engine.domain / REFERENCE_DOMAIN) *
      engine.particleSpeed *
      this.speedScale
    // O alvo vale para o campo AQUI; o deslocamento real é conferido depois.
    const targetTravel = travelPerSecond * dt
    const maxTravel = targetTravel * FRAME_OVERSHOOT_LIMIT
    let step = dt * Math.min(engine.domain / 25, travelPerSecond / speed)

    // O segmento que o quadro vai desenhar é (prev → posição nova). Ele é
    // marcado ANTES do avanço, como na EDO (`particle-engine.js`).
    this.prevX = this.x
    this.prevY = this.y

    let nx = this.x
    let ny = this.y
    let moved = 0
    for (let attempt = 0; attempt < FRAME_OVERSHOOT_ATTEMPTS; attempt += 1) {
      ;[nx, ny] = engine.tsit5Step(this.x, this.y, step, u1, v1)
      moved = Math.hypot(nx - this.x, ny - this.y)
      if (!(moved > maxTravel)) break
      // O campo cresceu dentro do passo e o deslocamento saiu maior que o alvo:
      // encolhe na proporção do excesso e tenta de novo (só acontece perto de
      // singularidade, então o custo extra é de poucas partículas por quadro).
      step *= maxTravel / moved
    }
    if (!(moved <= maxTravel)) {
      // Nem encolhendo o passo o salto cabe: a singularidade ficou DENTRO do
      // passo. Aqui o desenho desiste e a partícula renasce — melhor que um
      // risco atravessando a figura, ou um vaivém caótico em volta do polo.
      engine.countRespawn()
      this.respawn()
      return
    }

    this.x = nx
    this.y = ny
    this.speed = speed

    if (!Number.isFinite(this.x) || !Number.isFinite(this.y)) {
      engine.countRespawn()
      this.respawn()
      return
    }

    // A janela é generosa (8%) porque sair dela e voltar é comum perto de uma
    // sela; morrer exatamente na borda picaria o rastro.
    if (
      Math.abs(this.x - engine.viewCenterX) > engine.domain * 1.08 ||
      Math.abs(this.y - engine.viewCenterY) > engine.domainY * 1.08
    ) {
      engine.countRespawn()
      this.respawn()
      return
    }

    // Célula do tamanho de 2% do domínio: andar dentro dela por 40 quadros
    // significa que a partícula está presa (ponto de equilíbrio ou órbita sem
    // avanço), e ela renasce em vez de virar um ponto parado na tela.
    const cellSize = engine.domain * STUCK_CELL_RATIO
    const cellKey = `${Math.round(this.x / cellSize)},${Math.round(this.y / cellSize)}`
    if (cellKey === this.lastCellKey) {
      this.stuckCounter += 1
      if (this.stuckCounter > STUCK_LIMIT) {
        engine.countRespawn()
        this.respawn()
      }
    } else {
      this.stuckCounter = 0
      this.lastCellKey = cellKey
    }
  }
}

export class VectorFieldEngine {
  constructor(options) {
    this.host = options.host
    this.doc = this.host.ownerDocument || document
    this.canvasBackground = options.backgroundCanvas
    this.canvasParticles = options.particleCanvas
    this.ctxBackground = this.canvasBackground.getContext('2d')
    this.ctxParticles = this.canvasParticles.getContext('2d', { alpha: true })

    this.onFps = options.onFps || (() => {})
    this.onStats = options.onStats || (() => {})
    this.onLegendChange = options.onLegendChange || (() => {})
    this.onPausedChange = options.onPausedChange || (() => {})
    this.onViewChange = options.onViewChange || (() => {})

    // ── janela (limites × centro) ──
    // `domain` e `domainY` continuam sendo as meias-larguras usadas pela física
    // do enxame; os limites da viewport são independentes.
    this.domain = 4
    this.domainY = 4
    this.xMin = -4
    this.xMax = 4
    this.yMin = -4
    this.yMax = 4
    this.xMinOverride = null
    this.xMaxOverride = null
    this.yMinOverride = null
    this.yMaxOverride = null
    /** Pan/zoom vigente antes de uma janela digitada; devolvido quando ela é limpa. */
    this.panState = null
    /** Há janela digitada valendo agora (ver `setViewBounds`). */
    this.windowOverrideActive = false
    this.viewCenterX = 0
    this.viewCenterY = 0
    this.width = 0
    this.height = 0
    this.aspect = 1
    this.dpr = 1

    // ── simulação ──
    this.particleCount = 1400
    this.particleSpeed = 1
    this.trailLength = 0.92
    this.particles = []
    this.respawnCount = 0
    this.isPaused = false
    // Mapa de ocupação do enxame (ver `buildDensityGrid`) e as faixas de cor do
    // rastro (ver `stepSimulation`): os dois são reaproveitados entre quadros.
    this.densityCounts = null
    this.densityCols = DENSITY_COLS
    this.densityRows = DENSITY_COLS
    this.speedBuckets = []

    // ── desempenho ──
    this.powerSaveMode = true
    this.targetFps = 30
    this.fps = 60
    this.frameCount = 0
    this.lastRenderTimestamp = 0
    this.rafHandle = null
    this.destroyed = false

    // ── aparência ──
    this.palette = 'viridis'
    this.showFieldLines = true
    this.showGrid = true
    this.showLegend = true
    this.fieldDensity = 18
    /**
     * Linhas de corrente estáticas (Jobard–Lefer) NO LUGAR do enxame animado.
     *
     * São as duas leituras do mesmo fluxo: as partículas mostram o MOVIMENTO, as
     * linhas mostram a GEOMETRIA — e a geometria fica mais fácil de ler sem
     * rastro por cima. Por isso uma substitui a outra, como na EDO
     * (`useJobardLefer`), e não se somam.
     */
    this.useStreamlines = false
    /** Rasterização das linhas, refeita só quando o desenho mudaria. */
    this.streamlineCanvas = null
    this.streamlineKey = ''
    this.streamlineCount = 0
    this.streamlineBlitted = false

    // ── campo ──
    this.fnP = null
    this.fnQ = null
    this.vars = ['x', 'y']
    this.exprs = ['', '']
    // O integrador é o `ODESystem` do projeto — o mesmo que integra as curvas do
    // overlay de EDO. O vetor de estágios do Tsit5 é UM só, reusado entre
    // partículas: cada uma dá um passo por quadro e não revisita o passo, então
    // não há estado de integração a guardar por partícula (nem FSAL a aproveitar).
    this.system = new ODESystem('0', '0')
    this.tsitK = new Float64Array(14)

    this.theme = this.readCanvasTheme()
    this.setupCanvasInteraction()
  }

  /**
   * Tinta da figura, lida do PRÓPRIO host.
   *
   * O host é o elemento que carrega as classes dos tokens (`canvas-tokens.css`),
   * então é dele — e não do documento — que as cores têm de sair.
   */
  readCanvasTheme() {
    let style = null
    try {
      style = getComputedStyle(this.host)
    } catch {
      style = null
    }
    if (!style) return { ...FALLBACK_THEME }
    return {
      bg: readToken(style, '--canvas-bg', FALLBACK_THEME.bg),
      gridLine: readToken(style, '--canvas-grid-line', FALLBACK_THEME.gridLine),
      gridLineStrong: readToken(style, '--canvas-grid-line-strong', FALLBACK_THEME.gridLineStrong),
      axisText: readToken(style, '--canvas-axis-text', FALLBACK_THEME.axisText),
    }
  }

  /**
   * Re-lê a tinta do host e redesenha o fundo — para quem troca o TEMA do
   * site (não do campo), sem mexer em nada que já dispare `readCanvasTheme()`
   * (resize, troca de paleta). Sem isto o canvas ficava com a cor de antes da
   * troca até o próximo resize/paleta "de brinde" atualizar por acidente.
   */
  refreshTheme() {
    this.theme = this.readCanvasTheme()
    this.drawBackground()
  }

  // ------------------------------------------------------------------
  // Campo
  // ------------------------------------------------------------------

  /**
   * Instala o campo a desenhar. As partículas são repovoadas: as antigas
   * pertenciam a outro campo, e mantê-las na tela desenharia trilhas que a
   * equação nova não produz.
   *
   * @param {import('./vector-field-from-candidate.js').VectorFieldSpec} spec
   */
  setFieldSpec(spec) {
    if (!spec) return
    this.fnP = spec.fnP || null
    this.fnQ = spec.fnQ || null
    this.system.setFieldFunctions(this.fnP, this.fnQ)
    this.vars = Array.isArray(spec.vars) && spec.vars.length >= 2 ? spec.vars.slice(0, 2) : ['x', 'y']
    this.exprs = Array.isArray(spec.exprs) ? spec.exprs.slice(0, 2).map(String) : ['', '']
    this.respawnCount = 0
    this.resetParticles()
    this.drawBackground()
    this.onLegendChange(this.legendModel())
  }

  /** O campo em (x, y), já sem NaN/Infinity — singularidade vira repouso. */
  evalField(x, y) {
    if (!this.fnP || !this.fnQ) return [0, 0]
    const u = this.fnP(x, y)
    const v = this.fnQ(x, y)
    return [Number.isFinite(u) ? u : 0, Number.isFinite(v) ? v : 0]
  }

  /**
   * Um passo de Tsit5 (Tsitouras 5(4)) sobre o campo — exatamente o integrador
   * das curvas do overlay de EDO (`ODESystem.tsit5Step`, `ode-math.js`), para os
   * traçadores e as curvas falarem a mesma língua numérica.
   *
   * ATENÇÃO para quem vier depois: isto NÃO é uma otimização, é uma escolha de
   * consistência. O passo da partícula é ditado pelo DESENHO (≈1 px por quadro a
   * 30 FPS), não por tolerância; nesse tamanho o erro do RK4 já era 3e-11 px, e
   * o Tsit5 custa 14 avaliações de campo por passo contra 8 do RK4 — +75% por
   * partícula por quadro — desenhando exatamente a mesma curva. O que faz o
   * Tsit5 valer a pena (passo adaptativo, FSAL e saída densa) fica de fora: usar
   * o controlador de erro aqui exigiria passo variável, e num quadro de tempo
   * real isso é custo sem teto por partícula.
   *
   * Números medidos, antes e depois, em `development/scripts/vector-field/solver-bench.mjs`.
   *
   * @param {number} u1 componente x do campo no ponto (o estágio 1 do Tsit5)
   * @param {number} v1 componente y do campo no ponto
   */
  tsit5Step(x, y, dt, u1, v1) {
    const k = this.tsitK
    k[0] = u1
    k[1] = v1
    const [nx, ny] = this.system.tsit5Step(x, y, dt, k)
    return [nx, ny]
  }

  legendModel() {
    const colors = []
    for (let i = 0; i < LEGEND_SAMPLES; i += 1) {
      const [r, g, b] = getPaletteColor(this.palette, i / (LEGEND_SAMPLES - 1))
      colors.push(`rgb(${r}, ${g}, ${b})`)
    }
    return {
      entries: [
        {
          kind: 'velocity',
          // A cor quer dizer a mesma coisa nos dois modos (o módulo do campo),
          // mas o que a produz muda: com o enxame é a velocidade DA PARTÍCULA;
          // nas linhas não há partícula, e o que colore é o próprio campo.
          label: this.useStreamlines
            ? 'Intensidade do campo — fraco → forte'
            : 'Velocidade da partícula — devagar → rápido',
        },
      ],
      note: null,
      colors,
    }
  }

  // ------------------------------------------------------------------
  // Ciclo de vida
  // ------------------------------------------------------------------

  init() {
    this.handleResize()
  }

  /** Começa a animar. Idempotente. */
  start() {
    if (this.rafHandle != null || this.destroyed) return
    this.lastRenderTimestamp = 0
    const tick = (now) => {
      if (this.destroyed) {
        this.rafHandle = null
        return
      }
      this.rafHandle = requestAnimationFrame(tick)
      this.loop(now)
    }
    this.rafHandle = requestAnimationFrame(tick)
  }

  /** Para de animar sem perder estado — retomável por `start()`. */
  stop() {
    if (this.rafHandle != null) cancelAnimationFrame(this.rafHandle)
    this.rafHandle = null
  }

  destroy() {
    this.destroyed = true
    this.stop()
    this.particles = []
    if (this.teardownInteraction) this.teardownInteraction()
  }

  /**
   * Reassenta as camadas no tamanho atual do host.
   *
   * Redimensionar invalida as trilhas (as posições em px mudaram de significado),
   * então a camada de partículas é limpa em vez de esticada.
   */
  handleResize() {
    const width = Math.max(1, Math.round(this.host.clientWidth || 0))
    const height = Math.max(1, Math.round(this.host.clientHeight || 0))
    this.width = width
    this.height = height
    this.aspect = width / height
    this.updateAutomaticBounds()
    this.dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1))

    for (const canvas of [this.canvasBackground, this.canvasParticles]) {
      canvas.width = Math.round(width * this.dpr)
      canvas.height = Math.round(height * this.dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
    }
    this.ctxBackground.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    this.ctxParticles.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)

    this.theme = this.readCanvasTheme()
    this.clearTrails()
    this.drawBackground()
  }

  // ------------------------------------------------------------------
  // Coordenadas
  // ------------------------------------------------------------------

  worldToPx(x, y) {
    const px = ((x - this.xMin) / (this.xMax - this.xMin)) * this.width
    const py = ((this.yMax - y) / (this.yMax - this.yMin)) * this.height
    return [px, py]
  }

  pxToWorld(px, py) {
    const x = this.xMin + (px / this.width) * (this.xMax - this.xMin)
    const y = this.yMax - (py / this.height) * (this.yMax - this.yMin)
    return [x, y]
  }

  updateAutomaticBounds() {
    const autoXMin = this.viewCenterX - this.domain
    const autoXMax = this.viewCenterX + this.domain
    const autoYMin = this.viewCenterY - this.domain / this.aspect
    const autoYMax = this.viewCenterY + this.domain / this.aspect
    this.xMin = this.xMinOverride ?? autoXMin
    this.xMax = this.xMaxOverride ?? autoXMax
    this.yMin = this.yMinOverride ?? autoYMin
    this.yMax = this.yMaxOverride ?? autoYMax
    this.domain = (this.xMax - this.xMin) / 2
    this.domainY = (this.yMax - this.yMin) / 2
  }

  setViewBounds(bounds = {}) {
    const next = {
      xMin: bounds.xMin === '' || bounds.xMin == null ? null : Number(bounds.xMin),
      xMax: bounds.xMax === '' || bounds.xMax == null ? null : Number(bounds.xMax),
      yMin: bounds.yMin === '' || bounds.yMin == null ? null : Number(bounds.yMin),
      yMax: bounds.yMax === '' || bounds.yMax == null ? null : Number(bounds.yMax),
    }
    const anyInput =
      next.xMin !== null || next.xMax !== null || next.yMin !== null || next.yMax !== null

    // Guarda o pan/zoom vigente ao ENTRAR no modo "janela digitada" e devolve ao
    // sair: sem isso, apagar o campo deixava a caixa onde o valor digitado a pôs,
    // e o texto "em branco = automático" mentia.
    if (anyInput && !this.windowOverrideActive) {
      this.panState = { centerX: this.viewCenterX, centerY: this.viewCenterY, domain: this.domain }
    } else if (!anyInput && this.windowOverrideActive && this.panState) {
      this.viewCenterX = this.panState.centerX
      this.viewCenterY = this.panState.centerY
      this.domain = this.panState.domain
      this.panState = null
    }

    const autoXMin = this.viewCenterX - this.domain
    const autoXMax = this.viewCenterX + this.domain
    const autoYMin = this.viewCenterY - this.domainY
    const autoYMax = this.viewCenterY + this.domainY
    if (next.xMin !== null || next.xMax !== null) {
      const min = next.xMin ?? autoXMin
      const max = next.xMax ?? autoXMax
      if (Number.isFinite(min) && Number.isFinite(max) && min < max) {
        // O lado vazio é capturado do automático atual para que editar apenas
        // um campo não mova o outro lado ao recentrar a caixa.
        this.xMinOverride = min
        this.xMaxOverride = max
        this.viewCenterX = (min + max) / 2
      } else {
        this.xMinOverride = null
        this.xMaxOverride = null
      }
    } else {
      this.xMinOverride = null
      this.xMaxOverride = null
    }
    if (next.yMin !== null || next.yMax !== null) {
      const min = next.yMin ?? autoYMin
      const max = next.yMax ?? autoYMax
      if (Number.isFinite(min) && Number.isFinite(max) && min < max) {
        this.yMinOverride = min
        this.yMaxOverride = max
        this.viewCenterY = (min + max) / 2
      } else {
        this.yMinOverride = null
        this.yMaxOverride = null
      }
    } else {
      this.yMinOverride = null
      this.yMaxOverride = null
    }
    this.windowOverrideActive = this.xMinOverride !== null || this.yMinOverride !== null
    if (!this.windowOverrideActive) this.panState = null
    this.updateAutomaticBounds()
    this.drawBackground()
    this.clearTrails()
  }

  /**
   * Um gesto manual (zoom/pan/reset) passa a ser o NOVO automático: a janela
   * digitada deixa de mandar, senão a próxima chamada de `setViewBounds` (que o
   * container faz a cada mudança de configuração) devolveria a caixa antiga por
   * cima do gesto. Os campos continuam preenchidos — a próxima edição no menu
   * volta a valer, como manda a regra "o valor digitado vence".
   */
  releaseWindowOverride() {
    this.windowOverrideActive = false
    this.panState = null
    this.xMinOverride = null
    this.xMaxOverride = null
    this.yMinOverride = null
    this.yMaxOverride = null
  }

  // ------------------------------------------------------------------
  // Domínio: zoom ancorado no cursor e pan
  // ------------------------------------------------------------------

  /**
   * Zoom ancorado no ponto sob o cursor: o ponto de mundo que estava ali
   * continua ali. É o gesto da roda, o mesmo do overlay de EDO.
   */
  zoomAt(mx, my, factor) {
    const [wx, wy] = this.pxToWorld(mx, my)
    const nextDomain = clamp(this.domain * factor, MIN_DOMAIN, MAX_DOMAIN)
    const nextDomainY = clamp(this.domainY * factor, MIN_DOMAIN, MAX_DOMAIN)
    if (nextDomain === this.domain && nextDomainY === this.domainY) return
    this.domain = nextDomain
    this.domainY = nextDomainY
    this.viewCenterX = wx + this.domain - (mx / this.width) * 2 * this.domain
    this.viewCenterY = wy - this.domainY + (my / this.height) * 2 * this.domainY
    this.releaseWindowOverride()
    this.updateAutomaticBounds()
    this.drawBackground()
    this.onViewChange({
      domain: this.domain,
      centerX: this.viewCenterX,
      centerY: this.viewCenterY,
      xMin: this.xMin,
      xMax: this.xMax,
      yMin: this.yMin,
      yMax: this.yMax,
    })
  }

  panBy(dxPx, dyPx) {
    this.viewCenterX -= (dxPx * (this.xMax - this.xMin)) / this.width
    this.viewCenterY += (dyPx * (this.yMax - this.yMin)) / this.height
    this.releaseWindowOverride()
    this.updateAutomaticBounds()
    this.drawBackground()
    this.onViewChange({
      domain: this.domain,
      centerX: this.viewCenterX,
      centerY: this.viewCenterY,
      xMin: this.xMin,
      xMax: this.xMax,
      yMin: this.yMin,
      yMax: this.yMax,
    })
  }

  /** Volta ao domínio e ao centro iniciais. `trailLength` etc. não mudam. */
  resetView() {
    this.domain = 4
    this.domainY = 4 / this.aspect
    this.viewCenterX = 0
    this.viewCenterY = 0
    this.releaseWindowOverride()
    this.updateAutomaticBounds()
    this.resetParticles()
    this.drawBackground()
    this.onViewChange({
      domain: this.domain,
      centerX: this.viewCenterX,
      centerY: this.viewCenterY,
      xMin: this.xMin,
      xMax: this.xMax,
      yMin: this.yMin,
      yMax: this.yMax,
    })
  }

  // ------------------------------------------------------------------
  // Enxame
  // ------------------------------------------------------------------

  resetParticles() {
    this.particles = []
    for (let i = 0; i < this.particleCount; i += 1) this.particles.push(new Particle(this))
    this.respawnCount = 0
    // O mapa de ocupação era do enxame antigo.
    this.densityCounts = null
  }

  countRespawn() {
    this.respawnCount += 1
  }

  /**
   * Índice da célula do mapa de ocupação para um ponto de mundo.
   * Fora da janela, `null` — quem chama decide.
   */
  densityIndex(x, y) {
    const counts = this.densityCounts
    if (!counts) return -1
    const cols = this.densityCols
    const rows = this.densityRows
    const fx = (x - (this.viewCenterX - this.domain)) / (2 * this.domain)
    const fy = (this.viewCenterY + this.domainY - y) / (2 * this.domainY)
    if (fx < 0 || fx >= 1 || fy < 0 || fy >= 1) return -1
    const cx = Math.min(cols - 1, Math.floor(fx * cols))
    const cy = Math.min(rows - 1, Math.floor(fy * rows))
    return cy * cols + cx
  }

  /**
   * Mapa de ocupação do enxame em células grosseiras.
   *
   * Existe para responder rápido "este ponto está vazio?": a regra da EDO
   * (`tsSparsePosition`) compara o candidato com TODAS as partículas e todas as
   * caudas — com 60 cometas isso é barato, com 1400 partículas seria meio milhão
   * de contas por quadro. A grade responde a mesma pergunta em O(1) por
   * candidato.
   */
  buildDensityGrid() {
    const cols = DENSITY_COLS
    const rows = Math.max(3, Math.round(cols / Math.max(this.aspect, 0.05)))
    if (!this.densityCounts || this.densityCols !== cols || this.densityRows !== rows) {
      this.densityCols = cols
      this.densityRows = rows
      this.densityCounts = new Uint16Array(cols * rows)
    }
    const counts = this.densityCounts
    counts.fill(0)
    for (const particle of this.particles) {
      const index = this.densityIndex(particle.x, particle.y)
      if (index >= 0) counts[index] += 1
    }
  }

  /** Ocupação somada na vizinhança 3×3, com a célula do ponto valendo triplo. */
  densityAt(x, y) {
    const counts = this.densityCounts
    if (!counts) return 0
    const cols = this.densityCols
    const rows = this.densityRows
    const fx = (x - (this.viewCenterX - this.domain)) / (2 * this.domain)
    const fy = (this.viewCenterY + this.domainY - y) / (2 * this.domainY)
    if (fx < 0 || fx >= 1 || fy < 0 || fy >= 1) return Number.POSITIVE_INFINITY
    const cx = Math.min(cols - 1, Math.floor(fx * cols))
    const cy = Math.min(rows - 1, Math.floor(fy * rows))

    let total = 0
    for (let dy = -1; dy <= 1; dy += 1) {
      const gy = cy + dy
      if (gy < 0 || gy >= rows) continue
      for (let dx = -1; dx <= 1; dx += 1) {
        const gx = cx + dx
        if (gx < 0 || gx >= cols) continue
        total += counts[gy * cols + gx] * (dx === 0 && dy === 0 ? 3 : 1)
      }
    }
    return total
  }

  /** Marca a célula do ponto: dois nascimentos no mesmo quadro não se empilham. */
  markDensity(x, y) {
    const counts = this.densityCounts
    if (!counts) return
    const index = this.densityIndex(x, y)
    if (index >= 0) counts[index] += 1
  }

  /**
   * Onde uma partícula nasce.
   *
   * No povoamento inicial, uniforme no domínio visível. Depois disso, entre
   * `SPAWN_CANDIDATES` sorteios, o ponto MAIS VAZIO — é o que mantém a figura
   * cheia de vida: um campo com atrator varre tudo para uma órbita, e sem esta
   * regra o enxame inteiro acaba empilhado nela, com o resto da tela parado.
   * Mesma ideia da EDO (`tsSparsePosition`), com a grade no lugar da varredura.
   *
   * @returns {[number, number]}
   */
  spawnPosition(initial = false) {
    const randomX = () => this.viewCenterX + (Math.random() * 2 - 1) * this.domain
    const randomY = () => this.viewCenterY + (Math.random() * 2 - 1) * this.domainY

    if (initial || !this.densityCounts) return [randomX(), randomY()]

    let bestX = randomX()
    let bestY = randomY()
    let bestScore = this.densityAt(bestX, bestY)
    for (let i = 1; i < SPAWN_CANDIDATES && bestScore > 0; i += 1) {
      const x = randomX()
      const y = randomY()
      const score = this.densityAt(x, y)
      if (score < bestScore) {
        bestScore = score
        bestX = x
        bestY = y
      }
    }

    this.markDensity(bestX, bestY)
    return [bestX, bestY]
  }

  /** Limpa só a tinta das trilhas, mantendo as partículas onde estão. */
  clearTrails() {
    if (!this.ctxParticles) return
    this.ctxParticles.save()
    this.ctxParticles.setTransform(1, 0, 0, 1, 0, 0)
    this.ctxParticles.clearRect(0, 0, this.canvasParticles.width, this.canvasParticles.height)
    this.ctxParticles.restore()
    // A camada ficou vazia: o que estiver em cena (trilhas ou linhas) tem de ser
    // pintado de novo.
    this.streamlineBlitted = false
  }

  /** Limpar = trilhas fora e enxame redistribuído (o botão do mockup). */
  clearAll() {
    this.clearTrails()
    this.resetParticles()
    if (this.useStreamlines) this.renderStreamlines()
    this.emitStats()
  }

  setPaused(paused) {
    if (this.isPaused === paused) return
    this.isPaused = paused
    this.onPausedChange(paused)
  }

  /** Avança exatamente um quadro; só faz sentido com a animação pausada. */
  stepFrame() {
    if (!this.isPaused) return
    this.stepSimulation(1 / (this.targetFps || 30))
  }

  // ------------------------------------------------------------------
  // Laço
  // ------------------------------------------------------------------

  loop(now) {
    if (this.destroyed) return

    const frameInterval = 1000 / (this.targetFps || 30)
    const elapsed = now - this.lastRenderTimestamp
    if (this.powerSaveMode && this.lastRenderTimestamp && elapsed < frameInterval - 2) return

    const dt = this.lastRenderTimestamp ? clamp((now - this.lastRenderTimestamp) / 1000, 0.001, MAX_STEP_SECONDS) : 1 / 60
    this.lastRenderTimestamp = now

    this.frameCount += 1
    if (this.frameCount % 10 === 0) {
      const measured = dt > 0 ? Math.round(1 / dt) : this.targetFps
      this.fps = Number.isFinite(measured) ? clamp(measured, 1, 240) : this.targetFps
      this.onFps(this.fps)
    }

    if (!this.isPaused) this.stepSimulation(dt)
  }

  /** Um quadro: desbota a trilha, integra o enxame, pinta os rastros. */
  stepSimulation(dt) {
    const ctx = this.ctxParticles
    if (!ctx) return

    // Nas linhas de corrente não há o que animar: elas são estáticas e só
    // precisam ser repintadas quando o desenho muda (o motor evita até o
    // `drawImage` quando nada mudou).
    if (this.useStreamlines) {
      this.renderStreamlines()
      if (this.frameCount % 15 === 0) this.emitStats()
      return
    }

    ctx.globalCompositeOperation = 'destination-out'
    ctx.fillStyle = `rgba(0, 0, 0, ${Math.max(MIN_TRAIL_ALPHA, 1 - this.trailLength)})`
    ctx.fillRect(0, 0, this.width, this.height)
    ctx.globalCompositeOperation = 'source-over'

    // O mapa de ocupação é do enxame COMO ELE ESTÁ, medido antes de andar: é
    // contra ele que cada renascimento procura o ponto mais vazio do quadro.
    this.buildDensityGrid()

    let maxSpeed = 0
    for (const particle of this.particles) {
      particle.step(dt)
      if (particle.speed > maxSpeed) maxSpeed = particle.speed
    }

    const speedRef = clamp(maxSpeed, SPEED_REF_MIN, SPEED_REF_MAX)

    // Um segmento por partícula (o rastro é o caminho andado, não um ponto), em
    // faixas de velocidade: 1400 trocas de `strokeStyle` por quadro viram 8.
    const buckets = this.speedBuckets || (this.speedBuckets = [])
    for (let i = 0; i < SPEED_BUCKETS; i += 1) {
      if (buckets[i]) buckets[i].length = 0
      else buckets[i] = []
    }

    for (const particle of this.particles) {
      const norm = clamp((particle.speed || 0) / speedRef, 0, 1)
      const index = Math.min(SPEED_BUCKETS - 1, Math.floor(norm * SPEED_BUCKETS))
      const [x1, y1] = this.worldToPx(particle.prevX, particle.prevY)
      const [x2, y2] = this.worldToPx(particle.x, particle.y)
      if ((x1 < 0 && x2 < 0) || (x1 > this.width && x2 > this.width)) continue
      if ((y1 < 0 && y2 < 0) || (y1 > this.height && y2 > this.height)) continue
      const coords = buckets[index]
      coords.push(x1, y1, x2, y2)
    }

    ctx.lineWidth = 1.3
    ctx.lineCap = 'round'
    for (let index = 0; index < SPEED_BUCKETS; index += 1) {
      const coords = buckets[index]
      if (!coords.length) continue
      const norm = (index + 0.5) / SPEED_BUCKETS
      const [r, g, b] = getPaletteColor(this.palette, norm)
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(0.3 + 0.6 * norm).toFixed(2)})`
      ctx.beginPath()
      for (let i = 0; i < coords.length; i += 4) {
        ctx.moveTo(coords[i], coords[i + 1])
        ctx.lineTo(coords[i + 2], coords[i + 3])
      }
      ctx.stroke()
    }

    if (this.frameCount % 15 === 0) {
      this.emitStats()
    }
  }

  /**
   * Aviso de estatística. Leva os DOIS números (enxame e linhas) porque quem
   * desenha o rodapé é a view, e é ela que sabe qual dos dois está em cena.
   */
  emitStats() {
    this.onStats({
      particles: this.particles.length,
      respawns: this.respawnCount,
      streamlines: this.streamlineCount,
    })
  }

  // ------------------------------------------------------------------
  // Linhas de corrente (Jobard–Lefer) — estáticas, no lugar do enxame
  // ------------------------------------------------------------------

  /** O que muda o desenho das linhas: tamanho, janela, campo, escala e paleta. */
  streamlineCacheKey() {
    return [
      Math.round(this.width),
      Math.round(this.height),
      this.viewCenterX.toFixed(4),
      this.viewCenterY.toFixed(4),
      this.domain.toFixed(4),
      this.domainY.toFixed(4),
      this.dpr,
      this.palette,
      this.exprs.join('|'),
    ].join(',')
  }

  /**
   * Liga/desliga as linhas de corrente, no lugar do enxame animado.
   *
   * As duas leituras do MESMO fluxo: as partículas mostram o movimento, as
   * linhas mostram a geometria. Somadas, o rastro de uma suja a outra — por isso
   * uma substitui a outra, como na EDO (`useJobardLefer`).
   */
  setStreamlines(enabled) {
    const next = Boolean(enabled)
    if (this.useStreamlines === next) return
    this.useStreamlines = next
    this.streamlineBlitted = false
    // A camada de cima é a mesma: o que estava lá (trilhas ou linhas) sai.
    this.clearTrails()
    if (next) this.renderStreamlines()
    else {
      this.resetParticles()
      this.drawBackground()
    }
    this.onLegendChange(this.legendModel())
    this.emitStats()
  }

  /**
   * Integra as linhas UMA vez e guarda o resultado rasterizado.
   *
   * Refazer só quando o desenho mudaria — tamanho, janela, campo ou paleta — é o
   * que torna a opção barata: por quadro não há integração nenhuma, no máximo um
   * `drawImage`.
   */
  rebuildStreamlinesIfNeeded() {
    if (!this.fnP || !this.fnQ || this.width <= 1) return
    const key = this.streamlineCacheKey()
    if (key === this.streamlineKey && this.streamlineCanvas) return

    const width = Math.max(1, Math.round(this.width))
    const height = Math.max(1, Math.round(this.height))

    // O campo vira pixels componente a componente: a caixa não é quadrada em
    // unidades de mundo, e alimentar (u, v) cru cisalharia todas as linhas.
    const sx = width / (2 * this.domain)
    const sy = height / (2 * this.domainY)

    const fieldAt = (px, py) => {
      const x = this.viewCenterX - this.domain + (px / width) * 2 * this.domain
      const y = this.viewCenterY + this.domainY - (py / height) * 2 * this.domainY
      const [u, v] = this.evalField(x, y)
      if (!Number.isFinite(u) || !Number.isFinite(v)) return null
      return [u * sx, -v * sy] // no canvas o y cresce para baixo
    }

    const lines = computeEvenlySpacedStreamlines({
      width,
      height,
      dSep: STREAMLINE_SEPARATION_PX,
      dTestRatio: 0.5,
      stepSize: STREAMLINE_SEPARATION_PX * 0.25,
      fieldAt,
      maxLines: STREAMLINE_MAX_LINES,
    })

    const canvas = this.streamlineCanvas || (this.streamlineCanvas = this.doc.createElement('canvas'))
    const dpr = this.dpr
    const deviceWidth = Math.round(width * dpr)
    const deviceHeight = Math.round(height * dpr)
    if (canvas.width !== deviceWidth || canvas.height !== deviceHeight) {
      canvas.width = deviceWidth
      canvas.height = deviceHeight
    }
    const ctx = canvas.getContext('2d')
    // Sem contexto 2D não há o que rasterizar (jsdom sem `canvas`, por exemplo):
    // a camada de cima fica como estava em vez de a figura inteira quebrar.
    if (!ctx) return
    // Rasteriza na resolução do dispositivo: a linha sai fina e nítida em tela
    // retina, e continua sendo 1,3 px de CSS no desenho.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = STREAMLINE_WIDTH

    for (const points of lines) {
      // A cor sai da velocidade no MEIO da linha: sem o movimento das
      // partículas, é a cor que continua dizendo onde o campo é forte.
      const mid = Math.floor(points.length / 4) * 2
      const [u, v] = this.evalField(
        this.viewCenterX - this.domain + (points[mid] / width) * 2 * this.domain,
        this.viewCenterY + this.domainY - (points[mid + 1] / height) * 2 * this.domainY
      )
      const norm = clamp(
        Math.atan(Math.hypot(u, v) / STREAMLINE_SPEED_SCALE) / (Math.PI * 0.45),
        0,
        1
      )
      const [r, g, b] = getPaletteColor(this.palette, norm)
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(0.45 + 0.5 * norm).toFixed(2)})`
      ctx.beginPath()
      ctx.moveTo(points[0], points[1])
      for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1])
      ctx.stroke()
    }

    this.streamlineKey = key
    this.streamlineCount = lines.length
  }

  /** Pinta as linhas na camada de partículas, que fica acima do fundo. */
  renderStreamlines() {
    const ctx = this.ctxParticles
    if (!ctx) return
    const key = this.streamlineCacheKey()
    if (this.streamlineBlitted && key === this.streamlineKey) return

    this.rebuildStreamlinesIfNeeded()
    ctx.save()
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    ctx.clearRect(0, 0, this.width, this.height)
    if (this.streamlineCanvas) {
      ctx.drawImage(this.streamlineCanvas, 0, 0, this.width, this.height)
    }
    ctx.restore()
    this.streamlineBlitted = true
  }

  // ------------------------------------------------------------------
  // Camada de fundo: grade, eixos e setas do campo
  // ------------------------------------------------------------------

  drawBackground() {
    const ctx = this.ctxBackground
    if (!ctx || this.width <= 1) return
    const { theme } = this

    ctx.save()
    ctx.fillStyle = theme.bg
    ctx.fillRect(0, 0, this.width, this.height)

    if (this.showGrid) this.drawGrid(ctx)
    if (this.showFieldLines && this.fnP && this.fnQ) this.drawFieldArrows(ctx)
    this.drawAxes(ctx)
    ctx.restore()
  }

  drawGrid(ctx) {
    ctx.strokeStyle = this.theme.gridLine
    ctx.lineWidth = 1
    for (let i = 0; i <= GRID_DIVISIONS; i += 1) {
      const px = Math.round((i / GRID_DIVISIONS) * this.width) + 0.5
      const py = Math.round((i / GRID_DIVISIONS) * this.height) + 0.5
      ctx.beginPath()
      ctx.moveTo(px, 0)
      ctx.lineTo(px, this.height)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(0, py)
      ctx.lineTo(this.width, py)
      ctx.stroke()
    }
  }

  /**
   * Setas do campo estático, coloridas pela intensidade em escala logarítmica.
   *
   * A escala é log porque o módulo do campo varia ordens de grandeza entre um
   * ponto longe da origem e um perto de um polo; em escala linear, tudo o que
   * não está colado na singularidade sairia na primeira cor da paleta.
   *
   * A escolha do log também é do mockup, assim como o alfa.
   */
  drawFieldArrows(ctx) {
    const columns = Math.max(2, Math.round(this.fieldDensity))
    // Células QUADRADAS: o número de linhas acompanha o formato da caixa, senão
    // as setas sairiam esticadas no eixo mais longo.
    const rows = Math.max(2, Math.round((columns * this.height) / this.width))
    const cellW = this.width / columns
    const cellH = this.height / rows
    const arrowLength = Math.min(cellW, cellH) * 0.62

    const samples = []
    let maxMagnitude = 1e-9
    for (let i = 0; i < columns; i += 1) {
      for (let j = 0; j < rows; j += 1) {
        const [wx, wy] = this.pxToWorld((i + 0.5) * cellW, (j + 0.5) * cellH)
        const [u, v] = this.evalField(wx, wy)
        const magnitude = Math.hypot(u, v)
        if (Number.isFinite(magnitude) && magnitude > maxMagnitude) maxMagnitude = magnitude
        samples.push({ px: (i + 0.5) * cellW, py: (j + 0.5) * cellH, u, v, magnitude })
      }
    }

    const logMax = Math.log(1 + maxMagnitude)
    ctx.lineWidth = 1.3
    ctx.lineCap = 'round'
    for (const sample of samples) {
      if (!(sample.magnitude > 1e-9)) continue
      const ux = sample.u / sample.magnitude
      const uy = sample.v / sample.magnitude
      const norm = logMax > 0 ? clamp(Math.log(1 + sample.magnitude) / logMax, 0, 1) : 0
      const [r, g, b] = getPaletteColor(this.palette, norm)
      this.drawArrow(ctx, sample.px, sample.py, ux, -uy, arrowLength, `rgba(${r},${g},${b},${FIELD_ARROW_ALPHA})`)
    }
  }

  drawArrow(ctx, px, py, ux, uy, length, color) {
    const headX = px + (ux * length) / 2
    const headY = py + (uy * length) / 2
    const tailX = px - (ux * length) / 2
    const tailY = py - (uy * length) / 2

    ctx.strokeStyle = color
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(tailX, tailY)
    ctx.lineTo(headX, headY)
    ctx.stroke()

    const headSize = Math.min(length * 0.4, 5)
    const angle = Math.atan2(uy, ux)
    ctx.beginPath()
    ctx.moveTo(headX, headY)
    ctx.lineTo(headX - headSize * Math.cos(angle - 0.4), headY - headSize * Math.sin(angle - 0.4))
    ctx.lineTo(headX - headSize * Math.cos(angle + 0.4), headY - headSize * Math.sin(angle + 0.4))
    ctx.closePath()
    ctx.fill()
  }

  /**
   * Eixos e numeração.
   *
   * As linhas ficam no zero de mundo; quando o zero sai da janela, os rótulos
   * encostam na borda em vez de sumir — sem eles a figura vira um borrão de
   * setas sem escala nenhuma.
   */
  drawAxes(ctx) {
    const [originX, originY] = this.worldToPx(0, 0)
    const axisY = clamp(originY, 0, this.height)
    const axisX = clamp(originX, 0, this.width)

    ctx.strokeStyle = this.theme.gridLineStrong
    ctx.lineWidth = 1
    if (originY >= 0 && originY <= this.height) {
      ctx.beginPath()
      ctx.moveTo(0, Math.round(originY) + 0.5)
      ctx.lineTo(this.width, Math.round(originY) + 0.5)
      ctx.stroke()
    }
    if (originX >= 0 && originX <= this.width) {
      ctx.beginPath()
      ctx.moveTo(Math.round(originX) + 0.5, 0)
      ctx.lineTo(Math.round(originX) + 0.5, this.height)
      ctx.stroke()
    }

    ctx.fillStyle = this.theme.axisText
    ctx.font = '11px Inter, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'

    const stepX = niceStep(this.domain * 2, 5)
    const firstX = Math.ceil((this.viewCenterX - this.domain) / stepX) * stepX
    for (let value = firstX; value <= this.viewCenterX + this.domain; value += stepX) {
      if (Math.abs(value) < stepX * 0.01) continue
      const [px] = this.worldToPx(value, 0)
      if (px < 14 || px > this.width - 14) continue
      const py = clamp(axisY + 4, 0, this.height - 14)
      ctx.fillText(this.formatTick(value, stepX), px, py)
    }

    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    const stepY = niceStep(this.domainY * 2, 5)
    const firstY = Math.ceil((this.viewCenterY - this.domainY) / stepY) * stepY
    for (let value = firstY; value <= this.viewCenterY + this.domainY; value += stepY) {
      if (Math.abs(value) < stepY * 0.01) continue
      const [, py] = this.worldToPx(0, value)
      if (py < 12 || py > this.height - 12) continue
      const px = clamp(axisX - 5, 18, this.width)
      ctx.fillText(this.formatTick(value, stepY), px, py)
    }
  }

  formatTick(value, step) {
    const decimals = step < 1 ? Math.min(3, Math.ceil(-Math.log10(step))) : 0
    return Number(value.toFixed(decimals)).toString()
  }

  // ------------------------------------------------------------------
  // Gestos: roda dá zoom ancorado no cursor, Shift+arrastar move
  // ------------------------------------------------------------------

  setupCanvasInteraction() {
    const surface = this.host
    if (!surface || typeof surface.addEventListener !== 'function') return

    const localPoint = (event) => {
      const rect = this.canvasParticles.getBoundingClientRect()
      return [event.clientX - rect.left, event.clientY - rect.top]
    }

    const onWheel = (event) => {
      event.preventDefault()
      const [mx, my] = localPoint(event)
      this.zoomAt(mx, my, event.deltaY < 0 ? 0.9 : 1.1)
    }

    const onPointerDown = (event) => {
      if (!event.shiftKey && event.button !== 1) return
      if (event.button === 1) event.preventDefault() // sem autoscroll do botão do meio
      this.panGesture = { pointerId: event.pointerId, x: event.clientX, y: event.clientY }
      surface.classList.add('is-panning')
      try {
        surface.setPointerCapture?.(event.pointerId)
      } catch {
        /* sem captura o pan ainda funciona; só perde o ponteiro fora da figura */
      }
    }

    const onPointerMove = (event) => {
      const gesture = this.panGesture
      if (!gesture || gesture.pointerId !== event.pointerId) return
      this.panBy(event.clientX - gesture.x, event.clientY - gesture.y)
      gesture.x = event.clientX
      gesture.y = event.clientY
    }

    const endPan = (event) => {
      const gesture = this.panGesture
      if (!gesture) return
      this.panGesture = null
      surface.classList.remove('is-panning')
      if (event && surface.hasPointerCapture?.(gesture.pointerId)) {
        try {
          surface.releasePointerCapture(gesture.pointerId)
        } catch {
          /* já solto */
        }
      }
    }

    // Teclado no DOCUMENTO do host, não no window global: numa apresentação
    // existem várias figuras, e cada uma levar o Espaço de todas seria um bug.
    const onKeyDown = (event) => {
      if (event.target && /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)) return
      if (!this.host.isConnected) return
      if (event.code === 'Space') {
        event.preventDefault()
        this.setPaused(!this.isPaused)
      }
    }

    surface.addEventListener('wheel', onWheel, { passive: false })
    surface.addEventListener('pointerdown', onPointerDown)
    surface.addEventListener('pointermove', onPointerMove)
    surface.addEventListener('pointerup', endPan)
    surface.addEventListener('pointercancel', endPan)
    this.doc.addEventListener('keydown', onKeyDown)

    this.teardownInteraction = () => {
      surface.removeEventListener('wheel', onWheel)
      surface.removeEventListener('pointerdown', onPointerDown)
      surface.removeEventListener('pointermove', onPointerMove)
      surface.removeEventListener('pointerup', endPan)
      surface.removeEventListener('pointercancel', endPan)
      this.doc.removeEventListener('keydown', onKeyDown)
    }
  }
}
