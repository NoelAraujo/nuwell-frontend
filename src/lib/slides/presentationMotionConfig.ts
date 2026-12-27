/** Valores e normalização puros das preferências de movimento. */

export const TRANSITIONS = [
  { id: 'none', label: 'Nenhum' },
  { id: 'fade', label: 'Dissolver' },
  { id: 'slide', label: 'Deslizar' },
  { id: 'editorial', label: 'Fluxo' },
  { id: 'morph', label: 'Transformar' },
  { id: 'proof-scroll', label: 'Rolar' },
  { id: 'parallax', label: 'Profundidade' },
  { id: 'burn', label: 'Queimar' },
  { id: 'cube', label: 'Cubo' },
  { id: 'flip', label: 'Moeda' },
] as const;

export type SlideTransition = (typeof TRANSITIONS)[number]['id'];

/**
 * Listas em tempo de execução das uniões abaixo. O tipo SAI delas: incluir um
 * valor novo aqui já o aceita na normalização. Repetir os literais (como era
 * antes) deixava a lista de `normalizeAnimationSettings` para trás em silêncio —
 * o valor novo caía no padrão sem erro nenhum.
 */
const PRESENTATION_MODES = ['static', 'reveal', 'spotlight', 'grow'] as const;
const TEXT_GRANULARITIES = ['block', 'sentence', 'clause'] as const;
const LIST_GRANULARITIES = ['block', 'item'] as const;
const BLOCK_GRANULARITIES = ['block', 'parts'] as const;
const TABLE_GRANULARITIES = ['table', 'row', 'cell'] as const;
const CODE_GRANULARITIES = ['block', 'line', 'group'] as const;
const APPEAR_STYLES = ['fade', 'blur-dim', 'slide-up', 'slide-left', 'zoom', 'box', 'neon', 'underline'] as const;
const SPOTLIGHT_STYLES = [
  'box',
  'neon-box',
  'dashed-box',
  'minimalist',
  'professional',
  'soft',
  'underline',
  'bold',
] as const;
const EQUATION_MORPH_STYLES = ['fade', 'box', 'slide', 'zoom'] as const;

export type PresentationMode = (typeof PRESENTATION_MODES)[number];
export type TextGranularity = (typeof TEXT_GRANULARITIES)[number];
export type ListGranularity = (typeof LIST_GRANULARITIES)[number];
export type BlockGranularity = (typeof BLOCK_GRANULARITIES)[number];
export type TableGranularity = (typeof TABLE_GRANULARITIES)[number];
export type CodeGranularity = (typeof CODE_GRANULARITIES)[number];
export type AppearStyle = (typeof APPEAR_STYLES)[number];
export type SpotlightStyle = (typeof SPOTLIGHT_STYLES)[number];
export type EquationMorphStyle = (typeof EQUATION_MORPH_STYLES)[number];

export interface FragmentGranularity {
  block: BlockGranularity;
  table: TableGranularity;
  code: CodeGranularity;
  text: TextGranularity;
  list: ListGranularity;
}

export interface SlideAnimationSettings {
  mode: PresentationMode;
  appearStyle: AppearStyle;
  spotlightStyle: SpotlightStyle;
  speed: number;
  equationMorph: boolean;
  equationMorphStyle: EquationMorphStyle;
  equationMorphCompletionView: 'all' | 'last';
  granularity: FragmentGranularity;
}

export interface SlideTransitionOverride {
  transition: SlideTransition;
  speed: number;
}

export interface SlideMotionOverride {
  transition?: SlideTransitionOverride;
  animation?: SlideAnimationSettings;
}

const TRANSITION_IDS = TRANSITIONS.map((item) => item.id) as readonly SlideTransition[];

const DEFAULT_SPEED = 1;

export const DEFAULT_ANIMATION_SETTINGS: SlideAnimationSettings = {
  mode: 'reveal',
  appearStyle: 'fade',
  spotlightStyle: 'box',
  speed: DEFAULT_SPEED,
  equationMorph: false,
  equationMorphStyle: 'fade',
  equationMorphCompletionView: 'last',
  granularity: { block: 'block', table: 'table', code: 'block', text: 'block', list: 'item' },
};

function member<T extends string>(value: unknown, values: readonly T[]): value is T {
  return typeof value === 'string' && (values as readonly string[]).includes(value);
}

