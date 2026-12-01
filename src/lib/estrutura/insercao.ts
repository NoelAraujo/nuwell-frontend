import type { IconName } from '../components/Icon.svelte';
import type { BlockType } from '../types';

/** Ícone de cada tipo de bloco nos menus de inserir. */
export const ICONE_DO_TIPO: Readonly<Record<BlockType, IconName>> = {
  timeline: 'list',
  atividade: 'check',
  video: 'play',
  relogio: 'clock',
  objeto3d: 'image',
  vazado: 'cutoutText',
  dispositivo: 'image',
  dinamico: 'image',
  comparacao: 'compare',
  titulo: 'heading',
  texto: 'paragraph',
  indicador: 'chart',
  figura: 'image',
  lista: 'list',
  equacao: 'summation',
  citacao: 'quote',
  codigo: 'paragraph',
  tabela: 'grid',
  caixa: 'layers',
  fonte: 'paragraph',
};

export type CategoriaDeInsercao = 'texto' | 'dados' | 'midia';

interface Categoria {
  icone: IconName;
  tipos: readonly BlockType[];
  nome: { pt: string; en: string };
  descricao: { pt: string; en: string };
}

/** Subcategorias do menu de inserir: o mesmo mecanismo de submenu da Figura, para a lista não passar de 4 entradas. */
export const CATEGORIAS_DE_INSERCAO: Readonly<Record<CategoriaDeInsercao, Categoria>> = {
  texto: {
    icone: 'paragraph',
    tipos: ['titulo', 'texto', 'lista', 'citacao', 'caixa', 'fonte'],
    nome: { pt: 'Texto', en: 'Text' },
    descricao: { pt: 'Título, parágrafo, lista, citação…', en: 'Title, paragraph, list, quote…' },
  },
  dados: {
    icone: 'chart',
    tipos: ['equacao', 'tabela', 'indicador', 'codigo', 'timeline', 'atividade', 'relogio'],
    nome: { pt: 'Dados e matemática', en: 'Data and math' },
    descricao: {
      pt: 'Equação, tabela, indicador, código, linha do tempo, atividade, relógio',
      en: 'Equation, table, metric, code, timeline, activity, clock',
    },
  },
  midia: {
    icone: 'layers',
    tipos: ['video', 'objeto3d', 'dispositivo', 'comparacao', 'vazado', 'dinamico'],
    nome: { pt: 'Mídia e efeitos', en: 'Media and effects' },
    descricao: {
      pt: 'Vídeo, dispositivo, comparação, fundo dinâmico…',
      en: 'Video, device, comparison, dynamic background…',
    },
  },
};

/** Primeira fileira do card Inserir: os tipos que uma aula usa o tempo todo. */
export const ATALHOS_DE_INSERCAO: readonly BlockType[] = ['texto', 'titulo', 'equacao', 'atividade'];

/** Ordem do menu: a Figura continua sendo entrada própria porque o submenu dela é o das origens da imagem. */
export const ENTRADAS_DE_INSERCAO = [
  { id: 'texto', tipo: null },
  { id: 'dados', tipo: null },
  { id: 'figura', tipo: 'figura' },
  { id: 'midia', tipo: null },
] as const;
