/**
 * Utilitário puro para inspecionar tokens JWT no cliente.
 *
 * Este módulo existe para evitar que tokens com `role` incompatível
 * (ex.: JWT de aluno residual após o professor entrar) sejam usados em
 * requisições do professor. Veja `TEACHER_SESSION_AUTH_HARDENING.md` para o
 * contexto completo do bug.
 *
 * Mantemos o parser independente de bibliotecas externas para reduzir
 * superfície de bundle e manter zero efeitos colaterais (funções puras,
 * mesmo em ambientes sem `atob`).
 */

export type SessionRole = 'teacher' | 'student';

export interface TokenClaims {
  sessionId?: string;
  role?: SessionRole | string;
  scope?: string;
  exp?: number;
  [claim: string]: unknown;
}

const EXPIRY_SAFETY_MARGIN_MS = 10_000;

/**
 * Decodifica o payload (claims) de um JWT.
 *
 * Retorna `null` quando:
 * - o token não é uma string não-vazia,
 * - não tem o formato `header.payload.signature`,
 * - a base64url é inválida,
 * - o JSON do payload é malformado.
 *
 * @remarks
 * NÃO verifica assinatura. O backend é a fonte de verdade — aqui só
 * inspecionamos as claims para detectar incompatibilidades *antes* de
 * gastar uma requisição HTTP.
 */
export function parseJwtPayload(token: string | null | undefined): TokenClaims | null {
  if (!token || typeof token !== 'string') return null;

  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;

    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const json = decodeBase64Utf8(padded);
    return JSON.parse(json) as TokenClaims;
  } catch {
    return null;
  }
}

/**
 * Indica se o token é um JWT de **professor**, válido para a `sessionId`
 * informada e **não expirado** (margem de 10s).
 *
 * Use esta função em qualquer ponto onde o token existente poderia
 * pertencer a outro papel ou a outra sessão antes de reusá-lo.
 */
export function isTeacherTokenValidForSession(
  token: string | null | undefined,
  sessionId: string | null | undefined,
): boolean {
  if (!token || !sessionId) return false;

  const claims = parseJwtPayload(token);
  if (!claims) return false;
  if (claims.role !== 'teacher') return false;
  if (claims.sessionId !== sessionId) return false;

  if (typeof claims.exp === 'number') {
    const expiresAtMs = claims.exp * 1000;
    if (expiresAtMs <= Date.now() + EXPIRY_SAFETY_MARGIN_MS) return false;
  }

  return true;
}

function decodeBase64Utf8(base64: string): string {
  if (typeof atob === 'function') {
    // `atob` opera em latin1; convertemos UTF-8 → latin1 → string UTF-8.
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder('utf-8').decode(bytes);
    }
    return binary;
  }

  // Fallback Node (testes).
  return Buffer.from(base64, 'base64').toString('utf-8');
}
