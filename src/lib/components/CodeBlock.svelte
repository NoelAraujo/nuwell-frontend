<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { skeleton as skeletonAction } from '../actions/skeleton';
  import { escapeCodeHtml, getCachedHighlightedCode, highlightCodeToHtml } from '../deck/syntaxHighlighting';
  import { groupCodeLinesIntoBlocks } from '../slides/codeBlockGrouping';
  import { t } from '../block-studio/i18n';
  import { contrastText, parseColor } from '../block-studio/cores';
  import { isNativeBrowserLanguage, normalizeRunLanguage } from '../blocos/codigo/execucao/runCodeLanguages';
  import { execucaoCodigo } from '../state/execucaoCodigo.svelte';
  import { tema } from '../state/tema.svelte';
  import Icon from './Icon.svelte';

  let {
    code,
    language = '',
    title = '',
    lineNumbers = false,
    softWrap = false,
    highlightedLines: pinnedLines = [],
    compact = false,
    interactive = true,
    forceExpanded = false,
    skeleton = true,
    granularity = 'line',
    executar = true,
    backgroundColor,
    onrun,
    onstartactivity,
    onviewchange,
    attributes = () => ({}),
  }: {
    code: string;
    language?: string;
    title?: string;
    lineNumbers?: boolean;
    softWrap?: boolean;
    highlightedLines?: number[];
    compact?: boolean;
    interactive?: boolean;
    forceExpanded?: boolean;
    skeleton?: boolean;
    granularity?: 'block' | 'line' | 'group';
    executar?: boolean;
    backgroundColor?: string;
    onrun?: () => void;
    onstartactivity?: (mode: 'typing' | 'reconstruction' | 'free' | 'gaps') => void;
    /** Persiste as preferências de visualização no bloco; ausente = ajuste só desta exibição. */
    onviewchange?: (patch: {
      numeracao?: boolean;
      quebraDeLinha?: boolean;
      compacto?: boolean;
      linhasDestacadas?: number[];
    }) => void;
    attributes?: (line: number, group: number) => Record<string, string | number | boolean | undefined>;
  } = $props();

  const codeId = $props.id();
  const menuId = `${codeId}-menu`;
  let compactOverride = $state<boolean | null>(null);
  /** Quem usou "Expandir" continua com o botão para recolher, mesmo com a escolha já gravada no bloco. */
  let alternouCompacto = $state(false);
  let lineNumbersOverride = $state<boolean | null>(null);
  let softWrapOverride = $state<boolean | null>(null);
  let copyStatus = $state<'idle' | 'copied' | 'failed'>('idle');
  let tempHighlighted = $state<Set<number>>(new Set());
  let hiddenPinned = $state<Set<number>>(new Set());
  let clickHighlightMode = $state(false);
  let lastHighlightLine = $state<number | null>(null);
  let menuOpen = $state(false);
  let menuPosition = $state<{ left: number; top: number } | null>(null);
  let contextLine = $state<number | null>(null);
  let frameEl = $state<HTMLDivElement | null>(null);
  let menuButtonEl = $state<HTMLButtonElement | null>(null);
  let menuEl = $state<HTMLDivElement | null>(null);

  const isCompact = $derived(compactOverride ?? compact);
  const collapsed = $derived(isCompact && !forceExpanded);
  const showLineNumbers = $derived(lineNumbersOverride ?? lineNumbers);
  const useSoftWrap = $derived(softWrapOverride ?? softWrap);
  const highlightedLineNumbers = $derived(new Set(pinnedLines));
  const highlightedCount = $derived.by(() => {
    let count = 0;
    for (const ln of highlightedLineNumbers) {
      if (!hiddenPinned.has(ln)) count += 1;
    }
    for (const ln of tempHighlighted) {
      if (!highlightedLineNumbers.has(ln) || hiddenPinned.has(ln)) count += 1;
    }
    return count;
  });
  const canRun = $derived(
    interactive &&
      executar !== false &&
      Boolean(onrun) &&
      (isNativeBrowserLanguage(language) ||
        (execucaoCodigo.remotaPermitida && normalizeRunLanguage(language) !== null)),
  );
  const hasExplicitBackground = $derived(Boolean(backgroundColor && parseColor(backgroundColor)));
  const explicitIsDark = $derived(
    Boolean(backgroundColor && parseColor(backgroundColor) && contrastText(backgroundColor) === '#ffffff'),
  );
  const invertLightInDarkMode = $derived(tema.value === 'dark' && hasExplicitBackground && !explicitIsDark);
  const codeTone = $derived(explicitIsDark || tema.value === 'dark' ? 'dark' : 'light');
  const persistView = $derived(Boolean(onviewchange));

  function alternarCompacto() {
    const proximo = !isCompact;
    alternouCompacto = true;
    if (onviewchange) {
      compactOverride = null;
      onviewchange({ compacto: proximo });
    } else compactOverride = proximo;
  }

  function alternarNumeracao() {
    const proximo = !showLineNumbers;
    if (onviewchange) {
      lineNumbersOverride = null;
      onviewchange({ numeracao: proximo });
    } else lineNumbersOverride = proximo;
  }

  function alternarQuebraDeLinha() {
    const proximo = !useSoftWrap;
    if (onviewchange) {
      softWrapOverride = null;
      onviewchange({ quebraDeLinha: proximo });
    } else softWrapOverride = proximo;
  }

  let ultimoEstadoVisual = untrack(() => ({ code, compact, lineNumbers, softWrap }));
  $effect(() => {
    // A new source or persisted view preference starts from its saved view.
    const atual = { code, compact, lineNumbers, softWrap };
    if (
      atual.code === ultimoEstadoVisual.code &&
      atual.compact === ultimoEstadoVisual.compact &&
      atual.lineNumbers === ultimoEstadoVisual.lineNumbers &&
      atual.softWrap === ultimoEstadoVisual.softWrap
    ) {
      return;
    }
    const mudouCodigo = atual.code !== ultimoEstadoVisual.code;
    ultimoEstadoVisual = atual;
    compactOverride = null;
    lineNumbersOverride = null;
    softWrapOverride = null;
    copyStatus = 'idle';
    tempHighlighted = new Set();
    hiddenPinned = new Set();
    menuOpen = false;
    if (mudouCodigo) {
      clickHighlightMode = false;
      lastHighlightLine = null;
    }
  });

  $effect(() => {
    if (!clickHighlightMode) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && frameEl?.contains(target)) return;
      clickHighlightMode = false;
      lastHighlightLine = null;
    };
    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      clickHighlightMode = false;
      lastHighlightLine = null;
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onWindowKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onWindowKeyDown, true);
    };
  });

  $effect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && (menuEl?.contains(target) || menuButtonEl?.contains(target))) return;
      closeMenu(false);
    };
    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onWindowKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onWindowKeyDown, true);
    };
  });

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      copyStatus = 'copied';
    } catch {
      copyStatus = 'failed';
    }
  }

  function linhaEstaDestacada(lineNumber: number): boolean {
    return (highlightedLineNumbers.has(lineNumber) && !hiddenPinned.has(lineNumber)) || tempHighlighted.has(lineNumber);
  }

  function toggleLineHighlight(lineNumber: number, ignorarSelecao = false, shiftKey = false) {
    if (!interactive) return;
    if (!ignorarSelecao) {
      const selection = typeof window !== 'undefined' ? window.getSelection()?.toString() : '';
      if (selection && selection.length > 0) return;
    }
    const alvoLinhas: number[] = [];
    if (shiftKey && lastHighlightLine !== null && lastHighlightLine !== lineNumber) {
      const ini = Math.min(lastHighlightLine, lineNumber);
      const fim = Math.max(lastHighlightLine, lineNumber);
      for (let ln = ini; ln <= fim; ln += 1) alvoLinhas.push(ln);
    } else {
      alvoLinhas.push(lineNumber);
    }
    const marcar = !linhaEstaDestacada(lineNumber);
    lastHighlightLine = lineNumber;

    if (onviewchange) {
      // No palco, o destaque de linhas persiste no bloco para aparecer também na tela cheia.
      // eslint-disable-next-line svelte/prefer-svelte-reactivity -- cópia local imutável antes de persistir
      const next = new Set(highlightedLineNumbers);
      for (const ln of alvoLinhas) {
        if (marcar) next.add(ln);
        else next.delete(ln);
      }
      onviewchange({ linhasDestacadas: [...next].sort((a, b) => a - b) });
      return;
    }
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- cópia local imutável antes de reatribuir o state
    const nextHidden = new Set(hiddenPinned);
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- cópia local imutável antes de reatribuir o state
    const nextTemp = new Set(tempHighlighted);
    for (const ln of alvoLinhas) {
      if (highlightedLineNumbers.has(ln)) {
        if (marcar) nextHidden.delete(ln);
        else nextHidden.add(ln);
      } else {
        if (marcar) nextTemp.add(ln);
        else nextTemp.delete(ln);
      }
    }
    hiddenPinned = nextHidden;
    tempHighlighted = nextTemp;
  }

  function limparDestaques() {
    if (onviewchange) {
      onviewchange({ linhasDestacadas: [] });
      return;
    }
    tempHighlighted = new Set();
    hiddenPinned = new Set();
  }

  /**
   * Com um diálogo modal aberto (ex.: apresentação em tela cheia), tudo fora dele fica inerte;
   * em fullscreen nativo, tudo fora de `document.fullscreenElement` também some. O menu mora
   * no contêiner ativo do topo para continuar clicável tanto no palco quanto em tela cheia.
   */
  function portalNoTopo(node: HTMLElement) {
    if (typeof document !== 'undefined') {
      const modal = [...document.querySelectorAll<HTMLElement>('dialog:modal')].at(-1);
      const fullscreen = document.fullscreenElement instanceof HTMLElement ? document.fullscreenElement : null;
      const alvo = modal && (!fullscreen || fullscreen.contains(modal)) ? modal : (fullscreen ?? document.body);
      if (node.parentElement !== alvo) {
        alvo.appendChild(node);
      }
    }
    return {
      destroy() {
        node.remove();
      },
    };
  }

  function clampMenuCoords(x: number, y: number, menuWidth = 248, menuHeight = 280): { left: number; top: number } {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    return {
      left: Math.max(8, Math.min(x, vw - menuWidth - 8)),
      top: Math.max(8, Math.min(y, vh - menuHeight - 8)),
    };
  }

  /**
   * A barra contextual do bloco é um `popover` (camada superior do navegador) e por isso
   * pinta acima de qualquer `z-index`. O menu entra na mesma camada, depois dela, para
   * nenhum item ficar escondido atrás da barra.
   */
  function abrirNaCamadaSuperior() {
    if (menuEl && typeof menuEl.showPopover === 'function' && !menuEl.matches(':popover-open')) menuEl.showPopover();
  }

  async function openMenuAt(x: number, y: number, line: number | null) {
    contextLine = line;
    menuPosition = clampMenuCoords(x, y);
    menuOpen = true;
    await tick();
    abrirNaCamadaSuperior();
    if (menuEl) {
      const rect = menuEl.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        menuPosition = clampMenuCoords(x, y, rect.width, rect.height);
      }
    }
    menuEl?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus({ preventScroll: true });
  }

  async function toggleMenu() {
    if (menuOpen) {
      closeMenu(false);
      return;
    }
    const btnRect = menuButtonEl?.getBoundingClientRect();
    await openMenuAt(btnRect ? btnRect.right - 228 : 12, btnRect ? btnRect.bottom + 6 : 12, null);
  }

  async function openContextMenu(event: MouseEvent) {
    if (!interactive) return;
    event.preventDefault();
    event.stopPropagation();
    const lineEl = (event.target as HTMLElement | null)?.closest<HTMLElement>('.deck-code-line');
    const rawLine = lineEl?.dataset.lineIndex;
    await openMenuAt(event.clientX, event.clientY, rawLine ? Number(rawLine) : null);
  }

  function closeMenu(returnFocus = true) {
    menuOpen = false;
    menuPosition = null;
    contextLine = null;
    if (returnFocus) menuButtonEl?.focus();
  }

  function onMenuKeyDown(event: KeyboardEvent) {
    const items = Array.from(
      menuEl?.querySelectorAll<HTMLButtonElement>('[role="menuitem"], [role="menuitemcheckbox"]') ?? [],
    );
    if (!items.length) return;
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(current + 1) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(current - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      menuOpen = false;
    }
  }

  const initialCached = untrack(() => getCachedHighlightedCode(code, language));
  let highlighted = $state(initialCached ?? untrack(() => escapeCodeHtml(code)));
  let loading = $state(initialCached === null);

  /** Quebra o HTML destacado em uma string por linha do código-fonte. */
  function htmlLines(html: string): string[] {
    const result: string[] = [];
    const stack: string[] = [];
    let current = '';
    const tokens = html.match(/<[^>]*>|\n|[^<\n]+/g) ?? [html];
    for (const token of tokens) {
      if (token === '\n') {
        current += [...stack]
          .reverse()
          .map(() => '</span>')
          .join('');
        result.push(current);
        current = stack.join('');
      } else {
        current += token;
        if (/^<span\b/i.test(token)) stack.push(token);
        else if (/^<\/span/i.test(token)) stack.pop();
      }
    }
    result.push(current);
    return result;
  }

  const sourceLines = $derived(code.split('\n'));
  const lineGroups = $derived(groupCodeLinesIntoBlocks(sourceLines.map((text) => ({ text }))));
  const highlightedLineHtml = $derived(htmlLines(highlighted));

  $effect(() => {
    const source = code;
    const selectedLanguage = language;
    const cached = getCachedHighlightedCode(source, selectedLanguage);
    if (cached !== null) {
      highlighted = cached;
      loading = false;
      return;
    }
    let current = true;
    loading = true;
    highlighted = escapeCodeHtml(source);
    void highlightCodeToHtml(source, selectedLanguage).then(
      (html) => {
        if (!current) return;
        highlighted = html;
        loading = false;
      },
      () => {
        if (!current) return;
        highlighted = escapeCodeHtml(source);
        loading = false;
      },
    );
    return () => {
      current = false;
    };
  });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
