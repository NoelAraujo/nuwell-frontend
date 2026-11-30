/**
 * Métricas anônimas do NuWell — porte mínimo do `analytics.ts` do legado.
 *
 * Regras (as mesmas do legado):
 * - fire-and-forget: nunca bloqueia a interface, nunca lança, nunca espera;
 * - nenhum identificador: sem cookie, sem `localStorage`, sem id de visitante;
 * - sem fila: offline ou falha descarta o evento (nada fica guardado);
 * - respeita Do Not Track e fica desligado em desenvolvimento, salvo
 *   `VITE_ANALYTICS_FORCE=1`;
 * - o payload só tem evento, formato e, opcionalmente, uma chave de
 *   idempotência. Nunca nome de aluno, conteúdo de deck ou texto livre.
 */

import { buildApiUrl } from '../backend/apiFetch';
import { temBackend } from '../backend/configuracao';

/** Só os eventos disparados por ações de usuário que o novo frontend tem. */
export type EventoAnalytics = 'import' | 'session_open' | 'student_join' | 'invite_copied';

export type FormatoAnalytics = 'tex' | 'pptx' | 'md' | 'ipynb' | 'image' | 'other';

export interface PayloadAnalytics {
  event: EventoAnalytics;
  format?: FormatoAnalytics;
  /** Chave de idempotência opcional; o servidor conta uma vez só por chave. */
  dedupeKey?: string;
}

/** Espelha `LISTA_FORMATOS` do backend. */
const FORMATO_POR_EXTENSAO: Record<string, FormatoAnalytics> = {
  tex: 'tex',
  latex: 'tex',
  pptx: 'pptx',
  ppt: 'pptx',
  odp: 'pptx',
  md: 'md',
  markdown: 'md',
  ipynb: 'ipynb',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  svg: 'image',
  avif: 'image',
  bmp: 'image',
  tif: 'image',
  tiff: 'image',
};

/** Reduz um nome de arquivo a um dos formatos que o backend aceita. */
export function classificarFormato(nomeDoArquivo: string): FormatoAnalytics {
  const semQuery = String(nomeDoArquivo || '')
    .trim()
    .toLowerCase()
    .split(/[?#]/)[0];
  const ultimoSegmento = semQuery.split('/').pop() ?? '';
  if (!ultimoSegmento.includes('.')) return 'other';

  const extensao = ultimoSegmento.split('.').pop() ?? '';
  return FORMATO_POR_EXTENSAO[extensao] ?? 'other';
}

/** Decide se este ambiente e este navegador devem enviar eventos. */
export function deveEnviar({
  dev,
  dnt,
  online,
  forcar = false,
}: {
  dev: boolean;
  dnt: string | null;
  online: boolean;
  /** `VITE_ANALYTICS_FORCE=1` — só para testar a coleta rodando em dev. */
  forcar?: boolean;
}): boolean {
  if (dev && !forcar) return false;
  if (dnt === '1' || dnt === 'yes') return false;
  if (!online) return false;
  return true;
}

export interface DependenciasEnvio {
  endpoint: string;
  fetchImpl?: typeof fetch;
  /** `navigator.sendBeacon`, quando existir. */
  beacon?: ((url: string, data: Blob) => boolean) | null;
}

/**
 * Disjuntor da sessão: depois de uma falha de rede/5xx, paramos de tentar.
 * Não há fila nem retry — a próxima página recomeça do zero.
 */
let apiIndisponivel = false;

/**
 * Entrega o evento. `sendBeacon` tem preferência porque sobrevive à navegação;
 * `fetch` com `keepalive` é a reserva. Qualquer falha é engolida.
 */
export function enviarEvento(payload: PayloadAnalytics, deps: DependenciasEnvio): void {
  if (apiIndisponivel) return;

  const corpo = JSON.stringify(payload);

  try {
    if (deps.beacon) {
      const blob = new Blob([corpo], { type: 'application/json' });
      if (deps.beacon(deps.endpoint, blob)) return;
    }

    const fetchImpl = deps.fetchImpl ?? fetch;
    const promessa = fetchImpl(deps.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: corpo,
      keepalive: true,
    });
    void Promise.resolve(promessa)
      .then((resposta) => {
        if (resposta && !resposta.ok) apiIndisponivel = true;
      })
      .catch(() => {
        apiIndisponivel = true;
      });
  } catch {
    apiIndisponivel = true;
  }
}

const ENDPOINT = buildApiUrl('/api/stats/track');

/**
 * Registra um evento. Seguro de chamar de qualquer lugar da interface: não
 * devolve nada, não espera nada e não lança.
 */
export function track(evento: EventoAnalytics, opcoes: { format?: FormatoAnalytics; dedupeKey?: string } = {}): void {
  // Sem backend configurado a coleta fica desligada; nada é enfileirado.
  if (!temBackend()) return;

  const ambiente = import.meta.env as unknown as { DEV?: boolean; VITE_ANALYTICS_FORCE?: string };
  const temNavigator = typeof navigator !== 'undefined';

  const permitido = deveEnviar({
    dev: Boolean(ambiente.DEV),
    dnt: temNavigator ? (navigator.doNotTrack ?? null) : null,
    online: temNavigator ? navigator.onLine !== false : true,
    forcar: ambiente.VITE_ANALYTICS_FORCE === '1',
  });
  if (!permitido) return;

  enviarEvento(
    { event: evento, ...opcoes },
    {
      endpoint: ENDPOINT,
      beacon:
        temNavigator && typeof navigator.sendBeacon === 'function'
          ? (url, blob) => navigator.sendBeacon(url, blob)
          : null,
    },
  );
}
