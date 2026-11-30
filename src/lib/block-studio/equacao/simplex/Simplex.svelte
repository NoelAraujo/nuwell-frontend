<script lang="ts">
  interface PassoGenerico {
    latex?: string;
    texto?: string;
  }

  interface SimplexResultado {
    vars?: string[];
    basicVars?: string[];
    matrix?: number[][];
    status?: string;
    steps?: number;
  }

  let {
    passos,
    resultado,
  }: {
    passos: PassoGenerico[];
    resultado: SimplexResultado;
  } = $props();

  let indice = $state(0);
  let campoPasso = $derived(String(indice + 1));

  function parsearMatrizLatex(latex?: string): string[][] {
    if (!latex) return [];
    const corpo = latex
      .replace(/^\\begin\{[a-z*]+\}/i, '')
      .replace(/\\end\{[a-z*]+\}$/i, '')
      .trim();
    if (!corpo) return [];
    return corpo
      .split(/\\\\/)
      .map((linha) => linha.split('&').map((c) => c.trim()))
      .filter((l) => l.some(Boolean));
  }

  function formatarMatrizNumerica(matrizNumerica?: number[][]): string[][] {
    if (!Array.isArray(matrizNumerica)) return [];
    return matrizNumerica.map((linha) => linha.map((v) => Number(v.toFixed(4)).toString()));
  }

  function rotuloColuna(col: number, totalCols: number, variaveis: string[]): string {
    if (col < variaveis.length) return variaveis[col]!;
    if (col === totalCols - 1) return 'RHS';
    return `c${col + 1}`;
  }

  function rotuloLinhaBase(row: number, totalRows: number, ehFinal: boolean, basicas: string[]): string {
    if (row === totalRows - 1) return 'Z';
    if (ehFinal && basicas[row]) return basicas[row]!;
    return `L${row + 1}`;
  }

  function valorUltimaColuna(linha?: string[]): string {
    if (!linha || linha.length === 0) return '0';
    return linha[linha.length - 1] ?? '0';
  }

  const total = $derived(passos.length);
  const passoAtual = $derived(passos[Math.min(indice, Math.max(0, total - 1))]);
  const matriz = $derived.by(() => {
    const lida = parsearMatrizLatex(passoAtual?.latex);
    return lida.length > 0 ? lida : formatarMatrizNumerica(resultado.matrix);
  });
  const vars = $derived(Array.isArray(resultado.vars) ? resultado.vars : []);
  const basicVars = $derived(Array.isArray(resultado.basicVars) ? resultado.basicVars : []);
  const ehUltimo = $derived(total === 0 || indice === total - 1);
  const noInicio = $derived(indice <= 0 || total <= 1);
  const noFim = $derived(indice >= total - 1 || total <= 1);
  const totalColunas = $derived(matriz[0]?.length ?? 0);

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

