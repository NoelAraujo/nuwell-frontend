export interface AtividadeComModo {
  mode?: string;
  kind?: string;
}

/** Detecta a modalidade de edição livre que o backend inicia como `code.free`. */
export function ehAtividadeCodigoLivre(atividade: AtividadeComModo | null | undefined): boolean {
  if (!atividade) return false;
  return atividade.mode === 'free' || atividade.kind === 'code.free';
}

/** Detecta a modalidade de completar lacunas que o backend inicia como `code.gaps`. */
export function ehAtividadeLacunas(atividade: AtividadeComModo | null | undefined): boolean {
  if (!atividade) return false;
  return atividade.mode === 'gaps' || atividade.kind === 'code.gaps';
}

/** Modalidades cujo código do aluno é inspecionado pelo professor via rascunho colaborativo. */
export function ehAtividadeCodigoComRascunho(atividade: AtividadeComModo | null | undefined): boolean {
  return ehAtividadeCodigoLivre(atividade) || ehAtividadeLacunas(atividade);
}
