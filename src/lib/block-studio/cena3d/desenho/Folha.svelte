<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { LADO_DA_FOLHA, pintarDesenho } from '../../../cenas3d/desenho.js';
  import type { ItemDesenho } from '../../../cenas3d/tipos';
  import {
    ALCAS,
    ALTURA_DO_TEXTO,
    formaDeArrasto,
    itemDeTexto,
    itemSob,
    larguraDoTexto,
    moverItem,
    pontoDaAlca,
    redimensionarItem,
    tracoDeMao,
    type Alca,
    type FormaDeArrasto,
    type Ponto,
  } from './gestos';
  import type { Ferramenta } from './ferramentas';
  import { acrescentarItem, cabeMais, mudarItem } from './itens';

  type Gesto =
    | { tipo: 'criar'; forma: FormaDeArrasto; inicio: Ponto }
    | { tipo: 'traco'; pontos: Ponto[] }
    | { tipo: 'mover'; indice: number; inicio: Ponto; origem: ItemDesenho }
    | { tipo: 'alca'; indice: number; alca: Alca; origem: ItemDesenho };

  let {
    itens,
    selecionado,
    ferramenta,
    cor,
    proporcao = 100,
    fantasmas = [],
    fundo = '',
    rotulo,
    aoSelecionar,
    aoConfirmar,
    aoAviso,
  }: {
    itens: ItemDesenho[];
    selecionado: number;
    ferramenta: Ferramenta;
    cor: string;
    /** Altura da camada em % da largura. */
    proporcao?: number;
    fantasmas?: ItemDesenho[][];
    fundo?: string;
    rotulo: string;
    aoSelecionar: (indice: number) => void;
    aoConfirmar: (itens: ItemDesenho[], indice: number) => void;
    aoAviso: (texto: string) => void;
  } = $props();

  const RAIO_DA_ALCA = 6;
  const TOQUE_DA_ALCA = 14;
  const MOVIMENTO_MINIMO_PX = 2;
  const OPACIDADE_DAS_OUTRAS = 0.18;

  let area: HTMLDivElement;
  let canvas: HTMLCanvasElement;
  let campo = $state<HTMLInputElement>();
  let largura = $state(0);
  let altura = $state(0);
  let provisorio = $state.raw<ItemDesenho[] | null>(null);
  let gesto: Gesto | null = null;
  let editor = $state<{ indice: number; x: number; y: number; valor: string } | null>(null);
  let imagemDeFundo = $state.raw<HTMLImageElement | null>(null);

  const visiveis = $derived(provisorio ?? itens);
  const alvo = $derived(visiveis[selecionado]);
  const ex = $derived(largura / LADO_DA_FOLHA);
  const ey = $derived(altura / LADO_DA_FOLHA);
  const razao = $derived(100 / Math.max(10, proporcao));

  onMount(() => {
    const observador = new ResizeObserver(([entrada]) => {
      largura = entrada!.contentRect.width;
      altura = entrada!.contentRect.height;
    });
    observador.observe(area);
    return () => observador.disconnect();
  });

  $effect(() => {
    const url = fundo;
    imagemDeFundo = null;
    if (!url) return;
    const imagem = new Image();
    imagem.onload = () => (imagemDeFundo = imagem);
    imagem.src = url;
  });

  $effect(() => {
    if (!largura || !altura) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const [w, h] = [Math.round(largura * dpr), Math.round(altura * dpr)];
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, w, h);
    if (imagemDeFundo) ctx.drawImage(imagemDeFundo, 0, 0, w, h);
    // A camada 3D estica a folha quadrada sobre a sua proporção; o canvas faz o mesmo.
    ctx.save();
    ctx.scale(1, h / w);
    ctx.globalAlpha = OPACIDADE_DAS_OUTRAS;
    for (const outros of fantasmas) pintarDesenho(ctx, outros, w);
    ctx.globalAlpha = 1;
    pintarDesenho(ctx, visiveis, w);
    ctx.restore();
  });

  const doEvento = (e: PointerEvent): Ponto => {
    const caixa = area.getBoundingClientRect();
    return {
      x: ((e.clientX - caixa.left) / caixa.width) * LADO_DA_FOLHA,
      y: ((e.clientY - caixa.top) / caixa.height) * LADO_DA_FOLHA,
    };
  };

  function comecar(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (editor) return void fecharTexto(true);
    const ponto = doEvento(e);
    if (ferramenta === 'texto') {
      // O foco padrão no SVG fecharia o campo recém-aberto pelo blur.
      e.preventDefault();
      return abrirTexto(-1, ponto);
    }
    if ((e.currentTarget as Element).hasPointerCapture(e.pointerId) || e.isTrusted)
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    if (ferramenta === 'selecionar') {
      const indice = itemSob(itens, ponto);
      aoSelecionar(indice);
      gesto = indice >= 0 ? { tipo: 'mover', indice, inicio: ponto, origem: itens[indice]! } : null;
    } else {
      aoSelecionar(-1);
      gesto =
        ferramenta === 'traco'
          ? { tipo: 'traco', pontos: [ponto] }
          : { tipo: 'criar', forma: ferramenta, inicio: ponto };
    }
  }

  function comecarAlca(e: PointerEvent, alca: Alca) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    gesto = { tipo: 'alca', indice: selecionado, alca, origem: itens[selecionado]! };
  }

  function substituir(indice: number, item: ItemDesenho) {
    return itens.map((atual, i) => (i === indice ? item : atual));
  }

  function mover(e: PointerEvent) {
    if (!gesto) return;
    const ponto = doEvento(e);
    if (gesto.tipo === 'mover') {
      const { indice, inicio, origem } = gesto;
      provisorio = substituir(indice, moverItem(origem, ponto.x - inicio.x, ponto.y - inicio.y));
    } else if (gesto.tipo === 'alca') {
      provisorio = substituir(gesto.indice, redimensionarItem(gesto.origem, gesto.alca, ponto, e.shiftKey));
    } else if (gesto.tipo === 'criar') {
      provisorio = [...itens, formaDeArrasto(gesto.forma, gesto.inicio, ponto, cor, e.shiftKey)];
    } else {
      const ultimo = gesto.pontos.at(-1)!;
      if (Math.hypot(ponto.x - ultimo.x, ponto.y - ultimo.y) < 0.8) return;
      gesto.pontos.push(ponto);
      const traco = tracoDeMao(gesto.pontos, cor);
      provisorio = traco ? [...itens, traco] : null;
    }
  }

  function terminar(cancelado = false) {
    const atual = gesto;
    const resultado = provisorio;
    gesto = null;
    provisorio = null;
    if (!atual || cancelado) return;
    if (atual.tipo === 'criar' || atual.tipo === 'traco') {
      const final =
        atual.tipo === 'criar'
          ? resultado
            ? resultado.at(-1)
            : formaDeArrasto(atual.forma, atual.inicio, atual.inicio, cor)
          : (resultado?.at(-1) ?? tracoDeMao(atual.pontos, cor));
      if (!final) return;
      if (!cabeMais(itens)) return aoAviso('limite');
      const { itens: novos, indice } = acrescentarItem(itens, final);
      aoConfirmar(novos, indice);
      return;
    }
    if (!resultado) return;
    const [dx, dy] = [
      (resultado[atual.indice]!.x - atual.origem.x) * ex,
      (resultado[atual.indice]!.y - atual.origem.y) * ey,
    ];
    const mexeu = atual.tipo === 'alca' || Math.hypot(dx, dy) >= MOVIMENTO_MINIMO_PX;
    if (mexeu && JSON.stringify(resultado[atual.indice]) !== JSON.stringify(atual.origem))
      aoConfirmar(resultado, atual.indice);
  }

  // ----- Texto escrito na própria folha -----

  function abrirTexto(indice: number, ponto: Ponto) {
    const existente = itens[indice];
    editor = {
      indice,
      x: existente?.x ?? ponto.x,
      y: existente ? existente.y : ponto.y - ALTURA_DO_TEXTO / 2,
      valor: existente?.texto ?? '',
    };
    queueMicrotask(() => campo?.focus());
  }

  function fecharTexto(confirmar: boolean) {
    const atual = editor;
    editor = null;
    if (!atual || !confirmar) return;
    const texto = atual.valor.trim();
    if (atual.indice >= 0) {
      if (!texto) return;
      const altura = itens[atual.indice]!.h;
      aoConfirmar(mudarItem(itens, atual.indice, { texto, w: larguraDoTexto(texto, altura) }), atual.indice);
    } else if (texto) {
      if (!cabeMais(itens)) return aoAviso('limite');
      const { itens: novos, indice } = acrescentarItem(
        itens,
        itemDeTexto({ x: atual.x, y: atual.y + ALTURA_DO_TEXTO / 2 }, texto, cor),
      );
      aoConfirmar(novos, indice);
    }
  }

  function teclasDoTexto(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      fecharTexto(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      fecharTexto(false);
    }
  }

  function duploClique(e: MouseEvent) {
    const ponto = {
      x: ((e.clientX - area.getBoundingClientRect().left) / largura) * LADO_DA_FOLHA,
      y: ((e.clientY - area.getBoundingClientRect().top) / altura) * LADO_DA_FOLHA,
    };
    const indice = itemSob(itens, ponto);
    if (indice >= 0 && itens[indice]!.tipo === 'texto') abrirTexto(indice, ponto);
  }

  $effect(() => {
    void ferramenta;
    untrack(() => {
      if (editor) fecharTexto(true);
    });
  });

  const caixaPx = (item: ItemDesenho) => ({ x: item.x * ex, y: item.y * ey, w: item.w * ex, h: item.h * ey });
