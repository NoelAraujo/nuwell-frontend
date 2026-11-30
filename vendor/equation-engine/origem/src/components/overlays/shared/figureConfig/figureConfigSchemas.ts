/**
 * figureConfigSchemas.ts — declarative description of each figure's settings.
 *
 * One schema per figure type drives buildFigureConfigModal (and its React
 * wrapper), so the runtime (slides) and the React overlays render the exact same
 * "Configurações" UI from a single definition. i18n keys match the ones already
 * used by PlotView/HeatmapView and the runtime modals; the `label` is the
 * Portuguese fallback passed to `t(i18nKey, label)`.
 */

export type ConfigFieldType = 'checkbox' | 'text' | 'number' | 'palette' | 'range' | 'choice'

/**
 * Semântica do campo numérico de eixo. O rótulo da UI e o motor usam essa
 * declaração para decidir o que fazer com o valor:
 *
 * - `window`: enquadrar a visualização (Plotly `xaxis.range` etc.). NÃO recorta
 *   a amostra — é o que as 2D explícitas pedem. Vazio = automático.
 * - `domain`: recortar a amostra (substitui o `candidate.domain` declarado pela
 *   equação). Vazio = automático.
 *
 * A confusão dos dois é o que o veredito do `W6.7` apontou como o custo pago
 * 15 vezes: campo genérico sem declaração = rótulo mentiroso.
 */
export type AxisSemantics = 'window' | 'domain'

export interface ConfigField {
  key: string
  type: ConfigFieldType
  i18nKey: string
  /** Fallback label (Portuguese). */
  label: string
  /** Text fields only. */
  placeholderI18nKey?: string
  placeholder?: string
  /** Range fields only. */
  min?: number
  max?: number
  step?: number
  /** Range fields only — appended to the live value readout (e.g. 'px'). */
  unit?: string
  /** Choice fields only. */
  choices?: Array<{ value: string; i18nKey: string; label: string }>
  /**
   * Linha explicativa sob o rótulo, para uma opção cujo nome não se explica
   * sozinho (o que exatamente "Jobard-Lefer" troca por quê).
   */
  hintI18nKey?: string
  hint?: string
  /**
   * Em quais modos de visualização o campo aparece. Ausente = sempre. Existe
   * porque metade das opções do campo vetorial só faz sentido num dos painéis,
   * e mostrar as duas metades juntas sugere efeitos que não acontecem.
   */
  modes?: string[]
  /**
   * Onde a figura precisa estar para o campo fazer sentido. `'inline'` é a
   * figura dentro do slide, `'overlay'` é a janela flutuante. Ausente = nos
   * dois. A posição da equação, por exemplo, só existe no slide: no overlay
   * não há equação ao lado da figura para posicionar.
   */
  contexts?: Array<'inline' | 'overlay'>
  /**
   * Semântica do controle de eixo: 'window' enquadra o desenho, 'domain'
   * recorta a amostra. Ausente para campos que não controlam eixos. O motor
   * usa essa declaração para escolher o que fazer com o valor digitado.
   */
  semantics?: AxisSemantics
}

export interface FigureConfigSchema {
  titleI18nKey: string
  title: string
  fields: ConfigField[]
}

// ── All plot config fields as a single source of truth ──

const ALL_PLOT_FIELDS: ConfigField[] = [
  {
    key: 'showTitle',
    type: 'checkbox',
    i18nKey: 'slides.plotShowTitleLabel',
    label: 'Mostrar Título da Figura',
  },
  {
    key: 'showGrid',
    type: 'checkbox',
    i18nKey: 'slides.plotShowGridLabel',
    label: 'Mostrar Grade de Fundo',
  },
  {
    key: 'showSurfaceGrid',
    type: 'checkbox',
    i18nKey: 'slides.plotShowSurfaceGridLabel',
    label: 'Mostrar Grade sobre a Superfície',
  },
  {
    key: 'showAxisLabels',
    type: 'checkbox',
    i18nKey: 'slides.plotShowAxisLabelsLabel',
    label: 'Mostrar Numeração dos Eixos',
  },
  {
    key: 'showLegend',
    type: 'checkbox',
    i18nKey: 'slides.plotShowLegendLabel',
    label: 'Mostrar Legenda da Figura',
  },
  {
    key: 'showColorbar',
    type: 'checkbox',
    i18nKey: 'slides.plotShowColorbarLabel',
    label: 'Mostrar Escala de Cores (Colormap)',
  },
  {
    key: 'enforce1to1',
    type: 'checkbox',
    i18nKey: 'slides.plotEnforce1to1Label',
    label: 'Manter Proporção 1:1 dos Eixos',
  },
  {
    key: 'palette',
    type: 'palette',
    i18nKey: 'slides.plotColorSchemeLabel',
    label: 'Esquema de Cores do Gráfico',
  },
]

