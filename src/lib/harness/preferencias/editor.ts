import { diagnostico } from '../../diagnostico/diagnostico.svelte';
import { CHAVE_SEGUIR, CHAVE_SIDEBAR, CHAVE_WRAP } from '../../components/painelMarkdownConfig';
import { editor } from '../../state/editor.svelte';
import { filmstripPreferences as mesa } from '../../state/filmstripPreferences.svelte';
import { slideNotes } from '../../state/slideNotes.svelte';
import { armazenamentoLocal } from '../../windows/armazenamento';
import { workspaceState } from '../../workspace/estado.svelte';

/* Os painéis guardam o estado dentro do próprio componente: a saída é clicar no botão
 * deles, só quando o estado é diferente do pedido. */
const botao = (seletor: string) => document.querySelector<HTMLButtonElement>(seletor);
const ligado = (b: HTMLButtonElement) => b.getAttribute('aria-pressed') === 'true';

function alternarAte(seletor: string, valor: boolean): boolean {
  const b = botao(seletor);
  if (b && ligado(b) !== valor) b.click();
  return Boolean(b);
}

/** Com o painel Markdown fechado não há botão: grava o que ele lê ao abrir. */
function noMarkdown(seletor: string, chave: string, valor: boolean) {
  if (!alternarAte(seletor, valor)) armazenamentoLocal().gravar(chave, String(valor));
}

function mudarMesa(mudanca: () => void) {
  mudanca();
  mesa.gravar(editor.filmstripCollapsed);
}

export const preferencias: Record<string, (valor: any) => void> = {
  'editor.mesa_visivel': (valor) =>
    mudarMesa(() => {
      editor.filmstripCollapsed = !valor;
      if (!valor) mesa.maximized = false;
    }),
  'editor.mesa_maximizada': (valor) =>
    mudarMesa(() => {
      if (valor) editor.filmstripCollapsed = false;
      mesa.maximized = Boolean(valor);
    }),
  // `['relativo', passo]` vem de "aumente"/"diminua".
  'editor.miniaturas_tamanho': (valor) =>
    mudarMesa(() => {
      const pedido = Array.isArray(valor) ? mesa.thumbnailSize + Number(valor[1]) : Number(valor);
      if (Number.isFinite(pedido)) mesa.thumbnailSize = Math.max(100, Math.min(220, pedido));
    }),
  'editor.miniaturas_titulos': (valor) => mudarMesa(() => (mesa.showTitles = Boolean(valor))),

  'editor.destaque_bloco': (valor) => (editor.selectionHighlight = Boolean(valor)),
  'editor.painel_estrutura': (valor) => alternarAte('#slide-estrutura-trigger', Boolean(valor)),
  'editor.cartao_anotacoes': (valor) => (valor ? slideNotes.open() : slideNotes.close()),

  'editor.painel_markdown': (valor) => alternarAte('#markdown-panel-trigger', Boolean(valor)),
  // O modo mora no App: só o painel aberto o troca. Fechado, abre e espera os botões.
  'editor.markdown_modo': (valor) => {
    alternarAte('#markdown-panel-trigger', true);
    const escolher = (tentativas: number) => {
      const b = document.querySelectorAll<HTMLButtonElement>('.md-mode-btn')[valor === 'completo' ? 1 : 0];
      if (b) {
        if (!ligado(b)) b.click();
      } else if (tentativas > 0) setTimeout(() => escolher(tentativas - 1), 100);
    };
    escolher(50);
  },
  'editor.markdown_seguir_cursor': (valor) =>
    noMarkdown('.md-header button:is([title="Seguir cursor"], [title="Follow cursor"])', CHAVE_SEGUIR, Boolean(valor)),
  'editor.markdown_quebra_linha': (valor) =>
    noMarkdown(
      '.md-header button:is([aria-label="Quebra automática de linha"], [aria-label="Toggle word wrap"])',
      CHAVE_WRAP,
      Boolean(valor),
    ),
  'editor.markdown_arquivos': (valor) =>
    noMarkdown(
      '.md-header button:is([aria-label="Mostrar estrutura e arquivos"], [aria-label="Show structure and files"])',
      CHAVE_SIDEBAR,
      Boolean(valor),
    ),

  'editor.biblioteca_tema': (valor) => workspaceState.definirTema(valor === 'dark' ? 'dark' : 'light'),
  'editor.biblioteca_exibicao': (valor) => workspaceState.definirModoExibicao(valor === 'list' ? 'list' : 'grid'),
  'editor.biblioteca_ordem': (valor) => {
    workspaceState.ordenacao = valor;
    workspaceState.pagina = 1;
  },
  'editor.biblioteca_busca': (valor) => {
    workspaceState.modoBusca = valor;
    workspaceState.pagina = 1;
  },
  'editor.biblioteca_painel_esquerdo': (valor) => workspaceState.alternarPainelEsquerdo(Boolean(valor)),
  'editor.registro_diagnostico': (valor) => diagnostico.definirAtivo(Boolean(valor)),
};
