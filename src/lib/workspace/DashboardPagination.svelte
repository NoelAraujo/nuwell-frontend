<script lang="ts">
  import { calcularIntervaloVisivel, calcularPaginasNavegaveis } from './paginacao';

  interface Props {
    pagina: number;
    totalPaginas: number;
    tamanhoPagina: number;
    visiveis: number;
    filtradas: number;
    totalApresentacoes: number;
    recentesLimitadas: boolean;
    pt: boolean;
    onPagina: (pagina: number) => void;
    onVerTodas: () => void;
  }

  let {
    pagina,
    totalPaginas,
    tamanhoPagina,
    visiveis,
    filtradas,
    totalApresentacoes,
    recentesLimitadas,
    pt,
    onPagina,
    onVerTodas,
  }: Props = $props();

  const txt = (p: string, e: string) => (pt ? p : e);
  const intervalo = $derived(calcularIntervaloVisivel(pagina, tamanhoPagina, visiveis, filtradas));
  const paginas = $derived(calcularPaginasNavegaveis(pagina, totalPaginas));
</script>

{#if recentesLimitadas}
  <div class="dash-pagination">
    <span>
      {txt(
        `Exibindo as ${filtradas} mais recentes de ${totalApresentacoes}`,
        `Showing the ${filtradas} most recent of ${totalApresentacoes}`,
      )}
    </span>
    <button type="button" class="dash-btn sm" onclick={onVerTodas}>
      {txt(`Ver todas as ${totalApresentacoes} apresentações`, `View all ${totalApresentacoes} presentations`)}
    </button>
  </div>
{:else if totalPaginas > 1}
  <nav class="dash-pagination" aria-label={txt('Paginação', 'Pagination')}>
    <span class="dash-pagination-info">
      {intervalo.inicio}–{intervalo.fim}
      {txt('de', 'of')}
      {filtradas}
      ·
      {txt('Página', 'Page')}
      {pagina}
      {txt('de', 'of')}
      {totalPaginas}
    </span>
    <div class="dash-pagination-actions">
      <button type="button" class="dash-btn sm" disabled={pagina <= 1} onclick={() => onPagina(pagina - 1)}>
        {txt('Anterior', 'Previous')}
      </button>
      <div class="dash-pagination-pages">
        {#each paginas as item, idx (`${item}-${idx}`)}
          {#if item === '…'}
            <span class="dash-page-ellipsis" aria-hidden="true">…</span>
          {:else}
            <button
              type="button"
              class="dash-btn sm dash-page-num"
              class:active={item === pagina}
              aria-current={item === pagina ? 'page' : undefined}
              aria-label={txt(`Ir para página ${item}`, `Go to page ${item}`)}
              onclick={() => onPagina(item)}
            >
              {item}
            </button>
          {/if}
        {/each}
      </div>
      <button type="button" class="dash-btn sm" disabled={pagina >= totalPaginas} onclick={() => onPagina(pagina + 1)}>
        {txt('Próxima', 'Next')}
      </button>
    </div>
  </nav>
{/if}
