<script lang="ts">
  import type { MathNode } from 'mathjs';
  type Scalar = (x: number) => number;
  type Domain = ReturnType<typeof createDomain>;
  type PlotApi = {
    purge(host: HTMLElement): void;
    react(host: HTMLElement, traces: unknown[], layout: object, config: object): Promise<unknown>;
  };
  import { SvelteMap } from 'svelte/reactivity';
  import { onMount, tick } from 'svelte';
  import { solve, type Step } from './solver';
  import { scan, type ScanRoot } from './scan';
  import { createDomain } from './domain';
  let adaptive = $state(true);
  let manual = $state<number | null>(null);
  let solution = $state<number | null>(null);
  let domain = $state.raw<Domain | null>(null);
  let {
    inicial,
    zoom,
    parametrosAbertos,
    parametrosId,
  }: { inicial: string; zoom: number; parametrosAbertos: boolean; parametrosId: string } = $props();
  let math: typeof import('mathjs'),
    Plotly: PlotApi,
    graph = $state<HTMLDivElement>(),
    table = $state<HTMLDivElement>();
  let expr = $state(''),
    roots = $state.raw<ScanRoot[]>([]),
    guesses = $state.raw<number[]>([]),
    steps = $state.raw<Step[]>([]);
  let selected = $state(0),
    index = $state(0),
    power = $state(5),
    current = $state(0),
    focused = $state(true);
  let message = $state('Calculando…'),
    plotError = $state(''),
    timer: ReturnType<typeof setTimeout> | undefined;
  let f = $state.raw<Scalar>(() => NaN);
  let derivative: Scalar;
  const abs = Math.abs;
  const step = $derived(steps[current]);
  const adaptations = $derived.by(() => {
    const first = new SvelteMap<string, number>();
    steps.forEach(({ method }, i) => {
      if (method !== 'Newton' && !first.has(method)) first.set(method, i);
    });
    return [...first];
  });
  const fmt = (x: number, digits = 7) => Number(x.toPrecision(digits));
  onMount(() => {
    let alive = true;
    expr = inicial;
    import('mathjs')
      .then((module) => {
        if (alive) {
          math = module;
          calculate('scan');
        }
      })
      .catch(() => {
        if (alive) message = 'Não foi possível carregar o cálculo.';
      });
    import('plotly.js-dist-min')
      .then((module) => {
        if (alive) {
          Plotly = module.default ?? module;
          ready = true;
        }
      })
      .catch(() => {
        if (alive) plotError = 'Não foi possível carregar o gráfico.';
      });
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  });
  let ready = $state(false);
  function prepare(source: string) {
    if (source.length > 1024) throw Error('Função muito longa');
    const tree = math.parse(source.replaceAll('**', '^').replace(/\bln\s*\(/g, 'log('));
    const allowed =
      'x pi e sin cos tan asin acos atan sinh cosh tanh exp log log10 sqrt abs cbrt sec csc cot asinh acosh atanh nthRoot log2'.split(
        ' ',
      );
    tree.traverse((node) => {
      if (math.isSymbolNode(node) && !allowed.includes(node.name)) throw Error('Símbolo inválido');
      if (!(
        math.isConstantNode(node) ||
        math.isParenthesisNode(node) ||
        math.isSymbolNode(node) ||
        (math.isFunctionNode(node) && allowed.slice(3).includes(node.fn.name)) ||
        (math.isOperatorNode(node) && ['+', '-', '*', '/', '^'].includes(node.op))
      ))
        throw Error('Expressão inválida');
    });
    const evaluate = (node: MathNode): Scalar => {
      const code = node.compile();
      return (x) => {
        try {
          const y = code.evaluate({ x });
          return Number.isFinite(y) ? y : NaN;
        } catch {
          return NaN;
        }
      };
    };
    f = evaluate(tree);
    let exact: Scalar | undefined;
    try {
      exact = evaluate(math.derivative(tree, 'x'));
    } catch {}
    derivative = (x) => {
      const d = exact?.(x);
      if (d !== undefined && Number.isFinite(d)) return d;
      const h = 1e-6 * Math.max(1, abs(x));
      return (f(x + h) - f(x - h)) / (2 * h);
    };
  }

  function run(start: number, useBracket = true) {
    return solve(
      f,
      derivative,
      start,
      10 ** -power,
      adaptive,
      useBracket ? roots[selected]?.bracket : undefined,
      domain?.continuous,
    );
  }

  // Try starts on either side without assuming that a whole interval converges.
  function suggest(previous: number | undefined) {
    const r = roots[selected].value;
    const distance = Math.min(...roots.filter((_, i) => i !== selected).map((other) => abs(other.value - r)));
    const scale = Math.min(Math.max(1, abs(r)), distance * 0.48);
    const options: number[] = [];
    let best = -Infinity,
      choice = 0;
    const offsets = [1e-9, 1e-6, 1e-3, ...Array.from({ length: 16 }, (_, i) => (i + 1) / 16)];
    for (const t of offsets.flatMap((v) => [-v, v]).sort((a, b) => a - b)) {
      const start = r + scale * t;
      if (!Number.isFinite(f(start)) || start === r) continue;
      const trial = run(start);
      const matches =
        trial.root !== undefined &&
        Number.isFinite(trial.root) &&
        abs(trial.root - r) <= Math.min(distance / 3, Math.max(1e-8, 10 ** -power) * Math.max(1, abs(r)));
      if (!matches) continue;
      const score = -abs(trial.path.length - 5) - abs(abs(t) - 0.625);
      if (score > best) {
        best = score;
        choice = options.length;
      }
      options.push(start);
    }
    guesses = options;
    setIndex(previous !== undefined && options.includes(previous) ? options.indexOf(previous) : choice);
  }
  function applyResult(result: ReturnType<typeof solve>) {
    current = 0;
    steps = result.path;
    solution = result.root ?? null;
    message = result.reason || (solution === null ? 'Sem convergência.' : '');
  }
  function setIndex(i: number) {
    index = i;
    manual = null;
    if (guesses.length) applyResult(run(guesses[i]));
    else applyResult({ path: [], reason: 'Nenhum chute automático convergiu. Informe um valor inicial.' });
  }
  function setManual(value: number) {
    if (!Number.isFinite(value)) return;
    if (!domain && math) {
      clearTimeout(timer);
      calculate('scan');
    }
    manual = value;
    if (!domain) return;
    applyResult(run(value, adaptive));
  }
  function calculate(mode: 'scan' | 'root' | 'precision') {
    if (!math) return;
    if (mode === 'scan') {
      selected = 0;
      solution = null;
      guesses = [];
      try {
        prepare(expr);
        domain = createDomain(f, derivative);
        roots = scan(f, derivative, domain.continuous);
      } catch {
        domain = null;
        roots = [];
        steps = [];
        message = 'Revise a função de x.';
        return;
      }
    }
    if (!domain) return;
    if (mode !== 'root' && manual !== null) {
      setManual(manual);
      return;
    }
    if (!roots.length) {
      applyResult({ path: [], reason: 'Experimente um chute manual.' });
      return;
    }
    suggest(mode === 'precision' ? guesses[index] : undefined);
  }
  function edit(value: string) {
    expr = value;
    domain = null;
    manual = null;
    solution = null;
    current = 0;
    message = 'Atualizando…';
    steps = [];
    roots = [];
    guesses = [];
    clearTimeout(timer);
    timer = setTimeout(() => calculate('scan'), 350);
  }
  async function go(i: number) {
    if (!steps.length) return;
    current = Math.max(0, Math.min(steps.length - 1, Math.trunc(i) || 0));
    await tick();
    table?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function keys(e: KeyboardEvent) {
    if (
      !(e.target instanceof Element) ||
      e.target.closest('input,select,textarea') ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey
    )
      return;
    const positions: Record<string, number> = {
      Home: 0,
      End: steps.length - 1,
      ArrowLeft: current - 1,
      ArrowRight: current + 1,
    };
    const i = positions[e.key];
    if (i !== undefined) {
      e.preventDefault();
      go(i);
    }
  }
  function sub(index: number) {
    return String(index).replace(/\d/g, (c) => '₀₁₂₃₄₅₆₇₈₉'[Number(c)]);
  }
  $effect(() => {
    const host = graph;
    if (host && ready) return () => Plotly.purge(host);
    return undefined;
  });
  $effect(() => {
    if (!ready || !graph || !domain) return;
    const host = graph,
      active = step,
      sampler = domain,
      scale = zoom,
      focus = focused,
      list = steps;
    let frame: number;
    function scheduleDraw() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!host.isConnected || !host.clientWidth || !host.clientHeight) return;
        draw(host, active, scale, focus, list, sampler);
      });
    }
    const observer = new ResizeObserver(scheduleDraw);
    observer.observe(host);
    scheduleDraw();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  });
  function draw(
    graph: HTMLDivElement,
    active: Step | undefined,
    scale: number,
    focused: boolean,
    steps: Step[],
    sampler: Domain,
  ) {
    const { x, y, nx, d, n } = active ?? { x: 0, y: 0, nx: 0, d: 0, n: 0 };
    const points = !active ? [-5, 5] : focused ? [x, nx] : [0, ...steps.flatMap((s) => [s.x, s.nx])];
    const lo = Math.min(...points),
      hi = Math.max(...points);
    const margin =
      focused && active ? Math.max((hi - lo) * 0.45, 1e-10 * Math.max(1, abs(x))) : Math.max(1, (hi - lo) * 0.35);
    const left = lo - margin,
      right = hi + margin;
    const { xs, ys, poles } = sampler.sample(left, right);
    const visible = ys.filter((v): v is number => v !== null && Number.isFinite(v)).sort((a, b) => a - b);
    const trim = poles.length ? Math.floor(visible.length * 0.04) : 0;
    const values = focused && active ? [0, y] : [0, y, ...visible.slice(trim, visible.length - trim)];
    const bottom = Math.min(...values),
      top = Math.max(...values);
    const pad = Math.max(
      (top - bottom) * (focused && active ? 0.52 : 0.12),
      focused && Number.isFinite(d) ? abs(d) * margin * 0.5 : 0,
      1e-13,
    );
    const axis = { gridcolor: '#edf0f1', zerolinecolor: '#889da6', automargin: true, nticks: 5 };
    const blue = '#356fd1',
      orange = '#c56b08';
    const traces = [
      {
        x: xs,
        y: ys,
        mode: 'lines',
        connectgaps: false,
        name: 'f(x)',
        line: { color: blue, width: 3 },
        hovertemplate: 'x = %{x:.10g}<br>f(x) = %{y:.7g}<extra></extra>',
      },
      {
        x: [left, right],
        y: [left, right].map((t) => y + d * (t - x)),
        mode: 'lines',
        line: { color: orange, dash: 'dash', width: 2 },
        hoverinfo: 'skip',
      },
      { x: [x, x], y: [0, y], mode: 'lines', line: { color: '#889da6', dash: 'dot' }, hoverinfo: 'skip' },
      {
        x: [x, nx],
        y: [y, 0],
        mode: 'markers',
        marker: { size: 13 * scale, color: [blue, orange], line: { color: 'white', width: 2 } },
        text: ['x' + sub(n), 'x' + sub(n + 1)],
        hovertemplate: '%{text} = %{x:.12g}<extra></extra>',
      },
    ];
    if (!active) traces.splice(1);
    else if (!Number.isFinite(d)) traces.splice(1, 1);
    const label = (u: number, v: number, index: number, color: string, shift: number) => ({
      x: u,
      y: v,
      text: 'x' + sub(index),
      showarrow: false,
      yshift: shift,
      bgcolor: 'rgba(255,255,255,.9)',
      font: { size: 16 * scale, color },
    });
    Plotly.react(
      graph,
      traces,
      {
        width: graph.clientWidth,
        height: graph.clientHeight,
        showlegend: false,
        margin: { l: 42, r: 22, b: 32, t: 16 },
        font: { family: 'system-ui', size: 13 * scale, color: '#526871' },
        xaxis: { ...axis, range: [left, right], nticks: 4 },
        yaxis: { ...axis, range: [bottom - pad, top + pad] },
        shapes: poles.map((p) => ({
          type: 'line',
          xref: 'x',
          yref: 'paper',
          x0: p,
          x1: p,
          y0: 0,
          y1: 1,
          line: { color: '#a33131', dash: 'dot', width: 1 },
        })),
        annotations: !active
          ? []
          : [label(x, y, n, blue, y >= 0 ? 20 : -20), label(nx, 0, n + 1, orange, y >= 0 ? -20 : 20)],
        dragmode: 'zoom',
      },
      { displayModeBar: false, scrollZoom: true, doubleClick: 'reset' },
    ).catch(() => {
      plotError = 'Erro ao desenhar o gráfico.';
    });
  }