/**
 * Domínio explícito da malha (mín-máx nos DOIS eixos) das figuras amostradas
 * num plano.
 *
 * O motor sempre teve um domínio automático: o que a própria equação declara
 * (`z = x^2 - y^2, x \in [0,1]`) ou o ±5 padrão de `buildSurfaceGrid`. Estes
 * quatro campos deixam o professor FIXAR o recorte sem reescrever a equação —
 * é o que permite enquadrar a parte interessante da superfície (um selim perto
 * da origem, uma vizinhança de um ponto) sem mudar o que o slide diz.
 *
 * Os rótulos usam os nomes REAIS das variáveis (`u`, `v`, `theta`…): a mesma
 * malha serve `z = f(u, v)`, e "X mínimo" ali apontaria para o eixo errado.
 * Vazio = automático. Preencher só um lado do par não muda nada: o motor exige
 * um intervalo fechado com máximo > mínimo.
 */
function buildDomainFields(
  vars: string[],
  tr: (key: string, fallback: string) => string,
  axes: 'xy' | 'xyz' = 'xy'
): ConfigField[] {
  const var1 = vars[0] || 'x'
  const var2 = vars[1] || 'y'
  const var3 = vars[2] || 'z'
  const minWord = tr('slides.plotDomainMinWord', 'mínimo')
  const maxWord = tr('slides.plotDomainMaxWord', 'máximo')
  const auto = tr('slides.plotDomainAutoPlaceholder', 'auto')
  const hint = tr(
    'slides.plotDomainHint',
    'Os quatro campos fixam o recorte da malha. Em branco, vale o domínio da equação ou o padrão ±5.'
  )
  // `i18nKey: ''` é proposital: `t('')` devolve a própria chave, então o modal
  // cai no rótulo já montado aqui — com o nome da variável e no idioma ativo.
  const fields: ConfigField[] = [
    {
      key: 'domainXMin',
      type: 'number',
      i18nKey: '',
      label: `${var1} ${minWord}`,
      placeholder: auto,
      hint,
      semantics: 'domain',
    },
    {
      key: 'domainXMax',
      type: 'number',
      i18nKey: '',
      label: `${var1} ${maxWord}`,
      placeholder: auto,
      semantics: 'domain',
    },
    {
      key: 'domainYMin',
      type: 'number',
      i18nKey: '',
      label: `${var2} ${minWord}`,
      placeholder: auto,
      semantics: 'domain',
    },
    {
      key: 'domainYMax',
      type: 'number',
      i18nKey: '',
      label: `${var2} ${maxWord}`,
      placeholder: auto,
      semantics: 'domain',
    },
  ]
  if (axes === 'xyz') {
    fields.push(
      {
        key: 'domainZMin',
        type: 'number',
        i18nKey: '',
        label: `${var3} ${minWord}`,
        placeholder: auto,
        semantics: 'domain',
      },
      {
        key: 'domainZMax',
        type: 'number',
        i18nKey: '',
        label: `${var3} ${maxWord}`,
        placeholder: auto,
        semantics: 'domain',
      }
    )
  }
  return fields
}

/**
 * Janela de visualização (mín-máx dos eixos exibidos) das 2D explícitas.
 *
 * Diferente do domínio: aqui o valor digitado SÓ enquadra o Plotly (`xaxis.range`),
 * não recorta a amostra — é o que `line_2d`, `polar`, `parametric_2d`, `heatmap`,
 * `linear_constraint`, `feasible-region`, `ode-field`, `ode_1st_order`,
 * `ode_2nd_order` pedem. Os rótulos também usam as variáveis da equação
 * (`θ`, `t`) — `parametric_2d` continua exibindo o plano (x,y), e a janela é
 * em X/Y, não em T (o T é o parâmetro interno da curva).
 *
 * Vazio = automático (a janela do Plotly decide). Os campos Z só aparecem em
 * famílias que têm plano 3D exibido (`parametric_3d`, `vector_field_3d`).
 */
function buildWindowFields(
  vars: string[],
  tr: (key: string, fallback: string) => string,
  axes: 'xy' | 'xyz' = 'xy'
): ConfigField[] {
  const var1 = vars[0] || 'x'
  const var2 = vars[1] || 'y'
  const var3 = vars[2] || 'z'
  const minWord = tr('slides.plotWindowMinWord', 'mínimo')
  const maxWord = tr('slides.plotWindowMaxWord', 'máximo')
  const auto = tr('slides.plotWindowAutoPlaceholder', 'auto')
  const hint = tr(
    'slides.plotWindowHint',
    'Os campos enquadram o eixo exibido. Em branco, a figura usa o range automático do Plotly.'
  )
  const fields: ConfigField[] = [
    {
      key: 'windowXMin',
      type: 'number',
      i18nKey: '',
      label: `${var1} ${minWord}`,
      placeholder: auto,
      hint,
      semantics: 'window',
    },
    {
      key: 'windowXMax',
      type: 'number',
      i18nKey: '',
      label: `${var1} ${maxWord}`,
      placeholder: auto,
      semantics: 'window',
    },
    {
      key: 'windowYMin',
      type: 'number',
      i18nKey: '',
      label: `${var2} ${minWord}`,
      placeholder: auto,
      semantics: 'window',
    },
    {
      key: 'windowYMax',
      type: 'number',
      i18nKey: '',
      label: `${var2} ${maxWord}`,
      placeholder: auto,
      semantics: 'window',
    },
  ]
  if (axes === 'xyz') {
    fields.push(
      {
        key: 'windowZMin',
        type: 'number',
        i18nKey: '',
        label: `${var3} ${minWord}`,
        placeholder: auto,
        semantics: 'window',
      },
      {
        key: 'windowZMax',
        type: 'number',
        i18nKey: '',
        label: `${var3} ${maxWord}`,
        placeholder: auto,
        semantics: 'window',
      }
    )
  }
  return fields
}

