<script lang="ts">
  import { tick } from 'svelte';
  import type { PlotCandidate } from './graficos/index';
  import type { DeteccaoDoTexto, FiguraDoTexto } from './figuraDeTexto';
  import { rotuloDaFerramenta } from './resolucaoJanela';

  /** O menu da fórmula do texto: uma entrada por figura ou ferramenta reconhecida. */
  let {
    deteccao,
    x,
    y,
    onfigura,
    onferramenta,
    onfechar,
  }: {
    deteccao: DeteccaoDoTexto;
    x: number;
    y: number;
    onfigura: (figura: FiguraDoTexto) => void;
    onferramenta: (ferramenta: PlotCandidate) => void;
    onfechar: () => void;
  } = $props();

  const MARGEM = 8;
  let menu = $state<HTMLDivElement>();
  let esquerda = $state(0),
    topo = $state(0);

  // Posiciona junto ao clique, mas sem sair da tela (a medida só existe depois de desenhar).
  $effect(() => {
    if (!menu) return;
    esquerda = Math.max(MARGEM, Math.min(x, window.innerWidth - menu.offsetWidth - MARGEM));
    topo = Math.max(MARGEM, Math.min(y, window.innerHeight - menu.offsetHeight - MARGEM));
    void tick().then(() => menu?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true }));
  });

  // Com um diálogo modal aberto (a apresentação em tela cheia), tudo fora dele fica inerte: o menu precisa morar dentro do
  // modal de cima para receber cliques. A janela da figura, que é modal por conta própria, fica por cima dele.
  function morarNoModalDeCima(no: HTMLElement) {
    const modal = [...document.querySelectorAll<HTMLElement>('dialog:modal')].at(-1);
    if (modal && !modal.contains(no)) modal.appendChild(no);
  }

  $effect(() => {
    if (!menu) return;
    morarNoModalDeCima(menu);
    menu.showPopover();
    const fora = (evento: PointerEvent) => {
      if (!menu?.contains(evento.target as Node)) onfechar();
    };
    const tecla = (evento: KeyboardEvent) => {
      if (evento.key !== 'Escape') return;
      evento.preventDefault();
      evento.stopPropagation();
      onfechar();
    };
    document.addEventListener('pointerdown', fora, true);
    document.addEventListener('keydown', tecla, true);
    window.addEventListener('blur', onfechar);
    return () => {
      document.removeEventListener('pointerdown', fora, true);
      document.removeEventListener('keydown', tecla, true);
      window.removeEventListener('blur', onfechar);
    };
  });

  function navegar(evento: KeyboardEvent) {
    if (evento.key !== 'ArrowDown' && evento.key !== 'ArrowUp') return;
    const itens = [...(menu?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const atual = itens.indexOf(document.activeElement as HTMLButtonElement);
    evento.preventDefault();
    itens[(atual + (evento.key === 'ArrowDown' ? 1 : -1) + itens.length) % itens.length]?.focus();
  }
</script>

<div
  bind:this={menu}
  class="eq-menu-texto"
  popover="manual"
  role="menu"
  tabindex="-1"
  aria-label="Figuras desta equação"
  style:left="{esquerda}px"
  style:top="{topo}px"
  onkeydown={navegar}
>
  {#each deteccao.figuras as figura (figura.id)}
    <button type="button" role="menuitem" onclick={() => onfigura(figura)}>Ver figura: {figura.rotulo}</button>
  {/each}
  {#each deteccao.ferramentas as ferramenta (ferramenta.id)}
    <button type="button" role="menuitem" onclick={() => onferramenta(ferramenta)}>
      Resolver: {rotuloDaFerramenta(ferramenta)}
    </button>
  {/each}
</div>

<style>
  .eq-menu-texto {
    position: fixed;
    inset: auto;
    margin: 0;
    display: flex;
    flex-direction: column;
    min-width: 200px;
    max-width: min(320px, calc(100vw - 16px));
    padding: 5px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    box-shadow: var(--shadow-panel);
  }
  .eq-menu-texto button {
    display: block;
    width: 100%;
    min-height: 31px;
    padding: 5px 8px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: var(--font-size-sm);
    text-align: start;
    cursor: pointer;
  }
  .eq-menu-texto button:hover,
  .eq-menu-texto button:focus-visible {
    background: var(--surface-hover);
  }
</style>
