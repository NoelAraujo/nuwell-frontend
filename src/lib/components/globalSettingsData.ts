import { ACENTO_OPCOES, type EditorViewPreferences } from '../state/editorViewPreferences';
import { t, type Idioma } from '../state/idioma.svelte';
import type { PresentationMode } from '../slides/presentationMotionConfig';

/** A lista é a fonte da união: incluir uma seção aqui já a exige nos `Record<Section, …>` abaixo. */
export const SECTIONS = [
  'dimensions',
  'blocks',
  'labels',
  'projection',
  'surround',
  'transition',
  'animation',
  'timer',
  'live',
  'theme',
  'workspace',
  'advanced',
] as const;
export type Section = (typeof SECTIONS)[number];

/**
 * Seções antigas que ainda podem estar gravadas na memória da janela ou ser
 * chamadas por código existente. O mapa mantém `open('presentation')`, `open('motion')`
 * e afins funcionando depois da reorganização em onze seções curtas.
 */
export const SECTION_ALIASES: Record<string, Section> = {
  presentation: 'dimensions',
  project: 'dimensions',
  motion: 'transition',
  appearance: 'theme',
  accent: 'theme',
  about: 'advanced',
};

/** Resolve nomes novos, apelidos antigos e valores desconhecidos para uma seção válida. */
export function resolveSection(value: unknown): Section | undefined {
  if (typeof value !== 'string') return undefined;
  if ((SECTIONS as readonly string[]).includes(value)) return value as Section;
  return SECTION_ALIASES[value];
}

export const CATEGORY_LABEL_KEYS: Record<Section, string> = {
  dimensions: 'settings.tabDimensions',
  blocks: 'settings.tabBlocks',
  labels: 'settings.tabLabels',
  projection: 'settings.tabProjection',
  surround: 'settings.tabSurround',
  transition: 'settings.tabTransition',
  animation: 'settings.tabAnimation',
  timer: 'settings.tabTimer',
  live: 'settings.liveSession',
  theme: 'settings.tabTheme',
  workspace: 'settings.tabWorkspace',
  advanced: 'settings.advancedAndAbout',
};

export type AnimationPage = 'overview' | 'steps' | 'equations';

export const ANIMATION_PAGE_TITLE_KEYS: Record<AnimationPage, string> = {
  overview: 'settings.animation',
  steps: 'settings.animationSteps',
  equations: 'settings.animationEquations',
};
export const ANIMATION_PAGE_HELP_KEYS: Record<AnimationPage, string> = {
  overview: 'settings.animationOverviewHelp',
  steps: 'settings.animationStepsHelp',
  equations: 'settings.animationEquationsHelp',
};

export type SearchEntry = {
  animationPage?: AnimationPage;
  section: Section;
  label: string;
  kind: 'category' | 'setting';
  target?: string;
  terms?: string;
};

