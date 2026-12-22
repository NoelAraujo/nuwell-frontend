<script lang="ts">
  import { tick } from 'svelte';
  import { contentScale } from '../zoom/contentScale.svelte';
  import { idioma } from '../state/idioma.svelte';
  import {
    calculateMediaZoomSize,
    DEFAULT_SLIDE_WIDTH_PX,
    fitIntrinsicMediaSize,
    readMediaBaseSize,
    scaleMediaSizeToSlide,
  } from '../deck/mediaZoom';
  let {
    src,
    alt,
    loading = 'eager',
    attributes = {},
    trim = null,
    naturalScale = false,
    allowGrow = false,
    fitToFrame = false,
    baseScale = 1,
  }: {
    src: string;
    alt: string;
    loading?: 'eager' | 'lazy';
    attributes?: Record<string, unknown>;
    trim?: [string, string, string, string] | null;
    naturalScale?: boolean;
    allowGrow?: boolean;
    /** A imagem não pede tamanho próprio (sem opções graphicx): o quadro define a escala base. */
    fitToFrame?: boolean;
    /** Multiplicador do tamanho base da imagem (0,01 a 2; padrão 1 = 100%). */
    baseScale?: number;
  } = $props();
  // Marca a imagem que segue o quadro (altura fixa, sem opções próprias): o player do HTML refaz o mesmo encaixe
  // (`encaixarImagemNoQuadro`) quando o zoom muda.
  const noQuadro = $derived(fitToFrame && !allowGrow && !trim && !naturalScale && (baseScale ?? 1) === 1);
  let failed = $state(false);
  let imageElement = $state<HTMLImageElement>();
  $effect(() => {
    void src;
    void trim;
    void naturalScale;
    void allowGrow;
    void fitToFrame;
    const styles = String(attributes.style ?? '');
    const image = imageElement;
    failed = false;
    let active = true;
    void tick().then(() => {
      if (!active || !image) return;
      // Restore graphicx styles when switching growth modes or editing options.
      image.style.cssText = styles;
      if (image.complete && image.naturalWidth) {
        applyGeometry(image);
        applyZoom(image);
      }
    });
    return () => {
      active = false;
    };
  });
  // Read the inherited CSS scale so each preview follows its rendering context.
  // Observe the frame too: its available space changes when text/layout grows.
  $effect(() => {
    void contentScale.value;
    void allowGrow;
    void baseScale;
    const image = imageElement;
    if (!image) return;
    let active = true;
    void tick().then(() => {
      if (active) applyZoom(image);
    });
    const observer = new ResizeObserver(() => {
      if (image.complete && image.naturalWidth) requestAnimationFrame(() => applyZoom(image));
    });
    if (image.parentElement) observer.observe(image.parentElement);
    observer.observe(image);
    return () => {
      active = false;
      observer.disconnect();
    };
  });
  function applyZoom(image: HTMLImageElement) {
    const frame = image.parentElement;
    if (!frame || !image.complete || !image.naturalWidth) return;
    const cs = getComputedStyle(image);
    const globalScale = Number.parseFloat(cs.getPropertyValue('--deck-content-scale')) || 1;
    const slideScale = Number.parseFloat(cs.getPropertyValue('--deck-slide-content-scale')) || 1;
    const value = globalScale * slideScale;
    const escalaBase = Number.isFinite(baseScale) ? Math.max(0.01, Math.min(2, baseScale)) : 1;
    const caixa = caixaDaImagem(image);
    const podeExpandirLargura = (allowGrow && value > 1) || escalaBase > 1;
    const availableWidth = podeExpandirLargura ? null : caixa?.clientWidth || frame.clientWidth || null;
    const availableHeight = allowGrow || escalaBase > 1 ? null : caixa?.clientHeight || frame.clientHeight || null;
    if (trim) {
      const { visibleWidth, visibleHeight } = trimmedPixels(image, trim);
      if (visibleWidth <= 0 || visibleHeight <= 0) return;
      reiniciarBaseMedida(frame, `${src}\u0000${trim.join('|')}\u0000${String(attributes.style ?? '')}`);
      if (!frame.dataset.mediaBaseWidth || !frame.dataset.mediaBaseHeight) {
        const baseWidth = frame.clientWidth || availableWidth || 0;
        frame.dataset.mediaBaseWidth = String(baseWidth);
        frame.dataset.mediaBaseHeight = String(frame.clientHeight || (baseWidth * visibleHeight) / visibleWidth);
      }
      const baseWidth = Number(frame.dataset.mediaBaseWidth) * escalaBase;
      const baseHeight = Number(frame.dataset.mediaBaseHeight) * escalaBase;
      const cropViewport = calculateMediaZoomSize(baseWidth, baseHeight, value, availableWidth, availableHeight);
      if (cropViewport) {
        frame.style.width = `${cropViewport.width}px`;
        frame.style.height = `${cropViewport.height}px`;
      }
      applyGeometry(image);
      return;
    }
    const base = baseDaImagem(image);
    if (!base) return;
    const target = calculateMediaZoomSize(
      base.width * escalaBase,
      base.height * escalaBase,
      value,
      availableWidth,
      availableHeight,
    );
    if (!target) return;
    const width = `${target.width}px`;
    const height = allowGrow ? 'auto' : `${target.height}px`;
    if (image.style.width !== width) image.style.width = width;
    if (image.style.height !== height) image.style.height = height;
    const maxWidth = naturalScale || podeExpandirLargura ? 'none' : '100%';
    if (image.style.maxWidth !== maxWidth) image.style.maxWidth = maxWidth;
    if (image.style.maxHeight !== 'none') image.style.maxHeight = 'none';
  }
  /** Com a legenda abaixo da imagem, a área da mídia é o quadro, não a figura inteira. */
  function caixaDaImagem(image: HTMLImageElement) {
    const figure = image.closest<HTMLElement>('.d-photo');
    const legendaAbaixo = figure?.dataset.legenda === 'academica' || figure?.dataset.legenda === 'simples';
    return (legendaAbaixo ? image.parentElement : figure) ?? image.parentElement;
  }
  /** Zera a base medida quando a imagem, as opções ou o modo mudam (a chave identifica a medição). */
  function reiniciarBaseMedida(alvo: HTMLElement, chave: string) {
    if (alvo.dataset.mediaBaseKey === chave) return;
    delete alvo.dataset.mediaBaseWidth;
    delete alvo.dataset.mediaBaseHeight;
    alvo.dataset.mediaBaseKey = chave;
  }
  /**
   * Base da imagem sem zoom, medida uma vez e reusada entre os modos fixo e
   * crescente: sem isso a transição 100%→110% mudaria a base e a imagem pularia.
   * As dimensões `offset` excluem transform.
   */
  function baseDaImagem(image: HTMLImageElement) {
    if (fitToFrame) {
      // Sem opções graphicx a base é sempre "a imagem inteira dentro do quadro".
      // Medir `offsetWidth` no primeiro quadro da apresentação pegava a imagem no
      // tamanho natural (o quadro ainda não tinha largura) e congelava esse valor:
      // a foto ficava menor na tela cheia do que no palco. O quadro é a fonte da verdade.
      const caixa = caixaDaImagem(image);
      const frame = image.parentElement;
      const largura = caixa?.clientWidth || frame?.clientWidth || 0;
      if (!(largura > 0)) return null;
      if (allowGrow) return { width: largura, height: (largura * image.naturalHeight) / image.naturalWidth };
      const altura = caixa?.clientHeight || frame?.clientHeight || 0;
      if (!(altura > 0)) return null;
      return fitIntrinsicMediaSize(
        image.naturalWidth,
        image.naturalHeight,
        largura,
        altura,
        getComputedStyle(image).objectFit,
      );
    }
    reiniciarBaseMedida(image, `${src}\u0000${String(attributes.style ?? '')}\u0000${naturalScale}`);
    if (!image.dataset.mediaBaseWidth || !image.dataset.mediaBaseHeight) {
      const declaredWidth = Number(image.getAttribute('width')) || undefined;
      const declaredHeight = Number(image.getAttribute('height')) || undefined;
      const base = readMediaBaseSize({
        width: declaredWidth || image.offsetWidth,
        height: declaredHeight || image.offsetHeight,
        renderedWidth: image.offsetWidth,
        renderedHeight: image.offsetHeight,
        naturalWidth: image.naturalWidth,
        naturalHeight: image.naturalHeight,
      });
      if (!base) return null;
      const fitted =
        !declaredWidth && !declaredHeight
          ? fitIntrinsicMediaSize(
              image.naturalWidth,
              image.naturalHeight,
              base.width,
              base.height,
              getComputedStyle(image).objectFit,
            )
          : null;
      image.dataset.mediaBaseWidth = String(fitted?.width ?? base.width);
      image.dataset.mediaBaseHeight = String(fitted?.height ?? base.height);
    }
    return readMediaBaseSize({
      naturalWidth: Number(image.dataset.mediaBaseWidth),
      naturalHeight: Number(image.dataset.mediaBaseHeight),
    });
  }
  /** Fatores de comprimento do TeX/CSS para px (`pt` é o padrão do graphicx). */
  const PX_POR_UNIDADE: Readonly<Record<string, number>> = { pt: 96 / 72, px: 1, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 };
  function toPixels(length: string, basis: number) {
    const match = length.match(/^([+-]?(?:\d*\.)?\d+)(pt|px|mm|cm|in|%)?$/i);
    if (!match) return 0;
    const amount = Number(match[1]);
    const unit = (match[2] || 'pt').toLowerCase();
    return unit === '%' ? (basis * amount) / 100 : amount * PX_POR_UNIDADE[unit];
  }
  /** `trim` é [esquerda, baixo, direita, topo] (ordem do graphicx); devolve em px da imagem natural. */
  function trimmedPixels(
    image: HTMLImageElement,
    [leftValue, bottomValue, rightValue, topValue]: [string, string, string, string],
  ) {
    const left = toPixels(leftValue, image.naturalWidth);
    const right = toPixels(rightValue, image.naturalWidth);
    const top = toPixels(topValue, image.naturalHeight);
    const bottom = toPixels(bottomValue, image.naturalHeight);
    return {
      left,
      top,
      visibleWidth: image.naturalWidth - left - right,
      visibleHeight: image.naturalHeight - top - bottom,
    };
  }
  function applyGeometry(image: HTMLImageElement) {
    if (trim) {
      const { left, top, visibleWidth, visibleHeight } = trimmedPixels(image, trim);
      const frame = image.parentElement
        ? { width: image.parentElement.clientWidth, height: image.parentElement.clientHeight }
        : null;
      if (!frame || visibleWidth <= 0 || visibleHeight <= 0) return;
      const factor = Math.max(frame.width / visibleWidth, frame.height / visibleHeight);
      image.style.position = 'absolute';
      image.style.width = `${image.naturalWidth * factor}px`;
      image.style.height = `${image.naturalHeight * factor}px`;
      image.style.left = `${-left * factor - Math.max(0, visibleWidth * factor - frame.width) / 2}px`;
      image.style.top = `${-top * factor - Math.max(0, visibleHeight * factor - frame.height) / 2}px`;
      image.style.maxWidth = 'none';
      image.style.maxHeight = 'none';
      image.style.flex = 'none';
      image.style.transformOrigin = 'top left';
      return;
    }
    if (naturalScale) {
      // Physical DPI is not a browser intrinsic metric. Growing slides use
      // natural pixels and the content lane as a cap; fixed thumbnails size
      // from the slide-relative intrinsic ratio, retaining the same proportion.
      if (allowGrow) {
        image.style.width = `${image.naturalWidth}px`;
        image.style.height = `${image.naturalHeight}px`;
      } else {
        const slideWidth = image.closest<HTMLElement>('.deck-slide')?.clientWidth || 900;
        const size = scaleMediaSizeToSlide(image.naturalWidth, image.naturalHeight, slideWidth, DEFAULT_SLIDE_WIDTH_PX);
        if (size) {
          image.style.width = `${size.width}px`;
          image.style.height = `${size.height}px`;
        }
      }
      image.style.maxWidth = 'none';
      image.style.maxHeight = 'none';
      image.style.flex = 'none';
    }
  }
  function loaded(event: Event) {
    failed = false;
    applyGeometry(event.currentTarget as HTMLImageElement);
    applyZoom(event.currentTarget as HTMLImageElement);
  }
</script>

<img
  bind:this={imageElement}
  {...attributes}
  data-ajuste-quadro={noQuadro ? '' : undefined}
  {src}
  {alt}
  {loading}
  draggable="false"
  ondragstart={(event) => event.preventDefault()}
  decoding="async"
  onerror={() => {
    failed = true;
  }}
  onload={loaded}
/>
{#if failed}<div {...attributes} class="image-unavailable">
    <strong>{idioma.atual === 'pt-BR' ? 'Imagem indisponível' : 'Image unavailable'}</strong><span>{alt || src}</span>
  </div>{/if}

<style>
  .image-unavailable {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.5em;
    padding: 1em;
    background: var(--panel);
    color: var(--deck-ink);
    font-size: var(--deck-font-secundario);
    text-align: center;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
</style>
