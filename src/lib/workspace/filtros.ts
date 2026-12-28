import { searchScore } from './search.ts';
import type { WorkspacePresentation, WorkspaceProject, WorkspaceStorage } from './types.ts';

export type OrdenacaoDashboard = 'recent' | 'name' | 'slides';
export type ModoBuscaDashboard = 'fuzzy' | 'exact';
export type VisaoDashboard = 'recent' | 'all' | 'storage' | 'saude' | `project:${string}`;

export interface CriteriosFiltroDashboard {
  visao: VisaoDashboard;
  busca: string;
  modoBusca: ModoBuscaDashboard;
  pastaId: string;
  projetoId?: string;
  ordenacao: OrdenacaoDashboard;
}

export const LIMITE_RECENTES_DASHBOARD = 8;

/**
 * Filtra e ordena apresentações do workspace de forma pura (testável em Node).
 * Também considera o nome do projeto associado ao calcular a relevância da busca.
 */
export function filtrarApresentacoes(
  apresentacoes: readonly WorkspacePresentation[],
  projetos: readonly WorkspaceProject[],
  criterios: CriteriosFiltroDashboard,
): WorkspacePresentation[] {
  const projetoPorId = new Map(projetos.map((p) => [p.id, p]));
  const projetoFiltro = criterios.visao.startsWith('project:') ? criterios.visao.slice('project:'.length) : null;
  const projetoSelecionado = criterios.projetoId && criterios.projetoId !== 'all' ? criterios.projetoId : null;
  const termo = criterios.busca.trim();
  const ehRecentes = criterios.visao === 'recent';

  const lista = apresentacoes
    .map((apresentacao) => {
      const projeto = projetoPorId.get(apresentacao.projetoId);
      const scoreTitulo = searchScore(apresentacao.titulo, termo, criterios.modoBusca);
      const scoreProjeto = projeto ? searchScore(projeto.nome, termo, criterios.modoBusca) * 0.8 : 0;
      return { apresentacao, score: termo ? Math.max(scoreTitulo, scoreProjeto) : 1 };
    })
    .filter(({ apresentacao, score }) => {
      if (projetoFiltro && apresentacao.projetoId !== projetoFiltro) return false;
      if (projetoSelecionado && apresentacao.projetoId !== projetoSelecionado) return false;
      if (criterios.pastaId !== 'all' && apresentacao.pastaId !== criterios.pastaId) return false;
      return score > 0;
    })
    .sort((a, b) => {
      if (termo && a.score !== b.score) return b.score - a.score;
      if (ehRecentes) return b.apresentacao.modificadoEm.localeCompare(a.apresentacao.modificadoEm);
      if (criterios.ordenacao === 'name') return a.apresentacao.titulo.localeCompare(b.apresentacao.titulo, 'pt-BR');
      if (criterios.ordenacao === 'slides') {
        if (b.apresentacao.slides !== a.apresentacao.slides) return b.apresentacao.slides - a.apresentacao.slides;
        return b.apresentacao.modificadoEm.localeCompare(a.apresentacao.modificadoEm);
      }
      return b.apresentacao.modificadoEm.localeCompare(a.apresentacao.modificadoEm);
    })
    .map((item) => item.apresentacao);

  return ehRecentes && !termo ? lista.slice(0, LIMITE_RECENTES_DASHBOARD) : lista;
}

/** Resolve a pasta de armazenamento herdada por um projeto (fallback para pasta padrão). */
export function pastaDoProjeto(
  projetoId: string,
  projetos: readonly WorkspaceProject[],
  pastas: readonly WorkspaceStorage[],
  pastaPadrao: string,
): WorkspaceStorage | undefined {
  const projeto = projetos.find((p) => p.id === projetoId);
  const pastaId = projeto?.pastaId || pastaPadrao;
  return pastas.find((f) => f.id === pastaId) ?? pastas[0];
}

/** Formata data ISO de modificação para exibição compacta no card/tabela. */
export function formatarDataModificacao(iso: string, idioma: 'pt-BR' | 'en-US' = 'pt-BR', agora = new Date()): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return '—';
  const mesmoDia =
    data.getFullYear() === agora.getFullYear() &&
    data.getMonth() === agora.getMonth() &&
    data.getDate() === agora.getDate();
  const hora = data.toLocaleTimeString(idioma, { hour: '2-digit', minute: '2-digit' });
  if (mesmoDia) return idioma === 'pt-BR' ? `Hoje, ${hora}` : `Today, ${hora}`;

  const ontem = new Date(agora);
  ontem.setDate(agora.getDate() - 1);
  const foiOntem =
    data.getFullYear() === ontem.getFullYear() &&
    data.getMonth() === ontem.getMonth() &&
    data.getDate() === ontem.getDate();
  if (foiOntem) return idioma === 'pt-BR' ? `Ontem, ${hora}` : `Yesterday, ${hora}`;

  return data.toLocaleDateString(idioma, { day: '2-digit', month: 'short' });
}
