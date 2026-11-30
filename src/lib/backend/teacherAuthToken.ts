import type { z } from 'zod';
import { AuthResponsePayloadSchema } from './contratos/liveActivity.contract';
import { createAuthToken } from './authApi';
import { isTeacherTokenValidForSession } from './jwt';
import { getStoredOwnerSecret, storeOwnerSecret } from './sessionEntry';
import { ApiError } from './http';

type AuthResponsePayload = z.infer<typeof AuthResponsePayloadSchema>;
const pendingBySession = new Map<string, Promise<AuthResponsePayload>>();

/** Preserva a deduplicação do original: dois pedidos simultâneos podem perder a posse TOFU. */
export function requestTeacherToken(sessionId: string, professorName?: string): Promise<AuthResponsePayload> {
  const pending = pendingBySession.get(sessionId);
  if (pending) return pending;
  const request = createAuthToken({
    sessionId,
    role: 'teacher',
    scope: 'session',
    professorName,
    ownerSecret: getStoredOwnerSecret(sessionId),
  })
    .then((auth) => {
      if (!isTeacherTokenValidForSession(auth.token, sessionId)) {
        throw new ApiError(403, 'Esta sessão pertence a outro professor. Abra uma nova sessão.');
      }
      if (auth.ownerSecret) storeOwnerSecret(sessionId, auth.ownerSecret);
      return auth;
    })
    .finally(() => {
      pendingBySession.delete(sessionId);
    });
  pendingBySession.set(sessionId, request);
  return request;
}
