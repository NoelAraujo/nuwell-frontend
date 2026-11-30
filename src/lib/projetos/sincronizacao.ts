/** Cliente do protocolo de operações. Um snapshot só no primeiro contato/resync. */
import { abrir, paraNDJSON, type Deck } from '../deck/ndjson.ts';
import { diferenciarDecks, transacao, type Operacao } from '../deck/operacoes.ts';
import {
  createSocketResilienceController,
  type SocketResilienceController,
} from '../backend/socketResilience.ts';

type ResultadoTransacao =
  | { ok: true; revisao: string }
  | { ok: false; conflito: boolean; erro: string };

/** Versão do protocolo de operações enviada ao servidor. */
const VERSAO_DO_PROTOCOLO = 1;
/** Espera antes de tentar de novo quando o `new WebSocket` lança. */
const RETRY_AO_FALHAR_ABERTURA_MS = 1500;
/** Espera antes de reconectar depois que o socket fecha. */
const RETRY_AO_FECHAR_MS = 1000;
/** Quanto esperar o ack de uma transação antes de dá-la por perdida. */
const TIMEOUT_DA_TRANSACAO_MS = 8000;

export class Sincronizacao {
  #socket: WebSocket | null = null;
  #deck: Deck;
  #revisao: string;
  #pending = new Map<string, { resolve: (v: ResultadoTransacao) => void; timer: ReturnType<typeof setTimeout>; deck: Deck }>();
  #closed = false;
  #retry: ReturnType<typeof setTimeout> | undefined;
  #resilience: SocketResilienceController;
  pronta = false;

