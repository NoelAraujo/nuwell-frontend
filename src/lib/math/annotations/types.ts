export type EstiloAnotacoes = 'chamadas' | 'chaves' | 'margem' | 'proximos';

export type SeletorResolvidoEquacao =
  | { tipo: 'trecho' | 'matriz'; inicio: number; fim: number; latex: string }
  | { tipo: 'regiaoMatriz'; matriz: string; linhas: [number, number]; colunas: [number, number] };

export type SeletorEquacao =
  SeletorResolvidoEquacao | { tipo: 'pendente'; motivo: string; anterior?: SeletorResolvidoEquacao };

export interface AlvoEquacao {
  id: string;
  seletor: SeletorEquacao;
}

export interface ComentarioEquacao {
  id: string;
  alvo: string;
  titulo: string;
  texto?: string;
  cor?: string;
  preferencia?: 'auto' | 'acima' | 'abaixo';
  posicoes?: Partial<Record<EstiloAnotacoes, { x: number; y: number }>>;
}

export interface MarcaEquacao {
  id: string;
  alvo: string;
  tipo: 'cor' | 'seta' | 'chave' | 'rotulo';
  cor: string;
  rotulo?: string;
}

export interface DocumentoAnotacoesEquacao {
  estilo: EstiloAnotacoes;
  alvos: AlvoEquacao[];
  comentarios: ComentarioEquacao[];
  marcas?: MarcaEquacao[];
}
