import { ApiError } from './http';
import { sessionStore } from './sessionStore.svelte';
import { socketStore } from './socketStore.svelte';
import {
  descartarTokenRecusado,
  formatarErroAtividade,
  garantirSessaoProfessor,
  obterCredenciaisProfessor,
} from './teacherSession';
import {
  endLiveActivity,
  fetchLiveActivityProgress,
  hasLiveActivityBackend,
  startLiveActivity,
} from './liveActivityApi';
import {
  isInteractiveProgress,
  type InteractiveActivityProgress,
  type StartInteractiveActivityRequest,
} from './liveActivity';
import { autossave } from '../projetos/autossave.svelte';
import { salvarRodadaNoHistorico } from '../blocos/atividade/historicoRodadas';

export type LiveActivityStoreStatus = 'idle' | 'starting' | 'active' | 'ending' | 'ended' | 'error';

/** Intervalo da consulta de reserva enquanto o socket não está conectado. */
export const INTERVALO_POLLING_MS = 3000;

/** Ciclo de vida de quiz, votação e resposta aberta do professor. Compartilha sessão e token via `teacherSession`. */
export class LiveActivityStore {
  activeProgress = $state<InteractiveActivityProgress | null>(null);
  status = $state<LiveActivityStoreStatus>('idle');
  error = $state<string | null>(null);
  isConflict = $state(false);
  /** O professor pode esconder o monitor sem encerrar a atividade. */
  monitorOculto = $state(false);
  /** Avisos não bloqueantes do preparo da atividade (ex.: figura que não coube no enunciado). */
  avisos = $state<string[]>([]);
  lastUpdatedAt = $state<number | null>(null);
  /** Incrementa sempre que uma rodada encerrada é gravada no histórico local. */
  historicoVersao = $state(0);

  get hasActivity(): boolean {
    return this.activeProgress !== null;
  }

  get monitorVisivel(): boolean {
    return !this.monitorOculto && Boolean(this.activeProgress || this.status === 'starting' || this.error);
  }

  private ultimoPedido: StartInteractiveActivityRequest | null = null;
  private unsubscribeSocket: (() => void) | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;

  private aplicar(progresso: InteractiveActivityProgress) {
    this.activeProgress = progresso;
    this.lastUpdatedAt = Date.now();
    this.status = progresso.activity.status === 'ended' ? 'ended' : 'active';
    if (progresso.activity.sessionCode && !sessionStore.accessCode) {
      sessionStore.setAccessCode(progresso.activity.sessionCode);
    }
    if (progresso.activity.status === 'ended') {
      const salva = salvarRodadaNoHistorico(
        autossave.nome || 'padrao',
        progresso,
        sessionStore.accessCode || sessionStore.sessionId,
      );
      if (salva) this.historicoVersao += 1;
    }
    this.ajustarPolling();
  }

  private assinar() {
    if (this.unsubscribeSocket) return;
    this.unsubscribeSocket = socketStore.subscribeLive(
      (atualizacao) => this.aplicar(atualizacao.progresso),
      () => {
        this.ajustarPolling();
        if (this.activeProgress) void this.refreshProgress({ silent: true });
      },
    );
  }

