<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { skeleton as skeletonAction } from '../actions/skeleton';
  import { contentScale } from '../zoom/contentScale.svelte';
  import { DEFAULT_SLIDE_WIDTH_PX } from '../deck/mediaZoom';
  import { calculateTikzZoomSize, readTikzBaseSize } from '../tikz/zoom';
  import { registrarPreparacaoFigura, exportacaoEmAndamento } from '../tikz/exportacao';
  import { ErroMermaid } from '../mermaid/erro';

  interface Props {
    source?: string;
    onsourcechange?: (source: string) => void;
    editable?: boolean;
    label?: string;
    compact?: boolean;
    allowGrow?: boolean;
    skeleton?: boolean;
  }

  let {
    source = '',
    onsourcechange,
    editable = true,
    label = 'Diagrama Mermaid',
    compact = false,
    allowGrow = false,
    skeleton = true,
  }: Props = $props();

  const TYPING_DEBOUNCE_MS = 350;
  let draft = $state(untrack(() => source));
  let svg = $state('');
  let error = $state('');
  let status = $state<'rendering' | 'ready' | 'error'>('rendering');
  let editorOpen = $state(false);
  let renderVersion = 0;
  let retryRevision = $state(0);
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let typingDebounce = false;
  let previewElement = $state<HTMLDivElement>();
  let baseSize = $state<{ width: number; height: number } | null>(null);
  let sourceId = `mermaid-source-${Math.random().toString(36).slice(2)}`;
  let temaRevision = $state(0);

  const showSkeleton = $derived(skeleton && status === 'rendering' && !svg);

  $effect(() => {
    const recebido = source;
    if (recebido !== draft) {
      typingDebounce = false;
      draft = recebido;
    }
  });

  function zoomDoConteudo(elemento: HTMLElement): number {
    return Number.parseFloat(getComputedStyle(elemento).getPropertyValue('--deck-content-scale')) || 1;
  }

  function fatorDoSlide(elemento: HTMLElement): number {
    return (
      (elemento.closest<HTMLElement>('.deck-slide')?.clientWidth || DEFAULT_SLIDE_WIDTH_PX) / DEFAULT_SLIDE_WIDTH_PX
    );
  }

  function updateSource(value: string): void {
    typingDebounce = true;
    draft = value;
    onsourcechange?.(value);
  }

  function showFailure(cause: unknown): void {
    svg = '';
    status = 'error';
    error =
      cause instanceof ErroMermaid
        ? cause.message
        : cause instanceof Error
          ? cause.message
          : 'Não foi possível renderizar o diagrama Mermaid.';
  }

  function renderizarAgora(): void {
    retryRevision += 1;
  }

  $effect(() => {
    const fonte = draft;
    void temaRevision;
    void retryRevision;
    const versao = ++renderVersion;
    clearTimeout(debounceTimer);
    baseSize = null;
    error = '';

    if (!fonte.trim()) {
      svg = '';
      status = 'error';
      error = 'Adicione a fonte Mermaid para gerar o diagrama.';
      return;
    }

    status = 'rendering';
    const controller = new AbortController();
    const atraso = typingDebounce && !exportacaoEmAndamento() ? TYPING_DEBOUNCE_MS : 0;
    typingDebounce = false;

    const executar = async () => {
      try {
        const { renderizarMermaid } = await import('../mermaid/renderizador');
        if (controller.signal.aborted || versao !== renderVersion) return;
        const tarefa = renderizarMermaid(fonte, { signal: controller.signal });
        await registrarPreparacaoFigura(tarefa);
        const resultado = await tarefa;
        if (controller.signal.aborted || versao !== renderVersion) return;
        svg = resultado.svg;
        error = '';
        status = 'ready';
        await tick();
      } catch (cause) {
        if (controller.signal.aborted || versao !== renderVersion) return;
        showFailure(cause);
      }
    };

    if (atraso > 0) {
      debounceTimer = setTimeout(() => {
        void executar();
      }, atraso);
    } else {
      void executar();
    }
    return () => {
      controller.abort();
      clearTimeout(debounceTimer);
    };
  });

  /** Tamanho físico igual ao do TikZ: zoom do conteúdo × fator do slide, com teto na célula. */
  $effect(() => {
    void contentScale.value;
    const atual = svg;
    const estado = status;
    const cresce = allowGrow;
    const compacto = compact;
    const preview = previewElement;
    if (!preview || !compacto || estado !== 'ready' || !atual) return;
    let ativo = true;
    const redimensionar = () => {
      const grafico = preview.querySelector<SVGSVGElement>('svg');
      if (!grafico) return;
      baseSize ??= readTikzBaseSize(grafico);
      if (!baseSize) return;
      const frame = preview.parentElement;
      const disponivelLargura = frame?.clientWidth || preview.clientWidth || null;
      const disponivelAltura = cresce ? null : frame?.clientHeight || preview.clientHeight || null;
      const fator = fatorDoSlide(preview);
      const dimensoes = calculateTikzZoomSize(
        { width: baseSize.width * fator, height: baseSize.height * fator },
        zoomDoConteudo(preview),
        disponivelLargura,
        disponivelAltura,
        cresce,
      );
      if (!dimensoes) return;
      grafico.style.width = `${dimensoes.width}px`;
      grafico.style.height = `${dimensoes.height}px`;
      grafico.style.maxWidth = 'none';
      grafico.style.maxHeight = 'none';
    };
    void tick().then(() => {
      if (ativo) redimensionar();
    });
    const observador = new ResizeObserver(() => {
      if (ativo) redimensionar();
    });
    observador.observe(preview);
    if (preview.parentElement) observador.observe(preview.parentElement);
    return () => {
      ativo = false;
      observador.disconnect();
    };
  });

  $effect(() => {
    const iniciar = () => {
      retryRevision += 1;
    };
    document.addEventListener('nuwell:preparar-figuras', iniciar);
    return () => {
      document.removeEventListener('nuwell:preparar-figuras', iniciar);
    };
  });

  onMount(() => {
    const observador = new MutationObserver(() => {
      temaRevision += 1;
    });
    observador.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
    return () => observador.disconnect();
  });
