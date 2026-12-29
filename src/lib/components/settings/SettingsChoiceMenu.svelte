<script lang="ts">
  import { idioma, t } from '../../state/idioma.svelte';

  interface OptionItem {
    readonly id: string;
    readonly label: string;
    readonly labelEn?: string;
  }

  interface Props {
    label: string;
    items: readonly OptionItem[];
    current: string;
    onpick: (id: string) => void;
    id?: string;
  }

  let { label, items, current, onpick, id }: Props = $props();
</script>

<label class="global-field settings-choice-menu">
  <span>{label}</span>
  <select {id} value={current} onchange={(event) => onpick(event.currentTarget.value)}>
    {#each items as option (option.id)}
      <option value={option.id}>
        {idioma.atual === 'pt-BR' ? option.label : (option.labelEn ?? t(`option.${option.id}`))}
      </option>
    {/each}
  </select>
</label>
