import { ApiError } from './http';
import { temBackend } from './configuracao';
import { isTeacherTokenValidForSession } from './jwt';
import { requestTeacherToken } from './teacherAuthToken';
import { sessionStore } from './sessionStore.svelte';
import { socketStore } from './socketStore.svelte';
import { formatarErroAtividade, gerarCodigoAcessoSessao } from './activityError';
import { registrarEvento } from '../analytics/registrar';

export { formatarErroAtividade, gerarCodigoAcessoSessao };

/**
 * O servidor recusou a sessão (401/403): descarta o token em cache para que o
 * próximo pedido peça outro, em vez de repetir um token inválido.
 */
export function descartarTokenRecusado(erro: unknown): void {
  if (erro instanceof ApiError && (erro.status === 401 || erro.status === 403)) {
    sessionStore.setAuthToken(null);
  }
}

/**
 * Garante que existe uma sessão ativa de professor com JWT válido para `sessionId`
 * e conecta o `socketStore` à sessão. Compartilhado entre atividades de código e interativas.
 */
export async function garantirSessaoProfessor(professorName?: string): Promise<{ sessionId: string; token: string }> {
  if (!temBackend()) {
    throw new Error('O servidor de atividades ao vivo não está configurado neste ambiente.');
  }

  const existingId = (sessionStore.sessionId || sessionStore.accessCode).trim();
  const sessionId = existingId.length >= 3 ? existingId : gerarCodigoAcessoSessao();

  if (sessionStore.sessionId !== sessionId) {
    sessionStore.setSessionId(sessionId);
  }
  if (!sessionStore.accessCode) {
    sessionStore.setAccessCode(sessionId);
  }
  sessionStore.setRole('professor');

  const resolvedName = (professorName ?? sessionStore.professorName).trim() || undefined;
  let token = sessionStore.authToken;

  if (!isTeacherTokenValidForSession(token, sessionId)) {
    const auth = await requestTeacherToken(sessionId, resolvedName);
    token = auth.token;
    sessionStore.setAuthToken(token);
    if (auth.professorName) {
      sessionStore.setProfessorName(auth.professorName);
    }
    // Abriu uma sessão de professor (token novo). Eventos seguintes com o mesmo
    // token válido não repetem a contagem; o backend deduplica pessoas no esboço.
    registrarEvento('session_open');
  }

  if (!token) {
    throw new ApiError(401, 'Não foi possível obter o token de autenticação do professor.');
  }

  sessionStore.setSessionActive(true);
  socketStore.connect(token, sessionId);

  return { sessionId, token };
}

/** Reaproveita o token de professor atual se ainda for válido para a sessão; caso contrário, renova. */
export async function obterCredenciaisProfessor(): Promise<{ sessionId: string; token: string }> {
  const sessionId = sessionStore.sessionId.trim();
  if (sessionId && isTeacherTokenValidForSession(sessionStore.authToken, sessionId) && sessionStore.authToken) {
    return { sessionId, token: sessionStore.authToken };
  }
  return garantirSessaoProfessor();
}
