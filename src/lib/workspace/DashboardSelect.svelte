<script lang="ts" module>
  export interface SelectOption {
    value: string;
    label: string;
    hint?: string;
  }

  let nextSelectId = 0;
</script>

<script lang="ts">
  import { tick } from 'svelte';

  interface Props {
    options: readonly SelectOption[];
    value: string;
    onchange: (value: string) => void;
    prefix?: string;
    variant?: 'default' | 'full' | 'compact';
    ariaLabel?: string;
    disabled?: boolean;
  }

  let { options, value, onchange, prefix = '', variant = 'default', ariaLabel, disabled = false }: Props = $props();

  nextSelectId += 1;
  const uid = `dash-sel-${nextSelectId}`;

  let open = $state(false);
  let focusedIndex = $state(0);
  let menuStyle = $state('');
  let menuPlacement = $state<'bottom' | 'top'>('bottom');
  let triggerEl = $state<HTMLButtonElement | null>(null);
  let menuEl = $state<HTMLDivElement | null>(null);

  const selectedOption = $derived(options.find((opt) => opt.value === value) ?? options[0]);

  const variantClass = $derived(variant === 'full' ? 'full' : variant === 'compact' ? 'compact' : '');

  const activeDescendant = $derived(open && options[focusedIndex] ? `${uid}-opt-${focusedIndex}` : undefined);

  function computePosition() {
    if (!triggerEl || typeof window === 'undefined') return;
    const rect = triggerEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;
    const offset = 4;
    const desiredWidth = Math.max(rect.width, 200);
    const width = Math.min(desiredWidth, Math.max(160, vw - margin * 2));
    const left = Math.min(vw - width - margin, Math.max(margin, rect.left));
    const measuredH = menuEl ? Math.min(menuEl.scrollHeight + 8, 288) : 200;
    const fitsBelow = rect.bottom + measuredH + margin <= vh;
    const fitsAbove = rect.top - measuredH - margin >= margin;

    let top: number;
    if (fitsBelow || !fitsAbove) {
      menuPlacement = 'bottom';
      top = Math.min(Math.max(margin, vh - measuredH - margin), rect.bottom + offset);
    } else {
      menuPlacement = 'top';
      top = Math.max(margin, rect.top - measuredH - offset);
    }

    menuStyle = `left:${Math.round(left)}px;top:${Math.round(top)}px;width:${Math.round(width)}px;`;
  }

  async function openMenu() {
    if (disabled || options.length === 0) return;
    const currentIdx = options.findIndex((opt) => opt.value === value);
    focusedIndex = currentIdx >= 0 ? currentIdx : 0;
    open = true;
    await tick();
    computePosition();
    scrollFocusedIntoView();
  }

  function closeMenu(restoreFocus = false) {
    if (!open) return;
    open = false;
    if (restoreFocus) {
      triggerEl?.focus();
    }
  }

  function toggleMenu() {
    if (open) {
      closeMenu();
    } else {
      void openMenu();
    }
  }

  function selectOption(nextValue: string) {
    closeMenu(true);
    if (nextValue !== value) {
      onchange(nextValue);
    }
  }

  function scrollFocusedIntoView() {
    if (!menuEl) return;
    const activeBtn = menuEl.querySelector<HTMLElement>(`[data-opt-idx="${focusedIndex}"]`);
    activeBtn?.scrollIntoView({ block: 'nearest' });
  }

  function handleTriggerKeydown(event: KeyboardEvent) {
    if (disabled) return;
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        void openMenu();
      }
    }
  }

  $effect(() => {
    if (!open) return;

    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerEl?.contains(target) || menuEl?.contains(target)) return;
      closeMenu();
    }

    function onKeyDown(event: KeyboardEvent) {
      if (!open) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
        return;
      }
      if (event.key === 'Tab') {
        closeMenu();
        return;
      }
      if (options.length === 0) return;

      if (event.key === 'ArrowDown') {
        event.preventDefault();
        focusedIndex = (focusedIndex + 1) % options.length;
        scrollFocusedIntoView();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        focusedIndex = (focusedIndex - 1 + options.length) % options.length;
        scrollFocusedIntoView();
      } else if (event.key === 'Home') {
        event.preventDefault();
        focusedIndex = 0;
        scrollFocusedIntoView();
      } else if (event.key === 'End') {
        event.preventDefault();
        focusedIndex = options.length - 1;
        scrollFocusedIntoView();
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        const chosen = options[focusedIndex];
        if (chosen) selectOption(chosen.value);
      }
    }

    function onViewportChange() {
      computePosition();
    }

    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);

    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  });
</script>

<button
  bind:this={triggerEl}
  type="button"
  role="combobox"
  class="dash-select {variantClass}"
  class:open
  aria-haspopup="listbox"
  aria-expanded={open}
  aria-controls={open ? `${uid}-list` : undefined}
  aria-activedescendant={activeDescendant}
  aria-label={ariaLabel}
  {disabled}
  onclick={toggleMenu}
  onkeydown={handleTriggerKeydown}
>
  <span class="dash-select-val">
    {#if prefix}
      <span class="dash-select-prefix">{prefix}</span>
    {/if}
    <span class="dash-select-label">{selectedOption ? selectedOption.label : '—'}</span>
  </span>
  <svg
    class="dash-select-chev"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.75"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="m6 9 6 6 6-6" />
  </svg>
</button>

{#if open}
  <div
    bind:this={menuEl}
    id={`${uid}-list`}
    class="dash-dropdown-menu"
    data-placement={menuPlacement}
    role="listbox"
    aria-label={ariaLabel}
    style={menuStyle}
  >
    {#each options as opt, idx (opt.value)}
      <button
        id={`${uid}-opt-${idx}`}
        type="button"
        class="dash-dropdown-option"
        class:selected={opt.value === value}
        class:focused={idx === focusedIndex}
        role="option"
        aria-selected={opt.value === value}
        data-opt-idx={idx}
        onmouseenter={() => {
          focusedIndex = idx;
        }}
        onclick={(event) => {
          event.stopPropagation();
          selectOption(opt.value);
        }}
      >
        <span class="opt-text">
          <span class="opt-title">{opt.label}</span>
          {#if opt.hint}
            <span class="opt-hint">{opt.hint}</span>
          {/if}
        </span>
        <svg
          class="opt-check"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M5 13l4 4L19 7" />
        </svg>
      </button>
    {/each}
  </div>
{/if}