/**
 * Famílias cuja malha é amostrada num plano (superfícies, mapa de contorno,
 * superfície paramétrica). Recebem os 4 campos de DOMAIN (recortam a grade).
 *
 * O motor `buildSurfaceGrid` / `resolveSettingsDomain` cuida do override do
 * `candidate.domain`. Famílias só de domínio 1D (curvas paramétricas) usam
 * `domainXMin/Max` mapeado para o único eixo de amostragem — é o que o motor
 * já trata.
 *
 * `parametric_2d` foi colocada nas 2D explícitas (window) pelo cartão: o
 * parâmetro t é interno, o que se enquadra é o plano (x,y) exibido. `parametric_3d`
 * fica aqui — o motor resamplinga a curva no novo domínio de t.
 */
export const SURFACE_DOMAIN_TYPES = new Set([
  'surface_3d',
  'surface_3d_pm',
  'contour_map',
  'parametric_surface_3d',
  'parametric_3d',
  // `pde_heat` lê `domainX*` (espaço) e `domainY*` (tempo) — quatro campos,
  // não seis. Os campos vetoriais usam os mesmos campos para recortar a
  // grade de amostragem; o 3D acrescenta o par de Z.
  'pde_heat',
  'vector_field_2d',
  'vector_field_3d',
])

/** Famílias 3D com domínio adicional em Z (campo vetorial). */
export const DOMAIN_3D_TYPES = new Set(['vector_field_3d'])

/**
 * Famílias 2D explícitas (window): enquadram o Plotly sem recortar a amostra.
 * Inclui as 2D explícitas que o motor do basic-plots/Plotly atende.
 *
 * `heatmap` foi REMOVIDA deste conjunto na onda B do W6.8: o renderizador é
 * grade HTML (`HeatmapContainer.tsx`) ou `Plotly type:'heatmap'` com eixos
 * cell-index desligados — não há range de x/y para enquadrar, e adicionar o
 * campo seria o "digitei e não mudou nada" que o veredito do W6.7 apontou
 * como o custo pago 15 vezes. A janela do heatmap continua inexistente; o
 * usuário enquadra visualmente pelo zoom da figura.
 */
export const WINDOW_2D_TYPES = new Set([
  'explicit_2d',
  'line_2d',
  'polar',
  'parametric_2d',
  'linear_constraint',
  'ode_1st_order',
  'ode_2nd_order',
  'ode-field',
  'feasible-region',
  'definite_integral',
  'indefinite_integral',
])

/**
 * Famílias 3D cuja janela de visualização também tem Z.
 * Campos vetoriais ficam fora: os três eixos são domínio de amostragem, não
 * janela, porque a grade de cones é construída a partir desses limites.
 */
export const WINDOW_3D_TYPES = new Set<string>()

const THREE_D_ASPECT_OVERRIDE: Record<string, Partial<ConfigField>> = {
  enforce1to1: {
    label: 'Manter proporção 1:1:1 dos eixos (esfera redonda)',
    hint: 'Desligado, a caixa assume o formato do quadro e a figura estica para preenchê-lo (distorção proposital).',
  },
}

export const PLOT_FIELD_KEYS_BY_TYPE: Record<string, string[]> = {
  // 2D curves, polar, parametric 2D — multiple curves possible, so legend; no colormap/3D options
  explicit_2d: ['showTitle', 'showGrid', 'showAxisLabels', 'showLegend', 'enforce1to1'],
  line_2d: ['showTitle', 'showGrid', 'showAxisLabels', 'showLegend', 'enforce1to1'],
  polar: ['showTitle', 'showGrid', 'showAxisLabels', 'showLegend', 'enforce1to1'],
  parametric_2d: ['showTitle', 'showGrid', 'showAxisLabels', 'showLegend', 'enforce1to1'],
  // ODEs — directional field + solution curves (e.g. several initial conditions): legend; no colormap/3D
  ode_1st_order: ['showTitle', 'showGrid', 'showAxisLabels', 'showLegend', 'enforce1to1'],
  ode_2nd_order: ['showTitle', 'showGrid', 'showAxisLabels', 'showLegend', 'enforce1to1'],
  // 2D vector field — single field, legend disabled in engine; no colormap
  vector_field_2d: ['showTitle', 'showGrid', 'showAxisLabels', 'enforce1to1'],
  // Integrals — curve + shaded area traces: legend; no colormap, no 3D
  definite_integral: ['showTitle', 'showGrid', 'showAxisLabels', 'showLegend', 'enforce1to1'],
  indefinite_integral: ['showTitle', 'showGrid', 'showAxisLabels', 'showLegend', 'enforce1to1'],
  // 3D surfaces — surface grid + colormap + aspecto. Em 3D o `enforce1to1` troca
  // `'data'` (1:1:1, esfera redonda) por `'cube'` (estica até preencher a caixa).
  surface_3d: ['showTitle', 'showGrid', 'showSurfaceGrid', 'showAxisLabels', 'showColorbar', 'enforce1to1', 'palette'],
  surface_3d_pm: ['showTitle', 'showGrid', 'showSurfaceGrid', 'showAxisLabels', 'showColorbar', 'enforce1to1', 'palette'],
  parametric_3d: ['showTitle', 'showGrid', 'showSurfaceGrid', 'showAxisLabels', 'showColorbar', 'enforce1to1', 'palette'],
  parametric_surface_3d: ['showTitle', 'showGrid', 'showSurfaceGrid', 'showAxisLabels', 'showColorbar', 'enforce1to1', 'palette'],
  vector_field_3d: ['showTitle', 'showGrid', 'showSurfaceGrid', 'showAxisLabels', 'showColorbar', 'enforce1to1', 'palette'],
  // Contour map — colorbar + palette, but no surface grid or 1:1
  contour_map: ['showTitle', 'showGrid', 'showAxisLabels', 'showColorbar', 'palette'],
  // PDE heat diffusion — colormap, no 3D surface grid, no 1:1
  pde_heat: ['showTitle', 'showGrid', 'showAxisLabels', 'showColorbar', 'palette'],
}

