<script lang="ts">
  import Icon from './Icon.svelte';
  import { idioma } from '../state/idioma.svelte';
  import './number-value-input.css';

  let {
    id,
    label,
    value,
    min,
    max,
    step = 1,
    allowEmpty = false,
    resetValue = 0,
    describedby,
    disabled = false,
    oninput,
  }: {
    id: string;
    label: string;
    value: number | '';
    min?: number;
    max?: number;
    step?: number;
    allowEmpty?: boolean;
    resetValue?: number;
    describedby?: string;
    disabled?: boolean;
    oninput: (value: number | '') => void;
  } = $props();
  let draft = $state('');
  let editing = $state(false);
  const pt = $derived(idioma.atual === 'pt-BR');
  const bounded = (number: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, number));
  const fallback = $derived(bounded(Number.isFinite(resetValue) ? resetValue : (min ?? 0)));
  const increment = $derived(Number.isFinite(step) && step > 0 ? step : 1);
  const resetLabel = $derived(
    allowEmpty
      ? pt
        ? `Usar automático para ${label}`
        : `Use automatic for ${label}`
      : pt
        ? `Restaurar padrão de ${label}: ${fallback}`
        : `Reset ${label} to default: ${fallback}`,
  );
  function format(number: number | '') {
    return number === '' ? '' : String(number).replace('.', pt ? ',' : '.');
  }
  function parse(text: string): number | null {
    const normalized = text.trim().replace(',', '.');
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(normalized)) return null;
    const result = Number(normalized);
    return Number.isFinite(result) ? result : null;
  }
  $effect(() => {
    const current = value;
    void pt;
    if (!editing) draft = format(current);
  });
  function emit(next: number | '') {
    if (next !== value) oninput(next);
  }
  function change(text: string) {
    draft = text;
    if (!text.trim()) {
      if (allowEmpty) emit('');
      return;
    }
    const number = parse(text);
    if (number !== null && number >= (min ?? -Infinity) && number <= (max ?? Infinity)) emit(number);
  }
  function commit() {
    const parsed = parse(draft);
    const next =
      !draft.trim() && allowEmpty ? '' : parsed === null ? (value === '' ? fallback : value) : bounded(parsed);
    emit(next);
    draft = format(next);
    editing = false;
  }
  function adjust(direction: number) {
    const number = parse(draft) ?? (value === '' ? fallback : value);
    // O arredondamento evita acumular 0,1 + 0,2 = 0,30000000000000004.
    const places = (n: number) => {
      const [mantissa, exponent = '0'] = String(n).split('e');
      return Math.max(0, (mantissa?.split('.')[1]?.length ?? 0) - Number(exponent));
    };
    const precision = Math.min(15, Math.max(places(number), places(increment)));
    const next = bounded(Number((number + direction * increment).toFixed(precision)));
    emit(next);
    draft = format(next);
  }
  function reset() {
    const next = allowEmpty ? '' : fallback;
    emit(next);
    draft = format(next);
  }
</script>

<div class="number-value-input" class:is-disabled={disabled}>
  <button
    type="button"
    class="number-value-button number-value-reset"
    {disabled}
    aria-label={resetLabel}
    title={resetLabel}
    onclick={reset}
  >
    <Icon name="trash" />
  </button>
  <button
    type="button"
    class="number-value-button"
    disabled={disabled || (value !== '' && min !== undefined && value <= min)}
    aria-label={pt ? `Diminuir ${label}` : `Decrease ${label}`}
    onclick={() => adjust(-1)}
  >
    <Icon name="minus" />
  </button>
  <input
    {id}
    type="text"
    role="spinbutton"
    inputmode="decimal"
    autocomplete="off"
    spellcheck="false"
    {disabled}
    aria-label={label}
    aria-describedby={describedby}
    aria-valuemin={min}
    aria-valuemax={max}
    aria-valuenow={value === '' ? undefined : value}
    aria-valuetext={value === '' ? (pt ? 'Automático' : 'Automatic') : format(value)}
    aria-required={!allowEmpty}
    placeholder={allowEmpty ? (pt ? 'Automático' : 'Automatic') : format(fallback)}
    value={draft}
    onfocus={() => {
      editing = true;
    }}
    oninput={(event) => change(event.currentTarget.value)}
    onblur={commit}
    onkeydown={(event) => {
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault();
        adjust(event.key === 'ArrowUp' ? 1 : -1);
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        commit();
      }
    }}
  />
  <button
    type="button"
    class="number-value-button"
    disabled={disabled || (value !== '' && max !== undefined && value >= max)}
    aria-label={pt ? `Aumentar ${label}` : `Increase ${label}`}
    onclick={() => adjust(1)}
  >
    <Icon name="plus" />
  </button>
</div>
