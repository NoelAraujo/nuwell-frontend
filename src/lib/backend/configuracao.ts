export interface AmbienteBackend {
  VITE_API_URL?: string;
  VITE_BACKEND_ENABLED?: string;
}

/** URL vazia é válida quando API e Socket.IO estão no proxy de mesma origem. */
export function configuracaoBackend(ambiente: AmbienteBackend = import.meta.env ?? {}) {
  const url = String(ambiente.VITE_API_URL ?? '')
    .trim()
    .replace(/\/+$/, '');
  return {
    url,
    habilitado:
      ambiente.VITE_BACKEND_ENABLED === 'false' ? false : ambiente.VITE_BACKEND_ENABLED === 'true' || Boolean(url),
  };
}

export function temBackend(): boolean {
  return configuracaoBackend().habilitado;
}
