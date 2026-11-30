<script lang="ts">
  let {
    id,
    rotuloId,
    valor,
    opcoes,
    onchange,
  }: {
    id: string;
    rotuloId: string;
    valor: string;
    opcoes: { value: string; label: string }[];
    onchange: (valor: string) => void;
  } = $props();
</script>

<span class="eq-config-select-wrap">
  <select
    class="settings-choice"
    {id}
    aria-labelledby={rotuloId}
    value={valor}
    onchange={(event) => onchange(event.currentTarget.value)}
  >
    {#each opcoes as opcao (opcao.value)}<option value={opcao.value}>{opcao.label}</option>{/each}
  </select>
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="m5 7.5 5 5 5-5" />
  </svg>
</span>
