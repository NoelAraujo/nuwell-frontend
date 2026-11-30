import type { TitleModel } from './modelo';
export interface EditorView {
  view: 'block' | 'slide';
  zoom: number;
  compare: boolean;
  pendingType: '' | 'Texto' | 'Caixa';
  activeId?: string;
}
export function montarEditorTitulo(
  root: HTMLElement,
  options: {
    initial: { blocks: TitleModel[] };
    activeId?: string;
    slideRatio?: number;
    onapply: (doc: { blocks: TitleModel[] }) => string | null;
    oncancel: () => void;
    onpreview: (doc: { blocks: TitleModel[] }, view: EditorView) => void;
  },
): { destroy(): void };
