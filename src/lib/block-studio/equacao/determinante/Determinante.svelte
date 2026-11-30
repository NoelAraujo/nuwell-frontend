<script lang="ts">
  import LatexMath from '../../../components/LatexMath.svelte';

  interface TermoDeterminante {
    sign: number;
    pivot: string | number;
    col: number;
    minor?: Array<Array<string | number>>;
    minorDet?: string | number;
    simplifiedMinorDet?: string | number;
    cofactor?: string | number;
    simplifiedCofactor?: string | number;
    contribution?: string | number;
    simplifiedContribution?: string | number;
  }

  interface DeterminanteResultado {
    expansion?: {
      terms?: TermoDeterminante[];
      finalExpr?: string;
      simplifiedFinalExpr?: string;
      numericValue?: number | string;
    };
  }

  let {
    latex,
    passos,
    resultado,
  }: {
    latex: string;
    passos: Array<{ latex?: string; texto?: string }>;
    resultado: DeterminanteResultado;
  } = $props();

  let indice = $state(0);
  let campoPasso = $derived(String(indice + 1));

  const termos = $derived(resultado.expansion?.terms ?? []);
  const valorFinal = $derived(
    resultado.expansion?.numericValue ??
      resultado.expansion?.simplifiedFinalExpr ??
      resultado.expansion?.finalExpr ??
      '',
  );
  const total = $derived(passos.length);
  const passoAtual = $derived(passos[Math.min(indice, Math.max(0, total - 1))]);
  const noInicio = $derived(indice <= 0 || total <= 1);
  const noFim = $derived(indice >= total - 1 || total <= 1);

  $effect(() => {
    void passos;
    indice = 0;
  });

  function ir(destino: number) {
    if (total <= 0) return;
    indice = Math.max(0, Math.min(total - 1, destino));
  }

  function confirmarCampo() {
    const numero = Number.parseInt(campoPasso, 10);
    if (numero >= 1 && numero <= total) ir(numero - 1);
    else campoPasso = String(indice + 1);
  }

  function teclas(evento: KeyboardEvent) {
    const alvo = evento.target as HTMLElement | null;
    if (
      total <= 1 ||
      evento.ctrlKey ||
      evento.metaKey ||
      evento.altKey ||
      alvo?.closest('input, textarea, [contenteditable]')
    )
      return;
    if (evento.key === 'ArrowRight') ir(indice + 1);
    else if (evento.key === 'ArrowLeft') ir(indice - 1);
    else if (evento.key === 'Home') ir(0);
    else if (evento.key === 'End') ir(total - 1);
    else return;
    evento.preventDefault();
  }
</script>

<svelte:window onkeydowncapture={teclas} />