/**
 * Ajustes de rótulo por família. O MESMO `enforce1to1` quer dizer coisas
 * diferentes no plano e no espaço, e o rótulo 2D não deixa isso claro:
 *   - 2D: `scaleanchor`/`scaleratio` (1 unidade de X = 1 de Y);
 *   - 3D: `aspectmode` `'data'` (esfera redonda) ↔ `'cube'` (estica até
 *     preencher a caixa, distorcendo de propósito).
 */
const FIELD_OVERRIDES_BY_TYPE: Record<string, Record<string, Partial<ConfigField>>> = {
  surface_3d: THREE_D_ASPECT_OVERRIDE,
  surface_3d_pm: THREE_D_ASPECT_OVERRIDE,
  parametric_3d: THREE_D_ASPECT_OVERRIDE,
  parametric_surface_3d: THREE_D_ASPECT_OVERRIDE,
  vector_field_3d: THREE_D_ASPECT_OVERRIDE,
}

/** Default field keys for unknown plot types — show everything. */
const DEFAULT_PLOT_FIELD_KEYS = ALL_PLOT_FIELDS.map((f) => f.key)

/**
 * Campos que só fazem sentido no OVERLAY flutuante. A figura embutida no slide
 * não tem cabeçalho de equação (o slide já é a equação), então oferecer
 * "Mostrar Título" lá seria uma opção sem efeito.
 */
export const PLOT_OVERLAY_ONLY_FIELDS = new Set(['showTitle'])

export type PlotSchemaContext = 'overlay' | 'inline'

export interface PlotSchemaOptions {
  context?: PlotSchemaContext
  /**
   * Nomes das variáveis independentes do candidato (ex.: `['x','y']` ou
   * `['u','v']`). Só os rótulos do domínio explícito os usam.
   */
  vars?: string[]
  /** Tradutor do consumidor — monta "mínimo"/"máximo" no idioma ativo. */
  t?: (key: string, fallback: string) => string
}

/**
 * Returns a plot schema filtered to only the fields that make sense for the
 * given candidate type and context. Unrecognised types get the full set.
 */
export function getPlotSchemaForType(
  type: string | undefined,
  options: PlotSchemaOptions = {}
): FigureConfigSchema {
  const { context = 'overlay', vars, t } = options
  const keys = (type && PLOT_FIELD_KEYS_BY_TYPE[type]) || DEFAULT_PLOT_FIELD_KEYS
  const overrides = (type && FIELD_OVERRIDES_BY_TYPE[type]) || {}
  const fieldMap = new Map(ALL_PLOT_FIELDS.map((f) => [f.key, f]))
  const fields = keys
    .map((k) => fieldMap.get(k))
    .filter((f): f is ConfigField => Boolean(f))
    .filter((f) => context === 'overlay' || !PLOT_OVERLAY_ONLY_FIELDS.has(f.key))
    .map((f) => ({ ...f, ...(overrides[f.key] || {}) }))
  const tr = t ?? ((_key, fallback) => fallback)
  const varsList = vars ?? ['x', 'y']
  // A semântica do campo é parte do schema: o motor lê `semantics` para decidir
  // se enquadra (window) ou recorta a amostra (domain). Vazio = automático
  // sempre (a UI mostra `auto` como placeholder; o motor trata `''`/inválido
  // como "não fez nada").
  const windowAxes: 'xy' | 'xyz' = type && WINDOW_3D_TYPES.has(type) ? 'xyz' : 'xy'
  const windowFields =
    type && WINDOW_2D_TYPES.has(type)
      ? buildWindowFields(varsList, tr, windowAxes)
      : []
  const domainAxes: 'xy' | 'xyz' = type && DOMAIN_3D_TYPES.has(type) ? 'xyz' : 'xy'
  const domainFields =
    type && SURFACE_DOMAIN_TYPES.has(type)
      ? buildDomainFields(varsList, tr, domainAxes)
      : []
  return {
    titleI18nKey: 'slides.plotConfigTitle',
    title: 'Configurações do Gráfico',
    fields: [...fields, ...windowFields, ...domainFields],
  }
}

