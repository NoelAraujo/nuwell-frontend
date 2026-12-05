import { apiFetch } from './apiFetch';
import { readStrictJson } from './http';
import {
  CodeDraftPatchSchema,
  CodeDraftResponseSchema,
  desembrulharRespostaDraft,
  type CodeDraftDocument,
  type CodeDraftPatchRequest,
} from './contratos/codeDraft.contract';

const JSON_HEADERS = { 'Content-Type': 'application/json' };
const sessaoCodigo = (sessionId: string) => `/api/code-activity/${encodeURIComponent(sessionId)}/draft`;

/**
 * Busca o rascunho de um aluno. Aluno autenticado omite `studentId`; o
 * professor informa o aluno selecionado.
 */
export async function fetchCodeDraft(
  sessionId: string,
  activityId: string,
  studentId?: string,
  token?: string,
): Promise<CodeDraftDocument> {
  const params = new URLSearchParams({ activityId });
  if (studentId) params.set('studentId', studentId);

  const response = await apiFetch(`${sessaoCodigo(sessionId)}?${params.toString()}`, {
    token,
    cache: 'no-store',
  });

  const body = await readStrictJson(response, CodeDraftResponseSchema, 'Falha ao buscar o rascunho de código');
  return desembrulharRespostaDraft(body);
}

/**
 * Aplica um comando de edição/assunção/devolução/entrega. O corpo usa a
 * revisão conhecida pelo cliente e é validado antes de chegar à rede.
 */
export async function patchCodeDraft(
  sessionId: string,
  request: CodeDraftPatchRequest,
  token?: string,
): Promise<CodeDraftDocument> {
  const payload = CodeDraftPatchSchema.parse(request);
  const response = await apiFetch(sessaoCodigo(sessionId), {
    method: 'PATCH',
    headers: JSON_HEADERS,
    token,
    body: JSON.stringify(payload),
  });

  const body = await readStrictJson(response, CodeDraftResponseSchema, 'Falha ao salvar o rascunho de código');
  return desembrulharRespostaDraft(body);
}

export type { CodeDraftDocument, CodeDraftPatchRequest };
