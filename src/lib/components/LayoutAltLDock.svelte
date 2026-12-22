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

  const MINIATURA_RASCUNHO: MiniRect[] = [
    { x: 0.8, y: 1.0, w: 19.6, h: 7.4 },
    { x: 22.0, y: 1.0, w: 13.2, h: 11.6 },
    { x: 3.6, y: 10.0, w: 16.8, h: 9.0 },
  ];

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

  interface Props {
    compacto: boolean;
    top4: LayoutRanqueado[];
    extras: LayoutRanqueado[];
    ativo: LayoutKey;
    temRascunho?: boolean;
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
        const passo = compacto ? 4 : 2;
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
      {#each MINIATURA_RASCUNHO as rect, i (i)}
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
  class="alt-l-dock"
  class:compacto
  role="dialog"
  aria-label="Escolher layout do slide"
  data-expanded={expandido ? 'true' : 'false'}
>
  <div class="alt-l-cabecalho">
    <strong>Layouts</strong>
    <button type="button" class="alt-l-fechar" aria-label="Cancelar prévia de layout" title="Cancelar (Esc)" onclick={oncancel}>×</button>
  </div>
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

<style>
  .alt-l-dock {
    position: absolute;
    inset: 14px 12px 14px auto;
    width: var(--largura-layouts);
    box-sizing: border-box;
    z-index: var(--layer-layout-picker);
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    overflow: auto;
    overscroll-behavior: contain;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-elevated);
    scrollbar-width: thin;
  }

  .alt-l-cabecalho {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-left: 6px;
    font-size: var(--font-size-sm);
  }

  .alt-l-fechar {
    display: flex;
    justify-content: center;
    border: 0;
    min-height: 0;
    width: 28px;
    height: 28px;
    background: transparent;
    color: var(--muted);
    font-size: 20px;
    border-radius: var(--radius-control);
    cursor: pointer;
  }

  .alt-l-fechar:hover { background: var(--surface-hover); }

  .alt-l-bar, .alt-l-extras-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4px;
  }

  .alt-l-extras {
    border-top: 1px solid var(--line);
    padding-top: 8px;
    animation: alt-l-rise var(--motion-fast) var(--motion-ease);
  }

  .alt-l-dock.compacto {
    inset: auto 10px 8px;
    width: auto;
    height: var(--altura-layouts);
    padding: 6px;
    gap: 4px;
  }

  .compacto .alt-l-bar, .compacto .alt-l-extras-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .compacto .alt-l-cabecalho { position: absolute; right: 5px; top: 5px; }
  .compacto .alt-l-cabecalho strong { display: none; }
  .compacto .alt-l-bar { margin-right: 32px; }
  .compacto .alt-l-extras { padding-top: 4px; }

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