export const ANIMATION_MODES = [
  { id: 'static', label: 'Estático' },
  { id: 'reveal', label: 'Revelar em etapas' },
  { id: 'grow', label: 'Revelar abrindo espaço', labelEn: 'Reveal and make room' },
  { id: 'spotlight', label: 'Destacar etapa atual' },
];
export const APPEAR_STYLES = [
  { id: 'fade', label: 'Dissolver', labelEn: 'Fade' },
  { id: 'blur-dim', label: 'Desfoque + redução de opacidade', labelEn: 'Blur + dim' },
  { id: 'slide-up', label: 'Deslizar para cima', labelEn: 'Slide up' },
  { id: 'slide-left', label: 'Deslizar da esquerda', labelEn: 'Slide from left' },
  { id: 'zoom', label: 'Zoom ao entrar', labelEn: 'Zoom on entrance' },
  { id: 'box', label: 'Caixa sutil ao entrar', labelEn: 'Subtle box on entrance' },
  { id: 'neon', label: 'Brilho neon ao entrar', labelEn: 'Neon flash on entrance' },
  { id: 'underline', label: 'Sublinhar ao entrar', labelEn: 'Underline on entrance' },
];
export const SPOTLIGHT_STYLES = [
  { id: 'box', label: 'Caixa', labelEn: 'Box' },
  { id: 'neon-box', label: 'Caixa neon', labelEn: 'Neon box' },
  { id: 'dashed-box', label: 'Caixa tracejada', labelEn: 'Dashed box' },
  { id: 'minimalist', label: 'Minimalista', labelEn: 'Minimalist' },
  { id: 'professional', label: 'Profissional', labelEn: 'Professional' },
  { id: 'soft', label: 'Halo suave', labelEn: 'Soft halo' },
  { id: 'underline', label: 'Sublinhado', labelEn: 'Underline' },
  { id: 'bold', label: 'Negrito com destaque', labelEn: 'Bold accent' },
];
export const BLOCK_GRANULARITIES = [
  { id: 'block', label: 'Bloco inteiro' },
  { id: 'parts', label: 'Partes internas' },
];
export const TABLE_GRANULARITIES = [
  { id: 'table', label: 'Tabela inteira', labelEn: 'Entire table' },
  { id: 'row', label: 'Por linha', labelEn: 'By row' },
  { id: 'cell', label: 'Por célula', labelEn: 'By cell' },
];
export const CODE_GRANULARITIES = [
  { id: 'block', label: 'Código inteiro', labelEn: 'Entire code block' },
  { id: 'line', label: 'Por linha', labelEn: 'By line' },
  { id: 'group', label: 'Por grupo', labelEn: 'By group' },
];
export const TEXT_GRANULARITIES = [
  { id: 'block', label: 'Texto inteiro' },
  { id: 'sentence', label: 'Por sentença' },
  { id: 'clause', label: 'Por trecho' },
];
export const LIST_GRANULARITIES = [
  { id: 'item', label: 'Por item' },
  { id: 'block', label: 'Lista inteira' },
];
export const EQUATION_MORPH_STYLES = [
  { id: 'fade', label: 'Dissolver', labelEn: 'Fade' },
  { id: 'box', label: 'Realce', labelEn: 'Box' },
  { id: 'slide', label: 'Deslizar', labelEn: 'Slide' },
  { id: 'zoom', label: 'Zoom', labelEn: 'Zoom' },
];
export const EQUATION_MORPH_COMPLETION = [
  { id: 'last', label: 'Só a última linha', labelEn: 'Last line only' },
  { id: 'all', label: 'Todas as linhas', labelEn: 'All lines' },
];

export const SEARCH_HIT_HIGHLIGHT_MS = 1600;

/** Estado reativo lido pelo índice: o chamador lê dentro de um `$derived` para manter a dependência. */
interface SearchIndexState {
  language: Idioma;
  animationMode: PresentationMode;
  equationMorph: boolean;
  timerMode: EditorViewPreferences['timerMode'];
}

