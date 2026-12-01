// DIAGNÓSTICO LOCAL (opt-in): um gravador de erros e métricas que fica só no navegador.
//
// Desligado por padrão. Ligado, registra console, erros, promessas rejeitadas, tarefas longas,
// travamentos da página, falhas de gravação e uso de armazenamento/memória. NADA sai do
// navegador: o usuário baixa o arquivo e decide para quem enviar. Não grava conteúdo de
// slides; mas mensagens de console podem citar texto, então o aviso do botão pede revisão.
//
// O registro persiste em pedaços (a cada ~1,5 s e ao sair), para sobreviver a uma aba que
// travou e foi fechada: na volta, a sessão anterior aparece como "encerrada sem fechar".
import { armazenamentoLocal } from '../windows/armazenamento';
import { VERSAO_NUWELL } from '../state/versao';

export type NivelDiagnostico = 'debug' | 'info' | 'warn' | 'error';

export interface EntradaDiagnostico {
  /** ms desde o início do registro desta sessão. */
  t: number;
  /** Hora real (ISO). */
  em: string;
  nivel: NivelDiagnostico;
  /** console | erro | promessa | travamento | tarefa-longa | recursos | armazenamento | sessao */
  origem: string;
  msg: string;
  extra?: Record<string, unknown>;
}

const CHAVE_ATIVO = 'nuwell:diagnostico:ativo';
const CHAVE_LOG = 'nuwell:diagnostico:log';
const CHAVE_LIMPO = 'nuwell:diagnostico:encerrou-limpo';
const MAX_MEMORIA = 3000;
const MAX_PERSISTIDO = 500;
const MAX_MSG = 1500;
const LIMIAR_TRAVAMENTO_MS = 2500;
const LIMIAR_TAREFA_LONGA_MS = 250;

const armazenamento = armazenamentoLocal();

function cortar(texto: string): string {
  return texto.length > MAX_MSG ? `${texto.slice(0, MAX_MSG)}… [+${texto.length - MAX_MSG}]` : texto;
}

function texto(valor: unknown): string {
  if (typeof valor === 'string') return valor;
  if (valor instanceof Error) return `${valor.name}: ${valor.message}\n${valor.stack ?? ''}`;
  try {
    return JSON.stringify(valor) ?? String(valor);
  } catch {
    return String(valor);
  }
}

function bytes(n: number | undefined): string {
  if (typeof n !== 'number') return '?';
  if (n > 1048576) return `${(n / 1048576).toFixed(1)} MB`;
  return `${Math.round(n / 1024)} KB`;
}

class Diagnostico {
  ativo = $state(armazenamento.ler(CHAVE_ATIVO) === '1');
  total = $state(0);
  falhasDePersistencia = $state(0);

  #entradas: EntradaDiagnostico[] = [];
  #inicio = 0;
  #instalado = false;
  #desfazer: Array<() => void> = [];
  #timerGravar: ReturnType<typeof setTimeout> | undefined;
  #ultimoBatimento = 0;

  /** Chamar no boot (main.ts): religa a coleta se o usuário a deixou ligada. */
  iniciar() {
    if (this.ativo) this.#instalar(true);
  }

  definirAtivo(ligado: boolean) {
    if (ligado === this.ativo) return;
    this.ativo = ligado;
    armazenamento.gravar(CHAVE_ATIVO, ligado ? '1' : '0');
    if (ligado) this.#instalar(false);
    else this.#desinstalar();
  }