/** Full plot schema (all fields) — kept for backward compat / React overlays. */
export const PLOT_SCHEMA: FigureConfigSchema = {
  titleI18nKey: 'slides.plotConfigTitle',
  title: 'Configurações do Gráfico',
  fields: [...ALL_PLOT_FIELDS],
}

/**
 * ⚠️ Este menu **não** tem campo de eixo — decisão de produto (18/09): o overlay do
 * heatmap desenha **matriz** (linhas/colunas de valores), não uma grade amostrada
 * com eixos numéricos, então janela/domínio não se aplicam ali. Não "conserte" isso
 * acrescentando `window*`/`domain*`: seria um campo sem painel para afetar.
 */
export const HEATMAP_SCHEMA: FigureConfigSchema = {
  titleI18nKey: 'slides.heatmapConfigTitle',
  title: 'Configurações do Heatmap',
  fields: [
    {
      key: 'palette',
      type: 'palette',
      i18nKey: 'slides.heatmapPaletteLabel',
      label: 'Paleta de Cores',
    },
    {
      key: 'showZero',
      type: 'checkbox',
      i18nKey: 'slides.heatmapShowZeroLabel',
      label: 'Exibir zero nas células',
    },
    {
      key: 'hideLabels',
      type: 'checkbox',
      i18nKey: 'slides.heatmapHideLabelsLabel',
      label: 'Ocultar números (só cores)',
    },
  ],
}

export const FEASIBLE_SCHEMA: FigureConfigSchema = {
  titleI18nKey: 'slides.feasibleRegionConfigTitle',
  title: 'Configurações da Região Factível',
  fields: [
    {
      key: 'palette',
      type: 'palette',
      i18nKey: 'slides.feasibleRegionPaletteLabel',
      label: 'Paleta de Cores',
    },
    {
      key: 'showLevelCurves',
      type: 'checkbox',
      i18nKey: 'slides.feasibleRegionShowLevelCurvesLabel',
      label: 'Mostrar curvas de nível (iso-Z)',
    },
    {
      key: 'showGradient',
      type: 'checkbox',
      i18nKey: 'slides.feasibleRegionShowGradientLabel',
      label: 'Mostrar vetor gradiente (∇Z)',
    },
    {
      key: 'showLegend',
      type: 'checkbox',
      i18nKey: 'slides.feasibleRegionShowLegendLabel',
      label: 'Mostrar legenda',
    },
    // W6.8-B: os quatro campos de JANELA enquadram os eixos x₁/x₂ do Plotly.
    // Os rótulos usam as variáveis reais da decisão (`x₁`, `x₂` por padrão,
    // substituídas pelo que vier em `vars` no modal). Vazio = automático
    // (Plotly decide a janela sobre `[0, bounds.hi]`).
    {
      key: 'windowXMin',
      type: 'number',
      i18nKey: '',
      label: 'x₁ mínimo',
      placeholder: 'auto',
      semantics: 'window',
    },
    {
      key: 'windowXMax',
      type: 'number',
      i18nKey: '',
      label: 'x₁ máximo',
      placeholder: 'auto',
      semantics: 'window',
    },
    {
      key: 'windowYMin',
      type: 'number',
      i18nKey: '',
      label: 'x₂ mínimo',
      placeholder: 'auto',
      semantics: 'window',
    },
    {
      key: 'windowYMax',
      type: 'number',
      i18nKey: '',
      label: 'x₂ máximo',
      placeholder: 'auto',
      semantics: 'window',
    },
    {
      key: 'lineWidth',
      type: 'range',
      i18nKey: 'slides.feasibleRegionLineWidthLabel',
      label: 'Espessura das linhas',
      min: 1,
      max: 8,
      step: 0.5,
      unit: 'px',
    },
  ],
}

/**
 * Esquema do campo vetorial, filtrado pelos modos que o sistema aceita.
 *
 * Uma EDO de 1ª ordem em seu independente só existe num plano — o plano
 * (indep, dep) JÁ É a curva da solução. Nesse caso o seletor de modo some, em
 * vez de oferecer duas opções que o motor ignora.
 */
export interface OdeVars {
  /** Variável independente da equação: `t` em `dy/dt`, `x` em `dy/dx`. */
  indep: string
  /** Variável dependente — o `y` de `dy/dx`. */
  dep: string
}

const DEFAULT_ODE_VARS: OdeVars = { indep: 't', dep: 'x' }

/**
 * Rótulos dos modos escritos com as variáveis DA EQUAÇÃO.
 *
 * `dy/dx = x^2 - y` não fala de tempo, e chamar seu eixo horizontal de "tempo"
 * — ou a curva y(x) de "retrato de fase" — descreve a figura errada para quem
 * lê. Não há tradução para estas chaves, então o texto abaixo é o que aparece.
 */