<div class="dt">
  <div class="dt-janela">
    <header class="dt-barra">
      <div class="dt-barra-info">
        {#if valorFinal !== ''}
          <span class="dt-selo">det(A) = {valorFinal}</span>
        {:else if total > 0}
          <span class="dt-selo dt-selo--neutro">Etapa {indice + 1} / {total}</span>
        {/if}
      </div>

      {#if total > 1}
        <nav class="dt-passos" aria-label="Navegação de etapas">
          <button
            type="button"
            class="dt-extremo"
            disabled={noInicio}
            onclick={() => ir(0)}
            title="Primeira etapa"
            aria-label="Primeira etapa"
          >
            ⏮
          </button>
          <button
            type="button"
            disabled={noInicio}
            onclick={() => ir(indice - 1)}
            title="Etapa anterior"
            aria-label="Etapa anterior"
          >
            ◀
          </button>
          <input
            type="text"
            inputmode="numeric"
            bind:value={campoPasso}
            onblur={confirmarCampo}
            onkeydown={(e) => {
              if (e.key === 'Enter') {
                confirmarCampo();
                e.currentTarget.blur();
              }
            }}
            aria-label="Número da etapa atual"
          />
          <span class="dt-total">/ {total}</span>
          <button
            type="button"
            class="dt-proximo"
            disabled={noFim}
            onclick={() => ir(indice + 1)}
            title="Próxima etapa"
            aria-label="Próxima etapa"
          >
            ▶
          </button>
          <button
            type="button"
            class="dt-extremo"
            disabled={noFim}
            onclick={() => ir(total - 1)}
            title="Última etapa"
            aria-label="Última etapa"
          >
            ⏭
          </button>
        </nav>
      {/if}
    </header>

    <div class="dt-area">
      <div class="dt-pilha">
        <section class="dt-cartao">
          <div class="dt-formula">
            <span class="dt-rotulo">Matriz</span>
            <div class="dt-latex">
              <LatexMath {latex} />
            </div>
          </div>

          {#if passoAtual}
            <div class="dt-formula dt-formula--passo" aria-live="polite">
              {#if total > 1}
                <span class="dt-selo">Etapa {indice + 1} de {total}</span>
              {/if}
              {#if passoAtual.texto}
                <p class="dt-texto">{passoAtual.texto}</p>
              {/if}
              {#if passoAtual.latex}
                <div class="dt-latex">
                  <LatexMath latex={passoAtual.latex} />
                </div>
              {/if}
            </div>
          {/if}

          {#if termos.length > 0}
            <div class="dt-termos-bloco">
              <span class="dt-rotulo">Expansão por cofatores</span>
              <div class="dt-termos">
                {#each termos as termo, i (`${termo.col}-${i}`)}
                  <article class="dt-termo">
                    <header class="dt-termo-cab">
                      <b>Coluna {termo.col + 1}</b>
                      <span class="dt-termo-pivo">{termo.sign < 0 ? '−' : '+'} pivô {termo.pivot}</span>
                    </header>
                    <dl class="dt-termo-lista">
                      <div>
                        <dt>M₁,{termo.col + 1}</dt>
                        <dd>{termo.simplifiedMinorDet ?? termo.minorDet ?? '—'}</dd>
                      </div>
                      <div>
                        <dt>C₁,{termo.col + 1}</dt>
                        <dd>{termo.simplifiedCofactor ?? termo.cofactor ?? '—'}</dd>
                      </div>
                      <div class="dt-contrib">
                        <dt>Contribuição</dt>
                        <dd>{termo.simplifiedContribution ?? termo.contribution ?? '—'}</dd>
                      </div>
                    </dl>
                  </article>
                {/each}
              </div>
            </div>
          {/if}
        </section>
      </div>
    </div>
  </div>
</div>

<style>
  .dt {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }

  .dt-janela {
    container: dt / inline-size;
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    background: linear-gradient(180deg, var(--surface-sunken), var(--panel));
  }

  /* ── barra superior e navegação ── */
  .dt-barra {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--line-soft);
    background: color-mix(in srgb, var(--panel) 92%, transparent);
  }

  .dt-barra-info {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .dt-selo {
    display: inline-block;
    padding: 3px 10px;
    border: 1px solid color-mix(in srgb, var(--accent) 25%, transparent);
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    color: var(--accent);
    font: 700 var(--font-size-sm) var(--font-mono);
  }

  .dt-selo--neutro {
    border-color: var(--line);
    background: var(--surface-sunken);
    color: var(--muted);
    font-family: var(--font-ui);
  }

  .dt-passos {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    margin-left: auto;
    padding: 2px 4px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
  }

  .dt-passos button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    min-height: 28px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--ink);
    font-size: var(--font-size-md);
  }

  .dt-passos button:hover:not(:disabled) {
    border-color: var(--line);
    background: var(--panel);
    color: var(--accent);
  }

  .dt-passos button:disabled {
    opacity: 0.3;
    cursor: default;
  }

  .dt-passos .dt-proximo {
    border-color: color-mix(in srgb, var(--accent) 35%, transparent);
    background: var(--accent-soft);
    color: var(--accent);
  }

  .dt-passos input {
    width: 30px;
    height: 24px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    font: 800 var(--font-size-md) var(--font-mono);
    text-align: center;
  }

  .dt-passos input:focus {
    outline: 2px solid color-mix(in srgb, var(--accent) 40%, transparent);
    outline-offset: 0;
  }

  .dt-total {
    color: var(--muted);
    font: 700 var(--font-size-sm) var(--font-mono);
    white-space: nowrap;
  }

  /* ── área principal e cartão ── */
  .dt-area {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 24px 22px;
  }

  .dt-pilha {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    width: 100%;
  }

  .dt-cartao {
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

  .dt-formula {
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

  .dt-formula--passo {
    border-color: color-mix(in srgb, var(--accent) 24%, var(--line-soft));
    background: color-mix(in srgb, var(--accent) 5%, var(--panel));
  }

  .dt-rotulo {
    color: var(--muted);
    font-size: var(--font-size-xs);
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .dt-latex {
    max-width: 100%;
    overflow-x: auto;
    overflow-y: hidden;
  }

  .dt-texto {
    margin: 0;
    color: var(--muted);
    font-size: var(--font-size-md);
    line-height: 1.5;
  }

  /* ── grade de termos da expansão ── */
  .dt-termos-bloco {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    width: 100%;
  }

  .dt-termos {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(185px, 1fr));
    gap: 10px;
    width: 100%;
  }

  .dt-termo {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 14px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
  }

  .dt-termo-cab {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-bottom: 6px;
    border-bottom: 1px solid var(--line-soft);
    font-size: var(--font-size-sm);
    color: var(--ink);
  }

  .dt-termo-pivo {
    color: var(--muted);
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
    font-weight: 700;
  }

  .dt-termo-lista {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;
    font: var(--font-size-sm) var(--font-mono);
    font-variant-numeric: tabular-nums;
  }

  .dt-termo-lista > div {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }

  .dt-termo-lista dt {
    color: var(--muted);
    font-weight: 600;
  }

  .dt-termo-lista dd {
    margin: 0;
    color: var(--ink);
    font-weight: 800;
  }

  .dt-termo-lista .dt-contrib {
    margin-top: 2px;
    padding-top: 5px;
    border-top: 1px dashed var(--line);
  }

  .dt-termo-lista .dt-contrib dt,
  .dt-termo-lista .dt-contrib dd {
    color: color-mix(in srgb, var(--accent) 78%, var(--ink));
  }

  @container dt (max-width: 620px) {
    .dt-area {
      padding: 12px;
    }
    .dt-cartao {
      padding: 16px 12px;
      gap: 12px;
    }
  }

  @container dt (max-width: 400px) {
    .dt-barra {
      gap: 4px;
      padding: 6px;
    }
    .dt-extremo {
      display: none;
    }
    .dt-passos input {
      width: 26px;
    }
  }
</style>
