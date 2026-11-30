<script lang="ts">
  import LatexMath from '../../../components/LatexMath.svelte';
  import NumberValueInput from '../../../components/NumberValueInput.svelte';
  import SettingsSlider from '../../../components/SettingsSlider.svelte';

  interface NewtonStep {
    n: number;
    x: number;
    fx: number;
    dfx: number;
    nextX: number;
    status: string;
  }

  interface NewtonRoot {
    x0: number;
    value?: number;
    converged?: boolean;
    steps: NewtonStep[];
  }

  interface NewtonResultado {
    mode?: 'single' | 'multi';
    equation?: string;
    initialGuess?: number;
    root?: number;
    converged?: boolean;
    steps?: NewtonStep[];
    roots?: NewtonRoot[];
    domain?: { xMin?: number; xMax?: number; yMin?: number; yMax?: number };
  }

  interface LimitesGrafico {
    xMin: number;
    xMax: number;
    yMin: number;
    yMax: number;
  }

  const LARGURA = 560;
  const ALTURA = 240;
  const MARGEM = 36;
  const ITERACOES_PADRAO = 20;

  let {
    latex,
    resultado,
    chute,
    iteracoes,
    carregando = false,
    onchute,
    oniteracoes,
    onrecalcular,
  }: {
    latex: string;
    resultado: NewtonResultado;
    chute: number;
    iteracoes: number;
    carregando?: boolean;
    onchute: (v: number) => void;
    oniteracoes: (v: number) => void;
    onrecalcular: () => void;
  } = $props();

  let raizIdx = $state(0);
  let passoIdx = $state(0);
  let campoPasso = $derived(String(passoIdx + 1));

  function normalizarRaizes(res: NewtonResultado, chuteAtual: number): NewtonRoot[] {
    if (res.mode === 'multi' && Array.isArray(res.roots) && res.roots.length > 0) {
      return res.roots;
    }
    return [
      {
        x0: res.initialGuess ?? chuteAtual,
        value: res.root,
        converged: res.converged,
        steps: Array.isArray(res.steps) ? res.steps : [],
      },
    ];
  }

  function calcularLimites(lista: NewtonStep[], dominio?: NewtonResultado['domain']): LimitesGrafico {
    const xs = lista.flatMap((s) => [s.x, s.nextX]).filter(Number.isFinite);
    const ys = lista.flatMap((s) => [s.fx, 0]).filter(Number.isFinite);
    let xMin = dominio?.xMin ?? (xs.length ? Math.min(...xs) - 1 : -4);
    let xMax = dominio?.xMax ?? (xs.length ? Math.max(...xs) + 1 : 4);
    let yMin = dominio?.yMin ?? (ys.length ? Math.min(...ys) - 1 : -4);
    let yMax = dominio?.yMax ?? (ys.length ? Math.max(...ys) + 1 : 4);
    if (xMax - xMin < 1e-4) {
      xMin -= 1;
      xMax += 1;
    }
    if (yMax - yMin < 1e-4) {
      yMin -= 1;
      yMax += 1;
    }
    return { xMin, xMax, yMin, yMax };
  }

  function formatarNumero(n: number | undefined): string {
    return typeof n === 'number' && Number.isFinite(n) ? Number(n.toFixed(6)).toString() : '—';
  }

  function escalarX(x: number, lim: LimitesGrafico): number {
    return MARGEM + ((x - lim.xMin) / (lim.xMax - lim.xMin)) * (LARGURA - MARGEM * 2);
  }

  function escalarY(y: number, lim: LimitesGrafico): number {
    return ALTURA - MARGEM - ((y - lim.yMin) / (lim.yMax - lim.yMin)) * (ALTURA - MARGEM * 2);
  }

  function ancoraTexto(px: number): 'start' | 'end' {
    return px > LARGURA - 130 ? 'end' : 'start';
  }

  function deslocamentoX(px: number): number {
    return px > LARGURA - 130 ? -8 : 8;
  }

  const raizes = $derived(normalizarRaizes(resultado, chute));
  const raizAtual = $derived(raizes[Math.min(raizIdx, Math.max(0, raizes.length - 1))] ?? raizes[0]);
  const passos = $derived(raizAtual?.steps ?? []);
  const total = $derived(passos.length);
  const passoAtual = $derived(passos[Math.min(passoIdx, Math.max(0, total - 1))]);
  const noInicio = $derived(passoIdx <= 0 || total <= 1);
  const noFim = $derived(passoIdx >= total - 1 || total <= 1);
  const limites = $derived(calcularLimites(passos, resultado.domain));

  $effect(() => {
    void resultado;
    raizIdx = 0;
    passoIdx = 0;
  });

  function ir(destino: number) {
    if (total <= 0) return;
    passoIdx = Math.max(0, Math.min(total - 1, destino));
  }

  function confirmarCampo() {
    const numero = Number.parseInt(campoPasso, 10);
    if (numero >= 1 && numero <= total) ir(numero - 1);
    else campoPasso = String(passoIdx + 1);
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
    if (evento.key === 'ArrowRight') ir(passoIdx + 1);
    else if (evento.key === 'ArrowLeft') ir(passoIdx - 1);
    else if (evento.key === 'Home') ir(0);
    else if (evento.key === 'End') ir(total - 1);
    else return;
    evento.preventDefault();
  }
