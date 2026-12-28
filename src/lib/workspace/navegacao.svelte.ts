import { autossave } from '../projetos/autossave.svelte';

export type TelaAtiva = 'editor' | 'dashboard';
export type AcaoInicialDashboard = 'default' | 'new' | 'copy' | 'import' | 'replace' | 'storage' | 'saude';

const ACOES_DASHBOARD = new Set<AcaoInicialDashboard>(['default', 'new', 'copy', 'import', 'replace', 'storage', 'saude']);

function ehRotaDashboard(loc: Location): boolean {
  if (loc.pathname === '/projetos' || loc.pathname === '/projetos/') return true;
  return new URLSearchParams(loc.search).get('tela') === 'projetos';
}

function telaDaUrl(): TelaAtiva {
  if (typeof window === 'undefined') return 'editor';
  return ehRotaDashboard(window.location) ? 'dashboard' : 'editor';
}

function acaoInicialDaUrl(): AcaoInicialDashboard {
  if (typeof window === 'undefined') return 'default';
  if (!ehRotaDashboard(window.location)) return 'default';
  const params = new URLSearchParams(window.location.search);
  const acao = params.get('acao') as AcaoInicialDashboard | null;
  return acao && ACOES_DASHBOARD.has(acao) ? acao : 'default';
}

class NavegacaoApp {
  tela = $state<TelaAtiva>(telaDaUrl());
  acaoInicial = $state<AcaoInicialDashboard>(acaoInicialDaUrl());
  /** Guarda o ID da última apresentação aberta no editor para o botão "Voltar ao editor". */
  ultimaApresentacaoId = $state<string>('');
  /** Quando true, ao entrar no editor inicia a apresentação em tela cheia automaticamente. */
  apresentarAoAbrir = $state(false);
  #iniciado = false;

  iniciar() {
    if (this.#iniciado || typeof window === 'undefined') return;
    this.#iniciado = true;
    window.addEventListener('popstate', this.#onPopState);
  }

  #onPopState = () => {
    const proxima = telaDaUrl();
    if (proxima === 'dashboard') {
      void this.#entrarDashboard(false, 'default');
    } else {
      const projeto = new URLSearchParams(window.location.search).get('projeto')?.trim();
      this.tela = 'editor';
      if (projeto && autossave.nome !== projeto) {
        void autossave.abrirProjetoExistente(projeto);
      } else {
        autossave.retomarDoDashboard();
      }
    }
  };

  async #entrarDashboard(atualizarHistorico: boolean, acao: AcaoInicialDashboard) {
    if (autossave.nome) {
      this.ultimaApresentacaoId = autossave.nome;
    }
    await autossave.pausarParaDashboard();
    this.acaoInicial = acao;
    this.tela = 'dashboard';
    if (atualizarHistorico && typeof window !== 'undefined') {
      const url = new URL('/projetos', window.location.origin);
      if (acao !== 'default') url.searchParams.set('acao', acao);
      history.pushState({ nuwellTela: 'dashboard' }, '', url);
    }
  }

  async irParaDashboard(acao: AcaoInicialDashboard = 'default') {
    await this.#entrarDashboard(true, acao);
  }

  async abrirNoEditor(projetoId?: string, opcoes: { apresentar?: boolean } = {}): Promise<boolean> {
    const alvo = (projetoId || this.ultimaApresentacaoId || autossave.nome || '').trim();
    this.apresentarAoAbrir = Boolean(opcoes.apresentar);
    if (alvo) {
      const ok = await autossave.abrirProjetoExistente(alvo);
      if (!ok) {
        this.apresentarAoAbrir = false;
        return false;
      }
      this.ultimaApresentacaoId = alvo;
    } else {
      autossave.retomarDoDashboard();
    }
    this.tela = 'editor';
    this.acaoInicial = 'default';
    if (typeof window !== 'undefined') {
      // eslint-disable-next-line svelte/prefer-svelte-reactivity -- URL local usada no history.pushState.
      const url = new URL('/', window.location.origin);
      if (alvo) url.searchParams.set('projeto', alvo);
      else url.pathname = '/editor';
      history.pushState({ nuwellTela: 'editor', projeto: alvo || null }, '', url);
    }
    return true;
  }

  consumirAcaoInicial(): AcaoInicialDashboard {
    const atual = this.acaoInicial;
    this.acaoInicial = 'default';
    if (atual !== 'default' && typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('acao')) {
        url.searchParams.delete('acao');
        history.replaceState(history.state, '', url);
      }
    }
    return atual;
  }

  consumirApresentarAoAbrir(): boolean {
    const valor = this.apresentarAoAbrir;
    this.apresentarAoAbrir = false;
    return valor;
  }

  limparUltimaApresentacao(id: string) {
    if (this.ultimaApresentacaoId === id) {
      this.ultimaApresentacaoId = '';
    }
  }
}

export const navegacao = new NavegacaoApp();
