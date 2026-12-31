<script lang="ts">
  import { detectarNoTexto, type DeteccaoDoTexto } from '../block-studio/equacao/figuraDeTexto';
  import { rotuloDaFerramenta } from '../block-studio/equacao/resolucaoJanela';
  import { estadoResolucao } from '../state/editorResolucao.svelte';
  import { estadoFiguraEquacao } from '../state/figuraEquacao.svelte';
  import { idioma } from '../state/idioma.svelte';
  import Icon from '../components/Icon.svelte';

  let { raiz }: { raiz: HTMLDivElement } = $props();
  let barra = $state<HTMLDivElement>();
  let atual = $state<{ latex: string; opcoes: DeteccaoDoTexto; x: number; topo: number; fundo: number } | null>(null);
  const pt = $derived(idioma.atual === 'pt-BR');

  $effect(() => {
    const elemento = raiz;
    let alvo: HTMLElement | null = null;
    let espera: ReturnType<typeof setTimeout> | undefined;
    function fechar() {
      clearTimeout(espera);
      alvo = null;
      atual = null;
    }
    function passar(e: PointerEvent) {
      if (e.pointerType === 'touch' || e.buttons || !(e.target instanceof Element)) return;
      clearTimeout(espera);
      if (barra?.contains(e.target)) return;
      const formula = e.target.closest<HTMLElement>('[data-equacao-latex],[data-material-latex]');
      if (!formula || !elemento.contains(formula) || formula.closest('.material-live-slide-frame')) {
        if (alvo) espera = setTimeout(fechar, 220);
        return;
      }
      if (formula === alvo) return;
      fechar();
      alvo = formula;
      const latex = formula.dataset.equacaoLatex ?? formula.dataset.materialLatex ?? '';
      void detectarNoTexto(latex).then((opcoes) => {
        if (alvo !== formula || !formula.isConnected || !(opcoes.ferramentas.length || opcoes.figuras.length)) return;
        const rect = (formula.querySelector('.latex-math') ?? formula).getBoundingClientRect();
        atual = { latex, opcoes, x: e.clientX, topo: rect.top, fundo: rect.bottom };
      });
    }
    function tecla(e: KeyboardEvent) {
      if (e.key === 'Escape') fechar();
    }
    function fora(e: PointerEvent) {
      if (!barra?.contains(e.target as Node)) fechar();
    }
    document.addEventListener('pointerover', passar);
    document.addEventListener('pointerdown', fora, true);
    document.addEventListener('keydown', tecla);
    document.addEventListener('scroll', fechar, true);
    window.addEventListener('resize', fechar);
    window.addEventListener('blur', fechar);
    return () => {
      fechar();
      document.removeEventListener('pointerover', passar);
      document.removeEventListener('pointerdown', fora, true);
      document.removeEventListener('keydown', tecla);
      document.removeEventListener('scroll', fechar, true);
      window.removeEventListener('resize', fechar);
      window.removeEventListener('blur', fechar);
    };
  });
  $effect(() => {
    if (!barra || !atual) return;
    barra.style.left = Math.max(6, Math.min(atual.x - 24, window.innerWidth - barra.offsetWidth - 6)) + 'px';
    const y = atual.topo - barra.offsetHeight - 3;
    barra.style.top = (y >= 6 ? y : Math.min(atual.fundo + 3, window.innerHeight - barra.offsetHeight - 6)) + 'px';
  });
</script>

{#if atual}
  {@const { opcoes, latex } = atual}
  <div class="acoes-formula" bind:this={barra} role="group" aria-label={pt ? 'Ações da fórmula' : 'Formula actions'}>
    {#each opcoes.ferramentas as ferramenta, i (i)}
      <button
        type="button"
        title={rotuloDaFerramenta(ferramenta)}
        onclick={() => {
          atual = null;
          estadoResolucao.abrir(ferramenta, latex);
        }}
      >
        <Icon name="matrix" />{opcoes.ferramentas.length === 1
          ? pt
            ? 'Calcular'
            : 'Calculate'
          : rotuloDaFerramenta(ferramenta)}
      </button>
    {/each}
    {#each opcoes.figuras as figura, i (i)}
      <button
        type="button"
        onclick={() => {
          atual = null;
          estadoFiguraEquacao.abrir(figura, latex);
        }}
      >
        {figura.rotulo}
      </button>
    {/each}
  </div>
{/if}

<style>
  .acoes-formula {
    position: fixed;
    z-index: var(--layer-material-formula-actions);
    display: flex;
    flex-wrap: wrap;
    max-width: calc(100vw - 12px);
    gap: 2px;
    padding: 3px;
    border: 1px solid var(--n-250);
    border-radius: var(--radius-md);
    background: var(--n-0);
    box-shadow: var(--shadow-elevated);
  }
  button {
    background: transparent;
    color: var(--n-900);
    border: 0;
    gap: 6px;
    min-height: 28px;
    font-size: var(--font-size-sm);
  }
  button:hover {
    background: var(--n-100);
    color: var(--accent-deep);
  }
  button :global(svg) {
    width: 16px;
    height: 16px;
  }
</style>
