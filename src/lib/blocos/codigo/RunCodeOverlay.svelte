<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Icon from '../../components/Icon.svelte';
  import { executarCodigoDoBloco } from '../../block-studio/executarCodigo';
  import { ZOOM_DEFAULT, ZOOM_STEP } from '../../zoom/zoomLimits';
  import { BORDAS_JANELA, NOME_BORDA_JANELA, criarJanelaMonitor } from './monitor/monitorJanela.svelte';
  import { inserirTabNoTextarea } from './textareaTab';
  import type { RunResult } from './execucao/outputBlocks';
  import { normalizeRunLanguage } from './execucao/runCodeLanguages';
  import UnkernelDistroCard from './UnkernelDistroCard.svelte';

  let {
    open = false,
    code = '',
    language = '',
    title = '',
    onclose,
  }: {
    open: boolean;
    code: string;
    language?: string;
    title?: string;
    onclose: () => void;
  } = $props();

  const janela = criarJanelaMonitor({
    storageKey: 'nuwell:run-code-overlay-bounds',
    fontScaleStorageKey: 'nuwell:run-code-overlay-font-scale',
    padrao: { largura: 1040, altura: 680 },
    minimo: { largura: 480, altura: 340 },
    centralizarInicial: true,
  });

  let dialogEl = $state<HTMLDialogElement | null>(null);
  let draft = $state('');
  let running = $state(false);
  let result = $state<RunResult | null>(null);
  let durationMs = $state<number | null>(null);
  let copied = $state(false);
  let avisoJuliaAberto = $state(true);
  let controller: AbortController | null = null;

  const ehJulia = $derived(normalizeRunLanguage(language) === 'julia');

  onMount(() => {
    janela.sincronizarViewport();
    const aoRedimensionarJanela = () => janela.sincronizarViewport();
    window.addEventListener('resize', aoRedimensionarJanela);
    return () => window.removeEventListener('resize', aoRedimensionarJanela);
  });

  let ultimoCodigoAberto: string | null = null;
  $effect(() => {
    const el = dialogEl;
    if (open) {
      if (ultimoCodigoAberto !== code) {
        ultimoCodigoAberto = code;
        draft = code;
        result = null;
        durationMs = null;
        copied = false;
        untrack(() => janela.sincronizarViewport());
      }
      if (el && !el.open) el.showModal();
    } else {
      ultimoCodigoAberto = null;
      controller?.abort();
      controller = null;
      running = false;
      if (el?.open) el.close();
    }
  });

  function zoomOut() {
    janela.ajustarEscalaFonte(janela.fontScale - ZOOM_STEP);
  }

  function zoomIn() {
    janela.ajustarEscalaFonte(janela.fontScale + ZOOM_STEP);
  }

  function resetZoom() {
    janela.ajustarEscalaFonte(ZOOM_DEFAULT);
  }

  async function run() {
    if (running) return;
    controller?.abort();
    controller = new AbortController();
    running = true;
    copied = false;
    const started = performance.now();
    try {
      result = await executarCodigoDoBloco(draft, language, controller.signal);
      durationMs = Math.round(performance.now() - started);
    } finally {
      running = false;
      controller = null;
    }
  }

  function cancelRun() {
    controller?.abort();
  }

  function restore() {
    draft = code;
  }

  function onEditorKeyDown(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      void run();
      return;
    }
    inserirTabNoTextarea(event, draft, (next) => {
      draft = next;
    });
  }

  async function copyOutput() {
    if (!result) return;
    const text = result.blocks.map((b) => (b.label ? `${b.label}\n${b.text}` : b.text)).join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      copied = false;
    }
  }

  function close() {
    controller?.abort();
    onclose();
  }
</script>

<dialog
  bind:this={dialogEl}
  class="run-code-overlay"
  style="left:{janela.retangulo.x}px; top:{janela.retangulo.y}px; width:{janela.retangulo.largura}px; height:{janela
    .retangulo.altura}px; --run-code-font-scale:{janela.fontScale};"
  aria-label={title ? `Executar: ${title}` : 'Executar código'}
  oncancel={(e) => {
    e.preventDefault();
    close();
  }}
