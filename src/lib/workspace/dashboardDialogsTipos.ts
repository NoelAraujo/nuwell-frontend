/**
 * Tipos do `DashboardDialogs`: o seletor de modal aberto (`ModalKind`) e o
 * contrato de callbacks (`Props`) que o dashboard fornece ao componente.
 */

export type ModalKind = 'nova' | 'importar' | 'mover' | 'renomear' | 'excluir' | 'pasta';

export interface Props {
  onopened?: (id: string) => void;
  onimported?: (id: string) => void;
  ondeleted?: (ids: string[]) => void;
  onmutated?: (mensagem?: string) => void;
  oncancelled?: () => void;
}
