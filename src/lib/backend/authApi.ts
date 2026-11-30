import { temBackend } from './configuracao';
import { AuthRequestSchema, AuthResponsePayloadSchema } from './contratos/liveActivity.contract';
import { apiFetch } from './apiFetch';
import { HttpError, readCanonicalJson } from './http';
import type { z } from 'zod';
type AuthResponsePayload = z.infer<typeof AuthResponsePayloadSchema>;

export async function createAuthToken(
  input: unknown,
  options?: { signal?: AbortSignal },
): Promise<AuthResponsePayload> {
  if (!temBackend()) {
    throw new Error('Auth API unavailable');
  }

  const request = AuthRequestSchema.parse(input);
  const response = await apiFetch('/api/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal: options?.signal,
  });

  if (!response.ok && response.status >= 500) {
    throw new HttpError(response.status, `HTTP ${response.status}`);
  }

  return readCanonicalJson(response, AuthResponsePayloadSchema, `HTTP ${response.status}`);
}
