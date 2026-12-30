<script lang="ts" module>
  let keyboardOwner: HTMLElement | null = null;
</script>

<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import type { MathfieldElement } from 'mathlive';
  import { stripMathDelimiters } from '../math/equationLatex';
  import { corDaRoda } from '../math/coresFormula';
  import { idioma } from '../state/idioma.svelte';

  let {
    value,
    label,
    mode,
    alignment = 'left',
    color,
    size,
    oninput,
    oncommit,
    focar = false,
  }: {
    value: string;
    label: string;
    mode?: 'math' | 'text' | 'latex';
    alignment?: 'left' | 'center' | 'right';
    color?: string;
    /** Pixels na edição isolada; unidade relativa quando inserido no slide. */
    size?: number | string;
    oninput?: (latex: string) => void;
    oncommit?: (latex: string) => void;
    focar?: boolean;
  } = $props();

  let host: HTMLDivElement;
  let field = $state<MathfieldElement>();
  let error = $state(false);
  // $state: ao sair do campo o efeito de sincronização precisa rodar de novo e aplicar o `value` que chegou durante a edição.
  let editing = $state(false);
  let committed = untrack(() => stripMathDelimiters(value));

  const tamanhoCss = $derived(size === undefined ? '1.25em' : typeof size === 'number' ? `${size}px` : size);
  const alinhamentoCss = $derived(
    alignment === 'center' ? 'center' : alignment === 'right' ? 'flex-end' : 'flex-start',
  );

  $effect(() => {
    if (!field) return;
    const latex = stripMathDelimiters(value);
    if (!editing && field.value !== latex) {
      committed = latex;
      field.setValue(latex, { silenceNotifications: true });
    }
    field.setAttribute('aria-label', label);
  });

  // A mudança explícita do controle deve chegar ao MathLive sem remontar o campo.
  $effect(() => {
    const mf = field;
    const nextMode = mode;
    if (mf && nextMode && mf.mode !== nextMode) {
      ensureCollapsedCursor(mf);
      mf.executeCommand(['switchMode', nextMode]);
    }
  });

  function ensureCollapsedCursor(mf: MathfieldElement) {
    if (!mf.selectionIsCollapsed) {
      const end = mf.selection?.ranges?.[0]?.[1];
      mf.position = typeof end === 'number' ? end : mf.lastOffset;
    }
  }

  function modeMenuItem(mf: MathfieldElement, mode: 'math' | 'text' | 'latex', label: () => string) {
    return {
      label,
      id: `mode-${mode}`,
      onMenuSelect: () => {
        ensureCollapsedCursor(mf);
        mf.focus();
        mf.executeCommand(['switchMode', mode]);
      },
      checked: () => mf.mode === mode,
    };
  }

  onMount(() => {
    let disposed = false;
    let cleanup = () => {};
    void Promise.all([import('mathlive'), import('mathlive/static.css')])
      .then(([{ MathfieldElement }]) => {
        if (disposed) return;
        // static.css supplies bundled fonts; avoid CDN requests from the editor.
        MathfieldElement.fontsDirectory = null;
        MathfieldElement.soundsDirectory = null;
        const mf = new MathfieldElement();
        // O MathLive inicializa as opções, inclusive colorMap, ao conectar o campo ao DOM.
        // eslint-disable-next-line svelte/no-dom-manipulating -- elemento gerenciado pelo MathLive
        host.append(mf);
        cleanup = () => mf.remove();
        const coresPadrao = mf.colorMap;
        mf.colorMap = (nome) => corDaRoda(nome) ?? coresPadrao?.(nome);
        mf.value = stripMathDelimiters(value);
        committed = mf.value;
        mf.setAttribute('aria-label', label);
        mf.mathVirtualKeyboardPolicy = 'manual';

        const commit = () => {
          if (mf.value !== committed) {
            committed = mf.value;
            oncommit?.(mf.value);
          }
        };
        const focus = () => {
          editing = true;
          keyboardOwner = mf;
          window.mathVirtualKeyboard.container = host.closest('dialog') ?? document.body;
        };
        const blur = () => {
          editing = false;
          commit();
        };
        mf.addEventListener('focus', focus);
        mf.addEventListener('input', () => {
          editing = true;
          oninput?.(mf.value);
        });
        mf.addEventListener('change', commit);
        mf.addEventListener('blur', blur);
        // MathLive hides the "Mode" menu item whenever `selectionIsCollapsed` is false
        // (for example when clicking the menu button directly or with a selection).
        // Override the "mode" menu item after mounting so "Mode -> Math / Text / LaTeX" is always visible.
        if (Array.isArray(mf.menuItems) && mf.menuItems.length > 0) {
          mf.menuItems = mf.menuItems.map((item) => {
            if ('id' in item && item.id === 'mode') {
              return {
                ...item,
                visible: () => !mf.readOnly,
                submenu: [
                  modeMenuItem(mf, 'math', () => (idioma.atual === 'pt-BR' ? 'Matemática' : 'Math')),
                  modeMenuItem(mf, 'text', () => (idioma.atual === 'pt-BR' ? 'Texto' : 'Text')),
                  modeMenuItem(mf, 'latex', () => 'LaTeX'),
                ],
              };
            }
            return item;
          });
        }

        field = mf;
        if (focar) mf.focus();
        cleanup = () => {
          if (keyboardOwner === mf) {
            keyboardOwner = null;
            window.mathVirtualKeyboard.hide();
            window.mathVirtualKeyboard.container = document.body;
          }
          mf.remove();
        };
      })
      .catch((erro) => {
        console.warn('[nuwell:mathlive] Falha ao carregar editor de equações:', erro);
        if (!disposed) {
          cleanup();
          error = true;
        }
      });
    return () => {
      disposed = true;
      cleanup();
    };
  });
</script>

<div
  class="math-equation-editor"
  bind:this={host}
  style:--math-equation-size={tamanhoCss}
  style:--math-equation-color={color ?? 'var(--ink)'}
  style:--math-equation-align={alinhamentoCss}
>
  {#if error}<p role="alert">
      {idioma.atual === 'pt-BR'
        ? 'Não foi possível carregar o editor de equações.'
        : 'Could not load the equation editor.'}
    </p>
  {:else if !field}<span role="status">
      {idioma.atual === 'pt-BR' ? 'Carregando editor de equações…' : 'Loading equation editor…'}
    </span>{/if}
</div>

<style>
  .math-equation-editor {
    min-width: 0;
    width: 100%;
  }
  /* `overflow: clip`: os botões internos do MathLive (teclado virtual e menu) são mais largos que a caixa deles e
     transbordavam até a raiz do bloco; o `limitarConteudo` lia isso como "não cabe" e reduzia o campo todo a ~20%,
     a qualquer escala do conteúdo (inclusive 350%). Cortar aqui mantém o transbordo do enfeite fora da medição. */
  .math-equation-editor :global(math-field) {
    display: block;
    overflow: clip;
    min-width: 0;
    width: 100%;
    min-height: 56px;
    padding: 8px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--math-equation-color);
    font-size: var(--math-equation-size);
    --caret-color: var(--accent);
    --selection-background-color: var(--selected);
    --primary-color: var(--accent);
  }
  .math-equation-editor :global(math-field)::part(content) {
    justify-content: var(--math-equation-align);
  }
  .math-equation-editor :global(math-field:focus-within) {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
