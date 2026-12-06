import type { ActivityProgressUnit, CodeActivity, CodeActivityStudentStatus } from '../../../backend/codeActivity';
import type { SocketConnectionStatus } from '../../../backend/socketStore.svelte';

/** Formata segundos inteiros em `mm:ss` ou `h:mm:ss` quando há horas cheias. */
export function formatarDuracao(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function rotuloModoAtividade(mode: string): string {
  if (mode === 'free' || mode === 'livre') return 'Edição livre';
  if (mode === 'gaps' || mode === 'lacunas') return 'Completar código';
  return mode === 'reconstruction' ? 'Reconstrução' : 'Digitação';
}

export function rotuloUnidadeAtividade(unit?: ActivityProgressUnit, capitalize = false): string {
  const label = unit === 'items' ? 'itens' : unit === 'chars' ? 'caracteres' : 'linhas';
  return capitalize ? `${label.charAt(0).toUpperCase()}${label.slice(1)}` : label;
}

const ROTULOS_STATUS_ALUNO: Record<CodeActivityStudentStatus, string> = {
  typing: 'Digitando',
  done: 'Concluído',
  offline: 'Offline',
  idle: 'Aguardando',
};

export function rotuloStatusAluno(status: CodeActivityStudentStatus): string {
  return ROTULOS_STATUS_ALUNO[status] ?? 'Aguardando';
}

/**
 * Resolve o título amigável da atividade, descartando placeholders legados
 * como `"Slide 2"` (que expunham o ID interno do slide em vez de um título real).
 */
export function formatarTituloAtividade(activity: Pick<CodeActivity, 'slideTitle' | 'title' | 'mode'> | null): string {
  const candidate = (activity?.slideTitle || activity?.title || '').trim();
  if (!candidate || /^slide\s+\d+$/i.test(candidate)) {
    const modo = rotuloModoAtividade(activity?.mode ?? 'typing').toLowerCase();
    return `Atividade de ${modo}`;
  }
  return candidate;
}

export interface AtividadeComTempo {
  status?: 'active' | 'ended';
  startedAt?: number;
  endsAt?: number;
  durationSeconds?: number;
}

/** Indica se o prazo (`endsAt`) da atividade já expirou no relógio local. */
export function atividadeExpirada(activity: AtividadeComTempo | null | undefined, nowMs: number): boolean {
  return Boolean(activity && typeof activity.endsAt === 'number' && activity.endsAt > 0 && nowMs >= activity.endsAt);
}

/** Calcula quantos segundos restam até `endsAt`, zerando se a atividade já encerrou. */
export function calcularSegundosRestantes(activity: AtividadeComTempo | null | undefined, nowMs: number): number {
  if (!activity || activity.status === 'ended' || !activity.endsAt) return 0;
  return Math.max(0, Math.ceil((activity.endsAt - nowMs) / 1000));
}

/** Calcula a porcentagem [0, 100] de tempo restante da atividade. */
export function calcularPercentualTempoRestante(
  activity: AtividadeComTempo | null | undefined,
  remainingSeconds: number,
): number {
  if (!activity || activity.status === 'ended') return 0;
  const endsAt = activity.endsAt ?? 0;
  const startedAt = activity.startedAt ?? 0;
  const totalSeconds =
    typeof activity.durationSeconds === 'number' && activity.durationSeconds > 0
      ? activity.durationSeconds
      : Math.max(1, Math.ceil((endsAt - startedAt) / 1000));
  return Math.max(0, Math.min(100, Math.round((remainingSeconds / totalSeconds) * 100)));
}

const ROTULOS_CONEXAO_SOCKET: Record<SocketConnectionStatus, string> = {
  connected: 'Conectado',
  connecting: 'Conectando...',
  unavailable: 'Reconectando...',
  idle: 'Desconectado',
};

export function rotuloConexaoSocket(status: SocketConnectionStatus): string {
  return ROTULOS_CONEXAO_SOCKET[status] ?? 'Desconectado';
}
