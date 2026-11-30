export interface TitleMark {
  start: number;
  end: number;
  bold?: boolean;
  color?: string;
  accent?: boolean;
  highlight?: boolean | string;
  font?: string;
  superscript?: boolean;
  subscript?: boolean;
}

export interface TitleStyle {
  titleColor: string;
  subtitleColor: string;
  background: string;
  bgAlpha: number;
  align: 'left' | 'center' | 'right' | 'justify';
  vertical: 'start' | 'center' | 'end';
  gap: number;
  padding: number;
  lineHeight: number;
  subtitleLineHeight: number;
  balanced: boolean;
  opacity: number;
  radius: number;
  border: boolean;
  accentColor: string;
  highlightColor: string;
}

export interface TituloData {
  titulo: string;
  subtitulo: string;
  semSubtitulo?: boolean;
  descricao?: string;
  tipoVisual?: 'Título' | 'Texto' | 'Caixa';
  formatacao?: { titulo: TitleMark[]; subtitulo: TitleMark[] };
  [extra: string]: unknown;
}

export const DEFAULT_TITLE_STYLE: TitleStyle = {
  titleColor: '',
  subtitleColor: '',
  background: '',
  bgAlpha: 100,
  align: 'left',
  vertical: 'center',
  gap: 1.2,
  padding: 32,
  lineHeight: 1.08,
  subtitleLineHeight: 1.5,
  balanced: false,
  opacity: 100,
  radius: 0,
  border: false,
  accentColor: '#256779',
  highlightColor: '#eee5d2',
};

export const TITLE_STYLE_KEYS = Object.keys(DEFAULT_TITLE_STYLE) as (keyof TitleStyle)[];