function odeModeChoices({ indep, dep }: OdeVars) {
  return [
    {
      value: 'phase',
      i18nKey: 'slides.odeFieldModePhase',
      label: `Retrato de Fase (plano ${dep} × ${dep}′)`,
    },
    {
      value: 'time',
      i18nKey: 'slides.odeFieldModeTime',
      label: `Resposta em ${indep} (${dep}(${indep}) vs ${indep})`,
    },
    {
      value: 'split',
      i18nKey: 'slides.odeFieldModeSplit',
      label: `Lado a Lado (fase × ${indep})`,
    },
  ]
}

export function getOdeFieldSchema(
  availableModes: string[] = ['phase', 'time', 'split'],
  context: 'inline' | 'overlay' = 'inline',
  vars: OdeVars = DEFAULT_ODE_VARS
): FigureConfigSchema {
  const single = availableModes.length <= 1
  const ownFields = ODE_FIELD_SCHEMA.fields
    .filter((field) => !field.contexts || field.contexts.includes(context))
    // Campo cujo modo único já é o modo ativo não precisa de porteiro.
    .filter((field) => !(single && field.key === 'viewMode'))
    .filter((field) => !field.modes || field.modes.some((mode) => availableModes.includes(mode)))
    .map((field) => (single ? { ...field, modes: undefined } : field))
    .map((field) => (field.key === 'viewMode' ? { ...field, choices: odeModeChoices(vars) } : field))
  // Cada painel tem sua própria janela. Para a 1ª ordem não-autônoma, que é
  // travada em `phase`, o plano é precisamente (indep, dep), não (dep, dep′).
  const lockedToPhase = availableModes.length === 1 && availableModes[0] === 'phase'
  const phaseX = lockedToPhase ? vars.indep : vars.dep
  const phaseY = lockedToPhase ? vars.dep : `${vars.dep}′`
  const axisField = (key: string, label: string, modes: string[]): ConfigField => ({
    key,
    type: 'number',
    i18nKey: '',
    label,
    placeholder: 'auto',
    hint: 'Os campos enquadram o eixo exibido. Em branco, a figura usa o range automático.',
    semantics: 'window',
    modes,
  })
  const windowFields: ConfigField[] = [
    axisField('phaseXMin', `${phaseX} mínimo`, ['phase', 'split']),
    axisField('phaseXMax', `${phaseX} máximo`, ['phase', 'split']),
    axisField('phaseYMin', `${phaseY} mínimo`, ['phase', 'split']),
    axisField('phaseYMax', `${phaseY} máximo`, ['phase', 'split']),
    axisField('windowXMin', `${vars.indep} mínimo`, ['time', 'split']),
    axisField('windowXMax', `${vars.indep} máximo`, ['time', 'split']),
    axisField('windowYMin', `${vars.dep} mínimo`, ['time', 'split']),
    axisField('windowYMax', `${vars.dep} máximo`, ['time', 'split']),
  ].filter((field) => field.modes?.some((mode) => availableModes.includes(mode)))
  return { ...ODE_FIELD_SCHEMA, fields: [...ownFields, ...windowFields] }
}

