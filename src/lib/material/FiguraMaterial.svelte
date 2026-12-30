<script lang="ts">
  import { resolverUrlImagem } from '../components/entropyBadgeHelpers';
  import MathText from '../components/MathText.svelte';
  import { imagemLocalReativa } from '../projetos/imagemLocalReativa.svelte';
  import { idioma } from '../state/idioma.svelte';
  import { figuras, projetoAtual } from './figurasVivas.svelte';

  let { src, legenda, nome }: { src: string; legenda: string; nome: string } = $props();
  const pt = $derived(idioma.atual === 'pt-BR');
  const local = imagemLocalReativa(() => ({ projeto: projetoAtual(), referencia: src }));
  const permitido = $derived(/^(https?:|data:image\/|imagens\/|\/api\/projetos\/)/i.test(src));
  const url = $derived(permitido ? local.resolver(resolverUrlImagem(src, projetoAtual())) : '');
  const numero = $derived(figuras.numero(nome));
  let falhou = $state('');
</script>

<span class="figura-material" data-figura={nome || undefined} data-figura-src={src}>
  {#if url && falhou !== url}
    <img src={url} alt={legenda} draggable="false" onerror={() => (falhou = url)} />
  {:else}
    <span class="figura-material-falta">{pt ? 'Imagem não encontrada' : 'Image not found'}</span>
  {/if}
  <span class="figura-material-legenda">
    {#if numero}<b>{pt ? 'Figura' : 'Figure'} {numero}{legenda ? '.' : ''}</b>{/if}
    {#if legenda}<MathText text={legenda} />{:else}<i>
        {pt ? 'Clique para pôr a legenda' : 'Click to add a caption'}
      </i>{/if}
  </span>
</span>