</script>

<svelte:window onkeydowncapture={teclas} />

<div class="nr">
  <div class="nr-janela">
    <header class="nr-barra">
      <div class="nr-barra-info">
        {#if raizAtual?.converged && raizAtual.value !== undefined}
          <span class="nr-selo">Raiz ≈ {formatarNumero(raizAtual.value)}</span>
        {:else if passoAtual}
          <span class="nr-selo nr-selo--neutro">x₀ = {formatarNumero(raizAtual?.x0)}</span>
        {/if}
      </div>

      {#if total > 1}
        <nav class="nr-passos" aria-label="Navegação de iterações">
          <button
            type="button"
            class="nr-extremo"
            disabled={noInicio}
            onclick={() => ir(0)}
            title="Primeira iteração"
            aria-label="Primeira iteração"
          >
            ⏮
          </button>
          <button
            type="button"
            disabled={noInicio}
            onclick={() => ir(passoIdx - 1)}
            title="Iteração anterior"
            aria-label="Iteração anterior"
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
            aria-label="Número da iteração atual"
          />
          <span class="nr-total">/ {total}</span>
          <button
            type="button"
            class="nr-proximo"
            disabled={noFim}
            onclick={() => ir(passoIdx + 1)}
            title="Próxima iteração"
            aria-label="Próxima iteração"
          >
            ▶
          </button>
          <button
            type="button"
            class="nr-extremo"
            disabled={noFim}
            onclick={() => ir(total - 1)}
            title="Última iteração"
            aria-label="Última iteração"
          >
            ⏭
          </button>
        </nav>
      {/if}
    </header>

    {#if raizes.length > 1}
      <div class="nr-metodos" role="tablist" aria-label="Raízes encontradas">
        {#each raizes as r, i (i)}
          <button
            type="button"
            role="tab"
            class="nr-metodo"
            class:nr-metodo--ativo={raizIdx === i}
            aria-selected={raizIdx === i}
            onclick={() => {
              raizIdx = i;
              passoIdx = 0;
            }}
          >
            Raiz {i + 1}: {formatarNumero(r.value)}
          </button>
        {/each}
      </div>
    {/if}

    <div class="nr-area">
      <div class="nr-pilha">
        <section class="nr-cartao">
          <div class="nr-formula nr-formula--topo">
            <LatexMath {latex} />
          </div>

          <div class="nr-params">
            <div class="nr-campo">
              <label for="nr-seed">Chute inicial (x₀)</label>
              <NumberValueInput
                id="nr-seed"
                label="Chute inicial"
                value={chute}
                resetValue={1}
                step={0.1}
                oninput={(v) => {
                  if (v !== '') onchute(v);
                }}
              />
            </div>

            <div class="nr-slider">
              <SettingsSlider
                id="nr-iters"
                label="Máximo de iterações"
                min={1}
                max={100}
                step={1}
                value={iteracoes}
                oninput={(v) => oniteracoes(v)}
                onreset={() => oniteracoes(ITERACOES_PADRAO)}
              />
            </div>

            <button type="button" class="nr-btn-primario" disabled={carregando} onclick={onrecalcular}>
              Recalcular
            </button>
          </div>
        </section>

        {#if passoAtual}
          {@const px = escalarX(passoAtual.x, limites)}
          {@const py = escalarY(passoAtual.fx, limites)}
          {@const pNextX = escalarX(passoAtual.nextX, limites)}
          {@const pZeroY = escalarY(0, limites)}
          <section class="nr-cartao">
            <div class="nr-grafico-wrap">
              <svg
                viewBox={`0 0 ${LARGURA} ${ALTURA}`}
                class="nr-svg"
                role="img"
                aria-label="Trajetória Newton-Raphson"
              >
                {#if limites.yMin <= 0 && limites.yMax >= 0}
                  <line
                    x1={MARGEM}
                    y1={pZeroY}
                    x2={LARGURA - MARGEM}
                    y2={pZeroY}
                    stroke="var(--line-strong)"
                    stroke-width="1.5"
                  />
                {/if}
                {#if limites.xMin <= 0 && limites.xMax >= 0}
                  <line
                    x1={escalarX(0, limites)}
                    y1={MARGEM}
                    x2={escalarX(0, limites)}
                    y2={ALTURA - MARGEM}
                    stroke="var(--line-strong)"
                    stroke-width="1.5"
                  />
                {/if}

                {#each passos.slice(0, passoIdx) as s (s.n)}
                  {@const sx = escalarX(s.x, limites)}
                  {@const sy = escalarY(s.fx, limites)}
                  {@const sNextX = escalarX(s.nextX, limites)}
                  <line
                    x1={sx}
                    y1={pZeroY}
                    x2={sx}
                    y2={sy}
                    stroke="var(--muted)"
                    stroke-dasharray="3 3"
                    stroke-opacity="0.45"
                  />
                  <line x1={sx} y1={sy} x2={sNextX} y2={pZeroY} stroke="var(--muted)" stroke-opacity="0.5" />
                  <circle cx={sx} cy={sy} r="3.5" fill="var(--muted)" />
                {/each}

                <line
                  x1={px}
                  y1={pZeroY}
                  x2={px}
                  y2={py}
                  stroke="var(--accent)"
                  stroke-dasharray="4 3"
                  stroke-width="1.8"
                />
                <line x1={px} y1={py} x2={pNextX} y2={pZeroY} stroke="var(--accent)" stroke-width="2.4" />
                <circle cx={px} cy={py} r="5" fill="var(--accent)" />
                <circle cx={pNextX} cy={pZeroY} r="5" fill="var(--panel)" stroke="var(--accent)" stroke-width="2.5" />

                <text
                  x={px + deslocamentoX(px)}
                  y={Math.max(18, py - 8)}
                  text-anchor={ancoraTexto(px)}
                  fill="var(--ink)"
                  font-size="11"
                >
                  (x{passoAtual.n}, f(x{passoAtual.n}))
                </text>
                <text
                  x={pNextX + deslocamentoX(pNextX)}
                  y={Math.max(18, pZeroY - 8)}
                  text-anchor={ancoraTexto(pNextX)}
                  fill="var(--accent)"
                  font-size="11"
                  font-weight="700"
                >
                  x{passoAtual.n + 1} = {formatarNumero(passoAtual.nextX)}
                </text>
              </svg>

              <div class="nr-chave" aria-hidden="true">
                <span class="nr-chave-i"><i class="nr-gk nr-gk--vert"></i>Projeção em f(xₙ)</span>
                <span class="nr-chave-i"><i class="nr-gk nr-gk--tang"></i>Reta tangente</span>
                <span class="nr-chave-i"><i class="nr-gk nr-gk--prox"></i>Próxima aproximação</span>
              </div>
            </div>

            <div class="nr-formula" aria-live="polite">
              <span class="nr-selo">Iteração {passoAtual.n + 1} · {passoAtual.status}</span>
              <div class="nr-latex">
                <LatexMath
                  latex={`x_{${passoAtual.n + 1}} = ${formatarNumero(passoAtual.x)} - \\frac{${formatarNumero(passoAtual.fx)}}{${formatarNumero(passoAtual.dfx)}} = ${formatarNumero(passoAtual.nextX)}`}
                />
              </div>
            </div>

            <div class="nr-moldura">
              <table class="nr-tab" aria-label="Tabela de iterações Newton-Raphson">
                <thead>
                  <tr>
                    <th scope="col">n</th>
                    <th scope="col">xₙ</th>
                    <th scope="col">f(xₙ)</th>
                    <th scope="col">f'(xₙ)</th>
                    <th scope="col" class="nr-rhs">xₙ₊₁</th>
                  </tr>
                </thead>
                <tbody>
                  {#each passos as s, i (s.n)}
                    <tr class:is-active={i === passoIdx}>
                      <th scope="row">
                        <button
                          type="button"
                          class="nr-row-btn"
                          aria-current={i === passoIdx ? 'step' : undefined}
                          aria-label={`Ir para iteração ${s.n + 1}`}
                          onclick={() => ir(i)}
                        >
                          {s.n}
                        </button>
                      </th>
                      <td>{formatarNumero(s.x)}</td>
                      <td>{formatarNumero(s.fx)}</td>
                      <td>{formatarNumero(s.dfx)}</td>
                      <td class="nr-rhs">{formatarNumero(s.nextX)}</td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          </section>
        {:else}
          <section class="nr-cartao">
            <p class="nr-aviso" role="status">Nenhuma iteração calculada para este chute inicial.</p>
          </section>
        {/if}
      </div>
    </div>
  </div>
</div>

<style>
  .nr {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }

  .nr-janela {
    container: nr / inline-size;
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    background: linear-gradient(180deg, var(--surface-sunken), var(--panel));
  }

  /* ── barra superior e navegação de passos (identidade SistemaLinear) ── */
  .nr-barra {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--line-soft);
    background: color-mix(in srgb, var(--panel) 92%, transparent);
  }

  .nr-barra-info {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .nr-passos {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    margin-left: auto;
    padding: 2px 4px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
  }

  .nr-passos button {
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

  .nr-passos button:hover:not(:disabled) {
    border-color: var(--line);
    background: var(--panel);
    color: var(--accent);
  }

  .nr-passos button:disabled {
    opacity: 0.3;
    cursor: default;
  }

  .nr-passos .nr-proximo {
    border-color: color-mix(in srgb, var(--accent) 35%, transparent);
    background: var(--accent-soft);
    color: var(--accent);
  }

  .nr-passos input {
    width: 30px;
    height: 24px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    font: 800 var(--font-size-md) var(--font-mono);
    text-align: center;
  }

  .nr-passos input:focus {
    outline: 2px solid color-mix(in srgb, var(--accent) 40%, transparent);
    outline-offset: 0;
  }

  .nr-total {
    color: var(--muted);
    font: 700 var(--font-size-sm) var(--font-mono);
    white-space: nowrap;
  }

  /* ── abas de raízes ── */
  .nr-metodos {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 6px 10px 0;
    border-bottom: 1px solid var(--line-soft);
    background: color-mix(in srgb, var(--panel) 94%, var(--surface-sunken));
  }

  .nr-metodo {
    display: inline-flex;
    align-items: center;
    min-height: 34px;
    padding: 0 14px;
    margin-bottom: -1px;
    border: 0;
    border-bottom: 2px solid transparent;
    border-radius: 0;
    background: transparent;
    color: var(--muted);
    font-size: var(--font-size-md);
    font-weight: 700;
  }

  .nr-metodo:hover {
    background: transparent;
    color: var(--ink);
  }

  .nr-metodo--ativo {
    color: var(--accent);
    border-bottom-color: var(--accent);
  }

  /* ── área principal e cartões ── */
  .nr-area {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 20px 22px;
  }

  .nr-pilha {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    width: 100%;
  }

  .nr-cartao {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    width: min(100%, 880px);
    padding: 20px 22px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    background: var(--panel);
    box-shadow: var(--shadow-tile);
  }

  .nr-formula {
    width: min(100%, 720px);
    padding: 14px 20px;
    overflow-x: auto;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
    text-align: center;
  }

  .nr-formula--topo {
    width: 100%;
  }

  .nr-latex {
    overflow-x: auto;
    overflow-y: hidden;
  }

  .nr-selo {
    display: inline-block;
    max-width: 100%;
    padding: 3px 10px;
    border: 1px solid color-mix(in srgb, var(--accent) 25%, transparent);
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    color: var(--accent);
    font-size: var(--font-size-sm);
    font-weight: 700;
  }

  .nr-formula .nr-selo {
    margin-bottom: 8px;
  }

  .nr-selo--neutro {
    border-color: var(--line);
    background: var(--surface-sunken);
    color: var(--muted);
  }

  /* ── controles de parâmetros ── */
  .nr-params {
    display: grid;
    grid-template-columns: minmax(150px, 190px) minmax(200px, 1fr) auto;
    align-items: end;
    gap: 14px 18px;
    width: 100%;
  }

  .nr-campo {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .nr-campo label {
    font-size: var(--font-size-sm);
    font-weight: 700;
    color: var(--ink);
  }

  .nr-slider {
    min-width: 0;
  }

  .nr-slider :global(.settings-row) {
    background: transparent;
    border: 0;
    border-radius: 0;
    padding: 0;
  }

  .nr-slider :global(.settings-slider-row) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 6px 12px;
  }

  .nr-slider :global(.settings-slider-row > div:first-child) {
    grid-column: 1;
    grid-row: 1;
    min-width: 0;
  }

  .nr-slider :global(.settings-slider-row b) {
    font-size: var(--font-size-sm);
    color: var(--ink);
  }

  .nr-slider :global(.settings-slider-value) {
    grid-column: 2;
    grid-row: 1;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--ink);
    font-size: var(--font-size-md);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .nr-slider :global(.settings-slider-row > input) {
    grid-column: 1 / -1;
    width: 100%;
    margin: 0;
  }

  .nr-slider :global(.settings-slider-limits) {
    grid-column: 1 / -1;
    display: flex;
    justify-content: space-between;
    margin-top: -4px;
    color: var(--muted);
    font-size: var(--font-size-xs);
  }

  .nr-btn-primario {
    min-height: 36px;
    padding: 0 16px;
    border-color: var(--accent);
    background: var(--accent);
    color: var(--ink-inverse);
    font-size: var(--font-size-md);
    font-weight: 700;
    white-space: nowrap;
  }

  .nr-btn-primario:hover:not(:disabled) {
    background: var(--accent-hover);
  }

  /* ── gráfico SVG ── */
  .nr-grafico-wrap {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    width: 100%;
  }

  .nr-svg {
    display: block;
    flex: none;
    width: 100%;
    height: auto;
    aspect-ratio: 560 / 240;
    max-height: 260px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
  }

  .nr-chave {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px 16px;
    color: var(--muted);
    font-size: var(--font-size-sm);
  }

  .nr-chave-i {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .nr-gk {
    display: inline-block;
    flex: none;
  }

  .nr-gk--vert {
    width: 18px;
    border-top: 2px dashed var(--accent);
  }

  .nr-gk--tang {
    width: 18px;
    border-top: 2.5px solid var(--accent);
  }

  .nr-gk--prox {
    width: 10px;
    height: 10px;
    border: 2px solid var(--accent);
    border-radius: 50%;
    background: var(--panel);
  }

  /* ── tabela de iterações (vocabulário SistemaLinear) ── */
  .nr-moldura {
    width: 100%;
    max-height: 210px;
    overflow: auto;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-sm);
    background: var(--panel);
    box-shadow: var(--shadow-preview);
  }

  .nr-tab {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    font: var(--font-size-md) var(--font-mono);
    font-variant-numeric: tabular-nums;
  }

  .nr-tab th,
  .nr-tab td {
    padding: 0.5rem 0.75rem;
    border-right: 1px solid var(--line-soft);
    border-bottom: 1px solid var(--line-soft);
    text-align: right;
    white-space: nowrap;
  }

  .nr-tab th:last-child,
  .nr-tab td:last-child {
    border-right: 0;
  }

  .nr-tab tbody tr:last-child th,
  .nr-tab tbody tr:last-child td {
    border-bottom: 0;
  }

  .nr-tab thead th {
    position: sticky;
    top: 0;
    background: var(--surface-sunken);
    color: var(--muted);
    font: 700 var(--font-size-xs) var(--font-ui);
    text-align: right;
  }

  .nr-tab thead th:first-child,
  .nr-tab tbody th {
    text-align: center;
  }

  .nr-tab tbody th {
    padding: 0.25rem 0.45rem;
    background: var(--surface-sunken);
  }

  .nr-tab td {
    background: var(--panel);
    color: var(--ink);
    font-weight: 600;
  }

  .nr-tab .nr-rhs {
    border-left: 1px solid var(--line-strong);
  }

  .nr-tab td.nr-rhs {
    font-weight: 800;
  }

  .nr-tab tr.is-active td {
    background: color-mix(in srgb, var(--accent) 10%, var(--panel));
    color: var(--accent);
  }

  .nr-row-btn {
    min-width: 28px;
    min-height: 24px;
    padding: 2px 7px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--muted);
    font: 700 var(--font-size-xs) var(--font-mono);
  }

  .nr-row-btn:hover {
    border-color: var(--line);
    background: var(--panel);
    color: var(--ink);
  }

  .nr-tab tr.is-active .nr-row-btn {
    border-color: color-mix(in srgb, var(--accent) 35%, transparent);
    background: var(--accent-soft);
    color: var(--accent);
  }

  .nr-aviso {
    padding: 1.2rem;
    max-width: 46ch;
    color: var(--muted);
    text-align: center;
    line-height: 1.5;
  }

  @container nr (max-width: 620px) {
    .nr-area {
      padding: 12px;
    }
    .nr-cartao {
      padding: 16px 12px;
      gap: 12px;
    }
    .nr-params {
      grid-template-columns: 1fr;
      align-items: stretch;
    }
  }

  @container nr (max-width: 400px) {
    .nr-barra {
      gap: 4px;
      padding: 6px;
    }
    .nr-extremo {
      display: none;
    }
    .nr-passos input {
      width: 26px;
    }
  }
</style>
