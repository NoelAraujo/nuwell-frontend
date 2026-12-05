export interface AtividadeComModo {
  mode?: string;
  kind?: string;
}

/** Detecta a modalidade de edição livre que o backend inicia como `code.free`. */
export function ehAtividadeCodigoLivre(atividade: AtividadeComModo | null | undefined): boolean {
  if (!atividade) return false;
  return atividade.mode === 'free' || atividade.kind === 'code.free';
}
