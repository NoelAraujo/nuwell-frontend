<script lang="ts">
  import { obterCredenciaisProfessor } from '../../backend/teacherSession';
  import type { CacheDeImagens } from '../../backend/liveActivityImage';

  interface Props {
    contentKey: string;
    url: string;
    alt: string;
    /** Nome acessível do botão que amplia a foto (ex.: "foto de Ana"). */
    rotulo: string;
    cache: CacheDeImagens;
    /** Chamado com o object URL quando a imagem carrega (a lightbox reaproveita o mesmo). */
    aoAbrir?: (objectUrl: string) => void;
  }
  const { contentKey, url, alt, rotulo, cache, aoAbrir }: Props = $props();

  let objectUrl = $state<string | null>(null);
  let erro = $state(false);

  $effect(() => {
    const chave = contentKey;
    const alvo = url;
    let ativo = true;
    objectUrl = null;
    erro = false;
    void (async () => {
      try {
        const { token } = await obterCredenciaisProfessor();
        const resultado = await cache.obter(chave, alvo, token);
        if (ativo) objectUrl = resultado;
      } catch {
        if (ativo) erro = true;
      }
    })();
    return () => {
      ativo = false;
    };
  });
</script>

{#if objectUrl}
  <button type="button" class="lam-foto" onclick={() => aoAbrir?.(objectUrl!)} aria-label={`Ampliar ${rotulo}`}>
    <img src={objectUrl} {alt} />
  </button>
{:else if erro}
  <p class="lam-nota" role="status">Não foi possível carregar a foto.</p>
{:else}
  <p class="lam-nota" role="status">Carregando foto…</p>
{/if}

<style>
  .lam-foto {
    display: block;
    margin-top: 6px;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: zoom-in;
  }
  .lam-foto img {
    display: block;
    max-width: 100%;
    max-height: 140px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
  }
  .lam-nota {
    margin: 6px 0 0;
    color: var(--muted);
    font-size: 0.92em;
  }
</style>
