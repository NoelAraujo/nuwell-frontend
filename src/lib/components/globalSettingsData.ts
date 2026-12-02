import { ACENTO_OPCOES, type EditorViewPreferences } from '../state/editorViewPreferences';
import { t, type Idioma } from '../state/idioma.svelte';
import type { PresentationMode } from '../slides/presentationMotionConfig';

/** A lista é a fonte da união: incluir uma seção aqui já a exige nos `Record<Section, …>` abaixo. */
export const SECTIONS = ['presentation', 'motion', 'timer', 'live', 'appearance', 'advanced'] as const;
export type Section = (typeof SECTIONS)[number];

/**
 * Seções antigas que ainda podem estar gravadas na memória da janela ou ser
 * chamadas por código existente. O mapa mantém `open('dimensions')` e afins
 * funcionando depois da reorganização em seis seções.
 */
export const SECTION_ALIASES: Record<string, Section> = {
  project: 'presentation',
  dimensions: 'presentation',
  transition: 'motion',
  animation: 'motion',
  timer: 'timer',
  live: 'live',
  workspace: 'appearance',
  accent: 'appearance',
  about: 'advanced',
};

/** Resolve nomes novos, apelidos antigos e valores desconhecidos para uma seção válida. */
export function resolveSection(value: unknown): Section | undefined {
  if (typeof value !== 'string') return undefined;
  if ((SECTIONS as readonly string[]).includes(value)) return value as Section;
  return SECTION_ALIASES[value];
}

export const CATEGORY_LABEL_KEYS: Record<Section, string> = {
  presentation: 'settings.presentationAndLayout',
  motion: 'settings.motionAndSteps',
  timer: 'settings.timerAndNavigation',
  live: 'settings.liveSession',
  appearance: 'settings.appearanceAndEditor',
  advanced: 'settings.advancedAndAbout',
};
export const PREVIEW_TITLE_KEYS: Record<Section, string> = {
  presentation: 'settings.previewPresentation',
  motion: 'settings.previewMotion',
  timer: 'settings.previewTimer',
  live: 'settings.previewProjection',
  appearance: 'settings.previewWorkspace',
  advanced: 'settings.previewAbout',
};

