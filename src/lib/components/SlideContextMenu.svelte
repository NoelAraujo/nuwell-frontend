<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { idioma } from '../state/idioma.svelte';
  import Icon from './Icon.svelte';

  interface Props {
    open: boolean;
    x: number;
    y: number;
    slideIndex: number;
    selectedIndexes: number[];
    total: number;
    title: string;
    sections: string[];
    hidden: boolean;
    marked: boolean;
    subslide: boolean;
    onaction: (action: string, slideIndex: number, section?: string) => void;
    onclose: () => void;
  }
  let {
    open,
    x,
    y,
    slideIndex,
    selectedIndexes,
    total,
    title,
    sections,
    hidden,
    marked,
    subslide,
    onaction,
    onclose,
  }: Props = $props();
  /** Distância mínima entre o menu e a borda da janela. */
  const VIEWPORT_MARGIN = 8;
  const NAVIGATION_KEYS = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
  let menu = $state<HTMLDivElement>();
  let returnFocus: HTMLElement | null = null;
  let position = $state({ left: 0, top: 0 });
  let sectionPage = $state(false);
  let actionTarget = $derived(selectedIndexes.includes(slideIndex) ? selectedIndexes : [slideIndex]);
  let count = $derived(actionTarget.length);
  const label = (pt: string, en: string) => (idioma.atual === 'pt-BR' ? pt : en);

  const firstIndex = $derived(Math.min(...actionTarget));
  const lastIndex = $derived(Math.max(...actionTarget));
  let wasOpen = false;
  $effect(() => {
    if (!open) {
      wasOpen = false;
      return;
    }
    if (!wasOpen) {
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      sectionPage = false;
      wasOpen = true;
    }
    const point = { x, y };
    void sectionPage;
    untrack(() => {
      void placeAndFocus(point.x, point.y);
    });
  });

  function entries() {
    return [...(menu?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])];
  }
  function focusItem(index: number) {
    const items = entries();
    if (!items.length) return;
    const item = items[(index + items.length) % items.length]!;
    items.forEach((button) => (button.tabIndex = button === item ? 0 : -1));
    item.focus({ preventScroll: true });
    if (menu) scrollItemIntoMenu(menu, item);
  }
  function scrollItemIntoMenu(container: HTMLElement, item: HTMLElement) {
    const bounds = container.getBoundingClientRect();
    const rect = item.getBoundingClientRect();
    if (rect.top < bounds.top) container.scrollTop += rect.top - bounds.top;
    else if (rect.bottom > bounds.bottom) container.scrollTop += rect.bottom - bounds.bottom;
  }
  async function placeAndFocus(x: number, y: number) {
    await tick();
    if (!menu || !open) return;
    // Menus de contexto precisam ficar acima dos painéis flutuantes existentes,
    // sem criar outro modal nem uma nova faixa global de z-index.
    if (typeof menu.showPopover === 'function' && !menu.matches(':popover-open')) menu.showPopover();
    const rect = menu.getBoundingClientRect();
    position = {
      left: Math.max(VIEWPORT_MARGIN, Math.min(x, innerWidth - rect.width - VIEWPORT_MARGIN)),
      top: Math.max(VIEWPORT_MARGIN, Math.min(y, innerHeight - rect.height - VIEWPORT_MARGIN)),
    };
    focusItem(0);
  }
  function close(restore = true) {
    onclose();
    if (restore) queueMicrotask(() => returnFocus?.isConnected && returnFocus.focus({ preventScroll: true }));
  }
  function keydown(event: KeyboardEvent) {
    const items = entries(),
      current = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === 'Tab') {
      close(false);
      return;
    }
    if (NAVIGATION_KEYS.includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      focusItem(
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? items.length - 1
            : current + (event.key === 'ArrowDown' ? 1 : -1),
      );
      return;
    }
    if (event.key === 'ArrowLeft' && sectionPage) {
      event.preventDefault();
      sectionPage = false;
    } else if (event.key === 'ArrowRight' && !sectionPage && (event.target as HTMLElement).closest('[data-sections]')) {
      event.preventDefault();
      sectionPage = true;
    }
  }

  function run(action: string, section?: string) {
    onaction(action, slideIndex, section);
  }
  function pointerdown(event: PointerEvent) {
    if (open && menu && !menu.contains(event.target as Node)) close(false);
  }
  function outsideScroll(event: Event) {
    const inside = event.target instanceof Node && menu?.contains(event.target);
    if (open && !inside) close(false);
  }
</script>

<svelte:window
  onpointerdown={pointerdown}
  onwheel={outsideScroll}
  ontouchmove={outsideScroll}
  onresize={() => open && close(false)}
  onblur={() => open && close(false)}
