<script lang="ts">
  import EnunciadoAluno from './EnunciadoAluno.svelte';
  import { escreverSequencia, lerSequencia, type MapaGrafo } from '../sequenciaGrafo';

  interface Props {
    mapa: MapaGrafo;
    /** Enunciado já sem o desenho do grafo. */
    html?: string;
    texto?: string;
    /** Sequência já enviada, recuperada do servidor ao recarregar a página. */
    textoInicial?: string;
    enviado?: boolean;
    enviando?: boolean;
    erro?: string | null;
    finalizada?: boolean;
    pausada?: boolean;
    onenviar: (texto: string, imagem: null) => void;
  }
  let {
    mapa,
    html = '',
    texto = '',
    textoInicial = '',
    enviado = false,
    enviando = false,
    erro = null,
    finalizada = false,
    pausada = false,
    onenviar,
  }: Props = $props();

  // `mapa` é um objeto novo a cada atualização do servidor. Derivar do id (texto) evita apagar os toques do aluno.
  const inicio = $derived(mapa.inicio ?? '');
  const fixos = $derived(inicio ? 1 : 0);
  let marcados = $derived(textoInicial ? lerSequencia(textoInicial) : inicio ? [inicio] : []);
  const bloqueado = $derived(finalizada || enviando);
  const nome = (id: string) => mapa.v.find((v) => v.id === id)?.rotulo ?? id;

  function tocar(id: string) {
    if (bloqueado || marcados.includes(id)) return;
    marcados = [...marcados, id];
  }
  const desfazer = () => {
    if (marcados.length > fixos) marcados = marcados.slice(0, -1);
  };

  const RAIO = 34;
  /** Encurta a aresta para ela encostar na borda do vértice (a seta não fica escondida). */
  function linha(de: number, para: number) {
    const u = mapa.v[de]!;
    const v = mapa.v[para]!;
    const d = Math.hypot(v.x - u.x, v.y - u.y) || 1;
    const corte = (RAIO + 2) / d;
    return {
      x1: u.x + (v.x - u.x) * corte,
      y1: u.y + (v.y - u.y) * corte,
      x2: v.x - (v.x - u.x) * corte,
      y2: v.y - (v.y - u.y) * corte,
    };
  }
  const area = $derived.by(() => {
    const xs = mapa.v.map((v) => v.x);
    const ys = mapa.v.map((v) => v.y);
    const margem = 56;
    const x = Math.min(...xs) - margem;
    const y = Math.min(...ys) - margem;
    return { x, y, largura: Math.max(...xs) - x + margem, altura: Math.max(...ys) - y + margem };
  });
</script>

