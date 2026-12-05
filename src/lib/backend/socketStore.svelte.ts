import { io, type Socket } from 'socket.io-client';
import { resolveApiBaseUrl } from './apiFetch';
import { temBackend } from './configuracao';
import {
  lerAtualizacaoCodigo,
  lerEventoCicloSessao,
  lerEventoDraftCodigo,
  type AtualizacaoCodigo,
  type EventoCicloSessaoCodigo,
  type EventoDraftCodigo,
} from './codeActivityRealtime';
import { lerAtualizacaoAtividadeAoVivo, type AtualizacaoAtividadeAoVivo } from './liveActivityRealtime';
import { createSocketResilienceController, type SocketResilienceController } from './socketResilience';

export type SocketConnectionStatus = 'idle' | 'connecting' | 'connected' | 'unavailable';

export type AssinaturaDraftCodigo = {
  activityId: string;
  /** Aluno omite; professor informa o aluno selecionado. */
  studentId?: string;
};

type EntradaAssinaturaDraft = {
  payload: AssinaturaDraftCodigo;
  listeners: Set<(evento: EventoDraftCodigo) => void>;
};

/** Gerencia conexão Socket.IO autenticada; recria o socket quando token ou sessão mudam. */
export class SocketStore {
  socket = $state<Socket | null>(null);
  isConnected = $state(false);
  connectionStatus = $state<SocketConnectionStatus>('idle');
  lastError = $state<string | null>(null);

  private activeToken: string | null = null;
  private resilience: SocketResilienceController | null = null;
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- registro privado de listeners, sem leitura reativa.
  private listeners = new Set<(atualizacao: AtualizacaoCodigo) => void>();
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- registro privado de listeners, sem leitura reativa.
  private liveListeners = new Set<(atualizacao: AtualizacaoAtividadeAoVivo) => void>();
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- registro privado de listeners, sem leitura reativa.
  private lifecycleListeners = new Set<(evento: EventoCicloSessaoCodigo) => void>();
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- registro privado de callbacks, sem leitura reativa.
  private connectListeners = new Set<() => void>();
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- assinaturas privadas, sem leitura reativa.
  private draftSubscriptions = new Map<string, EntradaAssinaturaDraft>();
  private watchedSessionId = '';

  connect(token: string | null, sessionId = this.watchedSessionId) {
    this.watchedSessionId = sessionId;
    if (!temBackend() || !token) {
      this.disconnect();
      return;
    }
    if (
      this.socket &&
      this.activeToken === token &&
      (this.connectionStatus === 'connecting' || this.connectionStatus === 'connected')
    ) {
      return;
    }
    this.disconnect();

    this.activeToken = token;
    this.connectionStatus = 'connecting';
    this.lastError = null;

    const socket = io(resolveApiBaseUrl() || undefined, {
      autoConnect: false,
      auth: { token },
      transports: ['polling', 'websocket'],
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });

    const resilience = createSocketResilienceController({
      isActive: () => Boolean(this.socket && this.activeToken),
      isConnected: () => Boolean(this.socket?.connected),
      onImmediateReconnect: () => {
        if (!this.socket || this.socket.connected) return;
        this.connectionStatus = 'connecting';
        this.socket.connect();
      },
      onForceReconnect: (reason) => {
        if (!this.socket) return;
        this.isConnected = false;
        this.connectionStatus = 'connecting';
        this.lastError = reason;
        this.socket.disconnect();
        this.socket.connect();
      },
      onOffline: () => {
        this.isConnected = false;
        this.connectionStatus = 'unavailable';
        this.lastError = 'offline';
      },
    });
    this.resilience = resilience;

    const bindEngineHeartbeat = () => {
      const engine = socket.io?.engine;
      if (!engine || typeof engine.on !== 'function') return;
      engine.off?.('packet', resilience.markActivity);
      engine.on('packet', resilience.markActivity);
    };

    socket.on('connect', () => {
      resilience.markActivity();
      bindEngineHeartbeat();
      this.isConnected = true;
      this.connectionStatus = 'connected';
      this.lastError = null;
      for (const cb of this.connectListeners) cb();
      this.reemitirAssinaturasDraft();
    });

    socket.onAny(() => {
      resilience.markActivity();
    });

    socket.on('connect_error', (error: Error) => {
      this.isConnected = false;
      this.connectionStatus = 'unavailable';
      this.lastError = error.message || 'connect_error';
    });

    socket.on('disconnect', (reason: string) => {
      this.isConnected = false;
      this.connectionStatus = reason === 'io client disconnect' ? 'idle' : 'unavailable';
      this.lastError = reason === 'io client disconnect' ? null : reason;
    });

    socket.on('update', (mensagem: unknown) => {
      if (!this.watchedSessionId) return;
      const atualizacao = lerAtualizacaoCodigo(mensagem, this.watchedSessionId);
      if (atualizacao) {
        for (const cb of this.listeners) cb(atualizacao);
        return;
      }
      const aoVivo = lerAtualizacaoAtividadeAoVivo(mensagem, this.watchedSessionId);
      if (aoVivo) {
        for (const cb of this.liveListeners) cb(aoVivo);
        return;
      }
      const ciclo = lerEventoCicloSessao(mensagem, this.watchedSessionId);
      if (ciclo) {
        for (const cb of this.lifecycleListeners) cb(ciclo);
      }
    });

    socket.on('code:draft:changed', (mensagem: unknown) => {
      const evento = lerEventoDraftCodigo(mensagem);
      if (!evento) return;
      for (const entrada of this.draftSubscriptions.values()) {
        if (entrada.payload.activityId !== evento.activityId) continue;
        if (entrada.payload.studentId && entrada.payload.studentId !== evento.studentId) continue;
        for (const cb of entrada.listeners) cb(evento);
      }
    });

    this.socket = socket;
    socket.connect();
  }

