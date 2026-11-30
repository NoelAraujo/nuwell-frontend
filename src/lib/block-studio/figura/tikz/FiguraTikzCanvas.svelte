<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import type { Figura, Camera, Vetor3 } from '../../../tikz/proprio/modelo.ts';
  import {
    renderizarImagemFigura,
    type ImagemFiguraTikz,
    type QuadroImagemFigura,
  } from '../../../tikz/proprio/imagem.ts';
  import { identidadeFiguraDoContainer } from '../../../tikz/proprio/identidade.ts';
  import { orbitarCamera } from '../../../tikz/proprio/orbita.ts';
  import { limitesDaFigura } from '../../../tikz/proprio/compilador.ts';
  import { projetarElementos, selecionarNaImagem, deslocamentoNaVista } from './projecao.ts';

  let {
    figura,
    selecionados = [],
    onselecionar,
    oniniciargesto,
    onmover,
    onfinalizargesto,
    oncamera,
    label = 'Editor de elementos da figura',
    interactive = true,
  } = $props<{
    figura: Figura;
    selecionados?: string[];
    onselecionar: (id: string | null, aditivo: boolean) => void;
    oniniciargesto: () => void;
    onmover: (delta: Vetor3) => void;
    onfinalizargesto: () => void;
    oncamera: (camera: Camera) => void;
    label?: string;
    interactive?: boolean;
  }>();
  let host = $state<HTMLDivElement>();
  let imagem = $state<ImagemFiguraTikz | null>(null);
  let erro = $state('');
  let desenhando = $state(false);
  let modoVista = $state(false);
  let quadro: QuadroImagemFigura | undefined;
  let versao = 0;
  let controller: AbortController | undefined;
  let ponteiro = -1;
  let anterior = { x: 0, y: 0 };
  let acumulado = { x: 0, y: 0 };
  let raf = 0;
  let gestual = false;
  let girando = false;
  /** O gesto começou no fundo (3D): gira a vista; sem arrasto, é um clique que limpa a seleção. */
  let doFundo = false;
  let percorrido = 0;
  /** Elemento sob o ponteiro: mostra o que o clique vai pegar e escolhe o cursor. */
  let sobre = $state<string | null>(null);
  let emGesto = $state<'mover' | 'girar' | null>(null);
  let escalaGesto = 1;
  let pendente: { modelo: Figura; resolucao: number; reset: boolean } | null = null;
  let filaAtiva = false;
  let encerrado = false;

  const alvos = $derived(imagem ? projetarElementos(figura, imagem) : []);
  const ativos = $derived(alvos.filter((a) => selecionados.includes(a.id)));
  const clone = <T,>(valor: T): T => JSON.parse(JSON.stringify(valor)) as T;

  function pedirImagem(modelo: Figura, resolucao = 2, reset = false) {
    pendente = { modelo: clone(modelo), resolucao, reset };
    if (!filaAtiva) void processar();
  }
  async function processar() {
    filaAtiva = true;
    while (pendente && !encerrado) {
      const atual = pendente;
      pendente = null;
      const v = ++versao;
      controller?.abort();
      controller = new AbortController();
      if (!host) break;
      desenhando = true;
      try {
        const identidade = identidadeFiguraDoContainer(host);
        const nova = await renderizarImagemFigura(atual.modelo, identidade, {
          resolucao: atual.resolucao,
          quadro: atual.reset ? undefined : quadro,
          signal: controller.signal,
        });
        if (encerrado || v !== versao) continue;
        await tick();
        if (encerrado || v !== versao) continue;
        imagem = nova;
        if (!quadro || atual.reset) quadro = clone(nova.quadro);
        erro = '';
      } catch (cause) {
        if (!encerrado && !(cause instanceof Error && cause.name === 'AbortError'))
          erro = cause instanceof Error ? cause.message : 'Não foi possível desenhar a figura.';
      } finally {
        desenhando = false;
      }
    }
    filaAtiva = false;
  }

  $effect(() => {
    const modelo = figura;
    const elemento = host;
    // Ler a geometria explicitamente observa alterações sem assinar estados de imagem.
    const copia = clone(modelo);
    if (elemento) untrack(() => pedirImagem(copia, gestual ? 1 : 2));
  });

  function pontoLocal(evento: PointerEvent) {
    if (!host || !imagem) return { x: 0, y: 0, escala: 1 };
    const rect = host.getBoundingClientRect();
    const escala = Math.min(rect.width / imagem.largura, rect.height / imagem.altura);
    return {
      x: (evento.clientX - rect.left - (rect.width - imagem.largura * escala) / 2) / escala,
      y: (evento.clientY - rect.top - (rect.height - imagem.altura * escala) / 2) / escala,
      escala,
    };
  }
  function iniciar(evento: PointerEvent) {
    if (!interactive || !imagem || evento.button !== 0 || (evento.target as Element).closest('button')) return;
    evento.preventDefault();
    evento.stopPropagation();
    host?.focus({ preventScroll: true });
    const p = pontoLocal(evento);
    girando = figura.dimensao === 3 && (modoVista || evento.altKey);
    doFundo = false;
    percorrido = 0;
    if (!girando) {
      const id = selecionarNaImagem(alvos, p.x, p.y, 8 / Math.max(p.escala, 0.001));
      if (id) {
        if (!selecionados.includes(id) || evento.shiftKey) onselecionar(id, evento.shiftKey);
      }
      // Em 3D, arrastar o fundo gira a vista: não é preciso trocar de modo para olhar de outro lado.
      else if (figura.dimensao === 3 && !evento.shiftKey) {
        girando = true;
        doFundo = true;
      } else {
        onselecionar(null, evento.shiftKey);
        return;
      }
    }
    sobre = null;
    emGesto = girando ? 'girar' : 'mover';
    gestual = true;
    ponteiro = evento.pointerId;
    escalaGesto = Math.max(p.escala, 0.001);
    anterior = { x: evento.clientX, y: evento.clientY };
    acumulado = { x: 0, y: 0 };
    host?.setPointerCapture(ponteiro);
    oniniciargesto();
  }
  function descarregarMovimento() {
    if (!imagem || !gestual) return;
    const { x, y } = acumulado;
    acumulado = { x: 0, y: 0 };
    if (!x && !y) return;
    if (girando) oncamera(orbitarCamera(figura.camera, x, y));
    else onmover(deslocamentoNaVista(figura, imagem, x / escalaGesto, y / escalaGesto));
  }
  function mover(evento: PointerEvent) {
    if (!gestual) {
      if (!interactive || !imagem || (evento.target as Element).closest('button')) {
        sobre = null;
        return;
      }
      const p = pontoLocal(evento);
      sobre =
        figura.dimensao === 3 && modoVista ? null : selecionarNaImagem(alvos, p.x, p.y, 8 / Math.max(p.escala, 0.001));
      return;
    }
    if (evento.pointerId !== ponteiro) return;
    percorrido += Math.abs(evento.clientX - anterior.x) + Math.abs(evento.clientY - anterior.y);
    evento.preventDefault();
    evento.stopPropagation();
    acumulado.x += evento.clientX - anterior.x;
    acumulado.y += evento.clientY - anterior.y;
    anterior = { x: evento.clientX, y: evento.clientY };
    if (!raf)
      raf = requestAnimationFrame(() => {
        raf = 0;
        descarregarMovimento();
      });
  }
  function terminar(evento?: PointerEvent) {
    if (!gestual || (evento && evento.pointerId !== ponteiro)) return;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    descarregarMovimento();
    const id = ponteiro;
    ponteiro = -1;
    gestual = false;
    emGesto = null;
    if (doFundo && percorrido < 4) onselecionar(null, false);
    doFundo = false;
    if (host?.hasPointerCapture(id)) host.releasePointerCapture(id);
    onfinalizargesto();
    pedirImagem(figura, 2);
  }
  function teclado(evento: KeyboardEvent) {
    if (!interactive) return;
    if (evento.key === 'Escape') {
      if (selecionados.length) {
        evento.preventDefault();
        evento.stopPropagation();
        onselecionar(null, false);
      }
      return;
    }
    if (evento.key === 'Home') {
      evento.preventDefault();
      evento.stopPropagation();
      enquadrar();
      return;
    }
    const direcoes: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const direcao = direcoes[evento.key];
    if (!direcao) return;
    evento.preventDefault();
    evento.stopPropagation();
    if (modoVista && figura.dimensao === 3) oncamera(orbitarCamera(figura.camera, direcao[0] * 20, direcao[1] * 20));
    else if (selecionados.length) {
      const passo = evento.shiftKey ? 0.5 : evento.ctrlKey || evento.metaKey ? 0.01 : 0.1;
      onmover([direcao[0] * passo, -direcao[1] * passo, 0]);
    }
  }
  function enquadrar() {
    if (figura.dimensao === 3) {
      const limites = limitesDaFigura(figura),
        alvo = limites.centro as Vetor3;
      const offset = (figura.camera.posicao as Vetor3).map(
        (v: number, i: number) => v - (figura.camera.alvo as Vetor3)[i],
      );
      const n = Math.hypot(...offset) || 1,
        dist = Math.max(3, limites.diagonal * 2.2);
      oncamera({
        alvo: [...alvo],
        posicao: alvo.map((v, i) => v + (offset[i] / n) * dist) as Vetor3,
        cima: [...figura.camera.cima],
      });
    }
    quadro = undefined;
    pedirImagem(figura, 2, true);
  }
  onMount(() => {
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') terminar();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      encerrado = true;
      versao++;
      controller?.abort();
      if (raf) cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  });
