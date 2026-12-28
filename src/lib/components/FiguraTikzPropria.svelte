<script lang="ts">
  import { observarTemaGrafo, temaClaro } from '../blocos/grafos/tema';
  import { onMount, tick } from 'svelte';
  import type { Camera, Figura } from '../tikz/proprio/modelo.ts';
  import type { IdentidadeFigura } from '../tikz/proprio/identidade.ts';
  import { renderizarImagemFigura, type ImagemFiguraTikz, type QuadroImagemFigura } from '../tikz/proprio/imagem.ts';
  import { orbitarCamera } from '../tikz/proprio/orbita.ts';
  import { desenharFiguraAoVivo, type RotuloVivo } from '../tikz/proprio/ao-vivo.ts';
  import { construirSvg2dFigura, renderizarRotulosSvg2d, type RotuloSvg2d } from '../tikz/proprio/svg2d.ts';

  let {
    figura,
    imagem,
    identidade,
    verticesTema = 0,
    interactive = false,
    label = 'Figura',
    onimagem,
    onerro,
  } = $props<{
    figura: Figura;
    imagem: ImagemFiguraTikz;
    identidade: IdentidadeFigura;
    verticesTema?: number;
    interactive?: boolean;
    label?: string;
    onimagem?: (imagem: ImagemFiguraTikz) => void;
    onerro?: (erro: unknown) => void;
  }>();

  let frame: HTMLDivElement;
  let cores = $state.raw(temaClaro);
  $effect(() => {
    if (!verticesTema || !frame) return;
    return observarTemaGrafo(frame, (tema) => cores = tema).destroy;
  });
  let imagemTemporaria = $state<ImagemFiguraTikz | undefined>();
  let atual = $derived(imagemTemporaria ?? imagem);
  let cameraTemporaria = $state<Camera | undefined>();
  let cameraAtual = $derived(cameraTemporaria ?? figura.camera);
  let visivel = $state(false);
  let arrastando = false;
  let ponteiro = -1;
  let anterior = { x: 0, y: 0 };
  let moveuNoArraste = false;
  let raf = 0;
  let timer = 0;
  let renderizando = false;
  let pendente = false;
  let resolucaoPendente = 1;
  let ultimoRender = 0;
  let observer: IntersectionObserver | undefined;
  let versao = 0;
  let controller: AbortController | undefined;

  // --- Exibição ao vivo (igual ao mockup) -------------------------------------
  // O PNG de `imagem` fica por baixo: é a reserva (WebGL indisponível, figura fora
  // da tela) e a origem do quadro. Por cima, um canvas no tamanho REAL da tela e
  // os rótulos em HTML. Sem isso a figura era um PNG fixo ampliado pelo navegador.
  let tela = $state<HTMLCanvasElement>();
  let rotulosVivos = $state<RotuloVivo[]>([]);
  let quadroVivo = $state<QuadroImagemFigura | undefined>();
  let vivoPronto = $state(false);
  /** Escala de layout do quadro dentro da moldura (a mesma do `object-fit: contain`). */
  let escalaRotulos = $state(1);
  /** Girando: o canvas ganha sangria em volta da moldura aparada, para o desenho
   * não ser cortado enquanto a moldura ainda é a da vista anterior. */
  let girando = $state(false);
  const SANGRIA = 0.5;
  /** Muda quando a moldura ou a janela mudam de tamanho: refaz o desenho. */
  let medida = $state(0);
  let rafVivo = 0;
  let desenhandoVivo = false;
  let vivoPendente = false;
  let versaoVivo = 0;

  // --- Vetor SVG nativo para figuras 2D (nítido em qualquer zoom ou tela cheia) ---
  const ehVetorial2d = $derived(figura.dimensao === 2);
  const svg2d = $derived(ehVetorial2d ? construirSvg2dFigura(figura, identidade, atual.quadro, verticesTema ? { quantidade: verticesTema, cores } : undefined) : null);
  let rotulosSvg2d = $state<RotuloSvg2d[]>([]);
  let escalaSvg2d = $state(1);

  $effect(() => {
    const dadosSvg = svg2d;
    if (!dadosSvg) {
      rotulosSvg2d = [];
      return;
    }
    let ativoEfeito = true;
    void renderizarRotulosSvg2d(dadosSvg.rotulos).then((lista) => {
      if (ativoEfeito) rotulosSvg2d = lista;
    });
    return () => {
      ativoEfeito = false;
    };
  });

  $effect(() => {
    void medida;
    const dadosSvg = svg2d;
    if (!dadosSvg || !frame) return;
    if (frame.clientWidth > 0 && frame.clientHeight > 0 && dadosSvg.largura > 0 && dadosSvg.altura > 0) {
      escalaSvg2d = Math.min(frame.clientWidth / dadosSvg.largura, frame.clientHeight / dadosSvg.altura);
    }
  });

  function agendarVivo() {
    if (ehVetorial2d) return;
    vivoPendente = true;
    if (rafVivo || desenhandoVivo) return;
    rafVivo = requestAnimationFrame(() => {
      rafVivo = 0;
      void desenharVivo();
    });
  }
  async function desenharVivo() {
    if (desenhandoVivo || !vivoPendente) return;
    if (!tela || !frame || !visivel || document.visibilityState !== 'visible') return;
    const base = atual.quadro;
    const sx = girando ? Math.ceil(base.largura * SANGRIA) : 0,
      sy = girando ? Math.ceil(base.altura * SANGRIA) : 0;
    const quadro =
      sx || sy
        ? {
            ...base,
            deslocX: base.deslocX + sx,
            deslocY: base.deslocY + sy,
            largura: base.largura + 2 * sx,
            altura: base.altura + 2 * sy,
          }
        : base;
    const caixa = frame.getBoundingClientRect();
    if (!(caixa.width > 0 && caixa.height > 0 && frame.clientWidth > 0 && frame.clientHeight > 0)) return;
    vivoPendente = false;
    desenhandoVivo = true;
    const token = ++versaoVivo;
    // A caixa na TELA inclui qualquer transform de ancestral (miniaturas, apresentação).
    const naTela = Math.min(caixa.width / base.largura, caixa.height / base.altura);
    try {
      const rotulos = await desenharFiguraAoVivo(tela, figura, identidade, quadro, {
        camera: cameraTemporaria ?? atual.camera,
        resolucao: naTela * (window.devicePixelRatio || 1),
        vigente: () => token === versaoVivo && Boolean(tela?.isConnected),
      });
      if (rotulos && token === versaoVivo) {
        rotulosVivos = rotulos;
        quadroVivo = quadro;
        escalaRotulos = Math.min(frame.clientWidth / base.largura, frame.clientHeight / base.altura);
        vivoPronto = true;
      }
    } catch {
      // Contexto perdido ou figura grande demais: o PNG por baixo continua valendo.
      if (token === versaoVivo) vivoPronto = false;
    } finally {
      desenhandoVivo = false;
      if (vivoPendente) agendarVivo();
    }
  }
  $effect(() => {
    void atual;
    void figura;
    void identidade;
    void cameraTemporaria;
    void visivel;
    void medida;
    void tela;
    void girando;
    agendarVivo();
  });

  $effect(() => {
    void imagem;
    imagemTemporaria = undefined;
  });
  $effect(() => {
    void figura.camera;
    cameraTemporaria = undefined;
  });
  $effect(() => {
    void figura;
    void identidade;
    return () => {
      versao += 1;
      controller?.abort();
      controller = undefined;
      pendente = false;
      resolucaoPendente = 1;
      cancelarAgendamento();
    };
  });
  $effect(() => {
    if (!interactive || figura.dimensao !== 3) {
      arrastando = false;
      pendente = false;
      resolucaoPendente = 1;
      cancelarAgendamento();
    }
  });

  const ativo = () => interactive && figura.dimensao === 3 && visivel && document.visibilityState === 'visible';
  function cancelarAgendamento() {
    if (raf) cancelAnimationFrame(raf);
    if (timer) clearTimeout(timer);
    raf = timer = 0;
  }
  function agendar(resolucao = 1) {
    pendente = true;
    resolucaoPendente = Math.max(resolucaoPendente, resolucao);
    if (!ativo() || raf || timer || renderizando) return;
    const espera = Math.max(0, 60 - (performance.now() - ultimoRender));
    if (espera) {
      timer = window.setTimeout(() => {
        timer = 0;
        agendarFrame();
      }, espera);
      return;
    }
    agendarFrame();
  }
  function agendarFrame() {
    if (ativo() && pendente && !raf && !renderizando)
      raf = requestAnimationFrame(() => {
        raf = 0;
        void renderizar();
      });
  }
  async function renderizar() {
    if (!ativo() || renderizando || !pendente) return;
    pendente = false;
    renderizando = true;
    ultimoRender = performance.now();
    const resolucao = resolucaoPendente;
    resolucaoPendente = 1;
    const token = versao;
    const figuraRenderizada = figura;
    const identidadeRenderizada = identidade;
    const cameraRenderizada = cameraAtual;
    const sinal = new AbortController();
    controller?.abort();
    controller = sinal;
    try {
      const nova = await renderizarImagemFigura(figuraRenderizada, identidadeRenderizada, {
        camera: cameraRenderizada,
        resolucao,
        signal: sinal.signal,
        aparar: true,
      });
      await tick();
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      if (
        sinal.signal.aborted ||
        token !== versao ||
        figura !== figuraRenderizada ||
        identidade !== identidadeRenderizada
      )
        return;
      imagemTemporaria = nova;
      if (!arrastando) girando = false;
      onimagem?.(nova);
    } catch (erro) {
      if (
        !sinal.signal.aborted &&
        token === versao &&
        figura === figuraRenderizada &&
        identidade === identidadeRenderizada
      )
        onerro?.(erro);
    } finally {
      if (controller === sinal) controller = undefined;
      renderizando = false;
      if (pendente) agendar();
    }
  }
  function mover(evento: PointerEvent) {
    if (!arrastando || evento.pointerId !== ponteiro || !ativo()) return;
    evento.stopPropagation();
    const dx = evento.clientX - anterior.x,
      dy = evento.clientY - anterior.y;
    if (dx || dy) moveuNoArraste = true;
    anterior = { x: evento.clientX, y: evento.clientY };
    // Durante o giro só o canvas ao vivo é redesenhado (efeito acima); o PNG,
    // caro de codificar, é refeito uma vez ao soltar (`encerrar`).
    if (dx || dy) girando = true;
    cameraTemporaria = orbitarCamera(cameraAtual, dx, dy);
  }
  function encerrar(evento?: PointerEvent) {
    if (evento && evento.pointerId !== ponteiro) return;
    if (arrastando) evento?.stopPropagation();
    const finalizarRender = arrastando && moveuNoArraste && ativo();
    if (arrastando && frame.hasPointerCapture(ponteiro)) frame.releasePointerCapture(ponteiro);
    arrastando = false;
    ponteiro = -1;
    moveuNoArraste = false;
    if (finalizarRender) agendar(2);
  }
  function iniciar(evento: PointerEvent) {
    if (!ativo() || evento.button !== 0) return;
    if ((evento.target as Element | null)?.closest('button')) return;
    evento.stopPropagation();
    arrastando = true;
    moveuNoArraste = false;
    ponteiro = evento.pointerId;
    anterior = { x: evento.clientX, y: evento.clientY };
    frame.setPointerCapture(evento.pointerId);
  }
  function teclado(evento: KeyboardEvent) {
    if (!ativo()) return;
    if (evento.key === 'Home') {
      cameraTemporaria = undefined;
      evento.preventDefault();
      evento.stopPropagation();
      agendar(2);
      return;
    }
    const passos: Record<string, [number, number]> = {
      ArrowLeft: [-24, 0],
      ArrowRight: [24, 0],
      ArrowUp: [0, -24],
      ArrowDown: [0, 24],
    };
    const passo = passos[evento.key];
    if (!passo) return;
    evento.preventDefault();
    evento.stopPropagation();
    girando = true;
    cameraTemporaria = orbitarCamera(cameraAtual, ...passo);
    agendar(2);
  }
  function visibilidade() {
    if (document.visibilityState !== 'visible') {
      cancelarAgendamento();
      pendente = false;
      resolucaoPendente = 1;
      versao += 1;
      controller?.abort();
      encerrar();
    } else if (ativo() && pendente) agendar();
  }
  onMount(() => {
    observer = new IntersectionObserver(([entrada]) => {
      visivel = Boolean(entrada?.isIntersecting);
      if (!visivel) {
        cancelarAgendamento();
        pendente = false;
        resolucaoPendente = 1;
        versao += 1;
        controller?.abort();
        encerrar();
      } else if (pendente) agendar();
    });
    if (frame) observer.observe(frame);
    document.addEventListener('visibilitychange', visibilidade);
    const mediu = () => {
      medida += 1;
    };
    const tamanho = new ResizeObserver(mediu);
    if (frame) tamanho.observe(frame);
    window.addEventListener('resize', mediu);
    document.addEventListener('visibilitychange', mediu);
    return () => {
      versao += 1;
      resolucaoPendente = 1;
      controller?.abort();
      observer?.disconnect();
      document.removeEventListener('visibilitychange', visibilidade);
      cancelarAgendamento();
      versaoVivo += 1;
      tamanho.disconnect();
      window.removeEventListener('resize', mediu);
      document.removeEventListener('visibilitychange', mediu);
      if (rafVivo) cancelAnimationFrame(rafVivo);
    };
  });
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  class="figura-tikz-propria"
  bind:this={frame}
  class:interativa={interactive && figura.dimensao === 3}
  class:girando
  tabindex={interactive && figura.dimensao === 3 ? 0 : undefined}
  role={interactive && figura.dimensao === 3 ? 'group' : undefined}
  aria-label={interactive && figura.dimensao === 3
    ? `${label}. Use as setas para girar e Home para restaurar a vista.`
    : undefined}
  onpointerdown={iniciar}
  onpointermove={mover}
  onpointerup={encerrar}
  onpointercancel={encerrar}
  onlostpointercapture={() => encerrar()}
  onkeydown={teclado}