</script>

<svelte:window onkeydowncapture={keys} />
<div class="nr" style:--scale={zoom}>
  <div class="result-head" aria-live="polite">
    <select
      aria-label="Método"
      value={adaptive ? 'adaptive' : 'classic'}
      onchange={(e) => {
        adaptive = e.currentTarget.value === 'adaptive';
        calculate('precision');
      }}
    >
      <option value="adaptive">Adaptativo</option><option value="classic">Clássico</option>
    </select>
    {#if solution !== null}
      {@const root = solution}
      <strong>Convergiu</strong> x ≈ {fmt(root, 13)} · |f(x)| = {abs(f(root)).toExponential(2)}
    {:else if domain}
      <span class="aviso" role="status">
        <b>{roots.length ? 'Não convergiu' : 'Nenhuma raiz real encontrada na busca automática'}</b>
        {message}
      </span>
    {:else}<span role="status">{message}</span>{/if}
    <nav aria-label="Iterações">
      <button disabled={!current} onclick={() => go(0)} aria-label="Primeira iteração">⏮︎</button>
      <button disabled={!current} onclick={() => go(current - 1)} aria-label="Iteração anterior">◀︎</button>
      <input
        aria-label="Número da iteração"
        disabled={!steps.length}
        inputmode="numeric"
        value={steps.length ? current + 1 : 0}
        onchange={(e) => {
          go(+e.currentTarget.value - 1);
          e.currentTarget.value = String(current + 1);
        }}
        onkeydown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
      / {steps.length}
      <button
        class="next"
        disabled={current >= steps.length - 1}
        onclick={() => go(current + 1)}
        aria-label="Próxima iteração"
      >
        ▶︎
      </button>
      <button disabled={current >= steps.length - 1} onclick={() => go(steps.length - 1)} aria-label="Última iteração">
        ⏭︎
      </button>
    </nav>
    {#if adaptive && adaptations.length}
      <div class="summary">
        {#each adaptations as [method, i] (method)}
          <button type="button" onclick={() => go(i)}>{method} · iteração {i + 1}</button>
        {/each}
      </div>
    {/if}
  </div>
  <div class="fields" id={parametrosId} hidden={!parametrosAbertos}>
    <label>Função f(x)<input value={expr} oninput={(e) => edit(e.currentTarget.value)} /></label>
    <label>
      Raiz<select
        disabled={roots.length < 2}
        value={selected}
        onchange={(e) => {
          selected = +e.currentTarget.value;
          calculate('root');
        }}
      >
        {#each roots as r, i (r.value)}<option value={i}>≈ {fmt(r.value, 9)}</option>{/each}
      </select>
    </label>
    <div class="guess">
      <span>
        Chute inicial <input
          type="number"
          class="manual"
          aria-label="Chute manual"
          step="any"
          placeholder="Digite x₀"
          onfocus={(e) => e.currentTarget.select()}
          value={manual ?? (guesses.length ? fmt(guesses[index], 10) : '')}
          oninput={(e) => setManual(e.currentTarget.valueAsNumber)}
        />
      </span>
      <input
        type="range"
        min="0"
        aria-label="Chutes sugeridos"
        max={Math.max(0, guesses.length - 1)}
        disabled={guesses.length < 2}
        value={index}
        aria-valuetext={String(guesses[index] ?? '—')}
        oninput={(e) => setIndex(+e.currentTarget.value)}
      />
    </div>
    <label>
      <span>Precisão <output>10<sup>−{power}</sup></output></span>
      <input
        type="range"
        min="1"
        max="12"
        value={power}
        aria-valuetext={'10 elevado a menos ' + power}
        oninput={(e) => {
          power = +e.currentTarget.value;
          calculate('precision');
        }}
      />
    </label>
  </div>
  {#if domain}
    <article>
      <div class="chart">
        <div class="legend">
          <span title={expr}>{expr}</span>{#if step && Number.isFinite(step.d)}<i>Tangente</i>{/if}
          <button disabled={!step} aria-pressed={focused && !!step} onclick={() => (focused = true)}>
            Zoom do passo
          </button>
          <button aria-pressed={!focused || !step} onclick={() => (focused = false)}>Visão geral</button>
        </div>
        <div class="viewport">
          <div class="plot" bind:this={graph}></div>
          {plotError || (!ready ? 'Carregando gráfico…' : '')}
        </div>
      </div>
      {#if step}<div class="details">
          <div class="calc">
            <strong>
              Iteração {current + 1}{#if step.method !== 'Newton'}
                · <span class="adaptation">{step.method}</span>{/if}
            </strong>
            {#if step.method === 'Newton'}
              <div>
                x<sub>{current + 1}</sub> ≈ {fmt(step.x)} −
                <span class="fraction"><span>{fmt(step.y)}</span><span>{fmt(step.d)}</span></span>
              </div>
            {:else if step.detail}<small>{step.detail}</small>{/if}
            <output>x{sub(current + 1)} ≈ {fmt(step.nx, 12)}</output>
          </div>
          <div class="rows" bind:this={table}>
            <table>
              <thead><tr><th>n</th><th>xₙ</th><th>f(xₙ)</th><th>xₙ₊₁</th></tr></thead>
              <tbody>
                {#each steps as s, i (s.n)}
                  <tr aria-current={i === current ? 'step' : undefined}>
                    <td><button onclick={() => go(i)}>{s.n}</button></td>
                    {#each [s.x, s.y, s.nx] as v, column (column)}<td>
                        <button title={String(v)} onclick={() => go(i)}>{fmt(v, 6)}</button>
                      </td>{/each}
                  </tr>{/each}
              </tbody>
            </table>
          </div>
        </div>
      {/if}
    </article>
  {/if}
</div>

<style>
  .nr {
    container-type: inline-size;
    flex: 1;
    overflow: auto;
    display: flex;
    flex-direction: column;
    font-size: 14px;
    color: var(--ink);
    --soft: var(--surface-sunken);
    --blue: var(--accent);
  }
  .result-head,
  .legend,
  nav,
  label span,
  .guess span {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .result-head,
  .fields {
    padding: 8px 16px;
    border-bottom: 1px solid var(--line);
  }
  .aviso {
    flex: 1 1 280px;
    min-width: 0;
    font-size: 13px;
  }
  .aviso b {
    display: block;
    color: var(--danger);
    font-size: 14px;
  }
  .result-head strong,
  output,
  td:last-child button {
    color: var(--blue);
    font-weight: 700;
  }
  .summary {
    flex-basis: 100%;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 12px;
    font-size: 13px;
  }
  .summary button {
    background: var(--accent-soft);
    color: var(--blue);
    font-weight: 700;
    padding: 3px 8px;
  }
  nav {
    margin-left: auto;
    background: var(--soft);
    padding: 3px;
    gap: 4px;
    border-radius: 6px;
  }
  button,
  input,
  select {
    font: inherit;
    color: inherit;
    border: 1px solid var(--line);
    background: var(--panel);
    border-radius: 5px;
    padding: 5px;
    min-width: 0;
  }
  button {
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.35;
    cursor: default;
  }
  button:hover:enabled,
  .next,
  [aria-pressed='true'],
  tr[aria-current],
  tbody tr:hover {
    background: var(--accent-soft);
    color: var(--blue);
  }
  nav input {
    width: 36px;
    text-align: center;
  }
  nav button {
    width: 29px;
  }
  .guess span {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
  }
  .manual {
    width: 120px;
    height: 26px;
    font-weight: 600;
    color: var(--blue);
  }
  .result-head select {
    width: auto;
  }
  .calc small {
    font: calc(14px * var(--scale)) system-ui;
  }
  .fields[hidden] {
    display: none;
  }
  .fields {
    display: grid;
    grid-template-columns: 1.2fr 1fr minmax(225px, 1.4fr) 1fr;
    gap: 14px;
    align-items: end;
    background: var(--soft);
  }
  label,
  .guess {
    display: grid;
    gap: 4px;
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
  }
  label span,
  .guess span {
    justify-content: space-between;
    gap: 3px;
  }
  label output {
    font-size: 16px;
    overflow-wrap: anywhere;
  }
  sup {
    font-size: 0.9em;
    line-height: 0;
  }
  .guess input[type='range'],
  label input,
  select {
    height: 34px;
    width: 100%;
    margin: 0;
    accent-color: var(--blue);
  }
  article {
    flex: 1;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(320px, 40%);
    gap: 12px;
    padding: 12px;
    min-height: 320px;
  }
  .chart,
  .details {
    min-width: 0;
    display: flex;
    flex-direction: column;
    overflow: auto;
  }
  .chart:only-child {
    grid-column: 1/-1;
  }
  .chart {
    border: 1px solid var(--line);
    border-radius: 7px;
  }
  .legend,
  .calc {
    background: var(--soft);
    padding: 9px;
  }
  .legend {
    font-size: 13px;
  }
  .legend span {
    max-width: 40%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--blue);
  }
  .legend i {
    color: #bd6500;
    margin-right: auto;
  }
  .viewport {
    position: relative;
    flex: 1;
    min-height: 190px;
    background: white;
  }
  .plot {
    position: absolute;
    inset: 0;
  }
  /* O tamanho global de ícones (16px) não se aplica às camadas do Plotly. */
  .plot :global(.svg-container > svg.main-svg) {
    width: 100%;
    height: 100%;
    flex: none;
  }
  .calc {
    display: grid;
    gap: 10px;
    font: italic calc(21px * var(--scale)) Georgia;
    overflow-wrap: anywhere;
    border-radius: 7px;
  }
  .calc strong {
    font: 600 calc(14px * var(--scale)) system-ui;
  }
  .adaptation {
    color: var(--blue);
    background: var(--accent-soft);
    padding: 2px 6px;
    border-radius: 4px;
  }
  .calc output {
    font: 600 calc(17px * var(--scale)) monospace;
  }
  .fraction {
    display: inline-grid;
    vertical-align: middle;
    text-align: center;
    font: calc(15px * var(--scale)) monospace;
  }
  .fraction span:first-child {
    border-bottom: 1px solid;
    padding-bottom: 3px;
    margin-bottom: 3px;
  }
  .rows {
    overflow: auto;
    margin-top: 10px;
    min-height: 110px;
    scroll-padding-top: 40px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    text-align: right;
    font: calc(14px * var(--scale)) monospace;
  }
  th {
    position: sticky;
    top: 0;
    background: var(--soft);
    padding: 6px;
  }
  td {
    padding: 0;
    border-bottom: 1px solid var(--line);
  }
  td button {
    background: transparent;
    border: none;
    text-align: right;
    width: 100%;
    padding: 8px 4px;
  }
  @container (max-width:820px) {
    .fields {
      grid-template-columns: 1fr 1fr;
      gap: 6px 12px;
    }
  }
  @container (max-width:739px) {
    article {
      flex: none;
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: 290px auto;
    }
    .rows {
      max-height: 260px;
    }
    .fields,
    .result-head {
      padding: 8px;
    }
  }
</style>