  registrar(nivel: NivelDiagnostico, origem: string, msg: string, extra?: Record<string, unknown>) {
    if (!this.#instalado) return;
    const agora = performance.now();
    this.#entradas.push({
      t: Math.round(agora - this.#inicio),
      em: new Date().toISOString(),
      nivel,
      origem,
      msg: cortar(msg),
      ...(extra ? { extra } : {}),
    });
    if (this.#entradas.length > MAX_MEMORIA) this.#entradas.splice(0, this.#entradas.length - MAX_MEMORIA);
    this.total = this.#entradas.length;
    this.#agendarGravacao();
  }

  limpar() {
    this.#entradas = [];
    this.total = 0;
    this.falhasDePersistencia = 0;
    armazenamento.remover(CHAVE_LOG);
  }

  // ---------------------------------------------------------------- instalação

  #instalar(retomando: boolean) {
    if (this.#instalado || typeof window === 'undefined') return;
    this.#instalado = true;
    this.#inicio = performance.now();
    this.#entradas = [];

    const anterior = this.#lerPersistido();
    const encerrouLimpo = armazenamento.ler(CHAVE_LIMPO);
    armazenamento.gravar(CHAVE_LIMPO, '0');
    if (retomando && anterior.length) {
      this.#entradas.push(...anterior);
      this.registrar(
        encerrouLimpo === '0' ? 'error' : 'info',
        'sessao',
        encerrouLimpo === '0'
          ? 'A sessão ANTERIOR terminou sem fechar normalmente (aba travada, morta pelo navegador ou fechada à força).'
          : 'Sessão anterior encerrada normalmente.',
        { entradasRecuperadas: anterior.length },
      );
    }
    this.registrar('info', 'sessao', 'Diagnóstico ligado', {
      versao: VERSAO_NUWELL,
      rota: location.pathname,
      ...this.#ambiente(),
    });

    this.#capturarConsole();
    this.#capturarErros();
    this.#vigiarTravamento();
    this.#observarTarefasLongas();
    this.#amostrarRecursos();

    const aoSair = () => {
      armazenamento.gravar(CHAVE_LIMPO, '1');
      this.#gravarAgora();
    };
    const aoOcultar = () => {
      if (document.visibilityState === 'hidden') this.#gravarAgora();
    };
    window.addEventListener('pagehide', aoSair);
    document.addEventListener('visibilitychange', aoOcultar);
    this.#desfazer.push(() => {
      window.removeEventListener('pagehide', aoSair);
      document.removeEventListener('visibilitychange', aoOcultar);
    });
  }

  #desinstalar() {
    this.registrar('info', 'sessao', 'Diagnóstico desligado');
    this.#gravarAgora();
    for (const f of this.#desfazer.splice(0).reverse()) f();
    this.#instalado = false;
    armazenamento.gravar(CHAVE_LIMPO, '1');
  }

  #capturarConsole() {
    const niveis = ['debug', 'log', 'info', 'warn', 'error'] as const;
    const originais: Record<string, (...args: unknown[]) => void> = {};
    for (const nome of niveis) {
      const original = console[nome].bind(console) as (...args: unknown[]) => void;
      originais[nome] = console[nome] as (...args: unknown[]) => void;
      const nivel: NivelDiagnostico = nome === 'log' ? 'info' : nome;
      console[nome] = (...args: unknown[]) => {
        original(...args);
        this.registrar(nivel, 'console', args.map(texto).join(' '));
      };
    }
    this.#desfazer.push(() => {
      for (const nome of niveis) console[nome] = originais[nome] as (typeof console)[typeof nome];
    });
  }

  #capturarErros() {
    const aoErro = (e: ErrorEvent) =>
      this.registrar('error', 'erro', e.message || 'erro desconhecido', {
        arquivo: e.filename,
        linha: e.lineno,
        coluna: e.colno,
        pilha: e.error instanceof Error ? e.error.stack : undefined,
      });
    const aoRejeitar = (e: PromiseRejectionEvent) => this.registrar('error', 'promessa', texto(e.reason));
    window.addEventListener('error', aoErro);
    window.addEventListener('unhandledrejection', aoRejeitar);
    this.#desfazer.push(() => {
      window.removeEventListener('error', aoErro);
      window.removeEventListener('unhandledrejection', aoRejeitar);
    });
  }

  /** Um batimento a cada 500 ms: se a página ficou muda por muito mais, ela esteve travada. */
  #vigiarTravamento() {
    this.#ultimoBatimento = performance.now();
    const id = setInterval(() => {
      const agora = performance.now();
      const atraso = agora - this.#ultimoBatimento - 500;
      this.#ultimoBatimento = agora;
      if (atraso > LIMIAR_TRAVAMENTO_MS && document.visibilityState === 'visible') {
        this.registrar('error', 'travamento', `Página sem responder por ~${Math.round(atraso)} ms`, {
          atrasoMs: Math.round(atraso),
        });
      }
    }, 500);
    this.#desfazer.push(() => clearInterval(id));
  }

  #observarTarefasLongas() {
    try {
      const obs = new PerformanceObserver((lista) => {
        for (const e of lista.getEntries()) {
          if (e.duration >= LIMIAR_TAREFA_LONGA_MS) {
            this.registrar('warn', 'tarefa-longa', `Tarefa de ${Math.round(e.duration)} ms`, {
              duracaoMs: Math.round(e.duration),
            });
          }
        }
      });
      obs.observe({ type: 'longtask', buffered: false });
      this.#desfazer.push(() => obs.disconnect());
    } catch {
      /* longtask só existe em navegadores Chromium */
    }
  }

  #amostrarRecursos() {
    const amostrar = async () => {
      const extra: Record<string, unknown> = {};
      const memoria = (performance as unknown as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } })
        .memory;
      if (memoria) {
        extra.heapUsado = bytes(memoria.usedJSHeapSize);
        extra.heapLimite = bytes(memoria.jsHeapSizeLimit);
      }
      try {
        const est = await navigator.storage?.estimate?.();
        if (est) {
          extra.armazenamentoUsado = bytes(est.usage);
          extra.armazenamentoCota = bytes(est.quota);
          if (est.usage && est.quota) extra.armazenamentoPct = Math.round((est.usage / est.quota) * 1000) / 10;
          const detalhes = (est as unknown as { usageDetails?: Record<string, number> }).usageDetails;
          if (detalhes) extra.detalhes = Object.fromEntries(Object.entries(detalhes).map(([k, v]) => [k, bytes(v)]));
        }
      } catch {
        /* sem estimate */
      }
      const nivel: NivelDiagnostico = Number(extra.armazenamentoPct) >= 90 ? 'warn' : 'debug';
      this.registrar(nivel, 'recursos', 'amostra', extra);
    };
    void amostrar();
    const id = setInterval(() => void amostrar(), 15000);
    this.#desfazer.push(() => clearInterval(id));
  }

  // ---------------------------------------------------------------- persistência

  #agendarGravacao() {
    if (this.#timerGravar) return;
    this.#timerGravar = setTimeout(() => this.#gravarAgora(), 1500);
  }

  #gravarAgora() {
    clearTimeout(this.#timerGravar);
    this.#timerGravar = undefined;
    const pedaco = this.#entradas.slice(-MAX_PERSISTIDO);
    const serial = JSON.stringify(pedaco);
    armazenamento.gravar(CHAVE_LOG, serial);
    // `gravar` engole a exceção de cota cheia: só a leitura de volta mostra se gravou.
    if (armazenamento.ler(CHAVE_LOG) !== serial) {
      this.falhasDePersistencia += 1;
      if (this.falhasDePersistencia === 1) {
        this.#entradas.push({
          t: Math.round(performance.now() - this.#inicio),
          em: new Date().toISOString(),
          nivel: 'error',
          origem: 'armazenamento',
          msg: 'Não foi possível gravar o diagnóstico no armazenamento local do navegador (cota cheia ou bloqueado). O log só existe em memória.',
        });
      }
    }
  }

  #lerPersistido(): EntradaDiagnostico[] {
    try {
      const bruto = armazenamento.ler(CHAVE_LOG);
      const dados = bruto ? (JSON.parse(bruto) as EntradaDiagnostico[]) : [];
      return Array.isArray(dados) ? dados : [];
    } catch {
      return [];
    }
  }

  // ---------------------------------------------------------------- exportação

  #ambiente() {
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { effectiveType?: string } };
    return {
      userAgent: nav.userAgent,
      idioma: nav.language,
      nucleos: nav.hardwareConcurrency,
      memoriaGB: nav.deviceMemory,
      viewport: `${innerWidth}x${innerHeight}@${devicePixelRatio}`,
      isolado: (globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated,
      online: nav.onLine,
    };
  }

  /** Monta o relatório. Só dados técnicos: sem conteúdo de slides, sem consulta (query) da URL. */
  async relatorio() {
    let persistente: boolean | null = null;
    let bancos: string[] = [];
    try {
      persistente = (await navigator.storage?.persisted?.()) ?? null;
    } catch {
      /* ignora */
    }
    try {
      bancos = ((await indexedDB.databases?.()) ?? []).map((b) => `${b.name} v${b.version}`);
    } catch {
      /* ignora */
    }
    return {
      geradoEm: new Date().toISOString(),
      versao: VERSAO_NUWELL,
      rota: location.pathname,
      ambiente: this.#ambiente(),
      armazenamentoPersistente: persistente,
      bancosIndexedDB: bancos,
      falhasDePersistenciaDoLog: this.falhasDePersistencia,
      entradas: [...this.#entradas],
    };
  }

  async baixar() {
    this.#gravarAgora();
    const dados = await this.relatorio();
    const blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nuwell-diagnostico-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}

export const diagnostico = new Diagnostico();
