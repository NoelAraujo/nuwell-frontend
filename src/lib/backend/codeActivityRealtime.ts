import { ActivityRealtimeUpdateEnvelopeSchema, CodeActivityProgressSchema } from './contratos/liveActivity.contract';
import { CodeDraftDocumentSchema, type CodeDraftDocument } from './contratos/codeDraft.contract';
import type { CodeActivityProgress } from './codeActivity';

export type FaseAtividadeTempoReal = 'started' | 'progress' | 'ended';
export type FaseAtividadeCodigo = FaseAtividadeTempoReal;
export type AtualizacaoCodigo = { fase: FaseAtividadeCodigo; progresso: CodeActivityProgress };
export type RazaoCicloSessaoCodigo = 'ended' | 'restarted';
export type EventoCicloSessaoCodigo = {
  sessionId: string;
  reason: RazaoCicloSessaoCodigo;
  updatedAt?: number;
};

/** Socket.IO entrega um único evento `update`; o nome da atividade vem no envelope. */
export function lerAtualizacaoCodigo(mensagem: unknown, sessionId: string): AtualizacaoCodigo | null {
  const resultado = ActivityRealtimeUpdateEnvelopeSchema.safeParse(mensagem);
  if (!resultado.success) return null;
  const { event, payload } = resultado.data.data;
  const fase = /^code-activity:(started|progress|ended)$/.exec(event)?.[1] as FaseAtividadeCodigo | undefined;
  const progresso = CodeActivityProgressSchema.safeParse(payload);
  if (!fase || !progresso.success || progresso.data.activity.sessionId !== sessionId) return null;
  return { fase, progresso: progresso.data };
}

export type EventoDraftCodigo = {
  activityId: string;
  studentId: string;
  documento: CodeDraftDocument;
};

/**
 * Valida o evento `code:draft:changed`. O backend o emite fora do envelope
 * `update`; aceitamos também o envelope canônico para não quebrar durante a
 * transição do contrato.
 */
export function lerEventoDraftCodigo(mensagem: unknown): EventoDraftCodigo | null {
  if (!mensagem || typeof mensagem !== 'object') return null;
  const registro = mensagem as Record<string, unknown>;
  const dados =
    registro.success === true && registro.data && typeof registro.data === 'object'
      ? (registro.data as Record<string, unknown>)
      : registro;

  if (typeof dados.activityId !== 'string' || !dados.activityId) return null;
  if (typeof dados.studentId !== 'string' || !dados.studentId) return null;
  const documento = CodeDraftDocumentSchema.safeParse(dados.documento);
  if (!documento.success) return null;

  return {
    activityId: dados.activityId,
    studentId: dados.studentId,
    documento: documento.data,
  };
}

/** Lê notificações `session:lifecycle` (`ended` ou `restarted`) emitidas pelo backend na sala da sessão. */
export function lerEventoCicloSessao(mensagem: unknown, sessionId: string): EventoCicloSessaoCodigo | null {
  const resultado = ActivityRealtimeUpdateEnvelopeSchema.safeParse(mensagem);
  if (!resultado.success) return null;
  const { event, payload } = resultado.data.data;
  if (event !== 'session:lifecycle' || !payload || typeof payload !== 'object') return null;
  const candidato = payload as { sessionId?: unknown; reason?: unknown; updatedAt?: unknown };
  if (candidato.sessionId !== sessionId) return null;
  const reason: RazaoCicloSessaoCodigo = candidato.reason === 'restarted' ? 'restarted' : 'ended';
  return {
    sessionId,
    reason,
    updatedAt: typeof candidato.updatedAt === 'number' ? candidato.updatedAt : undefined,
  };
}