</script>

<div class="folha-area">
  <div bind:this={area} class="folha" style:aspect-ratio={razao} style:--razao={razao} data-folha>
    <canvas bind:this={canvas} aria-hidden="true"></canvas>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <svg
      class="folha-alcas"
      style="width: 100%; height: 100%; pointer-events: all"
      width={largura}
      height={altura}
      role="application"
      tabindex="0"
      aria-label={rotulo}
      data-ferramenta={ferramenta}
      onpointerdown={comecar}
      onpointermove={mover}
      onpointerup={() => terminar()}
      onpointercancel={() => terminar(true)}
      ondblclick={duploClique}
    >
      {#if alvo && ferramenta === 'selecionar'}
        {@const c = caixaPx(alvo)}
        <rect class="folha-contorno" x={c.x} y={c.y} width={c.w} height={c.h} />
        {#each ALCAS as alca (alca)}
          {@const p = pontoDaAlca(alvo, alca)}
          <g class="folha-alca" data-alca={alca} onpointerdown={(e) => comecarAlca(e, alca)} role="presentation">
            <circle class="folha-toque" cx={p.x * ex} cy={p.y * ey} r={TOQUE_DA_ALCA} />
            <rect
              x={p.x * ex - RAIO_DA_ALCA}
              y={p.y * ey - RAIO_DA_ALCA}
              width={2 * RAIO_DA_ALCA}
              height={2 * RAIO_DA_ALCA}
              rx="2"
            />
          </g>
        {/each}
      {/if}
    </svg>
    {#if editor}
      <input
        bind:this={campo}
        class="folha-texto"
        aria-label="Texto"
        maxlength="120"
        bind:value={editor.valor}
        style:left="{editor.x * ex}px"
        style:top="{editor.y * ey}px"
        style:height="{ALTURA_DO_TEXTO * ey}px"
        style:font-size="{ALTURA_DO_TEXTO * 0.85 * ey}px"
        style:color={cor}
        onkeydown={teclasDoTexto}
        onblur={() => fecharTexto(true)}
      />
    {/if}
  </div>
</div>

<style>
  .folha-area {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
    min-height: 0;
    container-type: size;
  }
  .folha {
    position: relative;
    width: min(100cqw, 100cqh * var(--razao, 1));
    max-width: 100%;
    max-height: 100%;
    background: #fff;
    border-radius: 4px;
    box-shadow:
      0 0 0 1px var(--line-strong, var(--line)),
      0 2px 12px rgba(0, 0, 0, 0.12);
    touch-action: none;
    user-select: none;
  }
  .folha canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .folha-alcas {
    position: absolute;
    inset: 0;
    overflow: visible;
    outline-offset: 2px;
    touch-action: none;
  }
  .folha-alcas[data-ferramenta='selecionar'] {
    cursor: default;
  }
  .folha-alcas:not([data-ferramenta='selecionar']) {
    cursor: crosshair;
  }
  .folha-contorno {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.5;
    stroke-dasharray: 5 3;
    pointer-events: none;
  }
  .folha-alca rect {
    fill: #fff;
    stroke: var(--accent);
    stroke-width: 2;
    cursor: nwse-resize;
  }
  .folha-alca[data-alca='ne'] rect,
  .folha-alca[data-alca='so'] rect {
    cursor: nesw-resize;
  }
  .folha-toque {
    fill: transparent;
  }
  .folha-texto {
    position: absolute;
    min-width: 80px;
    padding: 0 2px;
    border: 1px dashed var(--accent);
    background: rgba(255, 255, 255, 0.85);
    font-weight: 600;
    line-height: 1;
    outline: none;
  }
</style>