<div
  bind:this={frameEl}
  class="deck-code-frame"
  class:is-highlight-mode={clickHighlightMode}
  data-code-tone={codeTone}
  data-code-inverted={invertLightInDarkMode ? 'true' : undefined}
  onclick={(event) => {
    if (clickHighlightMode) event.stopPropagation();
  }}
  ondblclick={(event) => {
    if (clickHighlightMode) {
      event.preventDefault();
      event.stopPropagation();
    }
  }}
  oncontextmenu={(event) => {
    if (clickHighlightMode) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    void openContextMenu(event);
  }}
>
  <div class="deck-code-toolbar" class:is-highlight-bar={clickHighlightMode}>
    {#if clickHighlightMode}
      <span class="deck-code-highlight-label">
        <Icon name="highlight" />
        <span>Clique nas linhas para destacar</span>
        {#if highlightedCount > 0}
          <span class="deck-code-highlight-count">
            {highlightedCount}
            {highlightedCount === 1 ? 'linha' : 'linhas'}
          </span>
        {/if}
      </span>
      {#if highlightedCount > 0}
        <button
          type="button"
          class="deck-code-action"
          onclick={(event) => {
            event.stopPropagation();
            limparDestaques();
          }}
        >
          Limpar
        </button>
      {/if}
      <button
        type="button"
        class="deck-code-action deck-code-action-done"
        onclick={(event) => {
          event.stopPropagation();
          clickHighlightMode = false;
          lastHighlightLine = null;
        }}
      >
        Concluir
      </button>
    {:else}
      <span class="deck-code-title">{title}</span>
      {#if language}<span class="deck-code-language">{language}</span>{/if}
      {#if canRun}
        <button
          type="button"
          class="deck-code-action"
          onclick={(event) => {
            event.stopPropagation();
            onrun?.();
          }}
          aria-label={t('code.run')}
        >
          <Icon name="play" /><span>{t('action.run')}</span>
        </button>
      {/if}
      {#if interactive && !forceExpanded && (isCompact || alternouCompacto)}
        <button
          type="button"
          class="deck-code-action"
          aria-expanded={!collapsed}
          aria-controls={codeId}
          onclick={(event) => {
            event.stopPropagation();
            alternarCompacto();
          }}
        >
          {collapsed ? t('code.expand') : t('code.collapse')}
        </button>
      {/if}
      {#if interactive}
        <button
          bind:this={menuButtonEl}
          type="button"
          class="deck-code-action deck-code-menu-trigger"
          aria-label={t('code.menu')}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-controls={menuId}
          onclick={(event) => {
            event.stopPropagation();
            void toggleMenu();
          }}
        >
          ⋯
        </button>
      {/if}
    {/if}
  </div>
  {#if menuOpen}
    <div
      use:portalNoTopo
      bind:this={menuEl}
      id={menuId}
      class="deck-code-menu"
      popover="manual"
      style:left={menuPosition ? `${menuPosition.left}px` : undefined}
      style:top={menuPosition ? `${menuPosition.top}px` : undefined}
      role="menu"
      aria-label={t('code.menu')}
      tabindex="-1"
      onkeydown={onMenuKeyDown}
    >
      <div class="deck-code-menu-group" role="presentation">{t('code.groupCode')}</div>
      <button
        type="button"
        role="menuitem"
        onclick={() => {
          void copyCode();
          closeMenu();
        }}
      >
        <Icon name="copy" /><span>{t('code.copy')}</span>
      </button>
      {#if canRun}
        <button
          type="button"
          role="menuitem"
          onclick={() => {
            closeMenu(false);
            onrun?.();
          }}
        >
          <Icon name="play" /><span>{t('code.run')}</span>
        </button>
      {/if}

      <div class="deck-code-menu-divider" role="separator"></div>
      <div class="deck-code-menu-group" role="presentation">
        {t('code.groupView')}
        {#if !persistView}<span class="deck-code-menu-hint">{t('code.viewOnly')}</span>{/if}
      </div>
      {#if !forceExpanded}
        <button
          type="button"
          role="menuitem"
          onclick={() => {
            alternarCompacto();
            closeMenu();
          }}
        >
          <Icon name={collapsed ? 'eye' : 'eye-off'} /><span>{collapsed ? 'Mostrar código' : 'Compactar código'}</span>
        </button>
      {/if}
      <button
        type="button"
        role="menuitem"
        onclick={() => {
          alternarNumeracao();
          closeMenu();
        }}
      >
        <Icon name="list" /><span>{showLineNumbers ? 'Ocultar numeração' : 'Mostrar numeração'}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onclick={() => {
          alternarQuebraDeLinha();
          closeMenu();
        }}
      >
        <Icon name="wrap-text" /><span>{useSoftWrap ? 'Desativar quebra de linha' : 'Ativar quebra de linha'}</span>
      </button>

      <div class="deck-code-menu-divider" role="separator"></div>
      <div class="deck-code-menu-group" role="presentation">Destaque</div>
      {#if contextLine !== null}
        <button
          type="button"
          role="menuitem"
          onclick={() => {
            toggleLineHighlight(contextLine!, true);
            closeMenu();
          }}
        >
          <Icon name="highlight" /><span>
            {linhaEstaDestacada(contextLine)
              ? `Remover destaque da linha ${contextLine}`
              : `Destacar linha ${contextLine}`}
          </span>
        </button>
      {/if}
      <button
        type="button"
        role="menuitem"
        onclick={() => {
          clickHighlightMode = true;
          lastHighlightLine = null;
          closeMenu(false);
        }}
      >
        <Icon name="highlight" />
        <span>Destacar várias linhas…</span>
      </button>
      {#if (persistView && highlightedLineNumbers.size > 0) || (!persistView && (tempHighlighted.size > 0 || hiddenPinned.size > 0))}
        <button
          type="button"
          role="menuitem"
          onclick={() => {
            limparDestaques();
            closeMenu();
          }}
        >
          <Icon name="reset" /><span>{persistView ? 'Limpar destaques' : 'Limpar destaque temporário'}</span>
        </button>
      {/if}
      {#if interactive}
        <div class="deck-code-menu-divider" role="separator"></div>
        <div class="deck-code-menu-group" role="presentation">{t('code.groupActivities')}</div>
        <button
          type="button"
          role="menuitem"
          disabled={!onstartactivity}
          title={!onstartactivity ? 'Disponível no modo Apresentar' : undefined}
          onclick={() => {
            closeMenu(false);
            onstartactivity?.('typing');
          }}
        >
          <Icon name="keyboard" /><span>{t('code.startTyping')}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          disabled={!onstartactivity}
          title={!onstartactivity ? 'Disponível no modo Apresentar' : undefined}
          onclick={() => {
            closeMenu(false);
            onstartactivity?.('reconstruction');
          }}
        >
          <Icon name="arrow-up-down" /><span>{t('code.startReconstruction')}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          disabled={!onstartactivity}
          title={!onstartactivity ? 'Disponível no modo Apresentar' : undefined}
          onclick={() => {
            closeMenu(false);
            onstartactivity?.('free');
          }}
        >
          <Icon name="edit" /><span>{t('code.startFree')}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          disabled={!onstartactivity}
          title={!onstartactivity ? 'Disponível no modo Apresentar' : undefined}
          onclick={() => {
            closeMenu(false);
            onstartactivity?.('gaps');
          }}
        >
          <Icon name="code" /><span>{t('code.startGaps')}</span>
        </button>
      {/if}
    </div>
  {/if}
  <span class="deck-code-copy-status" role="status">
    {copyStatus === 'copied' ? t('code.copied') : copyStatus === 'failed' ? t('code.copyFailed') : ''}
  </span>
  {#if collapsed}<p class="deck-code-collapsed">{t('code.hiddenLines', { count: sourceLines.length })}</p>{/if}
  <pre
    id={codeId}
    class="deck-code-renderer"
    class:deck-code-wrap={useSoftWrap}
    class:deck-code-numbered={showLineNumbers}
    hidden={collapsed}
    use:skeletonAction={skeleton && loading}><code
      data-language={language || 'plaintext'}
      style:--code-number-width={`${String(sourceLines.length).length}ch`}
      >{#each sourceLines as line, index (index)}<span
          class="deck-code-line"
          class:deck-code-line-clickable={interactive && clickHighlightMode}
          class:deck-code-highlighted={highlightedLineNumbers.has(index + 1) && !hiddenPinned.has(index + 1)}
          class:deck-code-temp-highlighted={tempHighlighted.has(index + 1)}
          data-line-index={index + 1}
          data-line-number={showLineNumbers ? index + 1 : undefined}
          onclick={(event) => {
            if (!clickHighlightMode) return;
            event.preventDefault();
            event.stopPropagation();
            toggleLineHighlight(index + 1, true, event.shiftKey);
          }}
          ondblclick={(event) => {
            if (!clickHighlightMode) return;
            event.preventDefault();
            event.stopPropagation();
          }}
          {...line.trim() && granularity !== 'block' ? attributes(index, lineGroups[index]) : {}}
          ><!-- eslint-disable svelte/no-at-html-tags -- HTML do highlight.js; fallback escapado por escapeCodeHtml -->{@html highlightedLineHtml[
            index
          ] ?? escapeCodeHtml(line)}<!-- eslint-enable svelte/no-at-html-tags --></span
        >{#if index < sourceLines.length - 1}<!-- eslint-disable svelte/no-at-html-tags -- quebra de linha constante -->{@html '\n'}<!-- eslint-enable svelte/no-at-html-tags -->{/if}{/each}</code
    ></pre>
</div>

<style>
  .deck-code-frame {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    height: 100%;
    background: var(--blk-fundo, var(--code-default-bg, #f8fafc));
    color: var(--blk-cor, var(--code-default-fg, #0f172a));
    border-radius: var(--deck-radius);
    box-shadow: inset 0 0 0 1.5px var(--blk-borda, var(--code-default-border, #cbd5e1));
    overflow: hidden;
  }
  .deck-code-frame[data-code-inverted='true'] {
    --blk-fundo: var(--code-default-bg, #17212b);
    --blk-cor: var(--code-default-fg, #e6edf3);
    --blk-borda: var(--code-default-border, #2a394b);
    --blk-secundaria: var(--code-default-hl, #32445a);
  }
  .deck-code-toolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.55em;
    padding: 0.5em 0.8em;
    font: 0.7em/1.4 var(--font-ui, sans-serif);
  }
  .deck-code-title {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
    font-weight: 650;
  }
  .deck-code-language {
    color: color-mix(in srgb, currentColor 72%, transparent);
    overflow-wrap: anywhere;
  }
  .deck-code-action {
    display: inline-flex;
    align-items: center;
    gap: 0.35em;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: inherit;
    padding: 0.25em 0.45em;
    font: inherit;
    cursor: pointer;
  }
  .deck-code-action :global(svg) {
    width: 1.05em;
    height: 1.05em;
    flex: none;
  }
  .deck-code-action:hover {
    background: color-mix(in srgb, currentColor 14%, transparent);
  }
  .deck-code-action:focus-visible {
    outline: 2px solid #79c0ff;
    outline-offset: 2px;
  }
  .deck-code-menu {
    position: fixed;
    inset: auto;
    margin: 0;
    z-index: var(--layer-menu);
    width: max-content;
    min-width: 216px;
    max-width: calc(100vw - 24px);
    padding: 4px;
    border-radius: var(--radius-md);
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--line, var(--border));
    box-shadow:
      0 4px 12px rgb(0 0 0 / 0.07),
      0 12px 32px rgb(0 0 0 / 0.1);
    display: flex;
    flex-direction: column;
    gap: 1px;
    font: var(--font-size-md, 13px)/1.4 var(--font-ui, sans-serif);
  }
  .deck-code-menu-group {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 5px 8px 3px;
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }
  .deck-code-menu-hint {
    margin-left: auto;
    text-transform: none;
    letter-spacing: 0;
    font-weight: 500;
  }
  .deck-code-menu-divider {
    height: 1px;
    margin: 3px 4px;
    background: var(--line, var(--border));
  }
  .deck-code-menu button[role='menuitem'] {
    display: grid;
    grid-template-columns: 16px minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 8px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--ink);
    min-height: 32px;
    padding: 6px 8px;
    text-align: start;
    font: inherit;
    white-space: nowrap;
    cursor: pointer;
  }
  .deck-code-menu button[role='menuitem'] :global(svg) {
    width: 16px;
    height: 16px;
    color: var(--muted);
  }
  .deck-code-menu button[role='menuitem']:hover:not(:disabled) {
    background: var(--surface-hover);
  }
  .deck-code-menu button[role='menuitem']:disabled {
    opacity: 0.48;
    cursor: not-allowed;
  }
  .deck-code-menu button[role='menuitem']:focus-visible {
    background: var(--selected, var(--surface-hover));
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .deck-code-copy-status {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .deck-code-collapsed {
    margin: 0;
    padding: 0.6em 0.8em 1em;
    color: color-mix(in srgb, currentColor 72%, transparent);
    font: 0.8em/1.5 var(--font-ui, sans-serif);
  }
  .deck-code-frame .deck-code-renderer {
    flex: 1;
    height: auto;
    border-radius: 0;
  }
  .deck-code-renderer[hidden] {
    display: none;
  }
  .deck-code-renderer code {
    white-space: normal;
  }
  .deck-code-line {
    position: relative;
    display: block;
    min-height: 1.5em;
    white-space: pre;
  }
  .deck-code-frame.is-highlight-mode {
    box-shadow:
      inset 0 0 0 2px var(--accent, #2563eb),
      0 0 0 3px color-mix(in srgb, var(--accent, #2563eb) 18%, transparent);
  }
  .deck-code-toolbar.is-highlight-bar {
    background: color-mix(in srgb, var(--accent, #2563eb) 12%, transparent);
    border-bottom: 1px solid color-mix(in srgb, var(--accent, #2563eb) 28%, transparent);
  }
  .deck-code-highlight-label {
    flex: 1;
    display: inline-flex;
    align-items: center;
    gap: 0.45em;
    min-width: 0;
    font-weight: 650;
    color: var(--accent, #2563eb);
  }
  .deck-code-highlight-count {
    padding: 0.1em 0.5em;
    border-radius: 999px;
    font-size: 0.85em;
    background: color-mix(in srgb, var(--accent, #2563eb) 16%, transparent);
  }
  .deck-code-action-done {
    background: var(--accent, #2563eb);
    color: #fff;
    font-weight: 650;
  }
  .deck-code-action-done:hover {
    filter: brightness(1.06);
  }
  .deck-code-line-clickable {
    cursor: pointer;
    user-select: none;
  }
  .deck-code-line-clickable:hover {
    background: color-mix(in srgb, var(--accent, #2563eb) 14%, transparent);
  }
  .deck-code-wrap code {
    min-width: 0;
  }
  .deck-code-wrap .deck-code-line {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .deck-code-numbered .deck-code-line {
    padding-inline-start: calc(var(--code-number-width) + 1.5em);
  }
  .deck-code-numbered .deck-code-line::before {
    content: attr(data-line-number);
    position: absolute;
    inset-inline-start: 0;
    width: var(--code-number-width);
    color: color-mix(in srgb, currentColor 58%, transparent);
    text-align: end;
    font-variant-numeric: tabular-nums;
    user-select: none;
    pointer-events: none;
  }
  .deck-code-highlighted {
    background: var(--blk-secundaria, var(--code-default-hl, #dbeafe));
  }
  .deck-code-temp-highlighted {
    background: color-mix(
      in srgb,
      var(--blk-secundaria, var(--code-default-hl, #dbeafe)) 82%,
      var(--accent, #38bdf8) 18%
    );
  }
  .deck-code-renderer ::selection {
    background: #365e81;
    color: #fff;
  }
  @media print {
    .deck-code-action,
    .deck-code-collapsed,
    .deck-code-menu {
      display: none;
    }
    .deck-code-renderer[hidden] {
      display: block;
    }
  }
</style>
