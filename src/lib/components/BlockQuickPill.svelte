<script lang="ts">
  import type { Block } from '../types.ts';
  import { NOME_DO_TIPO } from '../deck/catalogo.ts';
  import Icon from './Icon.svelte';

  interface Props {
    block: Block;
    nearTop?: boolean;
    nearRight?: boolean;
    cuttingAxis?: 'vertical' | 'horizontal' | null;
    ontrocartipo?: (anchor: HTMLElement) => void;
    ondividir: (eixo: 'vertical' | 'horizontal') => void;
    onpin: () => void;
    onconfigurar: (anchor: HTMLElement) => void;
    onexcluir: () => void;
  }

  let {
    block,
    nearTop = false,
    nearRight = false,
    cuttingAxis = null,
    ontrocartipo,
    ondividir,
    onpin,
    onconfigurar,
    onexcluir,
  }: Props = $props();

  let tipoBtnEl = $state<HTMLButtonElement>();
  let configBtnEl = $state<HTMLButtonElement>();

  const nomeTipo = $derived(NOME_DO_TIPO[block.type] ?? block.type);
  const pinned = $derived(Boolean(block.pinned));
  const isCutting = $derived(cuttingAxis !== null);

  function pararAcao(e: PointerEvent) {
    e.stopPropagation();
  }

  function handleTrocarTipo(e: MouseEvent) {
    e.stopPropagation();
    if (ontrocartipo && tipoBtnEl) {
      ontrocartipo(tipoBtnEl);
    }
  }

  function handleDividir(e: MouseEvent, eixo: 'vertical' | 'horizontal') {
    e.stopPropagation();
    ondividir(eixo);
  }

  function handlePin(e: MouseEvent) {
    e.stopPropagation();
    onpin();
  }

  function handleConfigurar(e: MouseEvent) {
    e.stopPropagation();
    if (configBtnEl) {
      onconfigurar(configBtnEl);
    }
  }

  function handleExcluir(e: MouseEvent) {
    e.stopPropagation();
    onexcluir();
  }
</script>

<div
  class="block-quick-pill"
  class:is-near-top={nearTop}
  class:is-near-right={nearRight}
  class:is-cutting={isCutting}
  role="toolbar"
  aria-label={`Ações do bloco ${nomeTipo}`}