>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <header
    class="run-code-header"
    onpointerdown={(evento) => janela.iniciarGesto(evento, 'arrasto')}
    onpointermove={janela.moverGesto}
    onpointerup={janela.encerrarGesto}
    onpointercancel={janela.encerrarGesto}
  >
    <div class="run-code-title-group">
      <span class="run-code-drag-grip" aria-hidden="true" title="Arraste para mover">⋮⋮</span>
      <strong class="run-code-title">{title || 'Executar código'}</strong>
      {#if language}<span class="run-code-badge">{language}</span>{/if}
      <span class="run-code-draft-note">rascunho — o slide não muda</span>
    </div>

    <div class="run-code-header-actions" data-cam-no-drag>
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div
        class="run-code-zoom"
        role="group"
        aria-label="Tamanho da fonte do código e saída"
        onmousedown={(e) => e.preventDefault()}
      >
        <button
          type="button"
          class="run-code-icon-btn"
          onclick={zoomOut}
          disabled={janela.fontAtMin}
          aria-label="Diminuir fonte"
          title="Diminuir fonte"
        >
          <Icon name="zoom-out" />
        </button>
        <button
          type="button"
          class="run-code-zoom-value"
          onclick={resetZoom}
          aria-label={`Restaurar tamanho da fonte (${janela.fontPercent}%)`}
          title="Restaurar para 100%"
        >
          <span aria-live="polite">{janela.fontPercent}%</span>
        </button>
        <button
          type="button"
          class="run-code-icon-btn"
          onclick={zoomIn}
          disabled={janela.fontAtMax}
          aria-label="Aumentar fonte"
          title="Aumentar fonte"
        >
          <Icon name="zoom-in" />
        </button>
      </div>

      <button type="button" class="run-code-icon-btn" onclick={close} aria-label="Fechar" title="Fechar (Esc)">
        <Icon name="close" />
      </button>
    </div>
  </header>

  <div class="run-code-body">
    <section class="run-code-editor-pane">
      <div class="run-code-pane-bar">
        <button type="button" class="run-code-primary" onclick={run} disabled={running}>
          <Icon name="play" />
          <span>{running ? 'Executando…' : 'Executar'}</span>
        </button>
        {#if running}
          <button type="button" class="run-code-btn" onclick={cancelRun}>Cancelar</button>
        {/if}
        <button type="button" class="run-code-btn" onclick={restore} disabled={draft === code || running}>
          <Icon name="reset" />
          <span>Restaurar</span>
        </button>
        {#if ehJulia}
          <button
            type="button"
            class="run-code-warn-btn"
            aria-expanded={avisoJuliaAberto}
            title="Aviso de desempenho e memória para Julia no navegador"
            onclick={() => (avisoJuliaAberto = !avisoJuliaAberto)}
          >
            ⚠ Aviso Julia
          </button>
        {/if}
        <span class="run-code-shortcut" aria-hidden="true">Ctrl+Enter</span>
      </div>
      {#if ehJulia && avisoJuliaAberto}
        <div class="run-code-julia-notice" role="note">
          <div>
            <strong>Julia no navegador (experimental):</strong>
            executar Julia localmente via <code>unkernel</code> roda o compilador JIT (LLVM) dentro do WebAssembly —
            pode ser mais lento (até 60 s), consumir bastante memória RAM da aba e exige uma imagem ARM64 (<code>
              .erofs
            </code>) com <code>julia</code> instalado.
          </div>
          <button
            type="button"
            class="run-code-notice-close"
            aria-label="Ocultar aviso"
            onclick={() => (avisoJuliaAberto = false)}
          >
            Entendi
          </button>
        </div>
      {/if}
      <textarea
        bind:value={draft}
        class="run-code-textarea"
        aria-label="Rascunho do código, editável"
        spellcheck="false"
        autocapitalize="off"
        autocomplete="off"
        onkeydown={onEditorKeyDown}></textarea>
    </section>

    <section class="run-code-output-pane" aria-live="polite">
      <div class="run-code-pane-bar">
        <span class="run-code-output-heading">
          {#if running}
            <span class="run-code-status-pill is-running">executando…</span>
          {:else if durationMs !== null}
            <span class="run-code-status-pill" class:is-error={result?.failed}>
              {result?.failed ? 'erro' : 'concluído'} · {durationMs} ms
            </span>
          {:else}
            Saída
          {/if}
        </span>
        {#if result && result.blocks.length > 0}
          <button type="button" class="run-code-btn run-code-copy-btn" onclick={copyOutput}>
            <Icon name={copied ? 'check' : 'copy'} />
            <span>{copied ? 'Copiado' : 'Copiar saída'}</span>
          </button>
        {/if}
      </div>
      <div class="run-code-output-list">
        {#if !result && !running}
          <p class="run-code-empty">Execute para ver a saída.</p>
        {:else if running}
          <p class="run-code-empty">Executando em Worker isolado…</p>
        {:else if result && result.blocks.length === 0}
          <p class="run-code-empty">Execução concluída sem saída.</p>
        {:else if result}
          {#each result.blocks as block, idx (idx)}
            <div class="run-code-block" data-kind={block.kind}>
              {#if block.label}<div class="run-code-block-label">{block.label}</div>{/if}
              <pre>{block.text}</pre>
            </div>
          {/each}
          {#if result.meta === 'remote-disabled' || result.meta === 'unkernel-missing-distro' || result.meta === 'unkernel-missing-tool'}
            <UnkernelDistroCard compacto onpronto={() => void run()} />
          {/if}
        {/if}
      </div>
    </section>
  </div>

  {#each BORDAS_JANELA as borda (borda)}
    <button
      type="button"
      class={`run-code-resize-handle borda-${borda}`}
      data-cam-no-drag
      aria-label={`Redimensionar janela de execução pela ${borda.length === 1 ? 'borda' : 'canto'} ${NOME_BORDA_JANELA[borda]}`}
      title="Arraste para redimensionar; use as setas do teclado"
      onpointerdown={(evento) => janela.iniciarGesto(evento, 'redimensionamento', borda)}
      onpointermove={janela.moverGesto}
      onpointerup={janela.encerrarGesto}
      onpointercancel={janela.encerrarGesto}
      onkeydown={(evento) => janela.redimensionarPeloTeclado(evento, borda)}
    ></button>
  {/each}
</dialog>

<style>
  .run-code-overlay {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 0;
    min-width: 480px;
    min-height: 340px;
    max-width: calc(100vw - 16px);
    max-height: calc(100dvh - 16px);
    border: 1px solid var(--line, var(--border));
    border-radius: var(--radius-lg, 12px);
    background: var(--panel);
    color: var(--ink);
    box-shadow: var(--shadow-dialog, 0 24px 60px rgba(0, 0, 0, 0.24));
    display: flex;
    flex-direction: column;
    container-type: inline-size;
    overflow: hidden;
  }
  .run-code-overlay:not([open]) {
    display: none;
  }
  .run-code-overlay::backdrop {
    background: var(--overlay, rgba(6, 10, 16, 0.35));
  }

  .run-code-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 14px;
    border-bottom: 1px solid var(--line, var(--border));
    background: var(--surface-sunken, var(--panel));
    cursor: grab;
    touch-action: none;
    user-select: none;
    flex-shrink: 0;
  }
  .run-code-header:active {
    cursor: grabbing;
  }
  .run-code-drag-grip {
    color: var(--muted);
    font-weight: 700;
    letter-spacing: -0.08em;
    opacity: 0.7;
    padding-inline-end: 2px;
  }
  .run-code-title-group {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
  }
  .run-code-title {
    font-size: 14px;
    font-weight: 700;
    color: var(--ink);
  }
  .run-code-badge {
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--selected);
    color: var(--accent);
    font-size: 12px;
    font-weight: 600;
  }
  .run-code-draft-note {
    color: var(--muted);
    font-size: 12px;
  }

  .run-code-header-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
    user-select: none;
  }
  .run-code-zoom {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--line, var(--border));
    border-radius: var(--radius-sm);
    background: var(--panel);
    user-select: none;
  }
  .run-code-icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--ink);
    cursor: pointer;
    user-select: none;
  }
  .run-code-icon-btn:hover:not(:disabled) {
    background: var(--surface-hover);
  }
  .run-code-icon-btn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
  .run-code-icon-btn :global(svg) {
    width: 16px;
    height: 16px;
  }
  .run-code-zoom-value {
    min-width: 46px;
    height: 30px;
    padding: 0 6px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    user-select: none;
  }
  .run-code-zoom-value:hover {
    background: var(--surface-hover);
  }

  .run-code-body {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 1.15fr 0.85fr;
  }
  @container (max-width: 720px) {
    .run-code-body {
      grid-template-columns: 1fr;
      grid-template-rows: 1fr 1fr;
    }
    .run-code-editor-pane {
      border-inline-end: none;
      border-bottom: 1px solid var(--line, var(--border));
    }
  }
  .run-code-editor-pane,
  .run-code-output-pane {
    display: flex;
    flex-direction: column;
    min-height: 0;
    min-width: 0;
  }
  .run-code-editor-pane {
    border-inline-end: 1px solid var(--line, var(--border));
  }

  .run-code-pane-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--line, var(--border));
    background: var(--surface-hover, var(--panel));
    font-size: 13px;
    user-select: none;
  }
  .run-code-primary,
  .run-code-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 32px;
    padding: 0 10px;
    border-radius: var(--radius-sm);
    font: inherit;
    font-size: 13px;
    cursor: pointer;
    user-select: none;
  }
  .run-code-primary :global(svg),
  .run-code-btn :global(svg) {
    width: 14px;
    height: 14px;
  }
  .run-code-primary {
    border: 0;
    background: var(--accent);
    color: var(--ink-inverse, #fff);
    font-weight: 600;
  }
  .run-code-primary:hover:not(:disabled) {
    background: var(--accent-hover);
  }
  .run-code-btn {
    border: 1px solid var(--line-strong, var(--border));
    background: var(--panel);
    color: var(--ink);
  }
  .run-code-btn:hover:not(:disabled) {
    background: var(--surface-hover);
  }
  .run-code-primary:disabled,
  .run-code-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .run-code-shortcut {
    margin-inline-start: auto;
    font-size: 11px;
    color: var(--muted);
  }
  .run-code-output-heading {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-weight: 650;
    color: var(--ink);
  }
  .run-code-status-pill {
    padding: 2px 7px;
    border-radius: 999px;
    background: var(--selected);
    color: var(--accent);
    font-size: 11px;
    font-weight: 600;
  }
  .run-code-status-pill.is-error {
    background: color-mix(in srgb, var(--danger, #dc2626) 14%, transparent);
    color: var(--danger, #dc2626);
  }
  .run-code-copy-btn {
    margin-inline-start: auto;
  }

  .run-code-textarea {
    flex: 1;
    width: 100%;
    min-height: 0;
    border: 0;
    resize: none;
    padding: 14px;
    background: #131c26;
    color: #e6edf3;
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: calc(14px * var(--run-code-font-scale, 1));
    line-height: 1.55;
    tab-size: 2;
  }
  .run-code-textarea:focus {
    outline: none;
  }

  .run-code-output-list {
    flex: 1;
    overflow: auto;
    padding: 12px;
    background: var(--surface-sunken, var(--bg));
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .run-code-empty {
    margin: 0;
    color: var(--muted);
    font-size: 13px;
  }
  .run-code-block {
    border-radius: var(--radius-sm);
    border: 1px solid var(--line, var(--border));
    background: var(--panel);
    padding: 10px 12px;
  }
  .run-code-block[data-kind='stderr'],
  .run-code-block[data-kind='build'] {
    border-color: var(--danger, #dc2626);
    background: color-mix(in srgb, var(--danger, #dc2626) 6%, var(--panel));
  }
  .run-code-block[data-kind='info'] {
    border-color: var(--accent);
    background: var(--selected);
  }
  .run-code-block-label {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
    margin-bottom: 4px;
  }
  .run-code-block pre {
    margin: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: calc(13px * var(--run-code-font-scale, 1));
    line-height: 1.45;
  }

  .run-code-resize-handle {
    position: absolute;
    padding: 0;
    border: 0;
    background: transparent;
    touch-action: none;
  }
  .run-code-resize-handle:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -3px;
  }
  .run-code-resize-handle.borda-s {
    left: 14px;
    right: 14px;
    width: auto;
    height: 6px;
    min-height: 0;
  }
  .run-code-resize-handle.borda-s {
    top: auto;
    bottom: 0;
    height: 10px;
    cursor: ns-resize;
  }
  .run-code-resize-handle.borda-e,
  .run-code-resize-handle.borda-w {
    top: 14px;
    bottom: 14px;
    width: 10px;
    height: auto;
    min-height: 0;
  }
  .run-code-resize-handle.borda-e {
    left: auto;
    right: 0;
    cursor: ew-resize;
  }
  .run-code-resize-handle.borda-w {
    left: 0;
    right: auto;
    cursor: ew-resize;
  }
  .run-code-resize-handle.borda-se,
  .run-code-resize-handle.borda-sw {
    width: 20px;
    height: 20px;
    min-height: 0;
  }
  .run-code-resize-handle.borda-se {
    top: auto;
    bottom: 0;
    left: auto;
    right: 0;
    cursor: nwse-resize;
  }
  .run-code-resize-handle.borda-sw {
    top: auto;
    bottom: 0;
    left: 0;
    right: auto;
    cursor: nesw-resize;
  }
  .run-code-resize-handle.borda-se::after {
    position: absolute;
    right: 5px;
    bottom: 5px;
    width: 12px;
    height: 12px;
    content: '';
    color: color-mix(in srgb, var(--muted) 75%, transparent);
    background:
      linear-gradient(135deg, transparent 58%, currentColor 59% 64%, transparent 65%),
      linear-gradient(135deg, transparent 38%, currentColor 39% 44%, transparent 45%);
  }
  .run-code-warn-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 9px;
    border-radius: var(--radius-sm, 6px);
    border: 1px solid color-mix(in srgb, var(--warning, #d97706) 45%, transparent);
    background: color-mix(in srgb, var(--warning, #d97706) 12%, transparent);
    color: var(--warning, #b45309);
    font-family: var(--font-ui, sans-serif);
    font-size: 11.5px;
    font-weight: 600;
    cursor: pointer;
  }
  .run-code-warn-btn:hover {
    background: color-mix(in srgb, var(--warning, #d97706) 20%, transparent);
  }
  .run-code-julia-notice {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
    padding: 9px 12px;
    border-bottom: 1px solid color-mix(in srgb, var(--warning, #d97706) 35%, transparent);
    background: color-mix(in srgb, var(--warning, #d97706) 10%, var(--panel));
    color: var(--ink);
    font-size: 12px;
    line-height: 1.45;
  }
  .run-code-julia-notice code {
    padding: 1px 4px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--ink) 8%, transparent);
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: 11px;
  }
  .run-code-notice-close {
    flex: none;
    padding: 4px 9px;
    border-radius: var(--radius-sm, 6px);
    border: 1px solid var(--line, var(--border));
    background: var(--panel);
    color: var(--ink);
    font-size: 11.5px;
    font-weight: 500;
    cursor: pointer;
  }
  .run-code-notice-close:hover {
    background: var(--surface-hover);
  }
</style>
