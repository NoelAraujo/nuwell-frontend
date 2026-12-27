<script lang="ts" module>
  import { retangulos, type Grade } from '../deck/grade';
  import { PRESETS } from '../deck/presets';
  import type { LayoutKey } from '../types';

  interface MiniRect {
    x: number;
    y: number;
    w: number;
    h: number;
  }

  const MINI_W = 36;
  const MINI_H = 20;
  const MINI_GAP = 1.6;

  function calcularMiniatura(grade: Grade): MiniRect[] {
    const somaC = grade.colunas.reduce((acc, v) => acc + v, 0) || 1;
    const somaL = grade.linhas.reduce((acc, v) => acc + v, 0) || 1;

    const xAcum: number[] = [0];
    for (const c of grade.colunas) {
      xAcum.push(xAcum[xAcum.length - 1] + (c / somaC) * MINI_W);
    }
    const yAcum: number[] = [0];
    for (const l of grade.linhas) {
      yAcum.push(yAcum[yAcum.length - 1] + (l / somaL) * MINI_H);
    }

    const lista: MiniRect[] = [];
    for (const caixa of retangulos(grade).values()) {
      const x0 = xAcum[caixa.c0] ?? 0;
      const x1 = xAcum[caixa.c1] ?? MINI_W;
      const y0 = yAcum[caixa.l0] ?? 0;
      const y1 = yAcum[caixa.l1] ?? MINI_H;
      const padX = MINI_GAP / 2;
      const padY = MINI_GAP / 2;
      lista.push({
        x: x0 + padX,
        y: y0 + padY,
        w: Math.max(2, x1 - x0 - MINI_GAP),
        h: Math.max(2, y1 - y0 - MINI_GAP),
      });
    }
    return lista;
  }

  const MINIATURAS_CACHE: Partial<Record<LayoutKey, MiniRect[]>> = {};


  const RASCUNHO_ID = '__rascunho__' as const;
  type ItemKey = LayoutKey | typeof RASCUNHO_ID;

  function miniaturaDoLayout(key: LayoutKey): MiniRect[] {
    const cached = MINIATURAS_CACHE[key];
    if (cached) return cached;
    const grade = PRESETS[key];
    const rects = grade ? calcularMiniatura(grade) : [];
    MINIATURAS_CACHE[key] = rects;
    return rects;
  }
</script>

