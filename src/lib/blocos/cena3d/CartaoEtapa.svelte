<script lang="ts">
  import { limitarConteudo } from '../../actions/limitarConteudo';
  import { contentScale } from '../../zoom/contentScale.svelte';
  import { idioma } from '../../state/idioma.svelte';
  import '../../cenas3d/anotacaoKatex.ts';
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
  class:satura={!contentScale.conteudoPodePassar}
  use:limitarConteudo={{
    ativo: !contentScale.conteudoPodePassar,
    escala: contentScale.value,
    conteudo: JSON.stringify(conteudo),
  }}
  aria-live={anunciar ? 'polite' : undefined}
  bind:this={cartao}
  bind:offsetHeight={altura}
></aside>
