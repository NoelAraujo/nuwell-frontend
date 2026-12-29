import { idioma, t } from '../idioma.svelte';

export type SnapshotEditor = {
  title: string;
  metadados: import('../../deck/ndjson').Deck['metadados'];
  width: number;
  height: number;
  raioBlocos: number;
  espacoBlocos: number;
  margemSlide: number;
  slides: import('../../types').Slide[];
  active: number;
  selectedBlock: { slideId: number; blockId: import('../../types').BlockId } | null;
  config?: import('../../deck/ndjson').ConfiguracoesDoDeck;
};

export type SinaisHistorico = {
  passos: number;
  passosRefazer: number;
  actionRevision: number;
  announcement: string;
  historicoDaSala: { desfazer(): void; refazer(): void } | null;
};

/** Abre um passo de undo, limpa redo e atualiza os sinais observados pela interface. */
export function registrarPasso<T>(
  estado: SinaisHistorico,
  historico: T[],
  refazer: T[],
  fotografar: () => T,
  limite: number,
  definirOrigemVisual: () => void,
): void {
  definirOrigemVisual();
  estado.actionRevision++;
  estado.announcement = '';
  adicionarFotografia(historico, fotografar(), limite);
  refazer.length = 0;
  estado.passos = historico.length;
  estado.passosRefazer = 0;
}

/** Desfaz um passo local ou encaminha a ação para o histórico da sala compartilhada. */
export function desfazerPasso<T>(
  estado: SinaisHistorico,
  historico: T[],
  refazer: T[],
  fotografarComo: (estado: T) => T,
  restaurar: (estado: T) => void,
): boolean {
  if (estado.historicoDaSala) {
    estado.historicoDaSala.desfazer();
    return true;
  }
  const anterior = historico.pop();
  estado.passos = historico.length;
  if (!anterior) {
    estado.announcement = idioma.atual === 'pt-BR' ? 'Não há nada para desfazer.' : t('editor.nothingUndo');
    return false;
  }
  refazer.push(fotografarComo(anterior));
  estado.passosRefazer = refazer.length;
  restaurar(anterior);
  estado.announcement = idioma.atual === 'pt-BR' ? 'Desfeito.' : t('editor.undone');
  return true;
}

/** Refaz um passo preservando o limite da pilha de undo. */
export function refazerPasso<T>(
  estado: SinaisHistorico,
  historico: T[],
  refazer: T[],
  fotografarComo: (estado: T) => T,
  restaurar: (estado: T) => void,
  limite: number,
): boolean {
  if (estado.historicoDaSala) {
    estado.historicoDaSala.refazer();
    return true;
  }
  const posterior = refazer.pop();
  estado.passosRefazer = refazer.length;
  if (!posterior) {
    estado.announcement = idioma.atual === 'pt-BR' ? 'Não há nada para refazer.' : t('editor.nothingRedo');
    return false;
  }
  adicionarFotografia(historico, fotografarComo(posterior), limite);
  estado.passos = historico.length;
  restaurar(posterior);
  estado.announcement = idioma.atual === 'pt-BR' ? 'Refeito.' : t('editor.redone');
  return true;
}

/** Mantém o teto do histórico depois de acrescentar uma fotografia. */
export function adicionarFotografia<T>(historico: T[], fotografia: T, limite: number): void {
  historico.push(fotografia);
  if (historico.length > limite) historico.shift();
}

/** Limita o índice salvo ao deck atual, inclusive quando ele está vazio. */
export function limitarIndice(indice: number, quantidade: number): number {
  return Math.max(0, Math.min(indice, quantidade - 1));
}
