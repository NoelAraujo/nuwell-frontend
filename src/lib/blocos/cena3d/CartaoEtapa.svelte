<script lang="ts">
  import { idioma } from '../../state/idioma.svelte';
  import { preencherCartao, type ConteudoDoCartao } from './cartao.ts';

  let {
    conteudo,
    anunciar = false,
    altura = $bindable(0),
  }: { conteudo: ConteudoDoCartao; anunciar?: boolean; altura?: number } = $props();

  let cartao = $state<HTMLElement>();
  $effect(() => {
    if (cartao) preencherCartao(cartao, conteudo, idioma.atual === 'en-US');
  });
</script>

<aside
  class="cena3d-cartao"
  aria-live={anunciar ? 'polite' : undefined}
  bind:this={cartao}
  bind:offsetHeight={altura}
></aside>