  subscribe(
    sessionId: string,
    onUpdate: (atualizacao: AtualizacaoCodigo) => void,
    onConnect?: () => void,
    onLifecycle?: (evento: EventoCicloSessaoCodigo) => void,
  ): () => void {
    this.watchedSessionId = sessionId;
    this.listeners.add(onUpdate);
    if (onConnect) this.connectListeners.add(onConnect);
    if (onLifecycle) this.lifecycleListeners.add(onLifecycle);
    return () => {
      this.listeners.delete(onUpdate);
      if (onConnect) this.connectListeners.delete(onConnect);
      if (onLifecycle) this.lifecycleListeners.delete(onLifecycle);
    };
  }

  /** Quiz, votação e resposta aberta: mesmo socket, outro grupo de eventos. Não troca a sessão observada. */
  subscribeLive(onUpdate: (atualizacao: AtualizacaoAtividadeAoVivo) => void, onConnect?: () => void): () => void {
    this.liveListeners.add(onUpdate);
    if (onConnect) this.connectListeners.add(onConnect);
    return () => {
      this.liveListeners.delete(onUpdate);
      if (onConnect) this.connectListeners.delete(onConnect);
    };
  }

  /**
   * Assina o rascunho de uma atividade/aluno via `code:draft:subscribe`.
   * A assinatura é reemitida quando o socket reconecta; não existe evento de
   * cancelamento no contrato desta rodada, então apenas removemos o listener.
   */
  subscribeDraft(
    atividadeId: string,
    studentId: string | undefined,
    onEvento: (evento: EventoDraftCodigo) => void,
    onConnect?: () => void,
  ): () => void {
    const chave = `${atividadeId}\u0000${studentId ?? ''}`;
    let entrada = this.draftSubscriptions.get(chave);
    if (!entrada) {
      const payload: AssinaturaDraftCodigo = studentId
        ? { activityId: atividadeId, studentId }
        : { activityId: atividadeId };
      // eslint-disable-next-line svelte/prefer-svelte-reactivity -- registro privado de listeners, sem leitura reativa.
      entrada = { payload, listeners: new Set() };
      this.draftSubscriptions.set(chave, entrada);
      this.emitirAssinaturaDraft(entrada.payload);
    }
    entrada.listeners.add(onEvento);
    if (onConnect) this.connectListeners.add(onConnect);

    return () => {
      entrada?.listeners.delete(onEvento);
      if (onConnect) this.connectListeners.delete(onConnect);
      if (entrada && entrada.listeners.size === 0 && this.draftSubscriptions.get(chave) === entrada) {
        this.draftSubscriptions.delete(chave);
      }
    };
  }

  private emitirAssinaturaDraft(payload: AssinaturaDraftCodigo) {
    if (!this.socket?.connected) return;
    this.socket.emit('code:draft:subscribe', payload);
  }

  private reemitirAssinaturasDraft() {
    for (const entrada of this.draftSubscriptions.values()) {
      this.emitirAssinaturaDraft(entrada.payload);
    }
  }

  disconnect() {
    this.resilience?.dispose();
    this.resilience = null;
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    this.activeToken = null;
    this.isConnected = false;
    this.connectionStatus = 'idle';
    this.lastError = null;
  }
}

export const socketStore = new SocketStore();