</script>

<figure class="mermaid-figure" class:compact class:grow={compact && allowGrow} data-state={status} aria-label={label}>
  {#if !compact}
    <div class="mermaid-figure__toolbar">
      <span class="mermaid-figure__status" aria-live="polite">
        {#if status === 'rendering'}Renderizando Mermaid…{:else if status === 'ready'}Diagrama atualizado{:else}Falha ao
          renderizar{/if}
      </span>
      <div class="mermaid-figure__actions">
        {#if editable}
          <button
            class="mermaid-figure__button"
            type="button"
            aria-expanded={editorOpen}
            onclick={() => (editorOpen = !editorOpen)}
          >
            {editorOpen ? 'Fechar código' : 'Editar código'}
          </button>
        {/if}
        <button
          class="mermaid-figure__button mermaid-figure__button--primary"
          type="button"
          onclick={renderizarAgora}
          disabled={status === 'rendering'}
        >
          Renderizar
        </button>
      </div>
    </div>
  {/if}

  <div
    bind:this={previewElement}
    class="mermaid-figure__preview"
    class:grow={compact && allowGrow}
    aria-label="Prévia do diagrama Mermaid"
    use:skeletonAction={showSkeleton}
  >
    {#if status === 'rendering' && !svg}
      <p class="mermaid-figure__message">Renderizando diagrama…</p>
    {:else if status === 'error'}
      <div class="mermaid-figure__error" role="alert">
        <strong>Não foi possível renderizar este Mermaid.</strong>
        <p>{error}</p>
        {#if editable && !compact}<span>Edite o código e renderize novamente.</span>{/if}
        <button class="mermaid-figure__button" type="button" onclick={renderizarAgora}>Tentar novamente</button>
      </div>
    {:else if svg}
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- SVG gerado e sanitizado por mermaid/renderizador (allowlist + DOMPurify) -->
      {@html svg}
    {/if}
  </div>

  {#if editable && !compact && editorOpen}
    <label class="mermaid-figure__editor-label" for={sourceId}>Código Mermaid</label>
    <textarea
      id={sourceId}
      class="mermaid-figure__editor"
      value={draft}
      oninput={(event) => updateSource(event.currentTarget.value)}
      spellcheck="false"
      autocapitalize="off"
      autocomplete="off"
      aria-describedby={`${sourceId}-help`}></textarea>
    <p id={`${sourceId}-help`} class="mermaid-figure__help">
      A prévia é renderizada após uma breve pausa na digitação.
    </p>
  {/if}
</figure>

<style>
  .mermaid-figure {
    display: grid;
    gap: 0.7rem;
    min-width: 0;
    margin: 0;
    color: inherit;
  }
  .mermaid-figure.compact {
    gap: 0;
    width: 100%;
    height: 100%;
  }
  .mermaid-figure.compact.grow {
    height: auto;
  }
  .mermaid-figure__toolbar,
  .mermaid-figure__actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
  }
  .mermaid-figure__toolbar {
    min-height: 2rem;
  }
  .mermaid-figure__status {
    color: var(--muted);
    font-size: 0.78rem;
  }
  .mermaid-figure[data-state='error'] .mermaid-figure__status {
    color: var(--danger);
  }
  .mermaid-figure__button {
    min-height: 2rem;
    padding: 0.35rem 0.65rem;
    border: 1px solid var(--line);
    border-radius: 0.45rem;
    background: var(--panel);
    color: inherit;
    font: inherit;
    font-size: 0.78rem;
    cursor: pointer;
  }
  .mermaid-figure__button:hover {
    background: var(--surface-hover);
  }
  .mermaid-figure__button:focus-visible,
  .mermaid-figure__editor:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .mermaid-figure__button:disabled {
    cursor: wait;
    opacity: 0.6;
  }
  .mermaid-figure__button--primary {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--ink-inverse);
  }
  .mermaid-figure__preview {
    display: grid;
    place-items: center;
    min-height: 7rem;
    padding: 0.75rem;
    overflow: auto;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--panel);
  }
  .mermaid-figure.compact .mermaid-figure__preview {
    min-height: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    overflow: visible;
    border: 0;
    border-radius: var(--skeleton-radius, var(--radius-sm));
    background: transparent;
  }
  .mermaid-figure.compact[data-state='rendering'] .mermaid-figure__preview {
    min-height: 6.5rem;
  }
  .mermaid-figure.compact .mermaid-figure__preview.grow {
    height: auto;
  }
  .mermaid-figure__preview > :global(svg) {
    display: block;
    max-width: 100%;
    height: auto;
  }
  .mermaid-figure.compact .mermaid-figure__preview > :global(svg) {
    width: auto;
    max-width: 100%;
    max-height: 100%;
    font-size: var(--deck-font-base, 1rem);
  }
  .mermaid-figure.compact .mermaid-figure__preview.grow > :global(svg) {
    max-height: none;
  }
  .mermaid-figure__message {
    margin: 0;
    color: var(--muted);
    font-size: 0.86rem;
  }
  .mermaid-figure.compact .mermaid-figure__message {
    font-size: var(--deck-font-sm, 0.85rem);
  }
  .mermaid-figure__error {
    width: min(100%, 42rem);
    color: var(--danger);
    font-size: 0.86rem;
  }
  .mermaid-figure.compact .mermaid-figure__error {
    font-size: var(--deck-font-sm, 0.85rem);
  }
  .mermaid-figure__error p {
    margin: 0.35rem 0;
    white-space: pre-wrap;
  }
  .mermaid-figure__error span {
    color: inherit;
  }
  .mermaid-figure__editor-label {
    margin-block-start: 0.2rem;
    font-size: 0.82rem;
    font-weight: 650;
  }
  .mermaid-figure__editor {
    box-sizing: border-box;
    width: 100%;
    min-height: 10rem;
    resize: vertical;
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface-sunken);
    color: inherit;
    font: 0.78rem/1.5 var(--font-mono);
    tab-size: 2;
  }
  .mermaid-figure__help {
    margin: -0.35rem 0 0;
    color: var(--muted);
    font-size: 0.75rem;
  }
  @media (max-width: 34rem) {
    .mermaid-figure__toolbar {
      align-items: flex-start;
      flex-direction: column;
    }
    .mermaid-figure__actions {
      width: 100%;
    }
    .mermaid-figure__actions button:first-child {
      margin-inline-end: auto;
    }
  }
</style>