</script>

<!-- O canvas gráfico oferece seleção e movimento pelo teclado; um botão não representa estas operações. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class="tikz-editor-viewport"
  bind:this={host}
  role="application"
  tabindex="0"
  data-cursor={emGesto ?? (sobre ? 'elemento' : figura.dimensao === 3 ? 'fundo-3d' : null)}
  onpointerleave={() => {
    sobre = null;
  }}
  aria-label={`${label}. Clique para selecionar, Shift para seleção múltipla e use as setas para mover.`}
  onpointerdown={iniciar}
  onpointermove={mover}
  onpointerup={terminar}
  onpointercancel={terminar}
  onlostpointercapture={() => terminar()}
  onkeydown={teclado}
>
  {#if imagem}
    <img src={imagem.png} alt={label} draggable="false" />
    <svg class="tikz-editor-selection" viewBox={`0 0 ${imagem.largura} ${imagem.altura}`} aria-hidden="true">
      {#each alvos.filter((a) => a.id === sobre && !selecionados.includes(a.id)) as alvo (alvo.id)}
        <rect
          class="sobre"
          x={alvo.bounds.x - 4}
          y={alvo.bounds.y - 4}
          width={Math.max(alvo.bounds.largura + 8, 8)}
          height={Math.max(alvo.bounds.altura + 8, 8)}
          vector-effect="non-scaling-stroke"
        />
      {/each}
      {#each ativos as alvo (alvo.id)}
        <rect
          x={alvo.bounds.x - 4}
          y={alvo.bounds.y - 4}
          width={Math.max(alvo.bounds.largura + 8, 8)}
          height={Math.max(alvo.bounds.altura + 8, 8)}
          vector-effect="non-scaling-stroke"
        />
      {/each}
    </svg>
  {:else}<p role="status">Preparando figura…</p>{/if}
  <div class="tikz-editor-view-tools" aria-label="Vista da figura">
    {#if figura.dimensao === 3}<button
        type="button"
        aria-pressed={modoVista}
        title={modoVista
          ? 'Ligado: todo arraste gira a vista. Clique para voltar a mover elementos.'
          : 'Faz todo arraste girar a vista, mesmo sobre um elemento'}
        onclick={() => {
          modoVista = !modoVista;
        }}
      >
        Girar vista
      </button>{/if}
    <button type="button" onclick={enquadrar}>Enquadrar figura</button>
  </div>
  {#if figura.dimensao === 3 && modoVista}<p class="tikz-editor-view-mode" role="status">
      Girando a vista: os elementos não são movidos. Desligue “Girar vista” para voltar a mover.
    </p>{/if}
  {#if erro}<p class="tikz-editor-view-error" role="alert">{erro}</p>{/if}
  <span class="tikz-editor-view-status" aria-live="polite">{desenhando ? 'Atualizando figura…' : ''}</span>
</div>

<style>
  .tikz-editor-viewport {
    min-width: 0;
    min-height: 220px;
    width: 100%;
    height: 100%;
    position: relative;
    display: grid;
    place-items: center;
    overflow: hidden;
    touch-action: none;
    outline-offset: -3px;
    background: var(--panel);
    color: var(--ink);
  }
  .tikz-editor-viewport:focus-visible {
    outline: 2px solid var(--accent);
  }
  .tikz-editor-viewport > img,
  .tikz-editor-selection {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
    user-select: none;
  }
  .tikz-editor-selection {
    pointer-events: none;
  }
  .tikz-editor-selection rect {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.5;
    stroke-dasharray: 4 3;
  }
  .tikz-editor-view-tools {
    position: absolute;
    inset-block-end: 10px;
    inset-inline-end: 10px;
    display: flex;
    gap: 6px;
  }
  .tikz-editor-view-tools button {
    min-height: 32px;
    padding: 5px 10px;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
  }
  .tikz-editor-view-tools button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .tikz-editor-view-tools button[aria-pressed='true'] {
    background: var(--selected);
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 600;
  }
  .tikz-editor-viewport[data-cursor='elemento'] {
    cursor: move;
  }
  .tikz-editor-viewport[data-cursor='mover'] {
    cursor: move;
  }
  .tikz-editor-viewport[data-cursor='fundo-3d'] {
    cursor: grab;
  }
  .tikz-editor-viewport[data-cursor='girar'] {
    cursor: grabbing;
  }
  .tikz-editor-selection rect.sobre {
    stroke: color-mix(in srgb, var(--accent) 55%, transparent);
    stroke-dasharray: none;
    stroke-width: 1;
  }
  .tikz-editor-view-mode {
    position: absolute;
    inset-block-start: 10px;
    inset-inline: 12px;
    margin: 0 auto;
    width: fit-content;
    max-width: calc(100% - 24px);
    padding: 6px 10px;
    border: 1px solid var(--accent);
    border-radius: var(--radius-sm);
    background: var(--selected);
    color: var(--accent);
    font-size: 12px;
    line-height: 1.4;
    pointer-events: none;
  }
  .tikz-editor-view-status {
    position: absolute;
    inset-inline-start: 12px;
    inset-block-end: 10px;
    font-size: var(--font-size-sm);
  }
  .tikz-editor-view-error {
    position: absolute;
    inset-inline: 12px;
    inset-block-end: 52px;
    color: var(--danger);
    background: var(--panel);
    padding: 8px;
  }
</style>
