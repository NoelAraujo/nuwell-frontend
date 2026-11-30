import type { TitleMark, TitleStyle } from './tipos.js';
export interface TitleModel extends TitleStyle {
  id: string;
  slide?: string;
  title: string;
  subtitle: string;
  showSubtitle: boolean;
  kind: 'Título' | 'Texto' | 'Caixa';
  description: string;
  marks: { title: TitleMark[]; subtitle: TitleMark[] };
}
export const defaults: Omit<TitleModel, 'id' | 'slide'>;
export const styleKeys: (keyof TitleStyle)[];
export const theme: { title: string; subtitle: string; slide: string; accent: string; highlight: string };
export function runsFor(text: string, marks: TitleMark[]): (TitleMark & { text: string })[];
export function editText(
  block: Pick<TitleModel, 'title' | 'subtitle' | 'marks'>,
  field: 'title' | 'subtitle',
  text: string,
): void;
export function styleOf(block: TitleModel): TitleStyle;