export type AnimationPage = 'overview' | 'steps' | 'equations';
export type PreviewAnimationCategory = 'text' | 'list' | 'table' | 'code' | 'block';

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
export const PREVIEW_CATEGORY_LABEL_KEYS: Record<PreviewAnimationCategory, string> = {
  text: 'settings.longText',
  list: 'settings.lists',
  table: 'settings.tableGranularity',
  code: 'settings.codeGranularity',
  block: 'settings.complexBlocks',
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

/** Passo da prévia animada: etapas do conteúdo avançam mais rápido que as linhas da equação. */
export const PREVIEW_STEPS_INTERVAL_MS = 650;
export const PREVIEW_EQUATIONS_INTERVAL_MS = 1400;
export const PREVIEW_EQUATION_ROW_COUNT = 3;
export const SEARCH_HIT_HIGHLIGHT_MS = 1600;

export const EQUATION_PREVIEW_ROWS = ['2x + 4 &= 10', '2x &= 6', 'x &= 3'];
export const EQUATION_PREVIEW_LATEX = String.raw`\begin{aligned}2x + 4 &= 10 \\ 2x &= 6 \\ x &= 3\end{aligned}`;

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
        presentation:
          'apresentação presentation layout metadados dimensões formato proporção projeção blocos margem curvatura contador rótulos identificação presets perfis',
        motion: 'movimento motion transição animation animação etapas velocidades equações morph granularidade',
        timer: 'cronômetro timer relógio autoavanço tempo rolagem scroll navegação avançar',
        live: 'sessão ao vivo live session pausar retomar código alunos',
        appearance:
          'aparência appearance editor tema claro escuro accent cor destaque idioma language zoom mesa slides filmstrip densidade marca logo tela cheia',
        advanced:
          'avançado advanced sobre about versão version pdf normalizar auto-embed execução código unkernel erofs judge0 changelog licença',
      } satisfies Record<Section, string>
    )[sectionKey],
  }));
  const settings = [
    {
      section: 'presentation',
      label: language === 'pt-BR' ? 'Metadados da apresentação' : 'Presentation metadata',
      target: 'global-deck-metadata',
      terms: 'autor instituição assunto referências metadata author institution subject references',
    },
    {
      section: 'presentation',
      label: t('settings.dimensionFormat'),
      target: 'global-slide-format',
      terms: 'formato predefinido predefinição preset hd full hd 2.5k 4k a4',
    },
    {
      section: 'presentation',
      label: t('settings.dimensionUnit'),
      target: 'global-slide-unit',
      terms: 'unidade pixels px centímetros cm medida',
    },
    {
      section: 'presentation',
      label: t('settings.slideWidth'),
      target: 'global-slide-width',
      terms: 'largura width horizontal',
    },
    {
      section: 'presentation',
      label: t('settings.slideHeight'),
      target: 'global-slide-height',
      terms: 'altura height vertical',
    },
    {
      section: 'presentation',
      label: t('settings.proportion'),
      target: 'presentation-proportion',
      terms: 'proporção proporcao proporcional aspecto aspect ratio tela cheia fullscreen preencher fill slide',
    },
    {
      section: 'presentation',
      label: t('settings.blockRadius'),
      target: 'global-block-radius',
      terms: 'curvatura borda bordas cantos arredondado raio radius corner rounded retos',
    },
    {
      section: 'presentation',
      label: t('settings.blockSpacing'),
      target: 'global-block-spacing',
      terms: 'espaçamento espaço padding gap margem entre blocos distância spacing',
    },
    {
      section: 'presentation',
      label: t('settings.slideMargin'),
      target: 'global-slide-margin',
      terms: 'margem borda bordas slide padding espaço afastamento margin edge',
    },
    {
      section: 'presentation',
      label: t('settings.slideCounter'),
      target: 'global-slide-counter',
      terms: 'contador número slide slides apresentação counter number',
    },
    {
      section: 'presentation',
      label: t('settings.slideLabels'),
      target: 'global-slide-labels',
      terms: 'rótulo rótulos categoria número rodapé crédito labels category number footer credits',
    },
    {
      section: 'motion',
      label: t('settings.transitionBetween'),
      target: 'global-transition-options',
      terms: 'transição troca mudança slide',
    },
    {
      section: 'motion',
      label: t('settings.speed'),
      target: 'slide-transition-speed',
      terms: 'velocidade duração rápida lenta transição',
    },
    {
      section: 'motion',
      label: t('settings.animationContent'),
      target: 'global-animation-options',
      terms: 'animação conteúdo aparecer',
    },
    ...(animationMode === 'reveal'
      ? [
          {
            section: 'motion' as Section,
            label: t('settings.fragments'),
            target: 'global-animation-appear-style',
            terms: 'fragmentos etapas entrada',
          },
        ]
      : []),
    ...(animationMode === 'spotlight'
      ? [
          {
            section: 'motion' as Section,
            label: t('settings.highlightStyle'),
            target: 'global-animation-spotlight-style',
            terms: 'destaque estilo foco',
          },
        ]
      : []),
    ...(animationMode !== 'static'
      ? [
          {
            section: 'motion' as Section,
            label: t('settings.appearSpeed'),
            target: 'fragment-speed',
            terms: 'velocidade duração rápida lenta animação',
          },
        ]
      : []),
    {
      section: 'motion',
      animationPage: 'steps',
      label: t('settings.animationSteps'),
      target: 'global-animation-page-title',
      terms: 'etapas conteúdo granularidade content steps granularity',
    },
    {
      section: 'motion',
      animationPage: 'equations',
      label: t('settings.animationEquations'),
      target: 'global-animation-page-title',
      terms: 'equações formulas equations latex morph',
    },
    {
      section: 'motion',
      animationPage: 'steps',
      label: t('settings.complexBlocks'),
      target: 'global-animation-blocks',
      terms: 'blocos complexos partes',
    },
    {
      section: 'motion',
      animationPage: 'steps',
      label: t('settings.tableGranularity'),
      target: 'global-animation-table',
      terms: 'tabela tabelas linha célula table row cell',
    },
    {
      section: 'motion',
      animationPage: 'steps',
      label: t('settings.codeGranularity'),
      target: 'global-animation-code',
      terms: 'código bloco linha grupo code block line group',
    },
    {
      section: 'motion',
      animationPage: 'steps',
      label: t('settings.longText'),
      target: 'global-animation-text',
      terms: 'texto sentença trecho',
    },
    {
      section: 'motion',
      animationPage: 'steps',
      label: t('settings.lists'),
      target: 'global-animation-list',
      terms: 'lista item',
    },
    {
      section: 'motion',
      animationPage: 'equations',
      label: t('settings.equationMorph'),
      target: 'global-equation-morph',
      terms: 'equação equações fórmula formulas latex morph transformar linha dedução',
    },
    ...(equationMorph
      ? [
          {
            section: 'motion' as Section,
            animationPage: 'equations' as AnimationPage,
            label: t('settings.equationMorphStyle'),
            target: 'global-equation-morph-style',
            terms: 'equação morph estilo efeito caixa deslizar zoom',
          },
          {
            section: 'motion' as Section,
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
      section: 'timer',
      label: t('settings.textHeight'),
      target: 'global-altura-acompanha',
      terms: 'rolagem scroll overflow conteúdo altura permitir',
    },
    {
      section: 'timer',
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
      section: 'appearance',
      label: t('settings.searchTheme'),
      target: 'global-theme-light',
      terms: 'tema theme claro escuro light dark aparência',
    },
    ...ACENTO_OPCOES.map((opcao) => ({
      section: 'appearance' as Section,
      label: language === 'pt-BR' ? opcao.rotulo : t(`accent.${opcao.value}`),
      target: `global-accent-${opcao.value}`,
      terms: `${opcao.value} cor destaque accent color padrão default`,
    })),
    {
      section: 'appearance',
      label: t('language.label'),
      target: 'global-language',
      terms: 'idioma language português english interface',
    },
    {
      section: 'appearance',
      label: t('settings.slideZoom'),
      target: 'zoom',
      terms: 'zoom tamanho escala ampliar reduzir',
    },
    {
      section: 'appearance',
      label: t('settings.filmstrip'),
      target: 'global-filmstrip',
      terms: 'miniaturas slides faixa thumbnails mesa',
    },
    {
      section: 'appearance',
      label: t('settings.entropyAlerts'),
      target: 'global-entropy-alerts',
      terms: 'entropia entropy densidade visual alertas red flag sobrecarga carga visual density alerts overload',
    },
    {
      section: 'appearance',
      label: t('settings.surroundIntensity'),
      target: 'presentation-surround-intensity',
      terms: 'intensidade saturação saturacao fundo background intensity saturation',
    },
    {
      section: 'appearance',
      label: t('settings.surroundImage'),
      target: 'presentation-surround-image-button',
      terms: 'imagem image logo logomarca ícone icone icon marca capivara instituição institution upload',
    },
    {
      section: 'appearance',
      label: t('settings.surroundImagePosition'),
      target: 'presentation-surround-image-position',
      terms: 'posição posicao canto position corner',
    },
    {
      section: 'appearance',
      label: t('settings.surroundImageSize'),
      target: 'presentation-surround-image-size',
      terms: 'tamanho size dimensões dimensions',
    },
    {
      section: 'appearance',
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
      label: t('settings.searchUnkernel'),
      target: 'global-unkernel-code',
      terms: 'linux unkernel kernel shell erofs wasm execução local compilador compilers',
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
