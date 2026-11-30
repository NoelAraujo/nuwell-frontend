/**
 * Constantes e tipos comuns da Fonte ao Vivo: chaves de persistência, limites
 * do divisor e o arredondamento gravado em `CHAVE_SPLIT`. Sem estado reativo.
 */
export type ModoLayout = 'dividido' | 'slides';

export const CHAVE_LAYOUT = 'nuwell-fonte-ao-vivo:layout';
export const CHAVE_SPLIT = 'nuwell-fonte-ao-vivo:split';
export const CHAVE_SIDEBAR = 'nuwell-fonte-ao-vivo:sidebar';
export const CHAVE_WRAP = 'nuwell-fonte-ao-vivo:wrap';
export const SPLIT_MIN = 22;
export const SPLIT_MAX = 70;
export const SPLIT_PADRAO = 38;
export const DEBOUNCE_SALVAR_MS = 450;
/** Janela em que uma alteração vinda do monitor é o eco do próprio salvamento. */
export const ECO_SALVAMENTO_MS = 1200;

/** Limita ao intervalo permitido e arredonda para 1 casa decimal (é o valor gravado em `CHAVE_SPLIT`). */
export function limitarPercentualSplit(percentual: number): number {
  return Math.round(Math.max(SPLIT_MIN, Math.min(SPLIT_MAX, percentual)) * 10) / 10;
}
