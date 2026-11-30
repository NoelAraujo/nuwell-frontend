<script lang="ts">
  import LatexMath from '../../../components/LatexMath.svelte';

  interface SomatorioResultado {
    operator?: string;
    total?: string | number;
    isSymbolic?: boolean;
    totalTerms?: number;
    expandable?: boolean;
    reason?: string;
  }

  let {
    latex,
    passos,
    resultado,
  }: {
    latex: string;
    passos: Array<{ latex?: string; texto?: string }>;
    resultado: SomatorioResultado;
  } = $props();

  const temTotal = $derived(resultado.total !== undefined && resultado.total !== null && resultado.total !== '');
  const termos = $derived(passos.length > 1 ? passos.slice(0, -1) : passos);
  const expansaoFinal = $derived(passos.length > 1 ? passos[passos.length - 1] : null);
  const mostrarBarra = $derived(temTotal || typeof resultado.totalTerms === 'number');
</script>

<div class="sm">
  <div class="sm-janela">
    {#if mostrarBarra}
      <header class="sm-barra">
        <div class="sm-barra-info">
          {#if temTotal}
            <span class="sm-selo">Resultado: {resultado.total}</span>
          {/if}
          {#if typeof resultado.totalTerms === 'number' && resultado.totalTerms > 0}
            <span class="sm-selo sm-selo--neutro">
              {resultado.totalTerms}
              {resultado.totalTerms === 1 ? 'termo' : 'termos'}
            </span>
          {/if}
        </div>
      </header>
    {/if}

    <div class="sm-area">
      <div class="sm-pilha">
        <section class="sm-cartao">
          <div class="sm-formula">
            <span class="sm-rotulo">Expressão</span>
            <div class="sm-latex">
              <LatexMath {latex} />
            </div>
          </div>

          {#if termos.length > 0}
            <div class="sm-termos-bloco">
              <span class="sm-rotulo">Termos expandidos</span>
              <div class="sm-grid">
                {#each termos as termo, i (i)}
                  <article class="sm-termo">
                    {#if termo.texto}
                      <span class="sm-termo-rotulo">{termo.texto}</span>
                    {/if}
                    {#if termo.latex}
                      <div class="sm-latex">
                        <LatexMath latex={termo.latex} />
                      </div>
                    {/if}
                  </article>
                {/each}
              </div>
            </div>
          {:else if resultado.expandable === false && resultado.reason}
            <p class="sm-aviso" role="status">{resultado.reason}</p>
          {/if}

          {#if expansaoFinal}
            <div class="sm-formula sm-formula--destaque">
              {#if expansaoFinal.texto}
                <span class="sm-rotulo">{expansaoFinal.texto}</span>
              {/if}
              {#if expansaoFinal.latex}
                <div class="sm-latex">
                  <LatexMath latex={expansaoFinal.latex} />
                </div>
              {/if}
            </div>
          {/if}
        </section>
      </div>
    </div>
  </div>
</div>

<style>
  .sm {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }

  .sm-janela {
    container: sm / inline-size;
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    background: linear-gradient(180deg, var(--surface-sunken), var(--panel));
  }

  /* ── barra superior ── */
  .sm-barra {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--line-soft);
    background: color-mix(in srgb, var(--panel) 92%, transparent);
  }

  .sm-barra-info {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .sm-selo {
    display: inline-block;
    padding: 3px 10px;
    border: 1px solid color-mix(in srgb, var(--accent) 25%, transparent);
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    color: var(--accent);
    font: 700 var(--font-size-sm) var(--font-mono);
  }

  .sm-selo--neutro {
    border-color: var(--line);
    background: var(--surface-sunken);
    color: var(--muted);
    font-family: var(--font-ui);
  }

  /* ── área principal e cartão ── */
  .sm-area {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 24px 22px;
  }

  .sm-pilha {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    width: 100%;
  }

  .sm-cartao {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    width: min(100%, 880px);
    padding: 22px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    background: var(--panel);
    box-shadow: var(--shadow-tile);
  }

  .sm-formula {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    width: min(100%, 720px);
    padding: 14px 20px;
    overflow-x: auto;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
    text-align: center;
  }

  .sm-formula--destaque {
    border-color: color-mix(in srgb, var(--accent) 30%, var(--line-soft));
    background: color-mix(in srgb, var(--accent) 7%, var(--panel));
  }

  .sm-rotulo {
    color: var(--muted);
    font-size: var(--font-size-xs);
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .sm-latex {
    max-width: 100%;
    overflow-x: auto;
    overflow-y: hidden;
  }

  .sm-aviso {
    padding: 1rem;
    max-width: 46ch;
    color: var(--muted);
    text-align: center;
    line-height: 1.5;
  }

  /* ── grade de termos ── */
  .sm-termos-bloco {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    width: 100%;
  }

  .sm-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(185px, 1fr));
    gap: 10px;
    width: 100%;
  }

  .sm-termo {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 12px 14px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
    text-align: center;
  }

  .sm-termo-rotulo {
    color: var(--muted);
    font-size: var(--font-size-xs);
    font-weight: 600;
  }

  @container sm (max-width: 620px) {
    .sm-area {
      padding: 12px;
    }
    .sm-cartao {
      padding: 16px 12px;
      gap: 12px;
    }
  }
</style>