>
  {#if ehVetorial2d && svg2d}
    <svg
      class="tikz-svg-2d"
      viewBox={svg2d.viewBox}
      preserveAspectRatio="xMidYMid meet"
      style:width="100%"
      style:height="100%"
      role="img"
      aria-label={label}
    >
      <!-- eslint-disable svelte/no-at-html-tags -- geometria 2D gerada por construirSvg2dFigura (cores e números validados) --><!-- Geometria vetorial 2D gerada por `construirSvg2dFigura` (cores e números validados). -->{@html svg2d.markup}<!-- eslint-enable svelte/no-at-html-tags -->
    </svg>
    {#if rotulosSvg2d.length}
      {@render rotulosSobrepostos(rotulosSvg2d, svg2d.largura, svg2d.altura, escalaSvg2d)}
    {/if}
  {:else}
    <img
      class:coberta={vivoPronto}
      src={atual.png}
      alt={label}
      decoding="async"
      width={atual.largura}
      height={atual.altura}
      draggable="false"
    />
    <canvas
      bind:this={tela}
      class="ao-vivo"
      class:pronto={vivoPronto}
      aria-hidden="true"
      style:width={vivoPronto && quadroVivo ? `${quadroVivo.largura * escalaRotulos}px` : undefined}
      style:height={vivoPronto && quadroVivo ? `${quadroVivo.altura * escalaRotulos}px` : undefined}
    ></canvas>
    {#if vivoPronto && quadroVivo && rotulosVivos.length}
      {@render rotulosSobrepostos(rotulosVivos, quadroVivo.largura, quadroVivo.altura, escalaRotulos)}
    {/if}
  {/if}
  {#if interactive && figura.dimensao === 3}
    <div class="controles" aria-label="Controles de rotação">
      <button
        type="button"
        aria-label="Restaurar vista"
        title="Restaurar vista (Home)"
        onclick={() => {
          cameraTemporaria = undefined;
          agendar(2);
        }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M3 11a9 9 0 1 1 2.6 6.4" /><path d="M3 4v7h7" />
        </svg>
      </button>
    </div>
  {/if}
</div>

{#snippet rotulosSobrepostos(lista: readonly RotuloVivo[], largura: number, altura: number, escala: number)}
  <div
    class="rotulos"
    aria-hidden="true"
    style:width={`${largura}px`}
    style:height={`${altura}px`}
    style:transform={`translate(-50%, -50%) scale(${escala})`}
    style:font-family={identidade.familiaTexto}
    style:font-weight={identidade.pesoTexto}
  >
    {#each lista as rotulo (rotulo.id)}
      <!-- eslint-disable svelte/no-at-html-tags -- HTML do KaTeX (trust: false) gerado por renderizarRotulo; texto escapado -->
      <span
        class:simples={/^[A-Z0-9]$/.test(rotulo.html)}
        style:left={`${rotulo.x}px`}
        style:top={`${rotulo.y}px`}
        style:font-size={`${rotulo.tamanhoPx}px`}
        style:color={rotulo.cor}
      >
        {@html rotulo.html}<!-- eslint-enable svelte/no-at-html-tags -->
      </span>
    {/each}
  </div>
{/snippet}

<style>
  .figura-tikz-propria {
    position: relative;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    display: grid;
    place-items: center;
    overflow: hidden;
  }
  /* PNG, SVG 2D, canvas e rótulos ocupam a MESMA célula: o vivo cobre a reserva. */
  img,
  .ao-vivo,
  .tikz-svg-2d {
    grid-area: 1 / 1;
    display: block;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    object-fit: contain;
    user-select: none;
  }
  .tikz-svg-2d {
    overflow: visible;
  }
  /* `opacity`, não `visibility`: o texto alternativo continua para leitores de tela. */
  img.coberta {
    opacity: 0;
  }
  /* Fora do fluxo e centrado: girando, o canvas é MAIOR que a moldura (sangria) e
     não pode alargar a grade nem sair do centro em que os rótulos são postos. */
  .ao-vivo {
    visibility: hidden;
    pointer-events: none;
    position: absolute;
    inset-inline-start: 50%;
    inset-block-start: 50%;
    transform: translate(-50%, -50%);
    object-fit: fill;
  }
  .girando {
    overflow: visible;
  }
  .ao-vivo.pronto {
    visibility: visible;
  }
  .rotulos {
    position: absolute;
    inset-inline-start: 50%;
    inset-block-start: 50%;
    transform-origin: center;
    pointer-events: none;
    user-select: none;
    line-height: normal;
  }
  .rotulos span {
    position: absolute;
    display: inline-block;
    white-space: pre;
    transform: translate(-50%, -50%);
  }
  /* Centraliza a altura visível de maiúsculas e dígitos, sem a reserva para descendentes. */
  .rotulos span.simples {
    text-box: trim-both cap alphabetic;
    transform: translate(-50%, -50%) scale(0.82);
  }
  .interativa {
    touch-action: none;
    cursor: grab;
    outline-offset: 2px;
  }
  .interativa:active {
    cursor: grabbing;
  }
  .controles {
    position: absolute;
    inset-inline-end: 0.5rem;
    inset-block-end: 0.5rem;
    font: var(--deck-font-sm, calc(0.875rem * var(--deck-content-scale, 1))) / 1 sans-serif;
  }
  .controles button {
    display: grid;
    place-items: center;
    width: 2rem;
    height: 2rem;
    border: 1px solid var(--line, currentColor);
    border-radius: 0.4rem;
    background: var(--panel, Canvas);
    color: var(--ink, CanvasText);
    font: inherit;
    cursor: pointer;
  }
  /* Em `rem`: a letra do slide (cqw) deixava o ícone do tamanho de um ponto. */
  .controles svg {
    width: 1.1rem;
    height: 1.1rem;
  }
  .figura-tikz-propria:focus-visible,
  .controles button:focus-visible {
    outline: 2px solid var(--accent, currentColor);
    outline-offset: -3px;
  }
</style>
