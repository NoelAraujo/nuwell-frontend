import { fetchLiveSessionState, pauseLiveSession, resumeLiveSession } from '../../backend/liveSessionApi';
import { sessionStore } from '../../backend/sessionStore.svelte';

/** Pausa/retomada da sessão ao vivo a partir dos monitores, sem sair da apresentação. */
export class ControlePausaSessao {
  pausada = $state(false);
  ocupado = $state(false);
  erro = $state<string | null>(null);

  private idDaSessao(): string {
    return sessionStore.sessionId.trim() || sessionStore.accessCode.trim();
  }

  /** Lê o estado real do servidor. Falha de rede é silenciosa: o próximo clique tenta de novo. */
  async sincronizar(): Promise<void> {
    const sessionId = this.idDaSessao();
    if (!sessionId) return;
    try {
      const estado = await fetchLiveSessionState(sessionId);
      this.pausada = estado.paused;
      this.erro = null;
    } catch {
      /* estado desconhecido: mantém o último conhecido */
    }
  }

  async alternar(): Promise<void> {
    if (this.ocupado) return;
    const sessionId = this.idDaSessao();
    if (!sessionId) return;
    this.ocupado = true;
    this.erro = null;
    try {
      const estado = this.pausada ? await resumeLiveSession(sessionId) : await pauseLiveSession(sessionId);
      this.pausada = estado.paused;
    } catch (erro) {
      this.erro = erro instanceof Error ? erro.message : 'Não foi possível alterar a pausa da sessão.';
    } finally {
      this.ocupado = false;
    }
  }
}