<section class="sequencia" aria-live="polite">
  <div class="sequencia-enunciado"><EnunciadoAluno {html} {texto} /></div>

  <svg
    class="sequencia-grafo"
    viewBox="{area.x} {area.y} {area.largura} {area.altura}"
    style:aspect-ratio="{area.largura} / {area.altura}"
    role="group" aria-label="Grafo: toque nos vértices em ordem">
    <defs>
      <marker id="seq-seta" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
        <path d="M0 0 10 5 0 10Z" fill="var(--muted)" />
      </marker>
    </defs>
    {#each mapa.a as [de, para, peso], i (i)}
      {@const l = linha(de, para)}
      <line {...l} class="sequencia-aresta" marker-end={mapa.dirigido ? 'url(#seq-seta)' : undefined} />
      {#if peso !== undefined}
        <text class="sequencia-peso" x={(l.x1 + l.x2) / 2} y={(l.y1 + l.y2) / 2 - 6}>{peso}</text>
      {/if}
    {/each}
    {#each mapa.v as v (v.id)}
      {@const passo = marcados.indexOf(v.id) + 1}
      <g
        class="sequencia-vertice"
        class:is-marcado={passo > 0}
        data-vertice={v.id}
        role="button"
        tabindex={bloqueado ? -1 : 0}
        aria-label={passo ? `${v.rotulo}, marcado na posição ${passo}` : v.rotulo}
        aria-pressed={passo > 0}
        aria-disabled={bloqueado}
        onclick={() => tocar(v.id)}
        onkeydown={(evento) => {
          if (evento.key === 'Enter' || evento.key === ' ') {
            evento.preventDefault();
            tocar(v.id);
          }
        }}
      >
        <circle cx={v.x} cy={v.y} r={RAIO} />
        <text x={v.x} y={v.y}>{v.rotulo}</text>
        {#if passo}
          <circle class="sequencia-selo" cx={v.x + RAIO - 6} cy={v.y - RAIO + 6} r="17" />
          <text class="sequencia-ordem" x={v.x + RAIO - 6} y={v.y - RAIO + 6}>{passo}</text>
        {/if}
      </g>
    {/each}
  </svg>

  <p class="sequencia-trilha" data-trilha>
    {marcados.length ? escreverSequencia(marcados.map(nome)) : 'Toque no primeiro vértice.'}
  </p>

  {#if finalizada}
    <p class="sequencia-resultado" data-resultado={enviado ? 'enviada' : 'sem-resposta'}>
      {enviado
        ? 'Atividade encerrada. Sua resposta foi enviada ao professor.'
        : 'Atividade encerrada. Você não enviou resposta.'}
    </p>
  {:else}
    <div class="sequencia-acoes">
      <button type="button" data-desfazer disabled={bloqueado || marcados.length <= fixos} onclick={desfazer}>
        Desfazer o último toque
      </button>
      <button
        type="button"
        class="sequencia-enviar"
        disabled={marcados.length <= fixos || enviando || pausada}
        onclick={() => onenviar(escreverSequencia(marcados), null)}
      >
        {enviando ? 'Enviando…' : enviado ? 'Reenviar resposta' : 'Enviar resposta'}
      </button>
    </div>
    {#if erro}<p class="sequencia-erro" role="alert">{erro}</p>{/if}
    {#if enviado && !enviando}<p class="sequencia-resultado" data-resultado="enviada">
        Resposta enviada. Você pode reenviar até o professor encerrar.
      </p>{/if}
  {/if}
</section>

<style>
  .sequencia {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: min(100%, 640px);
    margin-inline: auto;
    padding: 16px;
    box-sizing: border-box;
  }
  .sequencia-enunciado {
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--panel);
  }
  .sequencia-grafo {
    display: block;
    flex: none;
    width: 100%;
    height: auto;
    min-height: 180px;
    max-height: 55vh;
    border: 2px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--panel);
    touch-action: manipulation;
    user-select: none;
  }
  .sequencia-aresta {
    stroke: var(--muted);
    stroke-width: 3;
    stroke-linecap: round;
  }
  .sequencia-peso {
    fill: var(--ink);
    font-size: 22px;
    font-weight: 700;
    text-anchor: middle;
  }
  .sequencia-vertice {
    cursor: pointer;
    outline: none;
  }
  .sequencia-vertice[aria-disabled='true'] {
    cursor: default;
  }
  .sequencia-vertice circle {
    fill: var(--panel);
    stroke: var(--accent);
    stroke-width: 3;
  }
  .sequencia-vertice text {
    fill: var(--ink);
    font-size: 28px;
    font-weight: 800;
    text-anchor: middle;
    dominant-baseline: central;
  }
  .sequencia-vertice.is-marcado > circle:first-child {
    fill: var(--accent);
  }
  .sequencia-vertice.is-marcado > text:first-of-type {
    fill: #fff;
  }
  .sequencia-vertice .sequencia-selo {
    fill: var(--ink);
    stroke: var(--panel);
    stroke-width: 2;
  }
  .sequencia-vertice .sequencia-ordem {
    fill: var(--panel);
    font-size: 20px;
  }
  .sequencia-vertice:focus-visible > circle:first-child {
    stroke-width: 6;
  }
  .sequencia-trilha {
    margin: 0;
    min-height: 1.5em;
    text-align: center;
    font-weight: 700;
    overflow-wrap: anywhere;
  }
  .sequencia-acoes {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .sequencia-acoes button {
    min-height: 44px;
    padding: 8px 18px;
    border-radius: var(--radius-md);
    border: 1px solid var(--line);
    background: var(--panel);
    color: var(--ink);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .sequencia-acoes .sequencia-enviar {
    min-height: 52px;
    border-color: var(--accent);
    background: var(--accent);
    color: #fff;
  }
  .sequencia-acoes button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .sequencia-erro {
    margin: 0;
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    border: 1px solid color-mix(in srgb, var(--danger) 45%, transparent);
    background: color-mix(in srgb, var(--danger) 10%, transparent);
  }
  .sequencia-resultado {
    margin: 0;
    text-align: center;
    font-weight: 600;
    color: var(--muted);
  }
</style>
