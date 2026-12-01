import {
  LiveSessionControlPayloadSchema,
  LiveSessionStateSchema,
  RestartLiveSessionSchema,
} from './contratos/liveActivity.contract';
import { apiFetch } from './apiFetch';
import { readCanonicalJson } from './http';
import { obterCredenciaisProfessor } from './teacherSession';

const JSON_HEADERS = { 'Content-Type': 'application/json' };
const sessao = (sessionId: string) => `/api/live-activity/${encodeURIComponent(sessionId)}/session`;

/**
 * Usa o Bearer informado (aluno ou professor) ou, sem ele, renova/reaproveita a
 * credencial de professor da sessão atual.
 */
async function tokenDaSessao(token?: string): Promise<string> {
  if (token) return token;
  return (await obterCredenciaisProfessor()).token;
}

/** Estado de pausa da sessão ao vivo; aceita professor ou aluno da sessão. */
export async function fetchLiveSessionState(sessionId: string, token?: string) {
  const resposta = await apiFetch(`${sessao(sessionId)}/state`, {
    token: await tokenDaSessao(token),
    cache: 'no-store',
  });
  return readCanonicalJson(resposta, LiveSessionStateSchema, 'Falha ao consultar a sessão ao vivo');
}

export async function pauseLiveSession(sessionId: string, token?: string) {
  const resposta = await apiFetch(`${sessao(sessionId)}/pause`, {
    method: 'POST',
    headers: JSON_HEADERS,
    token: await tokenDaSessao(token),
  });
  return readCanonicalJson(resposta, LiveSessionControlPayloadSchema, 'Falha ao pausar a sessão ao vivo');
}

export async function resumeLiveSession(sessionId: string, token?: string) {
  const resposta = await apiFetch(`${sessao(sessionId)}/resume`, {
    method: 'POST',
    headers: JSON_HEADERS,
    token: await tokenDaSessao(token),
  });
  return readCanonicalJson(resposta, LiveSessionControlPayloadSchema, 'Falha ao retomar a sessão ao vivo');
}

export async function disconnectLiveSessionStudents(sessionId: string, token?: string) {
  const resposta = await apiFetch(`${sessao(sessionId)}/disconnect-students`, {
    method: 'POST',
    headers: JSON_HEADERS,
    token: await tokenDaSessao(token),
  });
  return readCanonicalJson(
    resposta,
    LiveSessionControlPayloadSchema,
    'Falha ao desconectar os alunos da sessão ao vivo',
  );
}

export async function restartLiveSession(sessionId: string, newSessionId: string, token?: string) {
  const corpo = RestartLiveSessionSchema.parse({ newSessionId });
  const resposta = await apiFetch(`${sessao(sessionId)}/restart`, {
    method: 'POST',
    headers: JSON_HEADERS,
    token: await tokenDaSessao(token),
    body: JSON.stringify(corpo),
  });
  return readCanonicalJson(resposta, LiveSessionControlPayloadSchema, 'Falha ao gerar um novo código da sessão');
}
