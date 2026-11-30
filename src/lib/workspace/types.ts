/** Persistent file workspace. Presentation IDs remain valid legacy /api/projetos keys. */
export interface WorkspaceStorage {
  id: string;
  nome: string;
  caminho: string;
  padrao?: boolean;
}
export interface WorkspaceProject {
  id: string;
  nome: string;
  pastaId: string;
  caminho: string;
}
export interface WorkspacePresentation {
  id: string;
  titulo: string;
  projetoId: string;
  pastaId: string;
  caminho: string;
  slides: number;
  modificadoEm: string;
  revisao: string;
}
export interface WorkspaceSnapshot {
  projetos: WorkspaceProject[];
  apresentacoes: WorkspacePresentation[];
  pastas: WorkspaceStorage[];
  pastaPadrao: string;
}
export type WorkspaceCommand =
  | { acao: 'criar-projeto'; nome: string; pastaId: string }
  | { acao: 'renomear-projeto'; id: string; nome: string }
  | { acao: 'excluir-projeto'; id: string }
  | { acao: 'mover-projeto'; id: string; pastaId: string }
  | { acao: 'adicionar-pasta'; nome: string; caminho: string }
  | { acao: 'pasta-padrao'; id: string }
  | {
      acao: 'criar-apresentacao';
      titulo: string;
      projetoId: string;
      pastaId?: string;
      texto?: string;
      origemId?: string;
    }
  | { acao: 'renomear-apresentacao'; id: string; titulo: string }
  | { acao: 'excluir-apresentacao'; id: string }
  | { acao: 'mover-apresentacao'; id: string; projetoId?: string; pastaId?: string }
  | { acao: 'adotar-apresentacao'; id: string; projetoId: string; pastaId?: string };
export interface WorkspaceResult {
  workspace: WorkspaceSnapshot;
  id?: string;
}