>
  <span class="pill-grip" title="Arrastar bloco" aria-hidden="true">
    <svg class="grip-svg" viewBox="0 0 11 14" width="11" height="14" fill="currentColor" aria-hidden="true">
      <circle cx="3.25" cy="3" r="1.15" />
      <circle cx="7.75" cy="3" r="1.15" />
      <circle cx="3.25" cy="7" r="1.15" />
      <circle cx="7.75" cy="7" r="1.15" />
      <circle cx="3.25" cy="11" r="1.15" />
      <circle cx="7.75" cy="11" r="1.15" />
    </svg>
  </span>

  <button
    bind:this={tipoBtnEl}
    type="button"
    class="pill-type"
    disabled={!ontrocartipo}
    title={ontrocartipo ? `Trocar tipo (${nomeTipo})` : nomeTipo}
    aria-haspopup={ontrocartipo ? 'menu' : undefined}
    onpointerdown={pararAcao}
    onclick={handleTrocarTipo}
  >
    <span class="pill-type-label">{nomeTipo}</span>
    {#if ontrocartipo}
      <span class="pill-chevron" aria-hidden="true">
        <Icon name="down" strokeWidth={1.8} />
      </span>
    {/if}
  </button>

  <span class="pill-sep" aria-hidden="true"></span>

  <button
    type="button"
    class="pill-icon-btn"
    class:is-active={cuttingAxis === 'vertical'}
    title="Dividir verticalmente"
    aria-label="Dividir verticalmente"
    aria-pressed={cuttingAxis === 'vertical'}
    onpointerdown={pararAcao}
    onclick={(e) => handleDividir(e, 'vertical')}
  >
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.65"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <line x1="12" y1="4.5" x2="12" y2="19.5" />
    </svg>
  </button>

  <button
    type="button"
    class="pill-icon-btn"
    class:is-active={cuttingAxis === 'horizontal'}
    title="Dividir horizontalmente"
    aria-label="Dividir horizontalmente"
    aria-pressed={cuttingAxis === 'horizontal'}
    onpointerdown={pararAcao}
    onclick={(e) => handleDividir(e, 'horizontal')}
  >
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.65"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <line x1="3.5" y1="12" x2="20.5" y2="12" />
    </svg>
  </button>

  <button
    type="button"
    class="pill-icon-btn"
    class:is-pinned={pinned}
    title={pinned ? 'Desafixar bloco' : 'Fixar livre (ignorar Alt+L)'}
    aria-label={pinned ? 'Desafixar bloco' : 'Fixar livre'}
    aria-pressed={pinned}
    onpointerdown={pararAcao}
    onclick={handlePin}
  >
    <Icon name="pin" strokeWidth={1.65} />
  </button>

  <button
    bind:this={configBtnEl}
    type="button"
    class="pill-icon-btn"
    title="Configurações e ferramentas do bloco"
    aria-label="Configurações do bloco"
    onpointerdown={pararAcao}
    onclick={handleConfigurar}
  >
    <Icon name="settings" strokeWidth={1.65} />
  </button>

  <button
    type="button"
    class="pill-icon-btn pill-btn-danger"
    title="Excluir bloco"
    aria-label="Excluir bloco"
    onpointerdown={pararAcao}
    onclick={handleExcluir}
  >
    <Icon name="close" strokeWidth={1.8} />
  </button>
</div>

<style>
  .block-quick-pill {
    position: absolute;
    bottom: calc(100% + 6px);
    left: 0;
    z-index: var(--layer-slide-chrome);
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 3px 5px;
    width: max-content;
    white-space: nowrap;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    box-shadow: var(--shadow-float);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
    line-height: 1;
    user-select: none;
    cursor: grab;
    transition:
      opacity 140ms var(--motion-ease, ease) 280ms,
      transform 140ms var(--motion-ease, ease) 280ms,
      visibility 0s linear 420ms;
  }

  .block-quick-pill:active {
    cursor: grabbing;
  }

  /* Ponte invisível de 12px entre o bloco e a pílula para evitar fuga do hover. */
  .block-quick-pill::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: 100%;
    height: 12px;
  }

  .block-quick-pill.is-near-top {
    top: calc(100% + 6px);
    bottom: auto;
  }

  .block-quick-pill.is-near-top::after {
    top: auto;
    bottom: 100%;
  }

  .block-quick-pill.is-near-right {
    left: auto;
    right: 0;
  }

  .block-quick-pill:hover,
  .block-quick-pill:focus-within,
  .block-quick-pill.is-cutting {
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
    transition:
      opacity 120ms var(--motion-ease, ease) 0ms,
      transform 120ms var(--motion-ease, ease) 0ms,
      visibility 0s linear 0ms;
  }

  .pill-grip {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0 2px 0 3px;
    color: var(--muted);
    flex-shrink: 0;
  }

  .grip-svg {
    width: 11px;
    height: 14px;
    flex: 0 0 11px;
    display: block;
  }

  .pill-type {
    display: inline-flex;
    align-items: center;
    justify-content: flex-start;
    gap: 3px;
    height: 24px;
    min-height: 0;
    padding: 0 6px;
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--ink);
    font-size: var(--font-size-sm);
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background-color var(--motion-fast, 120ms) var(--motion-ease, ease),
      color var(--motion-fast, 120ms) var(--motion-ease, ease);
  }

  .pill-type:hover:not(:disabled) {
    background: var(--surface-hover);
  }

  .pill-type:disabled {
    opacity: 1;
    cursor: grab;
  }

  .pill-type-label {
    white-space: nowrap;
  }

  .pill-chevron {
    display: inline-flex;
    align-items: center;
    color: var(--muted);
  }

  .pill-chevron :global(svg) {
    width: 12px;
    height: 12px;
    flex: 0 0 12px;
  }

  .pill-sep {
    width: 1px;
    height: 14px;
    margin: 0 2px;
    background: var(--line-mid);
    flex: 0 0 1px;
  }

  .pill-icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    flex-shrink: 0;
    transition:
      background-color var(--motion-fast, 120ms) var(--motion-ease, ease),
      color var(--motion-fast, 120ms) var(--motion-ease, ease);
  }

  .pill-icon-btn :global(svg),
  .pill-icon-btn svg {
    width: 14px;
    height: 14px;
    flex: 0 0 14px;
  }

  .pill-icon-btn:hover:not(:disabled) {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .pill-icon-btn:active:not(:disabled) {
    transform: scale(0.95);
  }

  .pill-icon-btn.is-active {
    background: var(--accent);
    color: var(--ink-inverse);
  }

  .pill-icon-btn.is-active:hover:not(:disabled) {
    background: var(--accent-hover);
    color: var(--ink-inverse);
  }

  .pill-icon-btn.is-pinned {
    background: var(--marked-bg, #fef3c7);
    color: var(--marked-ink, #b45309);
  }

  .pill-icon-btn.is-pinned:hover:not(:disabled) {
    background: var(--marked-bg, #fef3c7);
    color: var(--marked-ink, #b45309);
    filter: brightness(0.96);
  }

  .pill-btn-danger:hover:not(:disabled) {
    background: var(--danger-soft);
    color: var(--danger);
  }
</style>