export function buildSearchIndex({
  language,
  animationMode,
  equationMorph,
  timerMode,
}: SearchIndexState): SearchEntry[] {
  const categories: SearchEntry[] = SECTIONS.map((sectionKey) => ({
    section: sectionKey,
    label: t(CATEGORY_LABEL_KEYS[sectionKey]),
    kind: 'category',
    terms: (
      {
        dimensions:
          'apresentação presentation metadados dimensões formato largura altura unidade monitor presets perfis',
        blocks: 'blocos margem curvatura cantos raio espaçamento',
        labels: 'rótulos labels contador identificação categoria rodapé crédito category footer credit',
        projection: 'projeção proporção tela cheia fullscreen rolagem scroll overflow altura avançar',
        surround: 'moldura surround tela cheia fundo imagem logo marca opacidade intensidade',
        transition: 'transição transições movimento troca mudança slide velocidade',
        animation: 'animação animações passos etapas revelar spotlight destaque equações morph granularidade',
        timer: 'cronômetro timer relógio autoavanço tempo duração horário término',
        live: 'sessão ao vivo live session pausar retomar código alunos',
        theme: 'aparência tema claro escuro sistema system automático accent cor destaque idioma language',
        workspace: 'editor área edição zoom mesa slides filmstrip miniaturas entropia densidade',
        advanced:
          'avançado advanced sobre about versão version pdf normalizar auto-embed execução código judge0 changelog licença',
      } satisfies Record<Section, string>
    )[sectionKey],
  }));
  const settings = [
    {
      section: 'dimensions',
      label: language === 'pt-BR' ? 'Metadados da apresentação' : 'Presentation metadata',
      target: 'global-deck-metadata',
      terms: 'autor instituição assunto referências metadata author institution subject references',
    },
    {
      section: 'dimensions',
      label: t('settings.dimensionFormat'),
      target: 'global-slide-format',
      terms: 'formato predefinido predefinição preset hd full hd 2.5k 4k a4',
    },
    {
      section: 'dimensions',
      label: t('settings.dimensionUnit'),
      target: 'global-slide-unit',
      terms: 'unidade pixels px centímetros cm medida',
    },
    {
      section: 'dimensions',
      label: t('settings.slideWidth'),
      target: 'global-slide-width',
      terms: 'largura width horizontal',
    },
    {
      section: 'dimensions',
      label: t('settings.slideHeight'),
      target: 'global-slide-height',
      terms: 'altura height vertical',
    },
    {
      section: 'projection',
      label: t('settings.proportion'),
      target: 'presentation-proportion',
      terms: 'proporção proporcao proporcional aspecto aspect ratio tela cheia fullscreen preencher fill slide',
    },
    {
      section: 'blocks',
      label: t('settings.blockRadius'),
      target: 'global-block-radius',
      terms: 'curvatura borda bordas cantos arredondado raio radius corner rounded retos',
    },
    {
      section: 'blocks',
      label: t('settings.blockSpacing'),
      target: 'global-block-spacing',
      terms: 'espaçamento espaço padding gap margem entre blocos distância spacing',
    },
    {
      section: 'blocks',
      label: t('settings.slideMargin'),
      target: 'global-slide-margin',
      terms: 'margem borda bordas slide padding espaço afastamento margin edge',
    },
    {
      section: 'labels',
      label: t('settings.slideCounter'),
      target: 'global-slide-counter',
      terms: 'contador número slide slides apresentação counter number',
    },
    {
      section: 'labels',
      label: t('settings.slideLabels'),
      target: 'global-slide-labels',
      terms: 'rótulo rótulos categoria número rodapé crédito labels category number footer credits',
    },
    {
      section: 'labels',
      label: t('slideSettings.category'),
      target: 'global-label-category',
      terms: 'rótulo rótulos categoria seção topo cabeçalho category header',
    },
    {
      section: 'labels',
      label: t('slideSettings.footer'),
      target: 'global-label-footer',
      terms: 'rótulo rótulos rodapé texto baixo footer bottom',
    },
    {
      section: 'labels',
      label: t('slideSettings.credit'),
      target: 'global-label-credit',
      terms: 'rótulo rótulos crédito marca assinatura credit brand',
    },
    {
      section: 'transition',
      label: t('settings.transitionBetween'),
      target: 'global-transition-options',
      terms: 'transição troca mudança slide',
    },
    {
      section: 'transition',
      label: t('settings.speed'),
      target: 'slide-transition-speed',
      terms: 'velocidade duração rápida lenta transição',
    },
    {
      section: 'animation',
      label: t('settings.animationContent'),
      target: 'global-animation-options',
      terms: 'animação conteúdo aparecer',
    },
    ...(animationMode === 'reveal' || animationMode === 'grow'
      ? [
          {
            section: 'animation' as Section,
            label: t('settings.fragments'),
            target: 'global-animation-appear-style',
            terms: 'fragmentos etapas entrada',
          },
        ]
      : []),
    ...(animationMode === 'spotlight'
      ? [
          {
            section: 'animation' as Section,
            label: t('settings.highlightStyle'),
            target: 'global-animation-spotlight-style',
            terms: 'destaque estilo foco',
          },
        ]
      : []),
    ...(animationMode !== 'static'
      ? [
          {
            section: 'animation' as Section,
            label: t('settings.appearSpeed'),
            target: 'fragment-speed',
            terms: 'velocidade duração rápida lenta animação',
          },
        ]
      : []),
    {
      section: 'animation',
      animationPage: 'steps',
      label: t('settings.animationSteps'),
      target: 'global-animation-page-title',
      terms: 'etapas conteúdo granularidade content steps granularity',
    },
    {
      section: 'animation',
      animationPage: 'equations',
      label: t('settings.animationEquations'),
      target: 'global-animation-page-title',
      terms: 'equações formulas equations latex morph',
    },
    {
      section: 'animation',
      animationPage: 'steps',
      label: t('settings.complexBlocks'),
      target: 'global-animation-blocks',
      terms: 'blocos complexos partes',
    },
    {
      section: 'animation',
      animationPage: 'steps',
      label: t('settings.tableGranularity'),
      target: 'global-animation-table',
      terms: 'tabela tabelas linha célula table row cell',
    },
    {
      section: 'animation',
      animationPage: 'steps',
      label: t('settings.codeGranularity'),
      target: 'global-animation-code',
      terms: 'código bloco linha grupo code block line group',
    },
    {
      section: 'animation',
      animationPage: 'steps',
      label: t('settings.longText'),
      target: 'global-animation-text',
      terms: 'texto sentença trecho',
    },
    {
      section: 'animation',
      animationPage: 'steps',
      label: t('settings.lists'),
      target: 'global-animation-list',
      terms: 'lista item',
    },
    {
      section: 'animation',
      animationPage: 'equations',
      label: t('settings.equationMorph'),
      target: 'global-equation-morph',
      terms: 'equação equações fórmula formulas latex morph transformar linha dedução',
    },
    ...(equationMorph
      ? [
          {
            section: 'animation' as Section,
            animationPage: 'equations' as AnimationPage,
            label: t('settings.equationMorphStyle'),
            target: 'global-equation-morph-style',
            terms: 'equação morph estilo efeito caixa deslizar zoom',
          },
          {
            section: 'animation' as Section,
            animationPage: 'equations' as AnimationPage,
            label: t('settings.equationMorphCompletion'),
            target: 'global-equation-morph-completion',
            terms: 'equação morph conclusão dedução última todas linhas',
          },
        ]
      : []),
    {
      section: 'timer',
      label: t('settings.timerEnabled'),
      target: 'global-timer-enabled',
      terms: 'cronômetro timer relógio mostrar exibir',
    },
    {
      section: 'timer',
      label: t('settings.timerAutoAdvance'),
      target: 'global-timer-auto-advance',
      terms: 'trocar avançar passar slide automático',
    },
    ...(timerMode === 'duration'
      ? [
          {
            section: 'timer' as Section,
            label: t('settings.timerDuration'),
            target: 'global-timer-seconds',
            terms: 'tempo duração segundos personalizado duração total custom time length',
          },
        ]
      : []),
    ...(timerMode === 'end-time'
      ? [
          {
            section: 'timer' as Section,
            label: t('settings.timerEndTime'),
            target: 'global-timer-end-time',
            terms: 'termina termina às horário final fim apresentação deadline hora',
          },
        ]
      : []),
    {
      section: 'timer',
      label: t('settings.timerDurationMode'),
      target: 'global-timer-duration-mode',
      terms:
        'base do cronômetro timer basis duration tempo duração segundos personalizado duração total custom time length',
    },
    {
      section: 'timer',
      label: t('settings.timerEndTimeMode'),
      target: 'global-timer-end-time-mode',
      terms: 'modo horário final end time mode termina termina às fim apresentação deadline hora',
    },
    {
      section: 'projection',
      label: t('settings.textHeight'),
      target: 'global-altura-acompanha',
      terms: 'rolagem scroll overflow conteúdo altura permitir',
    },
    {
      section: 'projection',
      label: t('settings.contentMayOverflow'),
      target: 'global-conteudo-pode-passar',
      terms:
        'zoom saturar cortar texto sobrepor sobreposição overlap blocos livres posição caixa crescer camada z-index free blocks grow',
    },
    {
      section: 'projection',
      label: t('settings.scrollBeforeAdvance'),
      target: 'global-scroll-before-advance',
      terms: 'rolar scroll rolagem avançar passar slide etapa setas teclado overflow',
    },
    {
      section: 'timer',
      label: t('settings.timerReset'),
      target: 'global-timer-reset',
      terms: 'reiniciar reset voltar começo',
    },
    {
      section: 'live',
      label: t('settings.liveSessionPause'),
      target: 'global-live-session-pause',
      terms: 'pausar retomar pausa pause resume sessão ao vivo',
    },
    {
      section: 'live',
      label: t('settings.liveSessionRestart'),
      target: 'global-live-session-restart',
      terms: 'novo código gerar código restart new code sessão ao vivo',
    },
    {
      section: 'live',
      label: t('settings.liveSessionDisconnect'),
      target: 'global-live-session-disconnect',
      terms: 'desconectar alunos disconnect students sessão ao vivo',
    },
    {
      section: 'theme',
      label: t('settings.searchTheme'),
      target: 'global-theme-light',
      terms: 'tema theme claro escuro light dark aparência',
    },
    {
      section: 'theme',
      label: language === 'pt-BR' ? 'Tamanho da fonte da interface' : 'Interface font size',
      target: 'global-font-scale',
      terms: 'fonte tamanho letras texto escala interface resolução font size scale',
    },
    ...ACENTO_OPCOES.map((opcao) => ({
      section: 'theme' as Section,
      label: language === 'pt-BR' ? opcao.rotulo : t(`accent.${opcao.value}`),
      target: `global-accent-${opcao.value}`,
      terms: `${opcao.value} cor destaque accent color padrão default`,
    })),
    {
      section: 'theme',
      label: t('language.label'),
      target: 'global-language',
      terms: 'idioma language português english interface',
    },
    {
      section: 'workspace',
      label: t('settings.slideZoom'),
      target: 'zoom',
      terms: 'zoom tamanho escala ampliar reduzir',
    },
    {
      section: 'workspace',
      label: t('settings.filmstrip'),
      target: 'global-filmstrip',
      terms: 'miniaturas slides faixa thumbnails mesa',
    },
    {
      section: 'workspace',
      label: t('settings.entropyAlerts'),
      target: 'global-entropy-alerts',
      terms: 'entropia entropy densidade visual alertas red flag sobrecarga carga visual density alerts overload',
    },
    {
      section: 'surround',
      label: t('settings.surroundIntensity'),
      target: 'presentation-surround-intensity',
      terms: 'intensidade saturação saturacao fundo background intensity saturation',
    },
    {
      section: 'surround',
      label: t('settings.surroundImage'),
      target: 'presentation-surround-image-button',
      terms: 'imagem image logo logomarca ícone icone icon marca capivara instituição institution upload',
    },
    {
      section: 'surround',
      label: t('settings.surroundImagePosition'),
      target: 'presentation-surround-image-position',
      terms: 'posição posicao canto position corner',
    },
    {
      section: 'surround',
      label: t('settings.surroundImageSize'),
      target: 'presentation-surround-image-size',
      terms: 'tamanho size dimensões dimensions',
    },
    {
      section: 'surround',
      label: t('settings.surroundImageOpacity'),
      target: 'presentation-surround-image-opacity',
      terms: 'opacidade opacity transparência transparency',
    },
    {
      section: 'advanced',
      label: t('settings.searchPdfNormalize'),
      target: 'global-pdf-normalize',
      terms: 'pdf normalizar zoom exportar export imprimir print',
    },
    {
      section: 'advanced',
      label: t('settings.searchAutoEmbed'),
      target: 'global-auto-embed',
      terms: 'embed auto-embed url link vídeo video imagem image mídia media',
    },
    {
      section: 'advanced',
      label: t('settings.searchRemoteCode'),
      target: 'global-remote-code',
      terms: 'remoto remote judge0 wandbox execução compilador compilers',
    },
    {
      section: 'advanced',
      label: t('settings.about'),
      target: 'global-about-changelog',
      terms: 'sobre about versão version novidades changelog licença license',
    },
  ] satisfies Omit<SearchEntry, 'kind'>[];
  return [...categories, ...settings.map((entry) => ({ kind: 'setting' as const, ...entry }))];
}
