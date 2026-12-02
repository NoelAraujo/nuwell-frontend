import type { BlockType } from '../types';

/** Grupo de categoria da ferramenta, usado no filtro de "Todas as opções". */
export type StudioGroupId =
  | 'conteudo'
  | 'aparencia'
  | 'estrutura'
  | 'dados'
  | 'visualizacao'
  | 'transformar'
  | 'apresentacao'
  | 'execucao'
  | 'conversao'
  | 'imagem'
  | 'matematica';

export interface StudioTool {
  id: string;
  /** Chave i18n do rótulo. */
  label: string;
  group: StudioGroupId;
  /** Termos extras de busca (pt/en), além do rótulo e descrição. */
  terms?: string;
  /** Ícone do catálogo compartilhado. */
  icon?: string;
  /** Ferramenta de acesso frequente; o catálogo lista as principais primeiro. */
  quick?: boolean;
}

export interface StudioCatalogEntry {
  type: BlockType;
  label: string;
  subtitle: string;
  tools: StudioTool[];
  /** Ferramentas principais do bloco; as abas listam o catálogo completo. */
  quickTools: string[];
}