<div class="sx">
  <div class="sx-janela">
    <header class="sx-barra">
      <div class="sx-barra-info">
        <span class="sx-selo sx-selo--neutro">Tableau {indice + 1} / {Math.max(1, total)}</span>
        {#if ehUltimo && resultado.status}
          <span class="sx-selo">{resultado.status}</span>
        {/if}
      </div>

      {#if total > 1}
        <nav class="sx-passos" aria-label="Navegação de tableaus">
          <button
            type="button"
            class="sx-extremo"
            disabled={noInicio}
            onclick={() => ir(0)}
            title="Primeiro tableau"
            aria-label="Primeiro tableau"
          >
            ⏮
          </button>
          <button
            type="button"
            disabled={noInicio}
            onclick={() => ir(indice - 1)}
            title="Tableau anterior"
            aria-label="Tableau anterior"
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
            aria-label="Número do tableau atual"
          />
          <span class="sx-total">/ {total}</span>
          <button
            type="button"
            class="sx-proximo"
            disabled={noFim}
            onclick={() => ir(indice + 1)}
            title="Próximo tableau"
            aria-label="Próximo tableau"
          >
            ▶
          </button>
          <button
            type="button"
            class="sx-extremo"
            disabled={noFim}
            onclick={() => ir(total - 1)}
            title="Último tableau"
            aria-label="Último tableau"
          >
            ⏭
          </button>
        </nav>
      {/if}
    </header>

    <div class="sx-area">
      <div class="sx-pilha">
        <section class="sx-cartao">
          {#if passoAtual?.texto}
            <div class="sx-formula" aria-live="polite">
              <p class="sx-texto">{passoAtual.texto}</p>
            </div>
          {/if}

          {#if matriz.length > 0}
            <div class="sx-moldura">
              <table class="sx-tab" aria-label="Tableau do método Simplex">
                <thead>
                  <tr>
                    <th scope="col" class="sx-canto">Base</th>
                    {#each matriz[0] ?? [] as _, c (c)}
                      <th scope="col" class:sx-rhs={c === totalColunas - 1}>
                        {rotuloColuna(c, totalColunas, vars)}
                      </th>
                    {/each}
                  </tr>
                </thead>
                <tbody>
                  {#each matriz as linha, r (r)}
                    <tr class:is-objective={r === matriz.length - 1}>
                      <th scope="row" class="sx-base">
                        {rotuloLinhaBase(r, matriz.length, ehUltimo, basicVars)}
                      </th>
                      {#each linha as celula, c (c)}
                        <td class:sx-rhs={c === linha.length - 1}>{celula}</td>
                      {/each}
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {:else}
            <p class="sx-aviso" role="status">Nenhum tableau disponível para esta etapa.</p>
          {/if}

          {#if ehUltimo && basicVars.length > 0 && matriz.length > 1}
            <div class="sx-chips" aria-label="Solução básica final">
              <span class="sx-chips-titulo">Solução básica final</span>
              <div class="sx-chips-lista">
                {#each basicVars as v, r (r)}
                  <span class="sx-chip">
                    <span class="sx-chip-nome">{v} =</span>
                    <span class="sx-chip-valor">{valorUltimaColuna(matriz[r])}</span>
                  </span>
                {/each}
                <span class="sx-chip sx-chip--ok">
                  <span class="sx-chip-nome">Z =</span>
                  <span class="sx-chip-valor">{valorUltimaColuna(matriz[matriz.length - 1])}</span>
                </span>
              </div>
            </div>
          {/if}
        </section>
      </div>
    </div>
  </div>
</div>

<style>
  .sx {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }

  .sx-janela {
    container: sx / inline-size;
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    background: linear-gradient(180deg, var(--surface-sunken), var(--panel));
  }

  /* ── barra superior e navegação de passos ── */
  .sx-barra {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--line-soft);
    background: color-mix(in srgb, var(--panel) 92%, transparent);
  }

  .sx-barra-info {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .sx-selo {
    display: inline-block;
    padding: 3px 10px;
    border: 1px solid color-mix(in srgb, var(--accent) 25%, transparent);
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    color: var(--accent);
    font-size: var(--font-size-sm);
    font-weight: 700;
    text-transform: uppercase;
  }

  .sx-selo--neutro {
    border-color: var(--line);
    background: var(--surface-sunken);
    color: var(--muted);
    text-transform: none;
  }

  .sx-passos {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    margin-left: auto;
    padding: 2px 4px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
  }

  .sx-passos button {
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

  .sx-passos button:hover:not(:disabled) {
    border-color: var(--line);
    background: var(--panel);
    color: var(--accent);
  }

  .sx-passos button:disabled {
    opacity: 0.3;
    cursor: default;
  }

  .sx-passos .sx-proximo {
    border-color: color-mix(in srgb, var(--accent) 35%, transparent);
    background: var(--accent-soft);
    color: var(--accent);
  }

  .sx-passos input {
    width: 30px;
    height: 24px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    font: 800 var(--font-size-md) var(--font-mono);
    text-align: center;
  }

  .sx-passos input:focus {
    outline: 2px solid color-mix(in srgb, var(--accent) 40%, transparent);
    outline-offset: 0;
  }

  .sx-total {
    color: var(--muted);
    font: 700 var(--font-size-sm) var(--font-mono);
    white-space: nowrap;
  }

  /* ── área principal e cartão ── */
  .sx-area {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 24px 22px;
  }

  .sx-pilha {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    width: 100%;
  }

  .sx-cartao {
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

  .sx-formula {
    width: min(100%, 720px);
    padding: 12px 18px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
    text-align: center;
  }

  .sx-texto {
    margin: 0;
    color: var(--ink);
    font-size: var(--font-size-md);
    line-height: 1.5;
  }

  .sx-aviso {
    padding: 1.2rem;
    color: var(--muted);
    text-align: center;
  }

  /* ── tableau como tabela HTML (vocabulário SistemaLinear) ── */
  .sx-moldura {
    max-width: 100%;
    overflow: auto;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-sm);
    background: var(--panel);
    box-shadow: var(--shadow-preview);
  }

  .sx-tab {
    border-collapse: separate;
    border-spacing: 0;
    font: 0.95rem var(--font-mono);
    font-variant-numeric: tabular-nums;
  }

  .sx-tab th,
  .sx-tab td {
    min-width: 3.4rem;
    padding: 0.62rem 0.84rem;
    border-right: 1px solid var(--line-soft);
    border-bottom: 1px solid var(--line-soft);
    text-align: right;
    white-space: nowrap;
  }

  .sx-tab th:last-child,
  .sx-tab td:last-child {
    border-right: 0;
  }

  .sx-tab tbody tr:last-child th,
  .sx-tab tbody tr:last-child td {
    border-bottom: 0;
  }

  .sx-tab thead th {
    background: var(--surface-sunken);
    color: var(--muted);
    font: 700 0.78rem var(--font-ui);
    text-align: center;
  }

  .sx-tab th.sx-canto,
  .sx-tab th.sx-base {
    min-width: 3rem;
    background: var(--surface-sunken);
    color: var(--ink);
    font: 700 0.82rem var(--font-mono);
    text-align: center;
    border-right: 1px solid var(--line);
  }

  .sx-tab td {
    background: var(--panel);
    color: var(--ink);
    font-size: 1.05em;
    font-weight: 700;
  }

  .sx-tab .sx-rhs {
    border-left: 1px solid var(--line-strong);
  }

  .sx-tab td.sx-rhs {
    font-weight: 900;
  }

  .sx-tab tr.is-objective th.sx-base,
  .sx-tab tr.is-objective td {
    border-top: 2px solid color-mix(in srgb, var(--accent) 55%, var(--line));
    background: color-mix(in srgb, var(--accent) 9%, var(--panel));
    color: color-mix(in srgb, var(--accent) 78%, var(--ink));
    font-weight: 800;
  }

  /* ── chips de solução final ── */
  .sx-chips {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 12px 14px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--accent) 5%, var(--panel));
  }

  .sx-chips-titulo {
    color: var(--muted);
    font-size: var(--font-size-xs);
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .sx-chips-lista {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
  }

  .sx-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 26px;
    padding: 3px 10px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-sm);
    background: var(--panel);
    font: 700 var(--font-size-md) var(--font-mono);
  }

  .sx-chip--ok {
    border-color: color-mix(in srgb, var(--accent) 46%, var(--line-soft));
    background: color-mix(in srgb, var(--accent) 10%, var(--panel));
  }

  .sx-chip-nome {
    color: var(--muted);
  }

  .sx-chip-valor {
    color: color-mix(in srgb, var(--accent) 74%, var(--ink));
  }

  @container sx (max-width: 620px) {
    .sx-area {
      padding: 12px;
    }
    .sx-cartao {
      padding: 16px 12px;
      gap: 12px;
    }
    .sx-tab {
      font-size: 0.85rem;
    }
    .sx-tab th,
    .sx-tab td {
      min-width: 2.4rem;
      padding: 0.46rem 0.58rem;
    }
  }

  @container sx (max-width: 400px) {
    .sx-barra {
      gap: 4px;
      padding: 6px;
    }
    .sx-extremo {
      display: none;
    }
    .sx-passos input {
      width: 26px;
    }
  }
</style>