/>
{#if open}
  <div
    bind:this={menu}
    class="slide-context-menu"
    popover="manual"
    role="menu"
    tabindex="-1"
    aria-label={label('Ações do slide', 'Slide actions')}
    style:left="{position.left}px"
    style:top="{position.top}px"
    onkeydown={keydown}
  >
    {#if sectionPage}
      <button role="menuitem" tabindex="-1" type="button" onclick={() => (sectionPage = false)}>
        <Icon name="chevron-left" /><span>{label('Voltar às ações', 'Back to actions')}</span>
      </button>
      {#each sections as section (section)}<button
          role="menuitem"
          tabindex="-1"
          type="button"
          onclick={() => run('section', section)}
        >
          <Icon name="folder" /><span>{section}</span>
        </button>{/each}
    {:else}
      <div class="slide-context-heading">
        <strong>
          {count > 1 ? `${count} ${label('slides selecionados', 'selected slides')}` : `Slide ${slideIndex + 1}`}
        </strong><span>
          {count > 1 ? label('As ações serão aplicadas à seleção', 'Actions apply to the selection') : title}
        </span>
      </div>
      <button role="menuitem" tabindex="-1" type="button" onclick={() => run('insert-before')}>
        <Icon name="plus" /><span>{label('Slide em branco antes', 'Blank slide before')}</span>
      </button>
      <button role="menuitem" tabindex="-1" type="button" onclick={() => run('insert-after')}>
        <Icon name="plus" /><span>{label('Slide em branco depois', 'Blank slide after')}</span>
      </button>
      <button role="menuitem" tabindex="-1" type="button" onclick={() => run('new-slide-before')}>
        <Icon name="presentation-plus" /><span>{label('Novo slide antes', 'New slide before')}</span>
      </button>
      <button role="menuitem" tabindex="-1" type="button" onclick={() => run('new-slide-after')}>
        <Icon name="presentation-plus" /><span>{label('Novo slide depois', 'New slide after')}</span>
      </button>
      <button role="menuitem" tabindex="-1" type="button" onclick={() => run('duplicate')}>
        <Icon name="copy" /><span>
          {label('Duplicar', 'Duplicate')}
          {count > 1 ? `${count} ${label('slides', 'slides')}` : label('slide', 'slide')}
        </span>
      </button>
      <button role="menuitem" tabindex="-1" type="button" disabled={firstIndex <= 0} onclick={() => run('back')}>
        <Icon name="chevron-left" /><span>{label('Mover para trás', 'Move backward')}</span>
      </button>
      <button
        role="menuitem"
        tabindex="-1"
        type="button"
        disabled={lastIndex >= total - 1}
        onclick={() => run('forward')}
      >
        <Icon name="chevron-right" /><span>{label('Mover para frente', 'Move forward')}</span>
      </button>
      {#if sections.length > 0}<button
          role="menuitem"
          tabindex="-1"
          type="button"
          data-sections
          aria-haspopup="menu"
          onclick={() => (sectionPage = true)}
        >
          <Icon name="steps" /><span>{label('Mover para seção', 'Move to section')}</span><Icon name="chevron-right" />
        </button>{/if}
      <button role="menuitem" tabindex="-1" type="button" onclick={() => run('hidden')}>
        <Icon name={hidden ? 'check' : 'eye-off'} /><span>
          {hidden
            ? label('Exibir na apresentação', 'Show in presentation')
            : label('Ocultar na apresentação', 'Hide in presentation')}
        </span>
      </button>
      <button role="menuitem" tabindex="-1" type="button" onclick={() => run('marked')}>
        <Icon name="bookmark" /><span>
          {marked ? label('Remover marcação', 'Remove mark') : label('Marcar slides', 'Mark slides')}
        </span>
      </button>
      <button role="menuitem" tabindex="-1" type="button" disabled={firstIndex <= 0} onclick={() => run('subslide')}>
        <Icon name="steps" /><span>
          {subslide
            ? label('Promover a slide principal', 'Promote to main slide')
            : label('Tornar sub-slide vertical', 'Make vertical sub-slide')}
        </span>
      </button>
      {#if count === 1}<button role="menuitem" tabindex="-1" type="button" onclick={() => run('notes')}>
          <Icon name="notes" /><span>{label('Anotações do slide', 'Slide notes')}</span>
        </button>{/if}
      <button
        role="menuitem"
        tabindex="-1"
        type="button"
        class="is-danger"
        disabled={count >= total}
        onclick={() => run('delete')}
      >
        <Icon name="trash" /><span>
          {label('Excluir', 'Delete')}
          {count > 1 ? `${count} ${label('slides', 'slides')}` : label('slide', 'slide')}
        </span>
      </button>
    {/if}
  </div>
{/if}
