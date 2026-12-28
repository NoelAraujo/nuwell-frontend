import type { BlockType } from '../types';

export type CategoriaDeInsercao = 'texto' | 'stem' | 'interativo' | 'midia';

interface Categoria {
  /** Tipo cujo ícone (IconeBloco) representa a categoria no menu. */
  icone: BlockType;
  tipos: readonly BlockType[];
  nome: { pt: string; en: string };
  descricao: { pt: string; en: string };
}

/**
 * Subcategorias do menu de inserir. A figura mantém uma entrada própria em
 * `ENTRADAS_DE_INSERCAO` para abrir o submenu de origens (arquivo, URL, TikZ).
 */
export const CATEGORIAS_DE_INSERCAO: Readonly<Record<CategoriaDeInsercao, Categoria>> = {
  texto: {
    icone: 'texto',
    tipos: ['titulo', 'texto', 'lista', 'citacao', 'caixa'],
    nome: { pt: 'Texto e estrutura', en: 'Text and structure' },
    descricao: {
      pt: 'Título, parágrafo, lista, citação e caixa',
      en: 'Title, paragraph, list, quote and callout',
    },
  },
  stem: {
    icone: 'equacao',
    tipos: ['equacao', 'codigo', 'tabela', 'indicador', 'fonte'],
    nome: { pt: 'STEM e código', en: 'STEM and code' },
    descricao: {
      pt: 'Equação, código, tabela, indicador e fonte LaTeX',
      en: 'Equation, code, table, metric and LaTeX source',
    },
  },
  interativo: {
    icone: 'atividade',
    tipos: ['atividade', 'relogio', 'timeline'],
    nome: { pt: 'Interativo', en: 'Interactive' },
    descricao: {
      pt: 'Atividade, cronômetro e linha do tempo',
      en: 'Activity, timer and timeline',
    },
  },
  midia: {
    icone: 'objeto3d',
    tipos: ['formas', 'movimento', 'grafos', 'cena3d', 'artigo', 'video', 'objeto3d', 'dispositivo', 'comparacao', 'vazado', 'dinamico'],
    nome: { pt: 'Mídia e visual', en: 'Media and visual' },
    descricao: {
      pt: 'Vídeo, objeto 3D, dispositivo, comparação e efeitos',
      en: 'Video, 3D object, device, comparison and effects',
    },
  },
};

/** Primeira fileira do card Inserir: os tipos que uma aula usa o tempo todo. */
export const ATALHOS_DE_INSERCAO: readonly BlockType[] = [
  'texto',
  'titulo',
  'figura',
  'codigo',
  'equacao',
  'atividade',
];

/** Ordem do menu: a Figura continua sendo entrada própria porque o submenu dela é o das origens da imagem. */
export const ENTRADAS_DE_INSERCAO = [
  { id: 'texto', tipo: null },
  { id: 'stem', tipo: null },
  { id: 'interativo', tipo: null },
  { id: 'figura', tipo: 'figura' },
  { id: 'midia', tipo: null },
] as const;

/** Família de cor do ícone: a categoria do menu, ou `figura`, que tem entrada própria. */
export type CategoriaDoIcone = CategoriaDeInsercao | 'figura';

export function categoriaDoTipo(tipo: BlockType): CategoriaDoIcone {
  for (const [id, categoria] of Object.entries(CATEGORIAS_DE_INSERCAO) as [CategoriaDeInsercao, Categoria][]) {
    if (categoria.tipos.includes(tipo)) return id;
  }
  return 'figura';
}
