<script lang="ts">
  import type { Block, BlockId, BlockType, Slide } from '../types.ts';
  import {
    aplicarResizePosicao,
    type DirecaoResize,
    type PosicaoLivre,
  } from '../deck/layoutLivre.ts';
  import BlockQuickPill from './BlockQuickPill.svelte';
  import BlockCatalogPalette, {
    lerRecentesBlocos,
    registrarRecenteBloco,
  } from './BlockCatalogPalette.svelte';
  import IconeBloco from '../estrutura/IconeBloco.svelte';
  import { NOME_DO_TIPO } from '../deck/catalogo.ts';

  interface Props {
    preview: HTMLElement | undefined;
    slide: Slide;
    block: Block;
    anchor: HTMLElement;
    multiSelectedIds: BlockId[];
    editing?: boolean;
    ondividir: (blockId: BlockId, eixo: 'vertical' | 'horizontal', ratio: number) => void;
    onconverter: (blockId: BlockId, novoTipo: BlockType) => void;
    onpin: (blockId: BlockId) => void;
    onconfigurar: (blockId: BlockId) => void;
    onduplicar: (blockId: BlockId, posLivre?: PosicaoLivre) => BlockId | null;
    onexcluir: (blockId: BlockId) => void;
    onedit?: (blockId: BlockId) => void;
    oncancel?: () => void;
    oncommitpos: (mapa: Record<BlockId, PosicaoLivre>, gravarHistorico: boolean) => void;
    onswap: (idA: BlockId, idB: BlockId) => void;
    /** Duplo clique na superfície de arraste (figura): abre a edição/estúdio do bloco. */
    onabrir?: (blockId: BlockId) => void;
  }

  let {
    preview,
    slide,
    block,
    anchor,
    multiSelectedIds,
    editing = false,
    ondividir,
    onconverter,
    onpin,
    onconfigurar,
    onduplicar,
    onexcluir,
    onedit,
    oncancel,
    oncommitpos,
    onswap,
    onabrir,
  }: Props = $props();

  interface MedidaBloco {
    left: number;
    top: number;
    width: number;
    height: number;
    nearTop: boolean;
    nearRight: boolean;
  }

  interface MedidaCanvas {
    left: number;
    top: number;
    width: number;
    height: number;
  }

  interface AlvoSwap {
    id: BlockId;
    left: number;
    top: number;
    width: number;
    height: number;
  }

  const ALCAS_RESIZE: ReadonlyArray<{ dir: DirecaoResize; label: string }> = [
    { dir: 'n', label: 'Redimensionar borda superior' },
    { dir: 's', label: 'Redimensionar borda inferior' },
    { dir: 'e', label: 'Redimensionar borda direita' },
    { dir: 'w', label: 'Redimensionar borda esquerda' },
    { dir: 'nw', label: 'Redimensionar canto superior esquerdo' },
    { dir: 'ne', label: 'Redimensionar canto superior direito' },
    { dir: 'sw', label: 'Redimensionar canto inferior esquerdo' },
    { dir: 'se', label: 'Redimensionar canto inferior direito' },
  ];

  const LIMIAR_SNAP = 1.2;

  let overlayRoot = $state<HTMLDivElement>();

  let canvasRect = $state<MedidaCanvas>({ left: 0, top: 0, width: 0, height: 0 });
  let box = $state<MedidaBloco | null>(null);

  let paletteAnchor = $state<HTMLElement | null>(null);
  let recentes = $state<BlockType[]>(lerRecentesBlocos());

  let cuttingAxis = $state<'vertical' | 'horizontal' | null>(null);
  let cutRatio = $state(0.5);

  let arrastando = $state(false);
  let redimensionando = $state(false);
  let resizeHud = $state<{ w: number; h: number } | null>(null);

  let guiasX = $state<number[]>([]);
  let guiasY = $state<number[]>([]);
  let swapTarget = $state<AlvoSwap | null>(null);

  const textoVazio = $derived(
    block.type === 'texto' && !block.data.texto.trim(),
  );

  const mostrarLauncher = $derived(
    textoVazio && !editing && !arrastando && !redimensionando && cuttingAxis === null,
  );

  function arredondar2(valor: number): number {
    return Math.round(valor * 100) / 100;
  }

  function limitar(valor: number, min: number, max: number): number {
    if (max < min) return min;
    return Math.min(Math.max(valor, min), max);
  }

  function obterContainer(): HTMLElement | null {
    if (!preview) return null;
    return preview.querySelector<HTMLElement>('.deck-content') ?? preview;
  }

  function medir(): void {
    const container = obterContainer();
    if (!container || !anchor || !overlayRoot) {
      box = null;
      return;
    }

    const cRect = container.getBoundingClientRect();
    const rRect = overlayRoot.getBoundingClientRect();
    const aRect = anchor.getBoundingClientRect();

    if (cRect.width <= 0 || cRect.height <= 0) {
      box = null;
      return;
    }

    canvasRect = {
      left: cRect.left - rRect.left,
      top: cRect.top - rRect.top,
      width: cRect.width,
      height: cRect.height,
    };

    const left = aRect.left - cRect.left;
    const top = aRect.top - cRect.top;
    const width = aRect.width;
    const height = aRect.height;
    const nearTop = top < 44;
    const nearRight = left + 250 > cRect.width && left > cRect.width * 0.35;

    box = { left, top, width, height, nearTop, nearRight };
  }

  export function capturarPosicoesAtuais(): Record<BlockId, PosicaoLivre> {
    const container = obterContainer();
    if (!container) return {};
    const cRect = container.getBoundingClientRect();
    if (cRect.width <= 0 || cRect.height <= 0) return {};

    const mapa: Record<BlockId, PosicaoLivre> = {};
    const elementos = container.querySelectorAll<HTMLElement>('[data-block]');
    for (const el of elementos) {
      const id = el.dataset.block;
      if (!id) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;

      const x = arredondar2(limitar(((rect.left - cRect.left) / cRect.width) * 100, 0, 98));
      const y = arredondar2(limitar(((rect.top - cRect.top) / cRect.height) * 100, 0, 98));
      const w = arredondar2(limitar((rect.width / cRect.width) * 100, 2, 100 - x));
      const h = arredondar2(limitar((rect.height / cRect.height) * 100, 2, 100 - y));
      mapa[id] = [x, y, w, h];
    }
    return mapa;
  }

  function construirMapaInicial(): Record<BlockId, PosicaoLivre> {
    const capturadas = capturarPosicoesAtuais();
    const resultado: Record<BlockId, PosicaoLivre> = { ...capturadas };
    for (const b of slide.blocks) {
      if (b.pos) {
        resultado[b.id] = [b.pos[0], b.pos[1], b.pos[2], b.pos[3]];
      }
    }
    return resultado;
  }

  // Re-mede quando mudam o bloco, seu tipo, sua posição, o slide ou o tamanho do container/ancora.
  $effect(() => {
    const _anchor = anchor;
    const _preview = preview;
    const _id = block.id;
    const _type = block.type;
    const _pos = block.pos ? `${block.pos[0]},${block.pos[1]},${block.pos[2]},${block.pos[3]}` : '';
    const _slideId = slide.id;
    const _count = slide.blocks.length;
    void _id;
    void _type;
    void _pos;
    void _slideId;
    void _count;

    medir();
    const raf = requestAnimationFrame(() => medir());

    const container = _preview?.querySelector<HTMLElement>('.deck-content') ?? _preview;
    const ro = new ResizeObserver(() => medir());
    if (_anchor) ro.observe(_anchor);
    if (container) ro.observe(container);

    const onResize = () => medir();
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', onResize);
    };
  });

  // Reseta estados transitórios ao trocar de bloco selecionado.
  $effect(() => {
    const _id = block.id;
    void _id;
    paletteAnchor = null;
    cuttingAxis = null;
    cutRatio = 0.5;
    recentes = lerRecentesBlocos();
  });

  // Fecha modo de corte com Escape.
  $effect(() => {
    if (cuttingAxis === null) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        cuttingAxis = null;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  });

  function abrirPaleta(btnEl: HTMLElement): void {
    cuttingAxis = null;
    if (paletteAnchor === btnEl) {
      paletteAnchor = null;
      return;
    }
    paletteAnchor = btnEl;
  }

  function selecionarTipo(novoTipo: BlockType): void {
    paletteAnchor = null;
    recentes = registrarRecenteBloco(novoTipo);
    if (novoTipo !== block.type) {
      onconverter(block.id, novoTipo);
    }
  }

  function alternarCorte(eixo: 'vertical' | 'horizontal'): void {
    paletteAnchor = null;
    if (cuttingAxis === eixo) {
      cuttingAxis = null;
    } else {
      cuttingAxis = eixo;
      cutRatio = 0.5;
    }
  }

  function atualizarCorte(e: PointerEvent): void {
    if (!cuttingAxis || !box) return;
    const container = obterContainer();
    if (!container) return;
    const cRect = container.getBoundingClientRect();

    if (cuttingAxis === 'vertical') {
      const relX = e.clientX - (cRect.left + box.left);
      cutRatio = limitar(relX / Math.max(1, box.width), 0.22, 0.78);
    } else {
      const relY = e.clientY - (cRect.top + box.top);
      cutRatio = limitar(relY / Math.max(1, box.height), 0.22, 0.78);
    }
  }

  function confirmarCorte(e: MouseEvent | KeyboardEvent): void {
    e.stopPropagation();
    if (!cuttingAxis) return;
    const eixo = cuttingAxis;
    const ratio = arredondar2(limitar(cutRatio, 0.22, 0.78));
    cuttingAxis = null;
    ondividir(block.id, eixo, ratio);
  }

  function handleCutKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      confirmarCorte(e);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cuttingAxis = null;
    }
  }

  function calcularSnapEixo(
    pos: PosicaoLivre,
    outros: ReadonlyArray<{ id: BlockId; pos: PosicaoLivre }>,
  ): { x: number; y: number; gx: number[]; gy: number[] } {
    let [x, y, w, h] = pos;
    const alvosX: number[] = [50];
    const alvosY: number[] = [50];

    for (const outro of outros) {
      const [ox, oy, ow, oh] = outro.pos;
      alvosX.push(ox, ox + ow / 2, ox + ow);
      alvosY.push(oy, oy + oh / 2, oy + oh);
    }

    let melhorDx = LIMIAR_SNAP + 1;
    let guiaX: number | null = null;
    const bordasX = [
      { val: x, offset: 0 },
      { val: x + w / 2, offset: w / 2 },
      { val: x + w, offset: w },
    ];
    for (const borda of bordasX) {
      for (const alvo of alvosX) {
        const diff = alvo - borda.val;
        if (Math.abs(diff) < Math.abs(melhorDx) && Math.abs(diff) <= LIMIAR_SNAP) {
          melhorDx = diff;
          guiaX = alvo;
        }
      }
    }
    if (guiaX !== null) {
      x = limitar(x + melhorDx, 0, Math.max(0, 100 - w));
    }

    let melhorDy = LIMIAR_SNAP + 1;
    let guiaY: number | null = null;
    const bordasY = [
      { val: y, offset: 0 },
      { val: y + h / 2, offset: h / 2 },
      { val: y + h, offset: h },
    ];
    for (const borda of bordasY) {
      for (const alvo of alvosY) {
        const diff = alvo - borda.val;
        if (Math.abs(diff) < Math.abs(melhorDy) && Math.abs(diff) <= LIMIAR_SNAP) {
          melhorDy = diff;
          guiaY = alvo;
        }
      }
    }
    if (guiaY !== null) {
      y = limitar(y + melhorDy, 0, Math.max(0, 100 - h));
    }

    return {
      x: arredondar2(x),
      y: arredondar2(y),
      gx: guiaX !== null ? [arredondar2(guiaX)] : [],
      gy: guiaY !== null ? [arredondar2(guiaY)] : [],
    };
  }

  function iniciarArraste(e: PointerEvent): void {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    paletteAnchor = null;
    cuttingAxis = null;

    const container = obterContainer();
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    if (cRect.width <= 0 || cRect.height <= 0) return;

    const baseMapa = construirMapaInicial();
    const origem = block.id;
    const inicial = baseMapa[origem];
    if (!inicial) return;
    const idArrastado = e.altKey ? onduplicar(origem, inicial) : origem;
    if (!idArrastado) return;
    // A duplicação já gravou o histórico. Só a cópia participa do arraste.
    const copia = idArrastado !== origem;
    if (copia) baseMapa[idArrastado] = [...inicial];

    const grupoSet = new Set<BlockId>(
      !copia && multiSelectedIds.length > 1 && multiSelectedIds.includes(origem)
        ? multiSelectedIds.filter((id) => Boolean(baseMapa[id]))
        : [idArrastado],
    );
    const movendoIds = [...grupoSet];
    const unico = movendoIds.length === 1;

    const outros: Array<{ id: BlockId; pos: PosicaoLivre }> = [];
    for (const [id, pos] of Object.entries(baseMapa)) {
      if (!grupoSet.has(id)) {
        outros.push({ id, pos });
      }
    }

    const startX = e.clientX;
    const startY = e.clientY;
    let iniciouMovimento = false;
    let ultimoSwap: BlockId | null = null;

    const onMove = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (!iniciouMovimento) {
        if (dist < 3) return;
        iniciouMovimento = true;
        arrastando = true;
        if (!copia) oncommitpos(baseMapa, true);
      }

      const dxPct = ((ev.clientX - startX) / cRect.width) * 100;
      const dyPct = ((ev.clientY - startY) / cRect.height) * 100;
      const proximoMapa: Record<BlockId, PosicaoLivre> = copia ? {} : { ...baseMapa };

      if (unico) {
        const orig = baseMapa[idArrastado]!;
        const nx = limitar(orig[0] + dxPct, 0, Math.max(0, 100 - orig[2]));
        const ny = limitar(orig[1] + dyPct, 0, Math.max(0, 100 - orig[3]));
        const snapped = calcularSnapEixo([nx, ny, orig[2], orig[3]], outros);
        proximoMapa[idArrastado] = [snapped.x, snapped.y, orig[2], orig[3]];
        guiasX = snapped.gx;
        guiasY = snapped.gy;

        // Hit-test para troca (swap) sobre outro bloco.
        const ptrX = ((ev.clientX - cRect.left) / cRect.width) * 100;
        const ptrY = ((ev.clientY - cRect.top) / cRect.height) * 100;
        let melhorAlvo: { id: BlockId; pos: PosicaoLivre; area: number } | null = null;
        for (const outro of outros) {
          const [ox, oy, ow, oh] = outro.pos;
          if (ptrX >= ox && ptrX <= ox + ow && ptrY >= oy && ptrY <= oy + oh) {
            const area = ow * oh;
            if (!melhorAlvo || area < melhorAlvo.area) {
              melhorAlvo = { id: outro.id, pos: outro.pos, area };
            }
          }
        }

        if (!copia && melhorAlvo) {
          ultimoSwap = melhorAlvo.id;
          swapTarget = {
            id: melhorAlvo.id,
            left: (melhorAlvo.pos[0] / 100) * cRect.width,
            top: (melhorAlvo.pos[1] / 100) * cRect.height,
            width: (melhorAlvo.pos[2] / 100) * cRect.width,
            height: (melhorAlvo.pos[3] / 100) * cRect.height,
          };
        } else {
          ultimoSwap = null;
          swapTarget = null;
        }
      } else {
        // Arraste em grupo: calcula limites para manter todos os blocos dentro do slide.
        let minDx = -Infinity;
        let maxDx = Infinity;
        let minDy = -Infinity;
        let maxDy = Infinity;
        for (const id of movendoIds) {
          const [ox, oy, ow, oh] = baseMapa[id]!;
          minDx = Math.max(minDx, -ox);
          maxDx = Math.min(maxDx, Math.max(0, 100 - ow) - ox);
          minDy = Math.max(minDy, -oy);
          maxDy = Math.min(maxDy, Math.max(0, 100 - oh) - oy);
        }
        const clDx = limitar(dxPct, minDx, maxDx);
        const clDy = limitar(dyPct, minDy, maxDy);
        for (const id of movendoIds) {
          const [ox, oy, ow, oh] = baseMapa[id]!;
          proximoMapa[id] = [arredondar2(ox + clDx), arredondar2(oy + clDy), ow, oh];
        }
        guiasX = [];
        guiasY = [];
        ultimoSwap = null;
        swapTarget = null;
      }

      oncommitpos(proximoMapa, false);
    };

    const finalizar = (confirmar: boolean) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);

      const alvo = confirmar ? ultimoSwap : null;
      arrastando = false;
      guiasX = [];
      guiasY = [];
      swapTarget = null;

      if (iniciouMovimento && alvo) {
        oncommitpos(baseMapa, false);
        onswap(origem, alvo);
      }
    };

    const onUp = () => finalizar(true);
    const onCancel = () => finalizar(false);

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }

  function iniciarResize(e: PointerEvent, direcao: DirecaoResize): void {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    paletteAnchor = null;
    cuttingAxis = null;

    const container = obterContainer();
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    if (cRect.width <= 0 || cRect.height <= 0) return;

    const baseMapa = construirMapaInicial();
    const orig = baseMapa[block.id];
    if (!orig) return;

    const startX = e.clientX;
    const startY = e.clientY;
    let iniciou = false;

    const onMove = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (!iniciou) {
        if (dist < 2) return;
        iniciou = true;
        redimensionando = true;
        oncommitpos(baseMapa, true);
      }

      const dxPct = ((ev.clientX - startX) / cRect.width) * 100;
      const dyPct = ((ev.clientY - startY) / cRect.height) * 100;
      const novaPos = aplicarResizePosicao(orig, direcao, dxPct, dyPct);
      resizeHud = { w: Math.round(novaPos[2]), h: Math.round(novaPos[3]) };

      const proximoMapa: Record<BlockId, PosicaoLivre> = {
        ...baseMapa,
        [block.id]: novaPos,
      };
      oncommitpos(proximoMapa, false);
    };

    const finalizar = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finalizar);
      window.removeEventListener('pointercancel', finalizar);
      redimensionando = false;
      resizeHud = null;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finalizar);
    window.addEventListener('pointercancel', finalizar);
  }
