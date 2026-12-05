const CHAVE_DEBUG = 'nuwell-debug-sync';

export function debugSync(evento: string, dados: Record<string, unknown> = {}) {
  if (typeof window === 'undefined') return;
  try {
    if (window.localStorage.getItem(CHAVE_DEBUG) !== '1') return;
  } catch {
    return;
  }
  console.info('[nuwell:sync]', evento, dados);
}
