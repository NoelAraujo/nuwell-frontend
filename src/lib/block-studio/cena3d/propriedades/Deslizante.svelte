<script lang="ts">
  import NumberValueInput from '../../../components/NumberValueInput.svelte';
  import SettingsSlider from '../../../components/SettingsSlider.svelte';

  let {
    id,
    rotulo,
    valor,
    min,
    max,
    passo = 1,
    padrao,
    formato = (v: number) => String(v),
    aoMudar,
  }: {
    id: string;
    rotulo: string;
    valor: number;
    min: number;
    max: number;
    passo?: number;
    padrao: number;
    formato?: (valor: number) => string;
    aoMudar: (valor: number) => void;
  } = $props();
</script>

<div class="c3p-deslizante">
  <SettingsSlider
    {id}
    label={rotulo}
    {min}
    {max}
    step={passo}
    value={valor}
    format={formato}
    oninput={aoMudar}
    onreset={() => aoMudar(padrao)}
  />
  <NumberValueInput
    id={`${id}-numero`}
    label={rotulo}
    value={valor}
    {min}
    {max}
    step={passo}
    resetValue={padrao}
    oninput={(v) => aoMudar(Number(v))}
  />
</div>
