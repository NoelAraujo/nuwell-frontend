<script lang="ts">
  import { ZOOM_DEFAULT, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP } from '../../zoom/zoomLimits';

  /** A pílula A− 100% A+ ↺ do passo a passo; mora no cabeçalho da janela, fora da área que escala. */
  let { prefs }: { prefs: { zoom: number; ajustarZoom: (valor: number) => void } } = $props();

  const emMinimo = $derived(prefs.zoom <= ZOOM_MIN + 1e-9);
  const emMaximo = $derived(prefs.zoom >= ZOOM_MAX - 1e-9);
</script>

<div class="pm-pilula" role="group" aria-label="Tamanho do texto">
  <button
    type="button"
    disabled={emMinimo}
    onclick={() => prefs.ajustarZoom(prefs.zoom - ZOOM_STEP)}
    title="Diminuir (−)"
    aria-label="Diminuir texto"
  >
    A−
  </button>
  <span class="pm-zoom-valor" aria-live="polite">{Math.round(prefs.zoom * 100)}%</span>
  <button
    type="button"
    disabled={emMaximo}
    onclick={() => prefs.ajustarZoom(prefs.zoom + ZOOM_STEP)}
    title="Aumentar (+)"
    aria-label="Aumentar texto"
  >
    A+
  </button>
  <button
    type="button"
    disabled={Math.abs(prefs.zoom - ZOOM_DEFAULT) < 1e-9}
    onclick={() => prefs.ajustarZoom(ZOOM_DEFAULT)}
    title="Voltar a 100% (0)"
    aria-label="Restaurar 100%"
  >
    ↺
  </button>
</div>

<style>
  .pm-pilula {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px 4px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    background: var(--panel);
  }
  .pm-pilula button {
    min-width: 28px;
    height: 26px;
    padding: 0 6px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--ink);
    font-weight: 700;
    cursor: pointer;
  }
  .pm-pilula button:hover:not(:disabled) {
    border-color: var(--line);
    background: var(--surface-hover);
    color: var(--accent);
  }
  .pm-pilula button:disabled {
    opacity: 0.3;
    cursor: default;
  }
  .pm-zoom-valor {
    min-width: 44px;
    text-align: center;
    color: var(--muted);
    font: 700 var(--font-size-md) var(--font-mono);
    font-variant-numeric: tabular-nums;
  }
</style>