<script lang="ts">
  import { tick, untrack } from 'svelte';
  import type { LayoutRanqueado } from '../deck/entropia/ranquearLayouts';
  import { janela } from '../windows/janelas.svelte';
  import { encaixar, type Retangulo, type Viewport } from '../windows/retangulo';
  import '../windows/janelas.css';
  import Icon from './Icon.svelte';

  interface Props {
    compacto: boolean;
    top4: LayoutRanqueado[];
    extras: LayoutRanqueado[];
    ativo: LayoutKey;
    temRascunho?: boolean;
    /** A grade que o "Meu Rascunho" aplicaria, para a miniatura mostrar o desenho real. */
    gradeRascunho?: Grade | null;
    rascunhoAtivo?: boolean;
    onpreview: (key: LayoutKey) => void;
    onconfirm: (key: LayoutKey) => void;
    oncancel: () => void;
    onpreviewrascunho?: () => void;
    onconfirmrascunho?: () => void;
  }

  let {
    compacto,
    top4,
    extras,
    ativo,
    temRascunho = false,
    gradeRascunho = null,
    rascunhoAtivo,
    onpreview,
    onconfirm,
    oncancel,
    onpreviewrascunho,
    onconfirmrascunho,
  }: Props = $props();

  let painel: HTMLElement;
  let expandido = $state(true);
  let focado = $state<ItemKey>(
    untrack(() => ((rascunhoAtivo ?? temRascunho) && temRascunho ? RASCUNHO_ID : ativo)),
  );

  const top4Layouts = $derived(temRascunho ? top4.slice(0, 3) : top4);
  const extrasEfetivos = $derived(temRascunho ? [...top4.slice(3), ...extras] : extras);
  const chavesPrincipais = $derived<ItemKey[]>(
    temRascunho ? [RASCUNHO_ID, ...top4Layouts.map((item) => item.key)] : top4Layouts.map((item) => item.key),
  );
  const chavesVisiveis = $derived<ItemKey[]>(
    expandido ? [...chavesPrincipais, ...extrasEfetivos.map((item) => item.key)] : chavesPrincipais,
  );

  $effect(() => {
    const atualAtivo = ativo;
    const atualTemRascunho = temRascunho;
    const atualRascunhoAtivo = rascunhoAtivo;
    if (atualRascunhoAtivo !== undefined) {
      focado = atualRascunhoAtivo && atualTemRascunho ? RASCUNHO_ID : atualAtivo;
      return;
    }
    if (!atualTemRascunho) {
      focado = atualAtivo;
    } else if (untrack(() => focado) !== RASCUNHO_ID) {
      focado = atualAtivo;
    }
  });

  function previsualizar(key: ItemKey) {
    if (focado === key) return;
    focado = key;
    if (key === RASCUNHO_ID) {
      onpreviewrascunho?.();
    } else {
      onpreview(key);
    }
  }

  function confirmar(key: ItemKey) {
    focado = key;
    if (key === RASCUNHO_ID) {
      onconfirmrascunho?.();
    } else {
      onconfirm(key);
    }
  }

  function alternarExtras() {
    if (extrasEfetivos.length === 0) return;
    expandido = !expandido;
    if (!expandido && !chavesPrincipais.includes(focado)) {
      const primeiro = chavesPrincipais[0] ?? ativo;
      previsualizar(primeiro);
    }
  }

  function moverSelecao(delta: number) {
    const lista = chavesVisiveis;
    if (lista.length === 0) return;
    const indiceAtual = lista.indexOf(focado);
    const proximoIndice =
      indiceAtual < 0
        ? delta > 0
          ? 0
          : lista.length - 1
        : (indiceAtual + delta + lista.length) % lista.length;
    previsualizar(lista[proximoIndice]);
    void tick().then(() => painel?.querySelector('.is-ativo')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  }

  // --- Casca flutuante: arrastar pelo cabeçalho, redimensionar pelas bordas ---
  // Mesmo gesto e mesma conta (`encaixar`) das janelas flutuantes; a geometria
  // fica no `localStorage` (preferência), então fechar e reabrir volta igual.
  const memoria = janela('layouts-dock', { largura: 260, altura: 560, minLargura: 200, minAltura: 120 });

  type Borda = 's' | 'e' | 'w' | 'se' | 'sw';
  const BORDAS: Borda[] = ['s', 'e', 'w', 'se', 'sw'];
  const NOME_BORDA: Record<Borda, string> = {
    s: 'pela borda inferior',
    e: 'pela borda direita',
    w: 'pela borda esquerda',
    se: 'pelo canto inferior direito',
    sw: 'pelo canto inferior esquerdo',
  };

  function viewport(): Viewport {
    return { largura: window.innerWidth, altura: window.innerHeight };
  }

  /** Sem geometria lembrada: à direita do palco (ou em faixa embaixo, no palco estreito). */
  function geometriaPadrao(): Retangulo {
    const palco = document.querySelector('.composition-stage')?.getBoundingClientRect();
    if (!palco) return { x: window.innerWidth - 272, y: 70, largura: 260, altura: 560 };
    if (compacto) {
      const altura = Math.min(156, window.innerHeight * 0.32);
      return { x: palco.left + 10, y: palco.bottom - 8 - altura, largura: palco.width - 20, altura };
    }
    return { x: palco.right - 12 - 260, y: palco.top + 14, largura: 260, altura: palco.height - 28 };
  }

  let retangulo = $state<Retangulo>(
    untrack(() => encaixar(memoria.geometria ?? geometriaPadrao(), viewport(), memoria.minima)),
  );

  let gesto: {
    tipo: 'arrasto' | 'redimensionamento';
    borda?: Borda;
    pointerId: number;
    x: number;
    y: number;
    base: Retangulo;
  } | null = null;

  function iniciarGesto(evento: PointerEvent, tipo: 'arrasto' | 'redimensionamento', borda?: Borda) {
    if (evento.button !== 0) return;
    if (tipo === 'arrasto' && evento.target instanceof Element && evento.target.closest('button')) return;
    evento.preventDefault();
    try {
      (evento.currentTarget as HTMLElement).setPointerCapture(evento.pointerId);
    } catch {
      return;
    }
    gesto = { tipo, borda, pointerId: evento.pointerId, x: evento.clientX, y: evento.clientY, base: { ...retangulo } };
  }

  function moverGesto(evento: PointerEvent) {
    if (!gesto || gesto.pointerId !== evento.pointerId) return;
    evento.preventDefault();
    const dx = evento.clientX - gesto.x;
    const dy = evento.clientY - gesto.y;
    const borda = gesto.borda ?? 'se';
    const oeste = borda.includes('w');
    const larguraBruta = gesto.base.largura + (borda.includes('e') ? dx : oeste ? -dx : 0);
    const largura = oeste ? Math.max(memoria.minima.largura, larguraBruta) : larguraBruta;
    const proposta =
      gesto.tipo === 'arrasto'
        ? { ...gesto.base, x: gesto.base.x + dx, y: gesto.base.y + dy }
        : {
            ...gesto.base,
            x: oeste ? gesto.base.x + gesto.base.largura - largura : gesto.base.x,
            largura,
            altura: gesto.base.altura + (borda.includes('s') ? dy : 0),
          };
    retangulo = encaixar(proposta, viewport(), memoria.minima);
  }

  function encerrarGesto(evento: PointerEvent) {
    if (!gesto || gesto.pointerId !== evento.pointerId) return;
    const alvo = evento.currentTarget as HTMLElement;
    if (alvo.hasPointerCapture(evento.pointerId)) alvo.releasePointerCapture(evento.pointerId);
    gesto = null;
    memoria.lembrarGeometria(retangulo);
  }

  /** O viewport mudou: encolhe até caber, sem mexer na preferência gravada. */
  $effect(() => {
    const aoMudarViewport = () => {
      retangulo = encaixar(retangulo, viewport(), memoria.minima);
    };
    window.addEventListener('resize', aoMudarViewport);
    return () => window.removeEventListener('resize', aoMudarViewport);
  });

  /** Colunas da grade agora (ela acompanha a largura do painel): o passo das setas ↑/↓. */
  function colunasDaGrade(): number {
    const grade = painel?.querySelector<HTMLElement>('.alt-l-extras-grid, .alt-l-bar');
    if (!grade) return 2;
    return Math.max(1, getComputedStyle(grade).gridTemplateColumns.split(' ').filter(Boolean).length);
  }

  $effect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey && !event.shiftKey && event.code === 'KeyL') {
        event.preventDefault();
        event.stopPropagation();
        moverSelecao(1);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        oncancel();
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        confirmar(focado);
        return;
      }
      if (event.key === 'Tab') {
        event.preventDefault();
        event.stopPropagation();
        alternarExtras();
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        event.stopPropagation();
        moverSelecao(1);
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        event.stopPropagation();
        moverSelecao(-1);
        return;
      }
      if (expandido && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        event.preventDefault();
        event.stopPropagation();
        const passo = colunasDaGrade();
        moverSelecao(event.key === 'ArrowDown' ? passo : -passo);
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  });
</script>

