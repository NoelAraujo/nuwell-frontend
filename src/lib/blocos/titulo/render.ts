import type { Block } from '../../types';
import { DEFAULT_TITLE_STYLE } from './tipos.ts';

const ALINHAMENTO_VERTICAL = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
} as const;

type TitleBlock = Extract<Block, { type: 'titulo' }>;

export function temEdicaoTitulo(block: Block): block is TitleBlock {
  return block.type === 'titulo' && Boolean(block.aparencia?.titulo || block.data.formatacao || block.data.tipoVisual);
}

/** Container units follow the real slide frame, including thumbnails and export. */
export function estiloTitulo(block: Block): string {
  if (!temEdicaoTitulo(block)) return '';

  const style = { ...DEFAULT_TITLE_STYLE, ...block.aparencia?.titulo };
  const appearance = block.aparencia;
  // Quick settings take precedence while set; clearing them restores title style.
  const titleColor = appearance?.corTexto || style.titleColor || 'var(--deck-ink)';
  const subtitleColor = appearance?.corSecundaria || style.subtitleColor || 'var(--deck-muted)';
  const background = appearance?.corFundo || style.background;
  const alignment = appearance?.alinhamento || style.align;
  const vertical = ALINHAMENTO_VERTICAL[style.vertical] ?? ALINHAMENTO_VERTICAL.center;
  const fontSize =
    block.data.tipoVisual === 'Texto'
      ? 'var(--deck-font-corpo)'
      : block.data.tipoVisual === 'Caixa'
        ? 'var(--deck-font-subtitulo)'
        : 'var(--deck-font-titulo)';
  const blockBackground = appearance?.corFundo
    ? `background:${appearance.corFundo}`
    : background
      ? `background:color-mix(in srgb, ${background} ${style.bgAlpha}%, transparent)`
      : 'background:transparent';
  const border = appearance?.borda
    ? `inset 0 0 0 1.5px ${appearance.borda}`
    : style.border
      ? 'inset 0 0 0 1px var(--titulo-accent)'
      : 'none';

  return [
    `--titulo-cor:${titleColor}`,
    `--titulo-secundaria:${subtitleColor}`,
    `--titulo-accent:${style.accentColor}`,
    `--titulo-highlight:${style.highlightColor}`,
    `--titulo-linha:${style.lineHeight}`,
    `--titulo-sub-linha:${style.subtitleLineHeight}`,
    `--titulo-gap:${style.gap}em`,
    `--titulo-peso:${block.data.tipoVisual === 'Texto' ? 400 : 700}`,
    `--titulo-tamanho:${fontSize}`,
    `--titulo-wrap:${style.balanced ? 'balance' : 'wrap'}`,
    `padding:${style.padding / 9.6}cqw`,
    `text-align:${alignment}`,
    `opacity:${style.opacity / 100}`,
    `border-radius:${style.radius / 9.6}cqw`,
    'display:flex',
    'flex-direction:column',
    `justify-content:${vertical}`,
    blockBackground,
    `box-shadow:${border}`,
  ].join(';');
}