export function clampMotionSpeed(value: unknown): number {
  if (typeof value !== 'number') return DEFAULT_SPEED;
  const speed = value;
  return Number.isFinite(speed) ? Math.min(2, Math.max(0.5, Number(speed.toFixed(2)))) : DEFAULT_SPEED;
}

export function normalizeAnimationSettings(value: unknown): SlideAnimationSettings {
  const raw = value && typeof value === 'object' ? (value as Partial<SlideAnimationSettings>) : {};
  const granularity: Partial<FragmentGranularity> =
    raw.granularity && typeof raw.granularity === 'object' ? (raw.granularity as Partial<FragmentGranularity>) : {};
  // Older preferences only had generic block granularity. Its `parts`
  // setting corresponded to revealing table cells and code lines.
  const legacyParts = granularity.block === 'parts';
  return {
    mode: member(raw.mode, PRESENTATION_MODES) ? raw.mode : DEFAULT_ANIMATION_SETTINGS.mode,
    appearStyle: member(raw.appearStyle, APPEAR_STYLES) ? raw.appearStyle : DEFAULT_ANIMATION_SETTINGS.appearStyle,
    spotlightStyle: member(raw.spotlightStyle, SPOTLIGHT_STYLES)
      ? raw.spotlightStyle
      : DEFAULT_ANIMATION_SETTINGS.spotlightStyle,
    speed: clampMotionSpeed(raw.speed),
    equationMorph:
      typeof raw.equationMorph === 'boolean' ? raw.equationMorph : DEFAULT_ANIMATION_SETTINGS.equationMorph,
    equationMorphStyle: member(raw.equationMorphStyle, EQUATION_MORPH_STYLES)
      ? raw.equationMorphStyle
      : DEFAULT_ANIMATION_SETTINGS.equationMorphStyle,
    equationMorphCompletionView:
      raw.equationMorphCompletionView === 'all' || raw.equationMorphCompletionView === 'last'
        ? raw.equationMorphCompletionView
        : DEFAULT_ANIMATION_SETTINGS.equationMorphCompletionView,
    granularity: {
      block: member(granularity.block, BLOCK_GRANULARITIES)
        ? granularity.block
        : DEFAULT_ANIMATION_SETTINGS.granularity.block,
      table: member(granularity.table, TABLE_GRANULARITIES)
        ? granularity.table
        : legacyParts
          ? 'cell'
          : DEFAULT_ANIMATION_SETTINGS.granularity.table,
      code: member(granularity.code, CODE_GRANULARITIES)
        ? granularity.code
        : legacyParts
          ? 'line'
          : DEFAULT_ANIMATION_SETTINGS.granularity.code,
      text: member(granularity.text, TEXT_GRANULARITIES)
        ? granularity.text
        : DEFAULT_ANIMATION_SETTINGS.granularity.text,
      list: member(granularity.list, LIST_GRANULARITIES)
        ? granularity.list
        : DEFAULT_ANIMATION_SETTINGS.granularity.list,
    },
  };
}

export function normalizeSlideTransitionOverride(value: unknown): SlideTransitionOverride | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as Partial<SlideTransitionOverride>;
  if (!member(raw.transition, TRANSITION_IDS)) return undefined;
  return {
    transition: raw.transition,
    speed: clampMotionSpeed(raw.speed),
  };
}

export function normalizeSlideMotionOverride(value: unknown): SlideMotionOverride | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as { transition?: unknown; animation?: unknown };
  const transition = normalizeSlideTransitionOverride(raw.transition);
  const animation =
    raw.animation && typeof raw.animation === 'object' ? normalizeAnimationSettings(raw.animation) : undefined;
  if (!transition && !animation) return undefined;
  return {
    ...(transition ? { transition } : {}),
    ...(animation ? { animation } : {}),
  };
}

export function resolveSlideTransition(
  slide: { motion?: SlideMotionOverride } | undefined,
  global: { transition: SlideTransition; transitionSpeed: number },
): { transition: SlideTransition; speed: number; overridden: boolean } {
  const override = slide?.motion?.transition;
  if (override) {
    return { transition: override.transition, speed: override.speed, overridden: true };
  }
  return { transition: global.transition, speed: global.transitionSpeed, overridden: false };
}

export function resolveSlideAnimation(
  slide: { motion?: SlideMotionOverride } | undefined,
  global: SlideAnimationSettings,
): { animation: SlideAnimationSettings; overridden: boolean } {
  const override = slide?.motion?.animation;
  if (override) {
    return { animation: override, overridden: true };
  }
  return { animation: global, overridden: false };
}