</script>

<div class="stage-free-overlay" bind:this={overlayRoot}>
  {#if box && canvasRect.width > 0 && canvasRect.height > 0}
    <div
      class="stage-free-canvas"
      style="left: {canvasRect.left}px; top: {canvasRect.top}px; width: {canvasRect.width}px; height: {canvasRect.height}px;"
    >
      {#each guiasX as gx (gx)}
        <div class="snap-guide snap-guide-x" style="left: {gx}%;"></div>
      {/each}

      {#each guiasY as gy (gy)}
        <div class="snap-guide snap-guide-y" style="top: {gy}%;"></div>
      {/each}

      {#if swapTarget}
        <div
          class="swap-highlight"
          style="left: {swapTarget.left}px; top: {swapTarget.top}px; width: {swapTarget.width}px; height: {swapTarget.height}px;"
        >
          <span class="swap-badge">⇄ Trocar</span>
        </div>
      {/if}

      <div
        class="selection-box"
        class:editing-text={editing && block.type === 'texto'}
        class:is-dragging={arrastando}
        class:is-resizing={redimensionando}
        class:is-cutting={cuttingAxis !== null}
        style="left: {box.left}px; top: {box.top}px; width: {box.width}px; height: {box.height}px;"
      >
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="pill-drag-host" onpointerdown={iniciarArraste}>
          <BlockQuickPill
            {block}
            nearTop={box.nearTop}
            nearRight={box.nearRight}
            {cuttingAxis}
            paletteOpen={paletteAnchor !== null}
            {editing}
            ontrocartipo={abrirPaleta}
            ondividir={alternarCorte}
            onpin={() => onpin(block.id)}
            onconfigurar={() => {
              paletteAnchor = null;
              cuttingAxis = null;
              onconfigurar(block.id);
            }}
            onduplicar={() => {
              paletteAnchor = null;
              cuttingAxis = null;
              onduplicar(block.id);
            }}
            onexcluir={() => onexcluir(block.id)}
            onedit={onedit ? () => onedit(block.id) : undefined}
            {oncancel}
          />
        </div>

        {#if cuttingAxis === null && !(editing && block.type === 'texto')}
          <!-- 4 faixas invisíveis ao longo da moldura para arrastar qualquer tipo de bloco sem bloquear o miolo -->
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div
            class="frame-drag-edge edge-top"
            aria-hidden="true"
            onpointerdown={iniciarArraste}
            ondblclick={() => onabrir?.(block.id)}
            ondragstart={(event) => event.preventDefault()}
          ></div>
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div
            class="frame-drag-edge edge-right"
            aria-hidden="true"
            onpointerdown={iniciarArraste}
            ondblclick={() => onabrir?.(block.id)}
            ondragstart={(event) => event.preventDefault()}
          ></div>
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div
            class="frame-drag-edge edge-bottom"
            aria-hidden="true"
            onpointerdown={iniciarArraste}
            ondblclick={() => onabrir?.(block.id)}
            ondragstart={(event) => event.preventDefault()}
          ></div>
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div
            class="frame-drag-edge edge-left"
            aria-hidden="true"
            onpointerdown={iniciarArraste}
            ondblclick={() => onabrir?.(block.id)}
            ondragstart={(event) => event.preventDefault()}
          ></div>

          {#each ALCAS_RESIZE as alca (alca.dir)}
            <button
              type="button"
              class="resize-handle handle-{alca.dir}"
              aria-label={alca.label}
              title={alca.label}
              onpointerdown={(e) => iniciarResize(e, alca.dir)}
            ></button>
          {/each}
        {/if}

        {#if redimensionando && resizeHud}
          <div class="resize-hud" aria-live="polite">
            {resizeHud.w}% × {resizeHud.h}%
          </div>
        {/if}

        <!-- Para blocos de imagem/mídia, puxar o próprio corpo arrasta o bloco (sem drag nativo da <img>) -->
        {#if block.type === 'figura' && cuttingAxis === null}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div
            class="image-drag-surface"
            onpointerdown={iniciarArraste}
            ondblclick={() => onabrir?.(block.id)}
            ondragstart={(event) => event.preventDefault()}
          ></div>
        {/if}

        {#if cuttingAxis !== null}
          <div
            class="cut-guide-overlay"
            class:is-vertical={cuttingAxis === 'vertical'}
            class:is-horizontal={cuttingAxis === 'horizontal'}
            role="button"
            tabindex="0"
            aria-label={cuttingAxis === 'vertical'
              ? 'Clique para dividir verticalmente'
              : 'Clique para dividir horizontalmente'}
            onpointermove={atualizarCorte}
            onclick={confirmarCorte}
            onkeydown={handleCutKeyDown}
          >
            {#if cuttingAxis === 'vertical'}
              <div class="cut-line cut-line-v" style="left: {cutRatio * 100}%;">
                <span class="cut-badge">
                  {Math.round(cutRatio * 100)}% / {Math.round((1 - cutRatio) * 100)}%
                </span>
              </div>
            {:else}
              <div class="cut-line cut-line-h" style="top: {cutRatio * 100}%;">
                <span class="cut-badge">
                  {Math.round(cutRatio * 100)}% / {Math.round((1 - cutRatio) * 100)}%
                </span>
              </div>
            {/if}
          </div>
        {/if}

        {#if mostrarLauncher}
          <div
            class="empty-text-launcher"
            class:is-below-pill={box.nearTop}
            role="group"
            aria-label="Converter bloco vazio"
          >
            {#each recentes.slice(0, 4) as tipo (tipo)}
              <button
                type="button"
                class="launcher-pill"
                onpointerdown={(e) => e.stopPropagation()}
                onclick={(e) => {
                  e.stopPropagation();
                  selecionarTipo(tipo);
                }}
              >
                <span class="launcher-pill-icon" aria-hidden="true"><IconeBloco {tipo} /></span>
                <span>{NOME_DO_TIPO[tipo] ?? tipo}</span>
              </button>
            {/each}
            <button
              type="button"
              class="launcher-pill launcher-pill-all"
              aria-haspopup="dialog"
              aria-expanded={paletteAnchor !== null}
              onpointerdown={(e) => e.stopPropagation()}
              onclick={(e) => {
                e.stopPropagation();
                abrirPaleta(e.currentTarget);
              }}
            >
              ⋯ Todos
            </button>
          </div>
        {/if}
      </div>
    </div>
  {/if}
</div>

{#if paletteAnchor}
  <BlockCatalogPalette
    anchor={paletteAnchor}
    armedType={block.type}
    onselect={selecionarTipo}
    onclose={() => (paletteAnchor = null)}
  />
{/if}

<style>
  .stage-free-overlay {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: var(--layer-slide-chrome);
  }

  .stage-free-canvas {
    position: absolute;
    pointer-events: none;
  }

  .snap-guide {
    position: absolute;
    pointer-events: none;
    z-index: var(--layer-slide-chrome);
  }

  .snap-guide-x {
    top: 0;
    bottom: 0;
    width: 0;
    border-left: 1px dashed var(--accent);
    opacity: 0.85;
  }

  .snap-guide-y {
    left: 0;
    right: 0;
    height: 0;
    border-top: 1px dashed var(--accent);
    opacity: 0.85;
  }

  .swap-highlight {
    position: absolute;
    pointer-events: none;
    border: 2px dashed var(--accent);
    border-radius: 0;
    background: var(--accent-soft, rgba(37, 99, 235, 0.08));
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: var(--layer-slide-chrome);
  }

  .swap-badge {
    padding: 4px 10px;
    border-radius: var(--radius-pill, 999px);
    background: var(--accent);
    color: var(--ink-inverse, #fff);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs, 12px);
    font-weight: 600;
    box-shadow: var(--shadow-float);
    white-space: nowrap;
  }

  .selection-box {
    position: absolute;
    pointer-events: none;
    border: 1px solid var(--accent);
    border-radius: 0;
    box-sizing: border-box;
  }

  /* Durante a digitação a área desenhada continua visível, tracejada como no arraste. */
  .selection-box.editing-text {
    border-style: dashed;
  }

  .selection-box.is-dragging {
    border-style: dashed;
  }

  .pill-drag-host {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .pill-drag-host :global(.block-quick-pill) {
    pointer-events: auto;
  }

  /* 4 faixas finas invisíveis ao longo da moldura para arrastar qualquer tipo de bloco */
  .frame-drag-edge {
    position: absolute;
    pointer-events: auto;
    user-select: none;
    touch-action: none;
    cursor: grab;
    z-index: var(--layer-slide-detail);
  }

  .frame-drag-edge:active,
  .selection-box.is-dragging .frame-drag-edge {
    cursor: grabbing;
  }

  .edge-top {
    top: -4px;
    left: 6px;
    right: 6px;
    height: 8px;
  }

  .edge-bottom {
    bottom: -4px;
    left: 6px;
    right: 6px;
    height: 8px;
  }

  .edge-left {
    left: -4px;
    top: 6px;
    bottom: 6px;
    width: 8px;
  }

  .edge-right {
    right: -4px;
    top: 6px;
    bottom: 6px;
    width: 8px;
  }

  /* 8 alças de redimensionamento */
  .resize-handle {
    position: absolute;
    display: block;
    min-height: 0;
    margin: 0;
    padding: 0;
    gap: 0;
    pointer-events: auto;
    background: var(--panel, #fff);
    border: 1px solid var(--accent);
    border-radius: 0;
    box-shadow: none;
    z-index: var(--layer-slide-chrome);
    transition: transform 100ms ease, background-color 100ms ease;
  }

  .resize-handle:hover,
  .resize-handle:focus-visible {
    background: var(--accent);
    outline: none;
  }

  .handle-nw,
  .handle-ne,
  .handle-sw,
  .handle-se {
    width: 10px;
    height: 10px;
  }

  .handle-nw {
    top: -5px;
    left: -5px;
    cursor: nwse-resize;
  }

  .handle-ne {
    top: -5px;
    right: -5px;
    cursor: nesw-resize;
  }

  .handle-sw {
    bottom: -5px;
    left: -5px;
    cursor: nesw-resize;
  }

  .handle-se {
    bottom: -5px;
    right: -5px;
    cursor: nwse-resize;
  }

  .handle-n,
  .handle-s {
    width: 24px;
    height: 6px;
    left: 50%;
    transform: translateX(-50%);
    cursor: ns-resize;
  }

  .handle-n {
    top: -3px;
  }

  .handle-s {
    bottom: -3px;
  }

  .handle-e,
  .handle-w {
    width: 6px;
    height: 24px;
    top: 50%;
    transform: translateY(-50%);
    cursor: ew-resize;
  }

  .handle-w {
    left: -3px;
  }

  .handle-e {
    right: -3px;
  }

  .resize-hud {
    position: absolute;
    right: 8px;
    bottom: 8px;
    padding: 3px 8px;
    border-radius: var(--radius-pill, 999px);
    background: var(--ink, #111827);
    color: var(--ink-inverse, #fff);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs, 11px);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    pointer-events: none;
    box-shadow: var(--shadow-float);
    z-index: var(--layer-slide-chrome);
  }

  /* Overlay de corte guiado */
  .cut-guide-overlay {
    position: absolute;
    inset: 0;
    pointer-events: auto;
    border-radius: inherit;
    background: rgba(37, 99, 235, 0.05);
    z-index: var(--layer-slide-chrome);
  }

  .cut-guide-overlay.is-vertical {
    cursor: col-resize;
  }

  .cut-guide-overlay.is-horizontal {
    cursor: row-resize;
  }

  .cut-line {
    position: absolute;
    pointer-events: none;
  }

  .cut-line-v {
    top: 0;
    bottom: 0;
    width: 0;
    border-left: 2px dashed var(--accent);
    transform: translateX(-1px);
  }

  .cut-line-h {
    left: 0;
    right: 0;
    height: 0;
    border-top: 2px dashed var(--accent);
    transform: translateY(-1px);
  }

  .cut-badge {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    padding: 2px 8px;
    border-radius: var(--radius-pill, 999px);
    background: var(--accent);
    color: var(--ink-inverse, #fff);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs, 11px);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    box-shadow: var(--shadow-float);
  }

  /* Launcher rápido para bloco de texto vazio */
  .empty-text-launcher {
    position: absolute;
    left: 0;
    top: calc(100% + 8px);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
    pointer-events: auto;
    z-index: var(--layer-slide-chrome);
  }

  .empty-text-launcher.is-below-pill {
    top: calc(100% + 44px);
  }

  .launcher-pill {
    display: inline-flex;
    align-items: center;
    justify-content: flex-start;
    text-align: left;
    gap: 5px;
    min-height: 0;
    height: 24px;
    margin: 0;
    padding: 0 9px;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill, 999px);
    background: var(--panel);
    color: var(--ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs, 12px);
    font-weight: 500;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    box-shadow: var(--shadow-xs, 0 1px 2px rgba(0, 0, 0, 0.06));
    transition:
      background-color var(--motion-fast, 120ms) var(--motion-ease, ease),
      border-color var(--motion-fast, 120ms) var(--motion-ease, ease),
      color var(--motion-fast, 120ms) var(--motion-ease, ease);
  }

  .launcher-pill:hover {
    background: var(--accent-soft);
    border-color: var(--accent);
    color: var(--accent);
  }

  .launcher-pill-all {
    font-weight: 600;
    color: var(--ink);
  }

  .launcher-pill-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .launcher-pill-icon :global(svg) {
    width: 14px;
    height: 14px;
    flex: 0 0 14px;
  }

  .image-drag-surface {
    position: absolute;
    inset: 6px;
    cursor: grab;
    pointer-events: auto;
    user-select: none;
    touch-action: none;
    z-index: var(--layer-slide-detail);
  }

  .image-drag-surface:active {
    cursor: grabbing;
  }
</style>