  /** Consulta de reserva enquanto há atividade ativa; se o socket estiver conectado, poupa requisições. */
  private ajustarPolling() {
    const precisa = this.activeProgress?.activity.status === 'active';
    if (precisa && !this.pollTimer) {
      this.pollTimer = setInterval(() => {
        if (this.activeProgress?.activity.status !== 'active') {
          this.ajustarPolling();
          return;
        }
        if (!socketStore.isConnected) {
          void this.refreshProgress({ silent: true });
        }
      }, INTERVALO_POLLING_MS);
    } else if (!precisa && this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private falha(erro: unknown, padrao: string) {
    descartarTokenRecusado(erro);
    this.error = formatarErroAtividade(erro, padrao);
    this.status = this.activeProgress?.activity.status === 'active' ? 'active' : 'error';
  }

  /** `pedido` é o pedido pronto (o enunciado composto vem do serializador); `sessionId` e o token são preenchidos aqui. */
  async startActivity(pedido: StartInteractiveActivityRequest): Promise<InteractiveActivityProgress | null> {
    this.status = 'starting';
    this.error = null;
    this.isConflict = false;
    this.monitorOculto = false;
    this.ultimoPedido = pedido;
    try {
      const { sessionId, token } = await garantirSessaoProfessor();
      this.assinar();
      const progresso = await startLiveActivity({ ...pedido, sessionId }, token);
      if (!isInteractiveProgress(progresso)) {
        throw new Error('O servidor devolveu um tipo de atividade inesperado.');
      }
      this.aplicar(progresso);
      return progresso;
    } catch (erro) {
      if (erro instanceof ApiError && erro.status === 409) {
        this.isConflict = true;
        this.error = formatarErroAtividade(erro, 'Já existe uma atividade ativa nesta sessão.');
        const atual = await this.refreshProgress({ silent: true, kind: pedido.kind });
        this.status = atual?.activity.status === 'active' ? 'active' : 'error';
        return null;
      }
      this.falha(erro, 'Não foi possível iniciar a atividade.');
      return null;
    }
  }

  /**
   * Depois de trocar o código da sessão, a atividade ativa ficou presa no código antigo (o servidor
   * não a move). Reinicia a MESMA atividade no código novo, com o tempo que ainda restava.
   */
  async migrarAtividadeParaSessaoNova(): Promise<void> {
    const atual = this.activeProgress;
    const pedido = this.ultimoPedido;
    if (!atual || atual.activity.status !== 'active' || !pedido) return;
    const fim = atual.activity.endsAt;
    const restante = fim > Date.now() ? Math.max(30, Math.round((fim - Date.now()) / 1000)) : undefined;
    this.activeProgress = null;
    this.status = 'idle';
    await this.startActivity(restante ? { ...pedido, durationSeconds: restante } : pedido);
  }

  async refreshProgress(opcoes?: {
    silent?: boolean;
    kind?: StartInteractiveActivityRequest['kind'];
  }): Promise<InteractiveActivityProgress | null> {
    const kind = this.activeProgress?.activity.kind ?? opcoes?.kind;
    if (!kind || !sessionStore.sessionId.trim() || !hasLiveActivityBackend()) return null;
    try {
      const { sessionId, token } = await obterCredenciaisProfessor();
      const progresso = await fetchLiveActivityProgress(sessionId, kind, this.activeProgress?.activity.id, token);
      if (!isInteractiveProgress(progresso)) return null;
      this.aplicar(progresso);
      return progresso;
    } catch (erro) {
      descartarTokenRecusado(erro);
      if (!opcoes?.silent) {
        this.error = formatarErroAtividade(erro, 'Não foi possível atualizar a atividade.');
      }
      return null;
    }
  }

  async endCurrentActivity(): Promise<InteractiveActivityProgress | null> {
    const atual = this.activeProgress;
    if (!atual) {
      this.dismissMonitor();
      return null;
    }
    this.status = 'ending';
    this.error = null;
    try {
      const { sessionId, token } = await obterCredenciaisProfessor();
      const progresso = await endLiveActivity(sessionId, atual.activity.kind, atual.activity.id, token);
      if (!isInteractiveProgress(progresso)) {
        throw new Error('O servidor devolveu um tipo de atividade inesperado.');
      }
      this.aplicar(progresso);
      this.isConflict = false;
      return progresso;
    } catch (erro) {
      this.falha(erro, 'Não foi possível encerrar a atividade.');
      return null;
    }
  }

  avisar(mensagem: string) {
    this.avisos = [...this.avisos, mensagem];
  }

  /** Falha antes de chegar ao servidor (ex.: enunciado vazio): aparece no monitor como qualquer outro erro. */
  reportarErro(mensagem: string) {
    this.error = mensagem;
    this.status = this.activeProgress?.activity.status === 'active' ? 'active' : 'error';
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

  alternarMonitor() {
    this.monitorOculto = !this.monitorOculto;
  }

  /** Fecha o monitor. Não encerra no servidor: use `endCurrentActivity` antes. */
  dismissMonitor() {
    this.activeProgress = null;
    this.status = 'idle';
    this.error = null;
    this.isConflict = false;
    this.monitorOculto = false;
    this.avisos = [];
    this.ajustarPolling();
    this.unsubscribeSocket?.();
    this.unsubscribeSocket = null;
  }
}

export const liveActivityStore = new LiveActivityStore();
