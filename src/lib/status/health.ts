import { z } from 'zod';
import { apiFetch, resolveApiBaseUrl } from '../backend/apiFetch';
import { readCanonicalJson } from '../backend/http';

/**
 * Contrato do `GET /health` do backend, dentro do envelope canônico.
 *
 * A página `/status` é diagnóstico interno: mostra se o alvo configurado
 * responde e se o payload tem a forma esperada. Ela não altera nada.
 */
export const SaudeApiSchema = z.object({
  status: z.string(),
  timestamp: z.string(),
  uptime: z.number(),
  memory: z.object({
    used: z.number(),
    total: z.number(),
    percentage: z.number(),
  }),
  redis: z.string(),
});

export type SaudeApi = z.infer<typeof SaudeApiSchema>;

export type ResultadoSaude = { estado: 'pronto'; dados: SaudeApi } | { estado: 'indisponivel'; mensagem: string };

export const MENSAGEM_SAUDE_INDISPONIVEL = 'Backend indisponível ou payload inválido.';

/** Alvo exibido na tela. Base vazia significa mesma origem (proxy). */
export function alvoSaude(base = resolveApiBaseUrl()): string {
  const limpa = base.trim().replace(/\/+$/, '');
  return limpa ? `${limpa}/health` : 'mesma origem (/health)';
}

function urlSaude(base = resolveApiBaseUrl()): string {
  const limpa = base.trim().replace(/\/+$/, '');
  return limpa ? `${limpa}/health` : '/health';
}

/**
 * Verifica a saúde do backend. Falha de rede vira estado `indisponivel` (a tela
 * mostra a mensagem), não exceção — exceto aborto, que é cancelamento da tela.
 */
export async function verificarSaude(signal?: AbortSignal, base = resolveApiBaseUrl()): Promise<ResultadoSaude> {
  try {
    const resposta = await apiFetch(urlSaude(base), {
      signal,
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    const dados = await readCanonicalJson(resposta, SaudeApiSchema, MENSAGEM_SAUDE_INDISPONIVEL);
    return { estado: 'pronto', dados };
  } catch (falha) {
    if (falha instanceof Error && falha.name === 'AbortError') throw falha;
    return {
      estado: 'indisponivel',
      mensagem: falha instanceof Error ? falha.message : MENSAGEM_SAUDE_INDISPONIVEL,
    };
  }
}
