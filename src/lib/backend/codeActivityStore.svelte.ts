import { ApiError } from './http';
import { sessionStore } from './sessionStore.svelte';
import { socketStore } from './socketStore.svelte';
import {
  descartarTokenRecusado,
  formatarErroAtividade,
  garantirSessaoProfessor,
  obterCredenciaisProfessor,
} from './teacherSession';
import type { CodeActivityProgress } from './codeActivity';
import {
  endCodeActivity,
  fetchCodeActivityProgress,
  hasCodeActivityBackend,
  notifyCodeActivitySessionLifecycle,
  startCodeActivity,
  type CodeActivitySessionLifecycleReason,
} from './codeActivityApi';
import {
  montarPedidoInicioAtividadeCodigo,
  type OpcoesInicioAtividadeCodigo,
} from '../blocos/codigo/atividades/prepararAtividade';

export type CodeActivityStoreStatus = 'idle' | 'starting' | 'active' | 'ending' | 'ended' | 'error';

export type StartActivityOptions = Omit<OpcoesInicioAtividadeCodigo, 'sessionId'> & {
  sessionId?: string;
  professorName?: string;
};

export class CodeActivityStore {
  activeProgress = $state<CodeActivityProgress | null>(null);
  status = $state<CodeActivityStoreStatus>('idle');
  error = $state<string | null>(null);
  isConflict = $state(false);
  lastUpdatedAt = $state<number | null>(null);

  get hasActivity(): boolean {
    return this.activeProgress !== null;
  }

  get monitorVisivel(): boolean {
    return Boolean(this.activeProgress || this.status === 'starting' || this.error);
  }

  private unsubscribeSocket: (() => void) | null = null;
  private subscribedSessionId = '';
  private ultimoPedido: StartActivityOptions | null = null;

  private applyProgress(progress: CodeActivityProgress) {
    this.activeProgress = progress;
    this.lastUpdatedAt = Date.now();
    if (progress.activity.sessionCode && !sessionStore.accessCode) {
      sessionStore.setAccessCode(progress.activity.sessionCode);
    }
  }

  private ensureRealtimeSubscription(sessionId: string, token: string) {
    if (this.subscribedSessionId !== sessionId || !this.unsubscribeSocket) {
      this.unsubscribeSocket?.();
      this.subscribedSessionId = sessionId;
      this.unsubscribeSocket = socketStore.subscribe(
        sessionId,
        (atualizacao) => {
          this.applyProgress(atualizacao.progresso);
          if (atualizacao.fase === 'ended' || atualizacao.progresso.activity.status === 'ended') {
            this.status = 'ended';
          } else {
            this.status = 'active';
          }
        },
        () => {
          void this.recoverProgressOnConnect();
        },
      );
    }
    socketStore.connect(token, sessionId);
  }

  private async recoverProgressOnConnect() {
    if (!sessionStore.sessionId || !hasCodeActivityBackend()) return;
    if (this.status !== 'active' && this.status !== 'starting' && !this.activeProgress) return;
    await this.refreshProgress({ silent: true });
  }

  async ensureTeacherSession(professorName?: string): Promise<{ sessionId: string; token: string }> {
    try {
      const { sessionId, token } = await garantirSessaoProfessor(professorName);
      this.ensureRealtimeSubscription(sessionId, token);
      return { sessionId, token };
    } catch (err) {
      if (!hasCodeActivityBackend() && err instanceof Error) {
        this.error = err.message;
      }
      throw err;
    }
  }

