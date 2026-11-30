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
  } = $props();
</script>

<div class="settings-row settings-slider-row">
  <div>
    <label for={id}>{label}</label>{#if help}<p id={`${id}-help`}>{help}</p>{/if}
  </div>
  <div class="settings-slider-value">
    {#if onreset}<button
        type="button"
        class="icon-control"
        aria-label={t('settings.fit')}
        title={t('settings.fit')}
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
    oninput={(event) => oninput(Number(event.currentTarget.value))}
  />
  <div class="settings-slider-limits" aria-hidden="true">
    <span>{minLabel ?? format(min)}</span><span>{maxLabel ?? format(max)}</span>
  </div>
</div>
