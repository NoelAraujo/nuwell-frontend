import { ACENTO_OPCOES, type EditorViewPreferences } from '../state/editorViewPreferences';
import { t, type Idioma } from '../state/idioma.svelte';
import type { PresentationMode } from '../slides/presentationMotionConfig';

/** A lista é a fonte da união: incluir uma seção aqui já a exige nos `Record<Section, …>` abaixo. */
export const SECTIONS = [
  'project',
  'dimensions',
  'transition',
  'animation',
  'timer',
  'live',
  'workspace',
  'accent',
  'about',
] as const;
export type Section = (typeof SECTIONS)[number];
export const CATEGORY_LABEL_KEYS: Record<Section, string> = {
  project: 'settings.general',
  dimensions: 'settings.slideDimensions',
  transition: 'settings.transition',
  animation: 'settings.animation',
  timer: 'settings.timer',
  live: 'settings.liveSession',
  workspace: 'settings.view',
  accent: 'settings.accent',
  about: 'settings.about',
};
export const PREVIEW_TITLE_KEYS: Record<Section, string> = {
  project: 'settings.previewLibrary',
  dimensions: 'settings.previewSlideDimensions',
  transition: 'settings.previewTransition',
  animation: 'settings.previewAnimation',
  timer: 'settings.previewTimer',
  live: 'settings.previewProjection',
  workspace: 'settings.previewWorkspace',
  accent: 'settings.previewAccent',
  about: 'settings.previewAbout',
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
        project: 'geral general presentation',
        dimensions: 'dimensões tamanho formato slide página papel pixels cm',
        transition: 'transição transition',
        animation: 'animação animation motion',
        timer: 'cronômetro timer relógio autoavanço tempo',
        live: 'sessão ao vivo live session pausar retomar código alunos',
        workspace: 'visualização view workspace appearance',
        accent:
          'cor de destaque accent highlight color fundo apresentação background saturação imagem logo marca capivara',
        about: 'sobre about versão version novidades changelog licença license versões lançamento release',
      } satisfies Record<Section, string>
    )[sectionKey],
  }));
  const settings = [
    {
      section: 'project',
      label: t('settings.presentationName'),
      target: 'project-title',
      terms: 'nome título title name',
    },
    {
      section: 'project',
      label: language === 'pt-BR' ? 'Metadados da apresentação' : 'Presentation metadata',
      target: 'global-deck-metadata',
      terms: 'autor instituição assunto referências metadata author institution subject references',
    },
    {
      section: 'project',
      label: t('language.label'),
      target: 'global-language',
      terms: 'idioma language português english interface',
    },
    {
      section: 'accent',
      label: t('settings.searchTheme'),
      target: 'global-theme-light',
      terms: 'tema theme claro escuro light dark aparência',
    },
    {
      section: 'project',
      label: t('settings.searchPdfNormalize'),
      target: 'global-pdf-normalize',
      terms: 'pdf normalizar zoom exportar export imprimir print',
    },
    {
      section: 'project',
      label: t('settings.searchAutoEmbed'),
      target: 'global-auto-embed',
      terms: 'embed auto-embed url link vídeo video imagem image mídia media',
    },
    {
      section: 'project',
      label: t('settings.searchUnkernel'),
      target: 'global-unkernel-code',
      terms: 'linux unkernel kernel shell erofs wasm execução local compilador compilers',
    },
    {
      section: 'project',
      label: t('settings.searchRemoteCode'),
      target: 'global-remote-code',
      terms: 'remoto remote judge0 wandbox execução compilador compilers',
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
      label: t('settings.blockRadius'),
      target: 'global-block-radius',
      terms: 'curvatura borda bordas cantos arredondado raio radius corner rounded retos',
    },
    {
      section: 'dimensions',
      label: t('settings.blockSpacing'),
      target: 'global-block-spacing',
      terms: 'espaçamento espaço padding gap margem entre blocos distância spacing',
    },
    {
      section: 'dimensions',
      label: t('settings.slideMargin'),
      target: 'global-slide-margin',
      terms: 'margem borda bordas slide padding espaço afastamento margin edge',
    },
    {
      section: 'dimensions',
      label: t('settings.slideHeight'),
      target: 'global-slide-height',
      terms: 'altura height vertical',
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
      terms: 'miniaturas slides faixa thumbnails',
    },
    {
      section: 'workspace',
      label: t('settings.entropyAlerts'),
      target: 'global-entropy-alerts',
      terms: 'entropia entropy densidade visual alertas red flag sobrecarga carga visual density alerts overload',
    },
    {
      section: 'workspace',
      label: t('settings.slideCounter'),
      target: 'global-slide-counter',
      terms: 'contador número slide slides apresentação counter number',
    },
    {
      section: 'workspace',
      label: t('settings.slideLabels'),
      target: 'global-slide-labels',
      terms: 'rótulo rótulos categoria número rodapé crédito labels category number footer credits',
    },
    {
      section: 'workspace',
      label: t('settings.textHeight'),
      target: 'global-altura-acompanha',
      terms: 'altura texto rolagem overflow',
    },
    {
      section: 'workspace',
      label: t('settings.scrollBeforeAdvance'),
      target: 'global-scroll-before-advance',
      terms: 'rolar scroll rolagem avançar passar slide etapa setas teclado overflow',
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
      terms: 'velocidade duração rápida lenta',
    },
    {
      section: 'animation',
      label: t('settings.animationContent'),
      target: 'global-animation-options',
      terms: 'animação conteúdo aparecer',
    },
    ...(animationMode === 'reveal'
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
            terms: 'velocidade duração rápida lenta',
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
      section: 'accent',
      label: t('settings.theme'),
      target: 'global-theme',
      terms: 'tema claro escuro dark light theme aparência aparencia interface',
    },
    ...ACENTO_OPCOES.map((opcao) => ({
      section: 'accent' as Section,
      label: language === 'pt-BR' ? opcao.rotulo : t(`accent.${opcao.value}`),
      target: `global-accent-${opcao.value}`,
      terms: `${opcao.value} cor destaque accent color padrão default`,
    })),
    {
      section: 'accent',
      label: t('settings.proportion'),
      target: 'presentation-proportion',
      terms: 'proporção proporcao proporcional aspecto aspect ratio tela cheia fullscreen preencher fill slide',
    },
    {
      section: 'accent',
      label: t('settings.surroundIntensity'),
      target: 'presentation-surround-intensity',
      terms: 'intensidade saturação saturacao fundo background intensity saturation',
    },
    {
      section: 'accent',
      label: t('settings.surroundImage'),
      target: 'presentation-surround-image-button',
      terms: 'imagem image logo logomarca ícone icone icon marca capivara instituição institution upload',
    },
    {
      section: 'accent',
      label: t('settings.surroundImagePosition'),
      target: 'presentation-surround-image-position',
      terms: 'posição posicao canto position corner',
    },
    {
      section: 'accent',
      label: t('settings.surroundImageSize'),
      target: 'presentation-surround-image-size',
      terms: 'tamanho size dimensões dimensions',
    },
    {
      section: 'accent',
      label: t('settings.surroundImageOpacity'),
      target: 'presentation-surround-image-opacity',
      terms: 'opacidade opacity transparência transparency',
    },
  ] satisfies Omit<SearchEntry, 'kind'>[];
  return [...categories, ...settings.map((entry) => ({ kind: 'setting' as const, ...entry }))];
}