  async startActivity(opcoes: StartActivityOptions): Promise<CodeActivityProgress | null> {
    this.status = 'starting';
    this.error = null;
    this.isConflict = false;
    const { sessionId: _ignorado, ...pedidoSemSessao } = opcoes;
    this.ultimoPedido = pedidoSemSessao;

    try {
      if (opcoes.sessionId && opcoes.sessionId.trim().length >= 3) {
        const requestedId = opcoes.sessionId.trim();
        sessionStore.setSessionId(requestedId);
        sessionStore.setAccessCode(requestedId);
      }

      const { sessionId, token } = await this.ensureTeacherSession(opcoes.professorName);
      const request = montarPedidoInicioAtividadeCodigo({
        ...opcoes,
        sessionId,
      });

      const progress = await startCodeActivity(request, token);
      this.applyProgress(progress);
      this.status = progress.activity.status === 'ended' ? 'ended' : 'active';
      return progress;
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        this.isConflict = true;
        this.error = formatarErroAtividade(err, 'Já existe uma atividade ativa nesta sessão.');
        const current = await this.refreshProgress({ silent: true });
        if (current && current.activity.status === 'active') {
          this.status = 'active';
        } else {
          this.status = this.activeProgress?.activity.status === 'active' ? 'active' : 'error';
        }
        return null;
      }

      this.error = formatarErroAtividade(err, 'Não foi possível iniciar a atividade.');
      descartarTokenRecusado(err);
      this.status = this.activeProgress?.activity.status === 'active' ? 'active' : 'error';
      return null;
    }
  }

  async migrarAtividadeParaSessaoNova(): Promise<void> {
    const atual = this.activeProgress;
    const pedido = this.ultimoPedido;
    if (!atual || atual.activity.status !== 'active' || !pedido) {
      if (atual) {
        this.activeProgress = null;
        this.status = 'idle';
      }
      return;
    }
    const fim = atual.activity.endsAt;
    const restante = fim > Date.now() ? Math.max(30, Math.round((fim - Date.now()) / 1000)) : undefined;
    this.activeProgress = null;
    this.status = 'idle';
    await this.startActivity(restante ? { ...pedido, durationSeconds: restante } : pedido);
  }

  async endCurrentActivity(): Promise<CodeActivityProgress | null> {
    const sessionId = sessionStore.sessionId.trim();
    const activityId = this.activeProgress?.activity.id;

    if (!sessionId || !activityId) {
      this.activeProgress = null;
      this.status = 'idle';
      this.error = null;
      this.isConflict = false;
      return null;
    }

    this.status = 'ending';
    this.error = null;

    try {
      const { token } = await obterCredenciaisProfessor();
      const ended = await endCodeActivity(sessionId, activityId, token);
      this.applyProgress(ended);
      this.status = 'ended';
      this.isConflict = false;
      return ended;
    } catch (err) {
      descartarTokenRecusado(err);
      this.error = formatarErroAtividade(err, 'Não foi possível encerrar a atividade.');
      this.status = this.activeProgress?.activity.status === 'active' ? 'active' : 'error';
      return null;
    }
  }

  async refreshProgress(options?: {
    silent?: boolean;
    /**
     * A janela do professor distingue "não há atividade nesta sessão" (404)
     * de uma falha de rede/servidor. O monitor do editor mantém o padrão.
     */
    notFoundIsEmpty?: boolean;
  }): Promise<CodeActivityProgress | null> {
    const sessionId = sessionStore.sessionId.trim();
    if (!sessionId || !hasCodeActivityBackend()) return null;

    try {
      const { token } = await obterCredenciaisProfessor();
      const progress = await fetchCodeActivityProgress(sessionId, this.activeProgress?.activity.id, token);
      this.applyProgress(progress);
      this.status = progress.activity.status === 'ended' ? 'ended' : 'active';
      return progress;
    } catch (err) {
      descartarTokenRecusado(err);
      if (options?.notFoundIsEmpty && err instanceof ApiError && err.status === 404) {
        return null;
      }
      if (!options?.silent) {
        this.error = formatarErroAtividade(err, 'Não foi possível atualizar o progresso da atividade.');
      }
      return null;
    }
  }

  async notifySessionLifecycle(reason: CodeActivitySessionLifecycleReason): Promise<void> {
    const sessionId = sessionStore.sessionId.trim();

    if (sessionId && hasCodeActivityBackend()) {
      try {
        // O backend exige token de professor da sessão: renova se faltar ou expirou.
        const { token } = await obterCredenciaisProfessor();
        await notifyCodeActivitySessionLifecycle(sessionId, reason, token);
      } catch (err) {
        descartarTokenRecusado(err);
        // Ignora falhas de rede/expiração ao encerrar ou reiniciar o ciclo de vida.
      }
    }

    if (reason === 'ended') {
      this.unsubscribeSocket?.();
      this.unsubscribeSocket = null;
      this.subscribedSessionId = '';
      socketStore.disconnect();
      sessionStore.setSessionActive(false);
    }

    this.activeProgress = null;
    this.status = 'idle';
    this.error = null;
    this.isConflict = false;
  }

  clearError() {
    this.error = null;
    this.isConflict = false;
    if (this.status === 'error') {
      this.status = this.activeProgress
        ? this.activeProgress.activity.status === 'ended'
          ? 'ended'
          : 'active'
        : 'idle';
    }
  }

  dismissMonitor() {
    this.activeProgress = null;
    this.status = 'idle';
    this.error = null;
    this.isConflict = false;
  }
}

export const codeActivityStore = new CodeActivityStore();