{#snippet layoutButton(item: LayoutRanqueado)}
  {@const isAtivo = item.key === focado}
  <button
    type="button"
    class="alt-l-item"
    class:is-ativo={isAtivo}
    data-layout={item.key}
    data-recomendado={item.recomendado ? 'true' : undefined}
    aria-pressed={isAtivo}
    title={item.nome}
    onmouseenter={() => previsualizar(item.key)}
    onclick={() => confirmar(item.key)}
  >
    {#if item.recomendado}
      <span class="alt-l-dot" aria-hidden="true"></span>
    {/if}
    <svg class="alt-l-mini" viewBox="0 0 36 20" aria-hidden="true">
      {#each miniaturaDoLayout(item.key) as rect, i (i)}
        <rect
          x={rect.x.toFixed(1)}
          y={rect.y.toFixed(1)}
          width={rect.w.toFixed(1)}
          height={rect.h.toFixed(1)}
          rx="1.2"
        />
      {/each}
    </svg>
    <span class="alt-l-nome">{item.nome}</span>
  </button>
{/snippet}

{#snippet rascunhoButton()}
  {@const isAtivo = focado === RASCUNHO_ID}
  <button
    type="button"
    class="alt-l-item alt-l-item-rascunho"
    class:is-ativo={isAtivo}
    data-layout="rascunho"
    data-rascunho="true"
    data-recomendado="true"
    aria-pressed={isAtivo}
    title="Meu Rascunho"
    onmouseenter={() => previsualizar(RASCUNHO_ID)}
    onclick={() => confirmar(RASCUNHO_ID)}
  >
    <span class="alt-l-dot" aria-hidden="true"></span>
    <svg class="alt-l-mini" viewBox="0 0 36 20" aria-hidden="true">
      {#each gradeRascunho ? calcularMiniatura(gradeRascunho) : [] as rect, i (i)}
        <rect
          x={rect.x.toFixed(1)}
          y={rect.y.toFixed(1)}
          width={rect.w.toFixed(1)}
          height={rect.h.toFixed(1)}
          rx="1.2"
        />
      {/each}
    </svg>
    <span class="alt-l-nome">Meu Rascunho</span>
  </button>
{/snippet}

<div
  bind:this={painel}
  id="stage-layout-dock"
  class="alt-l-dock"
  class:compacto
  role="dialog"
  aria-label="Escolher layout do slide"
  data-expanded={expandido ? 'true' : 'false'}
  style:left={`${retangulo.x}px`}
  style:top={`${retangulo.y}px`}
  style:width={`${retangulo.largura}px`}
  style:height={`${retangulo.altura}px`}
>
  <!-- Alça de arrastar: o cabeçalho inteiro, como no painel Estrutura. O gesto é
       do ponteiro; pelo teclado o painel segue operável (setas, Enter, Esc). -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <header
    class="alt-l-cabecalho"
    onpointerdown={(evento) => iniciarGesto(evento, 'arrasto')}
    onpointermove={moverGesto}
    onpointerup={encerrarGesto}
    onpointercancel={encerrarGesto}
  >
    <h2><Icon name="grid" />Layouts</h2>
    <button
      type="button"
      class="icon-control"
      aria-label="Cancelar prévia de layout"
      title="Cancelar (Esc)"
      onclick={oncancel}
    >
      <Icon name="close" />
    </button>
  </header>
  <div class="alt-l-corpo">
  <div class="alt-l-bar" role="group" aria-label="Layouts recomendados">
    {#if temRascunho}
      {@render rascunhoButton()}
    {/if}
    {#each top4Layouts as item (item.key)}
      {@render layoutButton(item)}
    {/each}

    {#if extrasEfetivos.length > 0}

      <button
        type="button"
        class="alt-l-toggle"
        class:is-open={expandido}
        aria-expanded={expandido}
        title="Mostrar ou ocultar outros layouts (Tab)"
        onclick={alternarExtras}
      >
        <span>{expandido ? 'Ocultar outros' : 'Mais layouts'} ({extrasEfetivos.length})</span>
      </button>
    {/if}
  </div>
  {#if expandido && extrasEfetivos.length > 0}
    <div class="alt-l-extras" role="group" aria-label="Mais layouts">
      <div class="alt-l-extras-grid">
        {#each extrasEfetivos as item (item.key)}
          {@render layoutButton(item)}
        {/each}
      </div>
    </div>
  {/if}
  </div>
  {#each BORDAS as borda (borda)}
    <button
      type="button"
      class={`janela-redimensionar borda-${borda}`}
      aria-label={`Redimensionar o painel de layouts ${NOME_BORDA[borda]}`}
      title="Arraste para redimensionar"
      tabindex="-1"
      onpointerdown={(evento) => iniciarGesto(evento, 'redimensionamento', borda)}
      onpointermove={moverGesto}
      onpointerup={encerrarGesto}
      onpointercancel={encerrarGesto}
    ></button>
  {/each}

</div>

<style>
  /* Mesma casca do painel Estrutura (estrutura.css): borda, raio, sombra e
     cabeçalho. A rolagem fica no corpo; o cabeçalho é a alça de arrastar. */
  .alt-l-dock {
    position: fixed;
    box-sizing: border-box;
    z-index: var(--layer-layout-picker);
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: 10px;
    box-shadow: var(--shadow-elevated);
    overflow: hidden;
  }

  .alt-l-cabecalho {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 0 0 42px;
    height: 42px;
    padding: 0 6px 0 12px;
    border-bottom: 1px solid var(--line);
    background: var(--surface-sunken);
    cursor: grab;
    touch-action: none;
    user-select: none;
  }
  .alt-l-cabecalho:active {
    cursor: grabbing;
  }
  .alt-l-cabecalho h2 {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 7px;
    margin: 0;
    font-size: var(--font-size-lg);
    font-weight: 700;
  }
  .alt-l-cabecalho h2 :global(svg) {
    width: 14px;
    height: 14px;
    flex: 0 0 14px;
    color: var(--accent);
  }
  .alt-l-cabecalho .icon-control {
    color: var(--muted);
  }
  .alt-l-cabecalho .icon-control:hover:not(:disabled) {
    background: var(--selected);
    color: var(--accent);
  }

  .alt-l-corpo {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
  }

  /* Canto inferior direito com o grip desenhado, como nas outras janelas. */
  .alt-l-dock :global(.janela-redimensionar.borda-se::after) {
    display: block;
  }

  /* A grade acompanha a largura do painel: alargar mostra mais colunas. */
  .alt-l-bar, .alt-l-extras-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
    gap: 4px;
  }

  .alt-l-extras {
    border-top: 1px solid var(--line);
    padding-top: 8px;
    animation: alt-l-rise var(--motion-fast) var(--motion-ease);
  }


  .alt-l-item,
  .alt-l-toggle {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 54px;
    min-height: 54px;
    padding: 6px 12px;
    border: 1px solid transparent;
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--ink);
    white-space: nowrap;
    flex-shrink: 0;
    transition:
      background-color var(--motion-fast) var(--motion-ease),
      border-color var(--motion-fast) var(--motion-ease),
      color var(--motion-fast) var(--motion-ease);
  }

  .alt-l-item {
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    /* Nome em duas linhas ("Comparação e síntese") cresce o item em vez de cortar. */
    height: auto;
    padding: 4px;
  }

  .alt-l-bar .alt-l-toggle {
    grid-column: 1 / -1;
    height: 28px;
    min-height: 0;
  }

  .alt-l-item:hover:not(:disabled),
  .alt-l-toggle:hover:not(:disabled) {
    background: var(--surface-hover);
    border-color: var(--line-mid);
  }

  .alt-l-item.is-ativo {
    background: var(--selected);
    border-color: var(--accent-400);
    color: var(--accent-ink);
  }

  .alt-l-item.is-ativo:hover:not(:disabled) {
    background: var(--selected);
    border-color: var(--accent);
  }

  .alt-l-dot {
    position: absolute;
    top: 6px;
    right: 6px;
    width: 6px;
    height: 6px;
    border-radius: var(--radius-pill);
    background: var(--success);
    pointer-events: none;
  }

  .alt-l-mini {
    width: 34px;
    height: 19px;
    flex: 0 0 19px;
    display: block;
  }

  .alt-l-mini rect {
    fill: var(--n-300);
    transition: fill var(--motion-fast) var(--motion-ease);
  }

  .alt-l-item:hover .alt-l-mini rect {
    fill: var(--n-400);
  }

  .alt-l-item.is-ativo .alt-l-mini rect {
    fill: var(--accent-400);
  }

  .alt-l-nome {
    font-size: var(--font-size-xs);
    font-weight: 500;
    line-height: 1.2;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
    white-space: normal;
    text-align: center;
    overflow-wrap: anywhere;
  }

  .alt-l-toggle {
    padding: 6px 12px;
    border-color: var(--line-soft);
    background: var(--surface-sunken);
    color: var(--muted);
    font-size: var(--font-size-xs);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .alt-l-toggle.is-open {
    background: var(--selected);
    border-color: var(--accent-300);
    color: var(--accent-ink);
  }

  @keyframes alt-l-rise {
    from {
      opacity: 0;
      transform: translateY(6px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
</style>