export const ODE_FIELD_SCHEMA: FigureConfigSchema = {
  titleI18nKey: 'slides.odeFieldConfigTitle',
  title: 'Configurações do Campo de Direções',
  fields: [
    {
      key: 'viewMode',
      type: 'choice',
      i18nKey: 'slides.odeFieldViewModeLabel',
      label: 'Modo de Visualização',
      // Reescritas por `odeModeChoices` com as variáveis da equação; ficam aqui
      // para quem leia o esquema direto.
      choices: [
        {
          value: 'phase',
          i18nKey: 'slides.odeFieldModePhase',
          label: 'Retrato de Fase (plano x × y)',
        },
        {
          value: 'time',
          i18nKey: 'slides.odeFieldModeTime',
          label: 'Resposta no Tempo (x(t), y(t) vs t)',
        },
        {
          value: 'split',
          i18nKey: 'slides.odeFieldModeSplit',
          label: 'Lado a Lado (fase × tempo)',
        },
      ],
    },

    {
      key: 'equationPlacement',
      type: 'choice',
      i18nKey: 'slides.odeFieldEquationPlacementLabel',
      label: 'Equação Original',
      contexts: ['inline'],
      choices: [
        { value: 'left', i18nKey: 'slides.odeFieldEquationLeft', label: 'À esquerda da figura' },
        { value: 'above', i18nKey: 'slides.odeFieldEquationAbove', label: 'Acima da figura' },
        {
          value: 'hidden',
          i18nKey: 'slides.odeFieldEquationHidden',
          label: 'Não mostrar — só a figura',
        },
      ],
    },

    {
      key: 'showFlow',
      type: 'checkbox',
      i18nKey: 'slides.odeFieldShowFlowLabel',
      label: 'Campo de fluxo (fundo colorido + partículas)',
      hintI18nKey: 'slides.odeFieldShowFlowHint',
      hint: 'Desligue para ficar só com a grade, os eixos e as curvas desenhadas — o gráfico y(x) puro. Pausar apenas congela o movimento: o fundo colorido continua lá.',
      modes: ['phase', 'split'],
    },
    {
      key: 'particleCount',
      type: 'range',
      i18nKey: 'slides.odeFieldParticleCountLabel',
      label: 'Quantidade de Partículas',
      min: 200,
      max: 5000,
      step: 200,
      modes: ['phase', 'split'],
    },
    {
      key: 'particleSpeed',
      type: 'range',
      i18nKey: 'slides.odeFieldParticleSpeedLabel',
      label: 'Velocidade do Fluxo',
      min: 0.1,
      max: 3,
      step: 0.1,
      unit: 'x',
    },
    {
      key: 'trailLength',
      type: 'range',
      i18nKey: 'slides.odeFieldTrailLabel',
      label: 'Comprimento do Rastro',
      min: 0.8,
      max: 0.99,
      step: 0.01,
      modes: ['phase', 'split'],
    },
    {
      key: 'heatmapOpacity',
      type: 'range',
      i18nKey: 'slides.odeFieldHeatmapOpacityLabel',
      label: 'Opacidade do Heatmap',
      min: 0,
      max: 1,
      step: 0.05,
      modes: ['phase', 'split'],
    },

    {
      key: 'palette',
      type: 'palette',
      i18nKey: 'slides.odeFieldPaletteLabel',
      label: 'Paleta de Cores',
    },
    // So o fluxo mesmo: cada orbita tracada recebe sua propria cor de
    // CURVE_COLORS (ode-field-engine.js), entao esta escolha nunca alcanca a
    // trajetoria -- --canvas-trajectory so vale como ultimo recurso.
    {
      key: 'flowColor',
      type: 'choice',
      i18nKey: 'slides.odeFieldFlowColorLabel',
      label: 'Cor de Fluxo',
      modes: ['phase', 'split'],
      choices: [
        {
          value: 'accent',
          i18nKey: 'slides.odeFieldFlowAccent',
          label: 'Destaque (cor de acento)',
        },
        { value: 'white', i18nKey: 'slides.odeFieldFlowWhite', label: 'Branco' },
        { value: 'gray', i18nKey: 'slides.odeFieldFlowGray', label: 'Cinza' },
        { value: 'black', i18nKey: 'slides.odeFieldFlowBlack', label: 'Preto' },
      ],
    },

    {
      key: 'useJobardLefer',
      type: 'checkbox',
      i18nKey: 'slides.odeFieldJobardLeferLabel',
      label: 'Linhas uniformes (Jobard–Lefer)',
      hintI18nKey: 'slides.odeFieldJobardLeferHint',
      hint: 'Troca as partículas animadas por linhas de corrente estáticas de espaçamento constante',
      modes: ['phase', 'split'],
    },
    {
      key: 'showVectors',
      type: 'checkbox',
      i18nKey: 'slides.odeFieldVectorsLabel',
      label: 'Flechas de vetores',
      modes: ['phase', 'split'],
    },
    {
      key: 'showGrid',
      type: 'checkbox',
      i18nKey: 'slides.odeFieldGridLabel',
      label: 'Mostrar grade cartesiana',
      modes: ['phase', 'split'],
    },

    {
      key: 'showTimeFlow',
      type: 'checkbox',
      i18nKey: 'slides.odeFieldTimeFlowLabel',
      label: 'Cometas de fundo',
      hintI18nKey: 'slides.odeFieldTimeFlowHint',
      hint: 'Conjunto de soluções escoando pelo plano (t, x), com reposição por baixa densidade',
      modes: ['time', 'split'],
    },
    {
      key: 'showTimeField',
      type: 'checkbox',
      i18nKey: 'slides.odeFieldTimeFieldLabel',
      label: 'Campo de direções',
      hintI18nKey: 'slides.odeFieldTimeFieldHint',
      hint: 'Grade de inclinações dx/dt. Em sistemas de 2ª ordem é uma fatia do campo no y da última condição escolhida',
      modes: ['time', 'split'],
    },

    {
      key: 'loopPens',
      type: 'checkbox',
      i18nKey: 'slides.odeFieldLoopLabel',
      label: 'Repetir a animação',
      hintI18nKey: 'slides.odeFieldLoopHint',
      hint: 'A caneta redesenha as curvas escolhidas em laço, em vez de parar quando termina',
    },
    {
      key: 'powerSaveMode',
      type: 'checkbox',
      i18nKey: 'slides.odeFieldPowerSaveLabel',
      label: 'Limitar taxa de quadros (30 FPS)',
    },
    {
      key: 'showLegend',
      type: 'checkbox',
      i18nKey: 'slides.odeFieldShowLegendLabel',
      label: 'Mostrar legenda',
    },
  ],
}

