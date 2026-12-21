<script lang="ts">
  import ColorControl from '../../../components/ColorControl.svelte';
  import { idioma } from '../../../state/idioma.svelte';

  let {
    valor,
    original,
    rotulo,
    aoMudar,
    aoRestaurar,
  }: {
    valor: string;
    original?: string;
    rotulo?: string;
    aoMudar: (cor: string) => void;
    aoRestaurar?: () => void;
  } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const HEX = /^#(?:[a-fA-F0-9]{3}|[a-fA-F0-9]{6})$/;
</script>

<div class="c3p-campo">
  <span class="c3p-rotulo">{rotulo ?? pt('Cor', 'Color')}</span>
  <ColorControl
    label={rotulo ?? pt('Cor', 'Color')}
    value={valor}
    kind="background"
    allowAlpha={false}
    oninput={(cor) => HEX.test(cor) && aoMudar(cor)}
  />
  {#if aoRestaurar && original && valor.toLowerCase() !== original.toLowerCase()}
    <button type="button" class="c3p-largo" onclick={aoRestaurar}>
      {pt('Voltar à cor original', 'Use the original color')}
    </button>
  {/if}
</div>
