import { armazenamentoLocal } from '../windows/armazenamento';
import { loadWorkspace, workspaceCommand } from './api';
import {
  filtrarApresentacoes,
  pastaDoProjeto,
  type ModoBuscaDashboard,
  type OrdenacaoDashboard,
  type VisaoDashboard,
} from './filtros';
import type { WorkspaceCommand, WorkspacePresentation, WorkspaceSnapshot } from './types';

export type DashboardTheme = 'light' | 'dark';
export type DashboardViewMode = 'grid' | 'list';

const storage = armazenamentoLocal();
const KEY_THEME = 'nuwell-dashboard:theme';
const KEY_VIEW = 'nuwell-dashboard:view';
const KEY_LEFT = 'nuwell-dashboard:left-open';
const KEY_RIGHT = 'nuwell-dashboard:right-open';

function lerTheme(): DashboardTheme {
  return storage.ler(KEY_THEME) === 'dark' ? 'dark' : 'light';
}
function lerView(): DashboardViewMode {
  return storage.ler(KEY_VIEW) === 'list' ? 'list' : 'grid';
}
function lerBool(key: string, fallback: boolean): boolean {
  const v = storage.ler(key);
  if (v === '0') return false;
  if (v === '1') return true;
  return fallback;
}

class EstadoWorkspace {
  dados = $state<WorkspaceSnapshot>({ projetos: [], apresentacoes: [], pastas: [], pastaPadrao: '' });
  carregando = $state(false);
  ocupado = $state(false);
  erro = $state('');
  aviso = $state('');

  visao = $state<VisaoDashboard>('recent');
  modoExibicao = $state<DashboardViewMode>(lerView());
  busca = $state('');
  modoBusca = $state<ModoBuscaDashboard>('fuzzy');
  pastaFiltro = $state('all');
  projetoFiltro = $state('all');
  ordenacao = $state<OrdenacaoDashboard>('recent');
  pagina = $state(1);
  readonly tamanhoPagina = 18;

  selecionadaId = $state('');
  marcadasIds = $state<string[]>([]);

  tema = $state<DashboardTheme>(lerTheme());
  painelEsquerdoAberto = $state(lerBool(KEY_LEFT, true));
  painelDireitoAberto = $state(lerBool(KEY_RIGHT, true));

  #toastTimer: ReturnType<typeof setTimeout> | undefined;

  get filtradas(): WorkspacePresentation[] {
    return filtrarApresentacoes(this.dados.apresentacoes, this.dados.projetos, {
      visao: this.visao,
      busca: this.busca,
      modoBusca: this.modoBusca,
      pastaId: this.pastaFiltro,
      projetoId: this.projetoFiltro,
      ordenacao: this.ordenacao,
    });
  }

  get totalPaginas(): number {
    return Math.max(1, Math.ceil(this.filtradas.length / this.tamanhoPagina));
  }

  get visiveis(): WorkspacePresentation[] {
    const p = Math.max(1, Math.min(this.pagina, this.totalPaginas));
    return this.filtradas.slice((p - 1) * this.tamanhoPagina, p * this.tamanhoPagina);
  }

  get selecionada(): WorkspacePresentation | undefined {
    return this.dados.apresentacoes.find((a) => a.id === this.selecionadaId);
  }

  notificar(mensagem: string) {
    this.aviso = mensagem;
    clearTimeout(this.#toastTimer);
    this.#toastTimer = setTimeout(() => {
      this.aviso = '';
    }, 3200);
  }

  definirTema(tema: DashboardTheme) {
    this.tema = tema;
    storage.gravar(KEY_THEME, tema);
  }

  alternarTema() {
    this.definirTema(this.tema === 'dark' ? 'light' : 'dark');
  }

  definirModoExibicao(modo: DashboardViewMode) {
    this.modoExibicao = modo;
    storage.gravar(KEY_VIEW, modo);
  }

  alternarPainelEsquerdo(forcar?: boolean) {
    this.painelEsquerdoAberto = forcar ?? !this.painelEsquerdoAberto;
    storage.gravar(KEY_LEFT, this.painelEsquerdoAberto ? '1' : '0');
  }

  alternarPainelDireito(forcar?: boolean) {
    this.painelDireitoAberto = forcar ?? !this.painelDireitoAberto;
    storage.gravar(KEY_RIGHT, this.painelDireitoAberto ? '1' : '0');
  }

  definirVisao(visao: VisaoDashboard) {
    this.visao = visao;
    this.pagina = 1;
    this.marcadasIds = [];
  }

  alternarMarcada(id: string) {
    if (this.marcadasIds.includes(id)) {
      this.marcadasIds = this.marcadasIds.filter((x) => x !== id);
    } else {
      this.marcadasIds = [...this.marcadasIds, id];
    }
  }

  limparMarcadas() {
    this.marcadasIds = [];
  }

  pastaDoProjeto(projetoId: string) {
    return pastaDoProjeto(projetoId, this.dados.projetos, this.dados.pastas, this.dados.pastaPadrao);
  }

  async carregar(): Promise<void> {
    this.carregando = true;
    this.erro = '';
    try {
      this.dados = await loadWorkspace();
      if (this.selecionadaId && !this.dados.apresentacoes.some((a) => a.id === this.selecionadaId)) {
        this.selecionadaId = this.dados.apresentacoes[0]?.id ?? '';
      } else if (!this.selecionadaId && this.dados.apresentacoes.length) {
        this.selecionadaId = this.dados.apresentacoes[0].id;
      }
      this.marcadasIds = this.marcadasIds.filter((id) => this.dados.apresentacoes.some((a) => a.id === id));
      if (this.visao.startsWith('project:')) {
        const projetoId = this.visao.slice('project:'.length);
        if (!this.dados.projetos.some((p) => p.id === projetoId)) {
          this.visao = 'recent';
        }
      }
    } catch (e) {
      this.erro = e instanceof Error ? e.message : 'Não foi possível carregar os projetos.';
    } finally {
      this.carregando = false;
    }
  }

  async executar(comando: WorkspaceCommand): Promise<{ ok: true; id?: string } | { ok: false; erro: string }> {
    this.ocupado = true;
    this.erro = '';
    try {
      const res = await workspaceCommand(comando);
      this.dados = res.workspace;
      if (this.visao.startsWith('project:')) {
        const projetoId = this.visao.slice('project:'.length);
        if (!this.dados.projetos.some((p) => p.id === projetoId)) {
          this.visao = 'recent';
        }
      }
      return { ok: true, id: res.id };
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'A operação não foi concluída.';
      this.erro = msg;
      return { ok: false, erro: msg };
    } finally {
      this.ocupado = false;
    }
  }
}

export const workspaceState = new EstadoWorkspace();
