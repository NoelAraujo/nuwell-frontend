<script lang="ts">
  import Icon from './Icon.svelte';
  import { t } from '../state/idioma.svelte';

  let {
    id,
    label,
    help,
    min,
    max,
    step,
    value,
    format = String,
    minLabel,
    maxLabel,
    oninput,
    onreset,
    resetLabel = t('settings.fit'),
  }: {
    id: string;
    label: string;
    help?: string;
    min: number;
    max: number;
    step: number;
    value: number;
    format?: (value: number) => string;
    minLabel?: string;
    maxLabel?: string;
    oninput: (value: number) => void;
    onreset?: () => void;
    resetLabel?: string;
  } = $props();

  function ajustarPeloPonteiro(evento: PointerEvent) {
    const input = evento.currentTarget as HTMLInputElement;
    const caixa = input.getBoundingClientRect();
    if (!caixa.width) return;
    // O centro do indicador percorre a largura útil, sem ultrapassar as bordas.
    const margem = Math.min(8, caixa.width / 2);
    const proporcao = Math.max(
      0,
      Math.min(1, (evento.clientX - caixa.left - margem) / Math.max(1, caixa.width - 2 * margem)),
    );
    const proximo = min + Math.round((proporcao * (max - min)) / step) * step;
    const anterior = Number(input.value);
    input.value = String(Math.max(min, Math.min(max, proximo)));
    if (Number(input.value) !== anterior) oninput(Number(input.value));
  }

  function iniciarArraste(evento: PointerEvent) {
    if (!evento.isPrimary || evento.button !== 0) return;
    const input = evento.currentTarget as HTMLInputElement;
    evento.preventDefault();
    input.focus({ preventScroll: true });
    input.setPointerCapture(evento.pointerId);
    ajustarPeloPonteiro(evento);
  }
</script>

<div class="settings-row settings-slider-row">
  <div>
    <label for={id}>{label}</label>{#if help}<p id={`${id}-help`}>{help}</p>{/if}
  </div>
  <div class="settings-slider-value">
    {#if onreset}<button
        type="button"
        class="icon-control"
        aria-label={resetLabel}
        title={resetLabel}
        onclick={onreset}
      >
        <Icon name="fit" />
      </button>{/if}
    <output for={id}>{format(value)}</output>
  </div>
  <input
    {id}
    type="range"
    {min}
    {max}
    {step}
    {value}
    aria-label={label}
    aria-valuetext={format(value)}
    aria-describedby={help ? `${id}-help` : undefined}
    onpointerdown={iniciarArraste}
    onpointermove={(evento) => {
      if (evento.currentTarget.hasPointerCapture(evento.pointerId)) ajustarPeloPonteiro(evento);
    }}
    oninput={(event) => oninput(Number(event.currentTarget.value))}
  />
  <div class="settings-slider-limits" aria-hidden="true">
    <span>{minLabel ?? format(min)}</span><span>{maxLabel ?? format(max)}</span>
  </div>
</div>

<style>
  .settings-slider-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 8px 14px;
    min-width: 0;
  }
  .settings-slider-row > div:first-child {
    grid-column: 1;
    grid-row: 1;
    min-width: 0;
  }
  .settings-slider-row label {
    display: block;
    color: var(--ink);
    font-size: 12.5px;
    font-weight: 600;
    line-height: 1.3;
  }
  .settings-slider-value {
    grid-column: 2;
    grid-row: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--ink);
    font-size: 13px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .settings-slider-value .icon-control {
    width: 28px;
    min-height: 28px;
    padding: 4px;
    border: 0;
    background: transparent;
    color: var(--muted);
  }
  .settings-slider-value :global(svg) {
    width: 16px;
    height: 16px;
  }
  .settings-slider-row > input {
    grid-column: 1 / -1;
    width: 100%;
    max-width: none;
    min-width: 0;
    margin: 0;
    accent-color: var(--accent);
    touch-action: none;
  }
  .settings-slider-limits {
    grid-column: 1 / -1;
    display: flex;
    justify-content: space-between;
    margin-top: -4px;
    color: var(--muted);
    font-size: var(--font-size-xs);
    font-variant-numeric: tabular-nums;
  }
</style>
