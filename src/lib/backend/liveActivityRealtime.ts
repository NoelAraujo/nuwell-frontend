import { ActivityRealtimeUpdateEnvelopeSchema } from './contratos/liveActivity.contract';
import { isInteractiveProgress, type InteractiveActivityProgress } from './liveActivity';
import type { FaseAtividadeTempoReal } from './codeActivityRealtime';

export type FaseAtividadeAoVivo = FaseAtividadeTempoReal;
export type AtualizacaoAtividadeAoVivo = { fase: FaseAtividadeAoVivo; progresso: InteractiveActivityProgress };

/** `pool` e `poll` aparecem nos dois nomes no backend (handler de ciclo de vida × envelope): aceita ambos. */
const EVENTO = /^(?:quiz|poll|pool|open-response):(started|progress|ended)$/;

/** Lê o envelope `update` de quiz, votação e resposta aberta; de outra sessão ou de código, devolve `null`. */
export function lerAtualizacaoAtividadeAoVivo(mensagem: unknown, sessionId: string): AtualizacaoAtividadeAoVivo | null {
  const envelope = ActivityRealtimeUpdateEnvelopeSchema.safeParse(mensagem);
  if (!envelope.success) return null;
  const { event, payload } = envelope.data.data;
  const fase = EVENTO.exec(event)?.[1] as FaseAtividadeAoVivo | undefined;
  if (!fase || !isInteractiveProgress(payload) || payload.activity.sessionId !== sessionId) return null;
  return { fase, progresso: payload };
}