  constructor(
    readonly nome: string,
    texto: string,
    revisao: string,
    readonly onremote: (texto: string, revisao: string) => void,
    readonly onerror: (erro: string) => void,
    readonly onready: () => void = () => {},
    readonly onsource: (evento: Record<string, unknown>) => void = () => {},
  ) {
    const read = abrir(texto);
    if (!read.ok) throw new Error(read.erro);
    this.#deck = read.deck;
    this.#revisao = revisao;
    this.#resilience = createSocketResilienceController({
      isActive: () => !this.#closed,
      isConnected: () =>
        this.#socket?.readyState === WebSocket.OPEN ||
        this.#socket?.readyState === WebSocket.CONNECTING,
      onImmediateReconnect: () => {
        clearTimeout(this.#retry);
        this.#retry = undefined;
        this.#conectar();
      },
      onForceReconnect: () => {
        this.#socket?.close();
      },
      // Sincronização local não envia heartbeat periódico; reconecta ao retomar tela/rede.
      watchdogIntervalMs: 0,
      silenceTimeoutMs: 0,
      staleOnResumeMs: 0,
    });
    this.#conectar();
  }

  #enviarSeguro(socket: WebSocket, payload: unknown): boolean {
    if (socket.readyState !== WebSocket.OPEN) return false;
    try {
      socket.send(JSON.stringify(payload));
      return true;
    } catch (erro) {
      console.warn('[nuwell:ws] Falha ao enviar mensagem:', erro);
      return false;
    }
  }

  /** Assina o projeto no socket; a revisão vai junta porque é ela que diz o que o servidor deve reenviar. */
  #assinar(socket: WebSocket): void {
    this.#enviarSeguro(socket, { type: 'subscribe', nome: this.nome, revisao: this.#revisao, protocol: VERSAO_DO_PROTOCOLO });
  }

  #conectar() {
    if (this.#closed) return;
    let socket: WebSocket;
    try {
      socket = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/api/sincronizar`);
    } catch (erro) {
      console.warn('[nuwell:ws] Não foi possível abrir WebSocket:', erro);
      this.#retry = setTimeout(() => this.#conectar(), RETRY_AO_FALHAR_ABERTURA_MS);
      return;
    }
    this.#socket = socket;
    socket.onopen = () => this.#assinar(socket);
    socket.onmessage = event => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data));
      } catch (erro) {
        console.warn('[nuwell:ws] Mensagem WebSocket malformada ignorada:', erro);
        return;
      }
      this.#tratarMensagem(msg, socket);
    };
    socket.onclose = () => {
      this.pronta = false;
      for (const pending of this.#pending.values()) {
        clearTimeout(pending.timer);
        pending.resolve({
          ok: false,
          conflito: false,
          erro: 'Conexão interrompida. O conteúdo permanece na tela; tente salvar novamente.',
        });
      }
      this.#pending.clear();
      if (!this.#closed) this.#retry = setTimeout(() => this.#conectar(), RETRY_AO_FECHAR_MS);
    };
  }

  /** Um passo do protocolo: `ready`, ack/erro de transação, snapshot, patch ou evento de fonte. */
  #tratarMensagem(msg: Record<string, unknown>, socket: WebSocket): void {
    if (msg.nome && msg.nome !== this.nome) return;
    if (msg.type === 'ready') {
      this.pronta = true;
      this.onready();
      return;
    }
    if (msg.type === 'ack' && typeof msg.id === 'string' && typeof msg.revisao === 'string') {
      const pending = this.#pending.get(msg.id);
      if (!pending) return;
      clearTimeout(pending.timer);
      this.#pending.delete(msg.id);
      this.#deck = pending.deck;
      this.#revisao = msg.revisao;
      pending.resolve({ ok: true, revisao: msg.revisao });
      return;
    }
    if ((msg.type === 'conflict' || msg.type === 'error') && typeof msg.id === 'string') {
      const pending = this.#pending.get(msg.id);
      if (pending) {
        clearTimeout(pending.timer);
        this.#pending.delete(msg.id);
        pending.resolve({ ok: false, conflito: msg.type === 'conflict', erro: String(msg.erro) });
      }
      return;
    }
    if (msg.type === 'snapshot' && typeof msg.texto === 'string' && typeof msg.revisao === 'string') {
      const read = abrir(msg.texto);
      if (!read.ok) {
        this.onerror(read.erro);
        return;
      }
      this.#deck = read.deck;
      this.#revisao = msg.revisao;
      this.pronta = true;
      this.onremote(msg.texto, msg.revisao);
      this.onready();
      return;
    }
    if (msg.type === 'patch' && typeof msg.revisao === 'string') {
      if (msg.revisao === this.#revisao) return;
      if (msg.base !== this.#revisao || !Array.isArray(msg.ops)) {
        this.#assinar(socket);
        return;
      }
      const result = transacao(this.#deck, msg.ops as Operacao[]);
      if (!result.ok) {
        this.onerror(result.erro);
        return;
      }
      this.#deck = result.deck;
      this.#revisao = msg.revisao;
      this.pronta = true;
      this.onremote(paraNDJSON(result.deck), msg.revisao);
      return;
    }
    if (typeof msg.type === 'string' && msg.type.startsWith('source:')) {
      this.onsource(msg);
      return;
    }
    if (msg.type === 'invalid' || msg.type === 'error') {
      this.onerror(String(msg.erro));
    }
  }

  async salvar(texto: string): Promise<ResultadoTransacao> {
    const read = abrir(texto);
    if (!read.ok) return { ok: false, conflito: false, erro: read.erro };
    const socket = this.#socket;
    if (!this.pronta || !socket || socket.readyState !== WebSocket.OPEN) {
      return { ok: false, conflito: false, erro: 'Sincronização ainda não conectada.' };
    }
    const ops = diferenciarDecks(this.#deck, read.deck);
    if (!ops.length) return { ok: true, revisao: this.#revisao };
    // `crypto.randomUUID` só existe em contexto seguro; build local serve por HTTP puro.
    const id = crypto.randomUUID?.() ?? `tx-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return new Promise(resolve => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        resolve({
          ok: false,
          conflito: false,
          erro: 'O servidor não confirmou a gravação. Reconecte para conferir a revisão.',
        });
        this.#socket?.close();
      }, TIMEOUT_DA_TRANSACAO_MS);
      this.#pending.set(id, { resolve, timer, deck: read.deck });
      if (!this.#enviarSeguro(socket, { type: 'transaction', nome: this.nome, id, base: this.#revisao, ops, protocol: VERSAO_DO_PROTOCOLO })) {
        clearTimeout(timer);
        this.#pending.delete(id);
        resolve({ ok: false, conflito: false, erro: 'Falha ao transmitir a alteração pelo WebSocket.' });
      }
    });
  }

  sincronizarLocal(texto: string, revisao: string) {
    if (this.#revisao === revisao) return;
    const read = abrir(texto);
    if (!read.ok) return;
    this.#deck = read.deck;
    this.#revisao = revisao;
  }

  fechar() {
    this.#closed = true;
    this.#resilience.dispose();
    clearTimeout(this.#retry);
    this.#socket?.close();
  }
}
