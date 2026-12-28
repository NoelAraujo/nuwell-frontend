<script lang="ts">
  import { observarTemaGrafo, temaClaro } from './tema';
  let temaGrafo = $state.raw(temaClaro);
  function coresDoGrafo(el: HTMLElement) {
    return observarTemaGrafo(el, (novo) => temaGrafo = novo);
  }
  import { onDestroy } from 'svelte';
  import type { AlgoritmoGrafo, DadosGrafos, VisualGrafo } from './modelo';
  import { ALGORITMOS_GRAFO, PSEUDOCODIGO, quadrosGrafo, compararAlgoritmos } from './quadros';
  import { renderizarGrafoSvg } from './svg';
  import type { MotorGrafo3D } from './motor3d';

  let {
    dados,
    projeto = '',
    etapa = dados.passo,
    estatico = false,
    apresentacao = false,
    ativo = true,
  }: {
    dados: DadosGrafos;
    projeto?: string;
    etapa?: number;
    estatico?: boolean;
    apresentacao?: boolean;
    ativo?: boolean;
  } = $props();

  // Estado transitório da apresentação (nunca suja o deck salvo)
  let algoritmoLocal = $state<AlgoritmoGrafo | null>(null);
  let passoLocal = $state<number | null>(null);
  let reproduzindo = $state(false);
  let velocidadeLocal = $state<number | null>(null);
  let painelDidatico = $state(false);
  let compararAberto = $state(false);
  let algoritmoComparar = $state<AlgoritmoGrafo>('BFS');
  let erroWebGL = $state(false);

  let canvasEl = $state<HTMLCanvasElement>();
  let rotulosEl = $state<HTMLDivElement>();
  let motor = $state.raw<MotorGrafo3D | null>(null);
  let timer: ReturnType<typeof setTimeout> | null = null;

  const algoritmoAtivo = $derived(algoritmoLocal ?? dados.algoritmo);
  const velocidadeAtiva = $derived(velocidadeLocal ?? dados.velocidade ?? 800);
  const dadosExecucao = $derived(
    algoritmoAtivo === dados.algoritmo ? dados : { ...dados, algoritmo: algoritmoAtivo },
  );
  const quadros = $derived(quadrosGrafo(dadosExecucao));
  const passoAtual = $derived(
    Math.max(0, Math.min(quadros.length, passoLocal !== null ? passoLocal : etapa)),
  );
  const quadro = $derived(passoAtual > 0 ? quadros[passoAtual - 1] ?? null : null);
  const comparacao = $derived(
    compararAberto ? compararAlgoritmos(dados, [algoritmoAtivo, algoritmoComparar]) : [],
  );

  // Recalcular / limpar estado transitório quando os dados ou slide mudam
  let assinaturaDados = '';
  $effect(() => {
    const nova = JSON.stringify({
      v: dados.vertices.length,
      a: dados.arestas.length,
      alg: dados.algoritmo,
      o: dados.origem,
      d: dados.destino,
      dir: dados.dirigido,
    });
    if (assinaturaDados && assinaturaDados !== nova) {
      parar();
      passoLocal = null;
      algoritmoLocal = null;
    }
    assinaturaDados = nova;
  });

  // Se o apresentador avançou pelo teclado/slide (etapa mudou), sincroniza com o passo do slide
  let ultimaEtapa: number | null = null;
  $effect(() => {
    const atual = etapa;
    if (ultimaEtapa !== null && atual !== ultimaEtapa) {
      parar();
      passoLocal = null;
    }
    ultimaEtapa = atual;
  });

  // Parar reprodução ao sair do slide
  $effect(() => {
    if (!ativo) parar();
  });

  function parar() {
    reproduzindo = false;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function definirPasso(novo: number) {
    parar();
    passoLocal = Math.max(0, Math.min(quadros.length, novo));
  }

  function iniciarReproducao() {
    parar();
    reproduzindo = true;
    const atual = passoAtual >= quadros.length ? 0 : passoAtual;
    passoLocal = atual + 1;
    agendarProximo();
  }

  function agendarProximo() {
    if (!reproduzindo) return;
    if (passoAtual >= quadros.length) {
      parar();
      return;
    }
    const espera = Math.max(150, 1950 - velocidadeAtiva);
    timer = setTimeout(() => {
      if (!reproduzindo) return;
      if (passoAtual < quadros.length) {
        passoLocal = passoAtual + 1;
        agendarProximo();
      } else {
        parar();
      }
    }, espera);
  }

  const usarWebGL = $derived(!estatico && ativo && !erroWebGL);

  // Carrega Three.js sob demanda apenas quando o bloco está ativo e não é estático/miniatura
  $effect(() => {
    if (!usarWebGL || !canvasEl || !rotulosEl) {
      if (motor) {
        motor.destruir();
        motor = null;
      }
      return;
    }
    let cancelado = false;
    void import('./motor3d').then(({ criarMotorGrafo3D }) => {
      if (cancelado || !canvasEl || !rotulosEl) return;
      const instancia = criarMotorGrafo3D({
        canvas: canvasEl,
        camadaRotulos: rotulosEl,
        projeto,
        editavel: false,
        interativo: apresentacao,
        callbacks: {
          onErroWebGL: () => {
            erroWebGL = true;
          },
        },
      });
      motor = instancia;
    });
    return () => {
      cancelado = true;
      motor?.destruir();
      motor = null;
    };
  });

  $effect(() => {
    if (!motor) return;
    const visual: VisualGrafo | undefined = undefined;
    motor.atualizar(dadosExecucao, {
      quadro,
      tema: temaGrafo,
      visual,
      sincronizarCamera: true,
    });
  });

  onDestroy(() => {
    parar();
    motor?.destruir();
  });

  const svgFallback = $derived(renderizarGrafoSvg(dadosExecucao, { tema: temaGrafo, etapa: passoAtual, quadro }));
</script>

<div
  use:coresDoGrafo
  class="grafos-bloco"
  class:apresentacao
  data-grafos-vertices={dados.vertices.length}
  data-grafos-plano={dados.plano}
>
  {#if usarWebGL}
    <div class="grafos-palco"
      class:com-titulo={Boolean(dados.titulo) && !apresentacao}
      class:com-passo={dados.porEtapas || Boolean(quadro)}
    >
      {#if dados.titulo && !apresentacao}
        <div class="grafos-titulo" title={dados.titulo}>{dados.titulo}</div>
      {/if}

      <canvas class="grafos-canvas" bind:this={canvasEl} aria-label={dados.titulo || algoritmoAtivo}></canvas>
      <div class="grafos-rotulos" bind:this={rotulosEl}></div>

      {#if apresentacao && !estatico}
        <!-- Barra superior flutuante (glass pill), livre do dock de zoom no canto inferior direito -->
        <div class="grafos-topo">
          {#if dados.titulo}
            <div class="grafos-titulo-pill" title={dados.titulo}>{dados.titulo}</div>
          {/if}

          <div class="grafos-barra" role="toolbar" aria-label="Controles da demonstração de grafos">
            <select
              class="grafos-alg"
              aria-label="Algoritmo"
              value={algoritmoAtivo}
              onchange={(e) => {
                parar();
                algoritmoLocal = e.currentTarget.value as AlgoritmoGrafo;
                passoLocal = 0;
              }}
            >
              {#each ALGORITMOS_GRAFO as alg (alg)}<option value={alg}>{alg}</option>{/each}
            </select>

            <span class="grafos-sep" aria-hidden="true"></span>

            <button
              type="button"
              class="grafos-icon-btn"
              class:primario={reproduzindo}
              aria-label={reproduzindo ? 'Pausar' : 'Iniciar'}
              title={reproduzindo ? 'Pausar' : 'Iniciar'}
              onclick={() => (reproduzindo ? parar() : iniciarReproducao())}
            >
              {#if reproduzindo}
                <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <rect x="3" y="2.5" width="3.5" height="11" rx="1" />
                  <rect x="9.5" y="2.5" width="3.5" height="11" rx="1" />
                </svg>
              {:else}
                <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <path d="M4.2 2.6a.8.8 0 0 1 1.2-.7l8.2 5.4a.8.8 0 0 1 0 1.4l-8.2 5.4a.8.8 0 0 1-1.2-.7V2.6Z" />
                </svg>
              {/if}
            </button>

            <button
              type="button"
              class="grafos-icon-btn"
              aria-label="Passo anterior"
              title="Passo anterior"
              disabled={passoAtual <= 0}
              onclick={() => definirPasso(passoAtual - 1)}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M10.5 3.5 6 8l4.5 4.5" />
              </svg>
            </button>

            <span class="grafos-contador" aria-label="Passo atual">{passoAtual}/{quadros.length}</span>

            <button
              type="button"
              class="grafos-icon-btn"
              aria-label="Próximo passo"
              title="Próximo passo"
              disabled={passoAtual >= quadros.length}
              onclick={() => definirPasso(passoAtual + 1)}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M5.5 3.5 10 8l-4.5 4.5" />
              </svg>
            </button>

            <button
              type="button"
              class="grafos-icon-btn"
              aria-label="Reiniciar"
              title="Reiniciar"
              disabled={passoAtual === 0}
              onclick={() => definirPasso(0)}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M3 8a5 5 0 1 0 1.5-3.6L3 6" />
                <path d="M3 2.8V6h3.2" />
              </svg>
            </button>

            <input
              class="grafos-progresso"
              type="range"
              aria-label="Linha do tempo"
              min="0"
              max={quadros.length}
              value={passoAtual}
              oninput={(e) => definirPasso(e.currentTarget.valueAsNumber)}
            />

            <span class="grafos-sep" aria-hidden="true"></span>

            <button
              type="button"
              class="grafos-pill-btn"
              aria-pressed={painelDidatico}
              onclick={() => {
                painelDidatico = !painelDidatico;
                if (painelDidatico) compararAberto = false;
              }}
            >
              Detalhes
            </button>
            <button
              type="button"
              class="grafos-pill-btn"
              aria-pressed={compararAberto}
              onclick={() => {
                compararAberto = !compararAberto;
                if (compararAberto) painelDidatico = false;
              }}
            >
              Comparar
            </button>
            {#if motor}
              <button
                type="button"
                class="grafos-icon-btn"
                aria-label="Centralizar"
                title="Centralizar câmera"
                onclick={() => motor?.enquadrar()}
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
                  <circle cx="8" cy="8" r="3" />
                  <path d="M8 2v2M8 12v2M2 8h2M12 8h2" />
                </svg>
              </button>
            {/if}
          </div>
        </div>

        {#if painelDidatico && quadro}
          <aside class="grafos-popover" aria-label="Detalhes do algoritmo">
            {#if quadro.pending}
              <p class="grafos-fronteira">{quadro.pending}</p>
            {/if}
            <pre class="grafos-pseudo">{#each PSEUDOCODIGO[algoritmoAtivo] as linha, i (i)}<span class:ativa={i === quadro.line}>{linha}
</span>{/each}</pre>
          </aside>
        {/if}

        {#if compararAberto}
          <aside class="grafos-popover grafos-comparar" aria-label="Comparação de algoritmos">
            <label class="grafos-comp-label">
              <span>Comparar com</span>
              <select
                value={algoritmoComparar}
                onchange={(e) => (algoritmoComparar = e.currentTarget.value as AlgoritmoGrafo)}
              >
                {#each ALGORITMOS_GRAFO as alg (alg)}<option value={alg}>{alg}</option>{/each}
              </select>
            </label>
            <table>
              <thead>
                <tr><th>Algoritmo</th><th>Passos</th><th>Visitados</th><th>Resultado</th></tr>
              </thead>
              <tbody>
                {#each comparacao as r, i (i)}
                  <tr>
                    <td><strong>{r.algoritmo}</strong></td>
                    <td>{r.passos}</td>
                    <td>{r.visitados}</td>
                    <td>{r.mensagemFinal}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </aside>
        {/if}
      {/if}

      {#if quadro}
        <div class="grafos-status" class:esquerda={apresentacao} role="status" aria-live="polite">
          <span class="grafos-badge">{algoritmoAtivo}</span>
          <span class="grafos-msg">{quadro.msg}</span>
        </div>
      {/if}
    </div>
  {:else}
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- SVG gerado por renderizarGrafoSvg (svg.ts), que escapa todo texto do usuário -->
    {@html svgFallback}
  {/if}
</div>

<style>
  /* Em slide com rolagem a linha cresce com o conteúdo: sem piso, o grafo ficava com altura zero. */
  :global([data-rolagem]) .grafos-bloco {
    min-height: 180px;
  }

  .grafos-bloco {
    position: relative;
    width: 100%;
    height: 100%;
    /* Num bloco mais baixo que isso, acompanha o bloco: a barra de status era cortada. */
    min-height: min(180px, 100%);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .grafos-palco {
    position: relative;
    flex: 1;
    min-height: 0;
    width: 100%;
    /* Rótulos e título saturam numa fração da altura do bloco, para o zoom não cobrir o grafo. */
    container-type: size;
    --faixa-titulo: 0px;
    --faixa-passo: 0px;
    /* A frase do passo é lida do fundo da sala: acompanha a letra do slide. */
    --letra-passo: max(14px, min(calc(1em * var(--content-scale, 1)), 9cqh));
  }
  .grafos-canvas {
    width: 100%;
    height: 100%;
    display: block;
    touch-action: none;
  }
  .grafos-rotulos {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: hidden;
  }
  /* O título ocupa uma faixa própria: por cima do grafo, os vértices do topo o cobriam. */
  .com-titulo {
    --faixa-titulo: calc(14px + 1.4 * min(0.95em * var(--content-scale, 1), 11cqh));
  }
  /* A frase do passo também: reservada desde o começo, o grafo não pula no primeiro clique. */
  .com-passo {
    --faixa-passo: calc(16px + 1.9 * var(--letra-passo));
  }
  .com-titulo .grafos-canvas,
  .com-titulo .grafos-rotulos,
  .com-passo .grafos-canvas,
  .com-passo .grafos-rotulos {
    position: absolute;
    inset: var(--faixa-titulo) 0 auto;
    height: calc(100% - var(--faixa-titulo) - var(--faixa-passo));
  }
  .grafos-rotulos :global(.grafo-rotulo-v),
  .grafos-rotulos :global(.grafo-rotulo-p) {
    position: absolute;
    transform: translate(-50%, -50%);
    white-space: nowrap;
    font-weight: 700;
    line-height: 1.15;
    padding: 2px 6px;
    border-radius: 5px;
    font-size: min(calc(0.72em * var(--content-scale, 1)), 10cqh);
    background: color-mix(in srgb, var(--panel, #ffffff) 86%, transparent);
    color: var(--ink, #152443);
    box-shadow: 0 1px 4px rgba(15, 23, 42, 0.14);
  }
  .grafos-rotulos :global(.grafo-rotulo-p) {
    font-size: min(calc(0.64em * var(--content-scale, 1)), 9cqh);
    font-weight: 600;
  }
  .grafos-rotulos :global(.ativo) {
    outline: 1.5px solid #f59e0b;
  }
  .grafos-titulo {
    position: absolute;
    top: 8px;
    left: 50%;
    transform: translateX(-50%);
    pointer-events: none;
    font-weight: 700;
    font-size: min(calc(0.95em * var(--content-scale, 1)), 11cqh);
    padding: 3px 12px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--slide-bg-papel, var(--panel, #ffffff)) 80%, transparent);
    max-width: 90%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Controles flutuantes no topo do bloco (estilo glass pill harmonizado com o dock do Nuwell) */
  .grafos-topo {
    position: absolute;
    top: 10px;
    left: 12px;
    right: 12px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    pointer-events: none;
  }
  .grafos-titulo-pill {
    pointer-events: auto;
    font-size: 13px;
    font-weight: 600;
    line-height: 1.2;
    padding: 6px 12px;
    border-radius: 999px;
    color: var(--ink, #1e293b);
    background: color-mix(in srgb, var(--panel, #ffffff) 86%, transparent);
    border: 1px solid color-mix(in srgb, var(--line, #cbd5e1) 70%, transparent);
    backdrop-filter: blur(12px);
    box-shadow: 0 4px 14px rgba(15, 23, 42, 0.08);
    max-width: 320px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .grafos-barra {
    pointer-events: auto;
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 6px;
    border-radius: 999px;
    font-size: 12px;
    color: var(--ink, #1e293b);
    background: color-mix(in srgb, var(--panel, #ffffff) 88%, transparent);
    border: 1px solid color-mix(in srgb, var(--line, #cbd5e1) 75%, transparent);
    backdrop-filter: blur(12px);
    box-shadow: 0 4px 18px rgba(15, 23, 42, 0.1);
  }
  .grafos-alg {
    appearance: auto;
    border: 0;
    background: transparent;
    color: inherit;
    font-size: 12px;
    font-weight: 600;
    padding: 3px 6px 3px 8px;
    border-radius: 999px;
    min-height: 26px;
    cursor: pointer;
  }
  .grafos-alg:hover {
    background: color-mix(in srgb, var(--ink, #1e293b) 7%, transparent);
  }
  .grafos-alg:focus-visible {
    outline: 2px solid var(--accent, #3b82f6);
    outline-offset: 1px;
  }
  .grafos-sep {
    width: 1px;
    height: 16px;
    margin: 0 2px;
    background: color-mix(in srgb, var(--line, #94a3b8) 60%, transparent);
  }
  .grafos-icon-btn,
  .grafos-pill-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 0;
    background: transparent;
    color: inherit;
    min-height: 26px;
    border-radius: 999px;
    cursor: pointer;
    transition: background-color 120ms ease, color 120ms ease;
  }
  .grafos-icon-btn {
    width: 26px;
    height: 26px;
    padding: 0;
  }
  .grafos-pill-btn {
    padding: 0 10px;
    font-size: 12px;
    font-weight: 500;
  }
  .grafos-icon-btn:hover:not(:disabled),
  .grafos-pill-btn:hover:not(:disabled) {
    background: color-mix(in srgb, var(--ink, #1e293b) 8%, transparent);
  }
  .grafos-icon-btn:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .grafos-icon-btn.primario,
  .grafos-pill-btn[aria-pressed='true'] {
    background: color-mix(in srgb, var(--accent, #3b82f6) 16%, transparent);
    color: var(--accent, #3b82f6);
    font-weight: 600;
  }
  .grafos-contador {
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    font-weight: 600;
    color: var(--muted, #64748b);
    padding: 0 4px;
    min-width: 34px;
    text-align: center;
  }
  .grafos-progresso {
    width: 84px;
    height: 4px;
    margin: 0 4px;
    accent-color: var(--accent, #3b82f6);
    cursor: pointer;
  }

  /* Painel flutuante didático (pseudocódigo / fila / comparação) no topo direito */
  .grafos-popover {
    position: absolute;
    top: 54px;
    right: 12px;
    width: min(400px, calc(100% - 24px));
    max-height: min(260px, calc(100% - 110px));
    overflow: auto;
    padding: 10px 12px;
    border-radius: 12px;
    font-size: 12px;
    color: var(--ink, #1e293b);
    background: color-mix(in srgb, var(--panel, #ffffff) 94%, transparent);
    border: 1px solid color-mix(in srgb, var(--line, #cbd5e1) 75%, transparent);
    backdrop-filter: blur(14px);
    box-shadow: 0 10px 28px rgba(15, 23, 42, 0.14);
  }
  .grafos-fronteira {
    margin: 0 0 8px;
    font-weight: 600;
    font-size: 12px;
    color: var(--accent, #3b82f6);
  }
  .grafos-pseudo {
    margin: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11.5px;
    line-height: 1.45;
    white-space: pre-wrap;
  }
  .grafos-pseudo span.ativa {
    display: inline-block;
    width: 100%;
    padding: 1px 5px;
    margin: 0 -5px;
    background: color-mix(in srgb, #f59e0b 24%, transparent);
    border-radius: 4px;
    font-weight: 700;
  }
  .grafos-comp-label {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 8px;
    font-weight: 600;
  }
  .grafos-comp-label select {
    font-size: 12px;
    padding: 3px 8px;
    border-radius: 6px;
    border: 1px solid var(--line, #cbd5e1);
    background: var(--panel, #ffffff);
  }
  .grafos-comparar table {
    width: 100%;
    border-collapse: collapse;
    font-size: 11.5px;
  }
  .grafos-comparar th,
  .grafos-comparar td {
    text-align: left;
    padding: 4px 6px;
    border-bottom: 1px solid color-mix(in srgb, var(--line, #cbd5e1) 60%, transparent);
  }

  /* Pílula de status na base à esquerda (longe do dock de zoom no canto inferior direito) */
  .grafos-status {
    position: absolute;
    bottom: 8px;
    left: 50%;
    transform: translateX(-50%);
    pointer-events: none;
    display: inline-flex;
    align-items: center;
    gap: 0.5em;
    font-size: var(--letra-passo);
    line-height: 1.25;
    padding: 0.25em 0.7em;
    border-radius: 1em;
    color: var(--ink, #1e293b);
    background: color-mix(in srgb, var(--panel, #ffffff) 90%, transparent);
    border: 1px solid color-mix(in srgb, var(--line, #cbd5e1) 70%, transparent);
    backdrop-filter: blur(10px);
    box-shadow: 0 4px 14px rgba(15, 23, 42, 0.08);
    width: max-content;
    /* À direita fica o dock de zoom; frase longa quebra a linha em vez de sumir. */
    max-width: max(60%, calc(100% - 380px));
  }
  .grafos-status.esquerda {
    left: 14px;
    transform: none;
  }
  .grafos-badge {
    font-size: 0.78em;
    font-weight: 700;
    padding: 0.12em 0.6em;
    border-radius: 999px;
    background: color-mix(in srgb, var(--accent, #3b82f6) 15%, transparent);
    /* O destaque puro some no fundo escuro. */
    color: color-mix(in srgb, var(--accent, #3b82f6) 55%, var(--ink, #1e293b));
  }
  .grafos-msg {
    font-weight: 600;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .grafos-bloco :global(svg.grafos text) {
    font-family: system-ui, sans-serif;
    fill: currentColor;
  }
</style>
