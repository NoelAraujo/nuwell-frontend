<script lang="ts">
  import { faixasDeCalor, type MapaGrafo } from './sequenciaGrafo';

  interface Props {
    mapa: MapaGrafo;
    /** id do vértice → quantos alunos o marcaram. */
    acessos: ReadonlyMap<string, number>;
    /** Respostas enviadas: o topo da escala. */
    total: number;
    titulo: string;
    legenda: string;
    rotuloEscala: string;
  }
  let { mapa, acessos, total, titulo, legenda, rotuloEscala }: Props = $props();

  const RAIO = 34;
  const faixas = $derived(faixasDeCalor(total));
  /** Zero não tem tom: o vértice fica vazio. */
  const tom = (n: number) => (n ? faixas.find((faixa) => n <= faixa.ate)?.tom : undefined);
  const area = $derived.by(() => {
    const xs = mapa.v.map((v) => v.x);
    const ys = mapa.v.map((v) => v.y);
    const margem = 56;
    const x = Math.min(...xs) - margem;
    const y = Math.min(...ys) - margem;
    return { x, y, largura: Math.max(...xs) - x + margem, altura: Math.max(...ys) - y + margem };
  });
</script>

<figure class="calor" data-mapa-de-calor>
  <figcaption><strong>{titulo}</strong> <span>{legenda}</span></figcaption>
  <svg
    viewBox="{area.x} {area.y} {area.largura} {area.altura}"
    style:aspect-ratio="{area.largura} / {area.altura}"
    role="img"
    aria-label="{titulo}: {mapa.v.map((v) => `${v.rotulo} ${acessos.get(v.id) ?? 0}`).join(', ')}"
  >
    {#each mapa.a as [de, para], i (i)}
      <line x1={mapa.v[de]!.x} y1={mapa.v[de]!.y} x2={mapa.v[para]!.x} y2={mapa.v[para]!.y} />
    {/each}
    {#each mapa.v as v (v.id)}
      {@const n = acessos.get(v.id) ?? 0}
      <g data-calor={v.id} data-acessos={n} data-tom={tom(n)}>
        <circle cx={v.x} cy={v.y} r={RAIO} />
        <text x={v.x} y={v.y}>{v.rotulo}</text>
        {#if n}
          <circle class="selo" cx={v.x + RAIO - 6} cy={v.y - RAIO + 6} r="17" />
          <text class="selo-numero" x={v.x + RAIO - 6} y={v.y - RAIO + 6}>{n}</text>
        {/if}
      </g>
    {/each}
  </svg>
  <div class="escala">
    <span>{rotuloEscala}</span>
    <ul>
      <li><i></i>0</li>
      {#each faixas as faixa (faixa.de)}
        <li><i data-tom={faixa.tom}></i>{faixa.de === faixa.ate ? faixa.de : `${faixa.de}–${faixa.ate}`}</li>
      {/each}
    </ul>
  </div>
</figure>

<style>
  /* Mesmo cartão dos outros blocos do monitor. */
  .calor {
    display: flex;
    flex-direction: column;
    flex: none;
    gap: 8px;
    margin: 0;
    padding: 8px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
  }
  /*
   * Degraus derivados da cor de destaque (`--accent`, escolhida nas configurações globais). Só o matiz
   * e a saturação vêm dela; a claridade de cada degrau é fixa, então o texto continua legível com
   * qualquer destaque. No tema claro, mais alunos = mais escuro; no escuro, mais claro.
   */
  [data-tom='0'] {
    --tom: oklch(from var(--accent) 0.92 calc(c * 0.25) h);
    --tinta: #111;
  }
  [data-tom='1'] {
    --tom: oklch(from var(--accent) 0.83 calc(c * 0.55) h);
    --tinta: #111;
  }
  [data-tom='2'] {
    --tom: oklch(from var(--accent) 0.73 calc(c * 0.85) h);
    --tinta: #111;
  }
  [data-tom='3'] {
    --tom: oklch(from var(--accent) 0.54 c h);
    --tinta: #fff;
  }
  [data-tom='4'] {
    --tom: oklch(from var(--accent) 0.4 calc(c * 0.9) h);
    --tinta: #fff;
  }
  :global(html[data-theme='dark']) [data-tom='0'] {
    --tom: oklch(from var(--accent) 0.32 calc(c * 0.35) h);
    --tinta: #fff;
  }
  :global(html[data-theme='dark']) [data-tom='1'] {
    --tom: oklch(from var(--accent) 0.42 calc(c * 0.65) h);
    --tinta: #fff;
  }
  :global(html[data-theme='dark']) [data-tom='2'] {
    --tom: oklch(from var(--accent) 0.52 calc(c * 0.9) h);
    --tinta: #fff;
  }
  :global(html[data-theme='dark']) [data-tom='3'] {
    --tom: oklch(from var(--accent) 0.71 c h);
    --tinta: #111;
  }
  :global(html[data-theme='dark']) [data-tom='4'] {
    --tom: oklch(from var(--accent) 0.85 calc(c * 0.75) h);
    --tinta: #111;
  }
  figcaption span,
  .escala {
    color: var(--muted);
    font-size: 0.88em;
  }
  svg {
    display: block;
    flex: none;
    width: 100%;
    height: auto;
    min-height: 180px;
    background: var(--panel);
  }
  line {
    stroke: var(--line);
    stroke-width: 3;
  }
  circle {
    fill: var(--tom, var(--panel));
    stroke: var(--muted);
    stroke-width: 3;
  }
  g:not([data-tom]) > circle {
    stroke-dasharray: 8 6;
  }
  text {
    fill: var(--tinta, var(--ink));
    font-size: 28px;
    font-weight: 800;
    text-anchor: middle;
    dominant-baseline: central;
  }
  .selo {
    fill: var(--ink);
    stroke: var(--panel);
    stroke-width: 2;
  }
  .selo-numero {
    fill: var(--panel);
    font-size: 20px;
  }
  .escala,
  .escala ul {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
  }
  .escala ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .escala li {
    display: flex;
    align-items: center;
    gap: 5px;
    font-variant-numeric: tabular-nums;
  }
  .escala i {
    width: 14px;
    height: 14px;
    border: 1px solid var(--muted);
    border-radius: var(--radius-xs);
    background: var(--tom, var(--panel));
  }
  .escala i:not([data-tom]) {
    border-style: dashed;
  }
</style>
