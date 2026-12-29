<script lang="ts">
  import '../layoutPassos.css';
  import { indiceDigitado, aceitaAtalhoPasso } from '../navegacaoPassos';
  import LatexMath from '../../../components/LatexMath.svelte';

  interface LimitSide {
    latex?: string;
    text?: string;
    value?: string | number;
  }

  interface LimitResultado {
    request?: { variable?: string; target?: string; direction?: string };
    inferred?: { kind?: string; indeterminateForm?: string };
    result?: {
      combined?: LimitSide;
      left?: LimitSide;
      right?: LimitSide;
    };
  }

  let {
    latex,
    passos,
    resultado,
  }: {
    latex: string;
    passos: Array<{ latex?: string; texto?: string }>;
    resultado: LimitResultado;
  } = $props();

  let indice = $state(0);
  let campoPasso = $derived(String(indice + 1));

  const total = $derived(passos.length);
  const passoAtual = $derived(passos[Math.min(indice, Math.max(0, total - 1))]);
  const esquerdo = $derived(resultado.result?.left);
  const direito = $derived(resultado.result?.right);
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
    const destino = indiceDigitado(campoPasso, total);
    if (destino !== null) ir(destino);
    else campoPasso = String(indice + 1);
  }

  function teclas(evento: KeyboardEvent) {
    if (total <= 1 || !aceitaAtalhoPasso(evento)) return;
    if (evento.key === 'ArrowRight') ir(indice + 1);
    else if (evento.key === 'ArrowLeft') ir(indice - 1);
    else if (evento.key === 'Home') ir(0);
    else if (evento.key === 'End') ir(total - 1);
    else return;
    evento.preventDefault();
  }
</script>

<svelte:window onkeydowncapture={teclas} />

<div class="lm">
  <div class="lm-janela">
    {#if resultado.request?.variable || resultado.inferred?.indeterminateForm || total > 1}
      <header class="lm-barra">
        <div class="lm-barra-info">
          {#if resultado.request?.variable}
            <span class="lm-selo lm-selo--neutro">
              {resultado.request.variable} → {resultado.request.target ?? '?'}
            </span>
          {/if}
          {#if resultado.inferred?.indeterminateForm}
            <span class="lm-selo">Forma: {resultado.inferred.indeterminateForm}</span>
          {/if}
        </div>

        {#if total > 1}
          <nav class="lm-passos" aria-label="Navegação de etapas">
            <button
              type="button"
              class="lm-extremo"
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
            <span class="lm-total">/ {total}</span>
            <button
              type="button"
              class="lm-proximo"
              disabled={noFim}
              onclick={() => ir(indice + 1)}
              title="Próxima etapa"
              aria-label="Próxima etapa"
            >
              ▶
            </button>
            <button
              type="button"
              class="lm-extremo"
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
    {/if}

    <div class="lm-area">
      <div class="lm-pilha">
        <section class="lm-cartao">
          <div class="lm-formula lm-formula--destaque" aria-live="polite">
            <span class="lm-rotulo">Expressão e resultado</span>
            <div class="lm-latex">
              <LatexMath latex={passoAtual?.latex || latex} />
            </div>
            {#if passoAtual?.texto}
              <p class="lm-texto">{passoAtual.texto}</p>
            {/if}
          </div>

          {#if esquerdo || direito}
            <div class="lm-lados">
              {#if esquerdo}
                <article class="lm-lado">
                  <span class="lm-rotulo">Limite pela esquerda (⁻)</span>
                  <div class="lm-lado-valor">
                    {#if esquerdo.latex}
                      <LatexMath latex={esquerdo.latex} />
                    {:else}
                      <b>{esquerdo.text ?? esquerdo.value ?? '—'}</b>
                    {/if}
                  </div>
                </article>
              {/if}
              {#if direito}
                <article class="lm-lado">
                  <span class="lm-rotulo">Limite pela direita (⁺)</span>
                  <div class="lm-lado-valor">
                    {#if direito.latex}
                      <LatexMath latex={direito.latex} />
                    {:else}
                      <b>{direito.text ?? direito.value ?? '—'}</b>
                    {/if}
                  </div>
                </article>
              {/if}
            </div>
          {/if}
        </section>
      </div>
    </div>
  </div>
</div>

<style>
  .lm {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }

  .lm-janela {
    container: lm / inline-size;
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    background: linear-gradient(180deg, var(--surface-sunken), var(--panel));
  }

  /* ── barra superior e navegação ── */

  .lm-barra-info {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .lm-selo {
    display: inline-block;
    padding: 3px 10px;
    border: 1px solid color-mix(in srgb, var(--accent) 25%, transparent);
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    color: var(--accent);
    font-size: var(--font-size-sm);
    font-weight: 700;
  }

  .lm-selo--neutro {
    border-color: var(--line);
    background: var(--surface-sunken);
    color: var(--ink);
    font-family: var(--font-mono);
  }


  .lm-passos button {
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







  /* ── área principal e cartão ── */



  .lm-formula {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    width: min(100%, 720px);
    padding: 16px 20px;
    overflow-x: auto;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
    text-align: center;
  }

  .lm-formula--destaque {
    border-color: color-mix(in srgb, var(--accent) 30%, var(--line-soft));
    background: color-mix(in srgb, var(--accent) 7%, var(--panel));
  }



  .lm-texto {
    margin: 0;
    color: var(--ink);
    font-size: var(--font-size-md);
    line-height: 1.5;
  }

  /* ── limites laterais ── */
  .lm-lados {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 12px;
    width: min(100%, 720px);
  }

  .lm-lado {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 14px 16px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
    text-align: center;
  }

  .lm-lado-valor {
    max-width: 100%;
    overflow-x: auto;
    color: var(--ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-lg);
  }

  @container lm (max-width: 620px) {
    .lm-area {
      padding: 12px;
    }
    .lm-cartao {
      padding: 16px 12px;
      gap: 12px;
    }
  }

  @container lm (max-width: 400px) {
    .lm-barra {
      gap: 4px;
      padding: 6px;
    }
    .lm-extremo {
      display: none;
    }
    .lm-passos input {
      width: 26px;
    }
  }
</style>