/* ── Campo vetorial 2D (P, Q) ────────────────────────────────────────────────
 *
 * Não confundir com o esquema acima: aquele é o campo vetorial DERIVADO de uma
 * EDO (o sistema (x, y) vem da equação, e há modos de visualização, curvas
 * escolhidas e heatmap). Este é o campo vetorial PELO QUE ELE É — o par
 * `F(x, y) = ⟨P, Q⟩` declarado pela equação.
 *
 * O CAMPO NÃO SE EDITA AQUI. Nem no overlay nem no slide: as componentes saem da
 * equação, e ponto. Um menu que trocasse o campo faria a figura mostrar algo que
 * a equação não diz — e a pergunta "que campo é este?" deixaria de ter resposta
 * pelo slide. O que sobra são as opções de APARÊNCIA e de simulação, que não
 * mudam o campo, só como ele é visto.
 */

export const VECTOR_FIELD_SCHEMA: FigureConfigSchema = {
  titleI18nKey: 'slides.vectorFieldConfigTitle',
  title: 'Configurações do Campo Vetorial',
  fields: [
    {
      key: 'showTitle',
      type: 'checkbox',
      i18nKey: 'slides.plotShowTitleLabel',
      label: 'Mostrar Título da Figura',
      // Só no overlay: a figura inserida no slide não tem cabeçalho, o slide já é
      // a equação. Mesmo recorte do gráfico (PLOT_OVERLAY_ONLY_FIELDS).
      contexts: ['overlay'],
    },
    {
      key: 'showFieldLines',
      type: 'checkbox',
      i18nKey: 'slides.vectorFieldShowLinesLabel',
      label: 'Linhas de fundo (campo estático)',
      hintI18nKey: 'slides.vectorFieldShowLinesHint',
      hint: 'A grade de setas que mostra a direção do campo em cada ponto, por baixo das partículas.',
    },
    {
      key: 'fieldDensity',
      type: 'range',
      i18nKey: 'slides.vectorFieldDensityLabel',
      label: 'Densidade das linhas de fundo',
      min: 8,
      max: 32,
      step: 1,
    },
    {
      key: 'useStreamlines',
      type: 'checkbox',
      i18nKey: 'slides.vectorFieldStreamlinesLabel',
      label: 'Linhas de corrente (Jobard–Lefer)',
      hintI18nKey: 'slides.vectorFieldStreamlinesHint',
      hint: 'Troca as partículas animadas por linhas de corrente estáticas de espaçamento constante — a geometria do campo fica mais fácil de ler sem o rastro por cima.',
    },
    {
      key: 'showGrid',
      type: 'checkbox',
      i18nKey: 'slides.vectorFieldGridLabel',
      label: 'Mostrar grade cartesiana',
    },
    {
      key: 'palette',
      type: 'palette',
      i18nKey: 'slides.vectorFieldPaletteLabel',
      label: 'Paleta de Cores',
    },

    {
      key: 'particleCount',
      type: 'range',
      i18nKey: 'slides.vectorFieldParticleCountLabel',
      label: 'Quantidade de Partículas',
      min: 100,
      max: 4000,
      step: 100,
    },
    {
      key: 'particleSpeed',
      type: 'range',
      i18nKey: 'slides.vectorFieldParticleSpeedLabel',
      label: 'Velocidade do Fluxo',
      min: 0.1,
      max: 3,
      step: 0.1,
      unit: 'x',
    },
    {
      key: 'trailLength',
      type: 'range',
      i18nKey: 'slides.vectorFieldTrailLabel',
      label: 'Comprimento do Rastro',
      min: 0.5,
      max: 0.99,
      step: 0.01,
    },
    {
      key: 'domain',
      type: 'range',
      i18nKey: 'slides.vectorFieldDomainLabel',
      label: 'Domínio (±)',
      min: 0.3,
      max: 30,
      step: 0.1,
    },

    {
      key: 'showLegend',
      type: 'checkbox',
      i18nKey: 'slides.vectorFieldShowLegendLabel',
      label: 'Mostrar legenda',
    },
    {
      key: 'powerSaveMode',
      type: 'checkbox',
      i18nKey: 'slides.vectorFieldPowerSaveLabel',
      label: 'Limitar taxa de quadros (30 FPS)',
    },
  ],
}

/**
 * Esquema do campo vetorial 2D, recortado pelo contexto.
 *
 * As opções de aparência e simulação valem nos dois lugares. O recorte existe
 * por uma só: "Mostrar Título da Figura" é do overlay — a figura do slide não
 * tem cabeçalho, porque o slide já é a equação. Mesmo recorte do gráfico
 * (`PLOT_OVERLAY_ONLY_FIELDS`).
 */
export function getVectorFieldSchema(
  context: 'inline' | 'overlay' = 'overlay'
): FigureConfigSchema {
  // O overlay do campo vetorial é um consumidor próprio, mas os limites da
  // amostra pertencem ao schema por tipo. Reaproveitar esses campos aqui evita
  // que o caminho do overlay reduza os quatro `domain*` a uma lista diferente.
  const domainFields = getPlotSchemaForType('vector_field_2d', { context }).fields.filter(
    (field) => field.semantics === 'domain'
  )
  return {
    ...VECTOR_FIELD_SCHEMA,
    fields: VECTOR_FIELD_SCHEMA.fields.filter(
      (field) => !field.contexts || field.contexts.includes(context)
    ).concat(domainFields),
  }
}
