<script lang="ts">
  import { estadoFiguraEquacao } from '../../state/figuraEquacao.svelte';
  import { estadoResolucao } from '../../state/editorResolucao.svelte';
  import { editor } from '../../state/editor.svelte';
  import { idioma } from '../../state/idioma.svelte';
  import { SobDemanda } from '../../windows/sobDemanda.svelte';
  import { janela } from '../../windows/janelas.svelte';
  import type FiguraEquacaoDialogComponent from './FiguraEquacaoDialog.svelte';
  import MenuEquacao from './MenuEquacao.svelte';
  import { detectarNoTexto, temAlgoParaMostrar, type DeteccaoDoTexto, type FiguraDoTexto } from './figuraDeTexto';
  import type { PlotCandidate } from './graficos/index';
  import { ID_JANELA_FIGURA, OPCOES_JANELA_FIGURA } from './resolucaoJanela';

  /**
   * Fórmulas do texto (`MathText` as marca com `data-equacao-latex`): passar o ponteiro descobre se há figura ou
   * ferramenta; o clique ESQUERDO abre o menu delas. Os motores só descem na primeira fórmula examinada.
   */
  const SELETOR = '[data-equacao-latex]';

  // Como a resolução, a figura depende de quem a originou: depois de um F5 não "volta aberta" sem conteúdo.
  janela(ID_JANELA_FIGURA, OPCOES_JANELA_FIGURA).fechar();

  const Dialogo = new SobDemanda<typeof FiguraEquacaoDialogComponent>(() => import('./FiguraEquacaoDialog.svelte'));
  let menu = $state<{ deteccao: DeteccaoDoTexto; latex: string; x: number; y: number } | null>(null);
  let pedido = 0;

  function formulaDo(evento: Event): HTMLElement | null {
    return evento.target instanceof Element ? evento.target.closest<HTMLElement>(SELETOR) : null;
  }

  async function marcarSeHouver(formula: HTMLElement) {
    if (formula.dataset.equacaoAcao !== undefined) return;
    const deteccao = await detectarNoTexto(formula.dataset.equacaoLatex ?? '');
    if (temAlgoParaMostrar(deteccao)) formula.dataset.equacaoAcao = '';
  }

  const ESPERA_DO_SEGUNDO_CLIQUE_MS = 300;

  async function clicou(evento: MouseEvent) {
    const formula = formulaDo(evento);
    if (!formula || evento.button !== 0 || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return;
    if (!window.getSelection()?.isCollapsed) return;
    const latex = formula.dataset.equacaoLatex ?? '';
    const atual = ++pedido;
    // Duplo clique edita o bloco: o menu só abre se o segundo clique não vier.
    if (evento.detail > 1) return;
    await new Promise((resolve) => setTimeout(resolve, ESPERA_DO_SEGUNDO_CLIQUE_MS));
    if (atual !== pedido) return;
    const deteccao = await detectarNoTexto(latex);
    if (atual !== pedido || !temAlgoParaMostrar(deteccao)) return;
    menu = { deteccao, latex, x: evento.clientX, y: evento.clientY };
  }

  function abrirFigura(figura: FiguraDoTexto) {
    if (!menu) return;
    estadoFiguraEquacao.abrir(figura, menu.latex);
    menu = null;
  }

  function abrirFerramenta(ferramenta: PlotCandidate) {
    if (!menu) return;
    estadoResolucao.abrir(ferramenta, menu.latex);
    menu = null;
  }

  $effect(() => {
    if (!estadoFiguraEquacao.figura) return;
    Dialogo.pedir().catch(() => {
      estadoFiguraEquacao.fechar();
      editor.announcement =
        idioma.atual === 'pt-BR'
          ? 'Não foi possível carregar a figura. Tente novamente.'
          : 'Could not load the figure. Please try again.';
    });
  });
</script>

<svelte:document
  onclick={clicou}
  onpointerover={(evento) => {
    const formula = formulaDo(evento);
    if (formula) void marcarSeHouver(formula);
  }}
/>

{#if menu}
  <MenuEquacao
    deteccao={menu.deteccao}
    x={menu.x}
    y={menu.y}
    onfigura={abrirFigura}
    onferramenta={abrirFerramenta}
    onfechar={() => (menu = null)}
  />
{/if}
{#if estadoFiguraEquacao.figura && Dialogo.componente}
  {@const Janela = Dialogo.componente}
  {#key estadoFiguraEquacao.abertura}
    <Janela figura={estadoFiguraEquacao.figura} onfechar={() => estadoFiguraEquacao.fechar()} />
  {/key}
{/if}

<style>
  :global([data-equacao-acao]) {
    cursor: pointer;
  }
  /* Sublinhado que abre do centro para as pontas ao passar o mouse (como no nuwell-frontend). */
  :global([data-equacao-acao] > .latex-math) {
    position: relative;
  }
  :global([data-equacao-acao] > .latex-math::after) {
    content: '';
    position: absolute;
    bottom: -2px;
    left: 50%;
    right: 50%;
    height: 2.5px;
    border-radius: 2px;
    background: var(--accent);
    pointer-events: none;
    transition:
      left 0.22s ease,
      right 0.22s ease;
  }
  :global([data-equacao-acao]:hover > .latex-math::after, [data-equacao-acao]:focus-within > .latex-math::after) {
    left: 0;
    right: 0;
  }
  @media (prefers-reduced-motion: reduce) {
    :global([data-equacao-acao] > .latex-math::after) {
      transition: none;
    }
  }
</style>
