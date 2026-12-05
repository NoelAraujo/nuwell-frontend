import { temBackend } from './configuracao';
import { z } from 'zod';
import {
  type CodeActivityProgress,
  type ReportCodeActivityProgressRequest,
  type StartCodeActivityRequest,
} from './codeActivity';
import {
  CodeActivityProgressSchema,
  EndCodeActivitySchema,
  ReportCodeActivityProgressSchema,
  StartCodeActivitySchema,
} from './contratos/liveActivity.contract';
import { apiFetch } from './apiFetch';
import { readCanonicalJson } from './http';
import { atribuirNomeAluno, renameStudent } from './liveActivityApi';

export { atribuirNomeAluno, renameStudent };

const JSON_HEADERS = { 'Content-Type': 'application/json' };
const sessaoCodigo = (sessionId: string) => `/api/code-activity/${encodeURIComponent(sessionId)}`;

const CodeActivitySessionLifecycleResponseSchema = z.object({
  sessionId: z.string(),
  reason: z.enum(['ended', 'restarted']),
  notified: z.boolean(),
});

export type CodeActivitySessionLifecycleReason = z.infer<typeof CodeActivitySessionLifecycleResponseSchema>['reason'];

export const hasCodeActivityBackend = temBackend;

export async function startCodeActivity(
  request: StartCodeActivityRequest,
  token?: string,
): Promise<CodeActivityProgress> {
  const payload = StartCodeActivitySchema.parse(request);
  const response = await apiFetch('/api/code-activity/start', {
    method: 'POST',
    headers: JSON_HEADERS,
    token,
    body: JSON.stringify(payload),
  });

  return readCanonicalJson(response, CodeActivityProgressSchema, 'Falha ao iniciar atividade');
}

export async function fetchCodeActivityProgress(
  sessionId: string,
  activityId?: string,
  token?: string,
): Promise<CodeActivityProgress> {
  const query = activityId ? `?activityId=${encodeURIComponent(activityId)}` : '';
  const response = await apiFetch(`${sessaoCodigo(sessionId)}/progress${query}`, {
    token,
    cache: 'no-store',
  });

  return readCanonicalJson(response, CodeActivityProgressSchema, 'Falha ao buscar progresso');
}

export async function endCodeActivity(
  sessionId: string,
  activityId: string,
  token?: string,
): Promise<CodeActivityProgress> {
  const payload = EndCodeActivitySchema.parse({ activityId });
  const response = await apiFetch(`${sessaoCodigo(sessionId)}/end`, {
    method: 'POST',
    headers: JSON_HEADERS,
    token,
    body: JSON.stringify(payload),
  });

  return readCanonicalJson(response, CodeActivityProgressSchema, 'Falha ao encerrar atividade');
}

export async function notifyCodeActivitySessionLifecycle(
  sessionId: string,
  reason: CodeActivitySessionLifecycleReason,
  token?: string,
): Promise<z.infer<typeof CodeActivitySessionLifecycleResponseSchema>> {
  const response = await apiFetch(`${sessaoCodigo(sessionId)}/session`, {
    method: 'POST',
    headers: JSON_HEADERS,
    token,
    body: JSON.stringify({ reason }),
  });

  return readCanonicalJson(response, CodeActivitySessionLifecycleResponseSchema, 'Falha ao notificar sessão');
}

export async function reportCodeActivityProgress(
  sessionId: string,
  request: ReportCodeActivityProgressRequest,
  token?: string,
): Promise<CodeActivityProgress> {
  const payload = ReportCodeActivityProgressSchema.parse(request);
  const response = await apiFetch(`${sessaoCodigo(sessionId)}/progress`, {
    method: 'POST',
    headers: JSON_HEADERS,
    token,
    body: JSON.stringify(payload),
  });

  return readCanonicalJson(response, CodeActivityProgressSchema, 'Falha ao reportar progresso');
}
