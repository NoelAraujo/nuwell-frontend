import type { z } from 'zod';
import { CanonicalFailureSchema, createCanonicalSuccessSchema } from './contratos/liveActivity.contract';

/**
 * Erro lançado por `readCanonicalJson` (e re-lançado quando relevante) carrega
 * o `status` HTTP e o `code` do envelope canônico para que chamadores possam
 * reagir (ex.: distinguir 400 de 503). O payload bruto fica em `body` para
 * facilitar a depuração.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly body?: unknown;

  constructor(status: number, message: string, options?: { code?: string; body?: unknown }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = options?.code;
    this.body = options?.body;
  }
}

/**
 * Especialização de `ApiError` lançada por caminhos legados (ex.: 5xx em
 * `authApi`). Continua satisfazendo `instanceof ApiError` para que
 * `shouldFallbackToMock`/`isTransientAuthFailure` não precisem distinguir.
 */
export class HttpError extends ApiError {
  constructor(status: number, message?: string) {
    super(status, message || `HTTP ${status}`);
    this.name = 'HttpError';
  }
}

export async function readJsonOrText(response: Response): Promise<unknown> {
  if (typeof response.text !== 'function') {
    return typeof response.json === 'function' ? response.json() : null;
  }

  const text = await response.text();

  if (!text) return null;

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export async function readCanonicalJson<TSchema extends z.ZodType>(
  response: Response,
  dataSchema: TSchema,
  fallback: string,
): Promise<z.infer<TSchema>> {
  const body = await readJsonOrText(response);
  const failure = CanonicalFailureSchema.safeParse(body);

  if (!response.ok) {
    if (failure.success) {
      throw new ApiError(response.status, failure.data.error.message, {
        code: failure.data.error.code,
        body,
      });
    }
    throw new ApiError(response.status, getResponseErrorMessage(body, fallback || `HTTP ${response.status}`), { body });
  }

  const success = createCanonicalSuccessSchema(dataSchema).safeParse(body) as
    { success: true; data: { data: z.infer<TSchema> } } | { success: false };
  if (success.success) {
    return success.data.data;
  }

  if (failure.success) {
    throw new ApiError(response.status, failure.data.error.message, {
      code: failure.data.error.code,
      body,
    });
  }

  throw new ApiError(response.status, 'Invalid canonical payload', { body });
}

/**
 * Lê e valida o corpo inteiro de uma rota que não usa o envelope canônico
 * `{ success, data }`. O schema deve descrever o formato real da rota
 * (normalmente `.strict()`); outro formato vira `ApiError` tipado.
 */
export async function readStrictJson<TSchema extends z.ZodType>(
  response: Response,
  schema: TSchema,
  fallback: string,
): Promise<z.infer<TSchema>> {
  const body = await readJsonOrText(response);

  if (!response.ok) {
    const failure = CanonicalFailureSchema.safeParse(body);
    if (failure.success) {
      throw new ApiError(response.status, failure.data.error.message, {
        code: failure.data.error.code,
        body,
      });
    }
    throw new ApiError(response.status, getResponseErrorMessage(body, fallback || `HTTP ${response.status}`), { body });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(response.status, 'Invalid JSON payload', {
      code: 'E_INVALID_PAYLOAD',
      body,
    });
  }
  return parsed.data;
}

export function getResponseErrorMessage(body: unknown, fallback: string) {
  if (typeof body === 'string') return body || fallback;

  if (body && typeof body === 'object') {
    const record = body as Record<string, unknown>;
    const error = record.error;

    if (error && typeof error === 'object') {
      const message = (error as Record<string, unknown>).message;
      if (typeof message === 'string' && message.trim()) return message;
    }

    const message = record.message;
    if (typeof message === 'string' && message.trim()) return message;
  }

  return fallback;
}
