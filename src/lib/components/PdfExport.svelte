<script lang="ts">
  import { tick } from 'svelte';
  import { autossave } from '../projetos/autossave.svelte';
  import { numerarEquacoes } from '../math/equationNumbering';
  import { editor } from '../state/editor.svelte';
  import { t } from '../state/idioma.svelte';
  import { PIXELS_PER_CENTIMETER } from '../presentation/slideDimensions';
  import { prepararFigurasParaExportacao } from '../tikz/exportacao';
  import { aguardarRealcesCodigoPendentes } from '../deck/syntaxHighlighting';
  import { aguardarComponentesSlidePendentes } from './deckSlideCarregamento';
  import { pdfPreferencias } from '../state/pdfPreferencias.svelte';
  import { contentScale } from '../zoom/contentScale.svelte';
  import {
    baixarArquivoPdf,
    baixarPdf,
    imprimirPdfNativo,
    PdfServidorIndisponivelError,
    servidorPdfDisponivel,
  } from '../presentation/pdfDownload';
  import { gerarPdfNoNavegador, PdfNoNavegadorIndisponivelError } from '../presentation/pdfNoNavegador';
  import DeckSlide from './DeckSlide.svelte';
  import { estadosDeExportacaoTimeline } from '../blocos/timeline/ligacao';
  import '../../styles/pdf-export.css';

  const MIN_PDF_PAGE_PX = PIXELS_PER_CENTIMETER;
  const MAX_PDF_PAGE_PX = 200 * 96;
  const MM_PER_PX = 25.4 / 96;

  let exporting = $state(false);
  /** Páginas já desenhadas quando o PDF é gerado no navegador. */
  let progresso = $state<{ feitas: number; total: number } | null>(null);
  let exportRoot = $state<HTMLDivElement>();
  let canvasSnapshots: HTMLImageElement[] = [];

  const visibleSlides = $derived(editor.slides.filter((slide) => !slide.hidden));
  // Etapas de timeline e de artigo viram páginas adicionais do mesmo slide.
  const paginas = $derived(
    visibleSlides.flatMap((slide) => {
      const eventosTimeline = estadosDeExportacaoTimeline(slide);
      const etapasArtigo = Math.max(
        1,
        ...slide.blocks.map((bloco) =>
          bloco.type === 'artigo' && bloco.data.porEtapas
            ? 1 + Math.max(0, bloco.data.destaques.length - bloco.data.passoInicial)
            : 1,
        ),
      );
      const estados = Math.max(eventosTimeline, etapasArtigo);
      return Array.from({ length: estados }, (_, i) => ({
        slide,
        evento: eventosTimeline > 1 ? i : undefined,
        etapaArtigo: etapasArtigo > 1 ? i : undefined,
      }));
    }),
  );
  const equationNumbers = $derived(numerarEquacoes(editor.slides));
  const slideRatio = $derived(editor.slideWidthPx / editor.slideHeightPx);
  const escalaPdf = $derived(pdfPreferencias.normalizarZoom ? '1' : contentScale.css);
  // Página de PDF tem altura fixa (`overflow: hidden`): `alturaAcompanha: true`
  // desligava `limitarConteudo` e deixava figuras/blocos ultrapassarem a base da folha.
  const alturaAcompanhaPdf = false;

  /** Move `#pdf-export-root` para filho direto de `document.body` (evita herdar overflow/altura do editor). */
  function portalBody(node: HTMLElement) {
    document.body.appendChild(node);
    return {
      destroy() {
        if (node.parentNode === document.body) node.remove();
      },
    };
  }

  function limparSnapshotsCanvas() {
    for (const img of canvasSnapshots) img.remove();
    canvasSnapshots = [];
    if (exportRoot) {
      for (const canvas of exportRoot.querySelectorAll<HTMLCanvasElement>('canvas[data-pdf-snapshotted]')) {
        delete canvas.dataset.pdfSnapshotted;
      }
    }
  }

  function capturarCanvasesParaImpressao(raiz: HTMLElement) {
    limparSnapshotsCanvas();
    for (const canvas of raiz.querySelectorAll<HTMLCanvasElement>('canvas')) {
      if (canvas.width === 0 || canvas.height === 0) continue;
      try {
        const dataUrl = canvas.toDataURL('image/png');
        if (!dataUrl || dataUrl === 'data:,') continue;
        const img = document.createElement('img');
        img.className = 'pdf-canvas-snapshot';
        img.src = dataUrl;
        img.alt = '';
        img.setAttribute('aria-hidden', 'true');
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          img.style.width = `${rect.width}px`;
          img.style.height = `${rect.height}px`;
        }
        canvas.dataset.pdfSnapshotted = '1';
        canvas.insertAdjacentElement('afterend', img);
        canvasSnapshots.push(img);
      } catch {
        // Canvas com origem cruzada (tainted) continua sendo impresso diretamente.
      }
    }
  }

  async function waitForAssets() {
    if (!exportRoot) throw new Error(t('export.pdfFailed'));
    await aguardarComponentesSlidePendentes();
    await tick();
    await document.fonts.ready;
    try {
      await prepararFigurasParaExportacao(exportRoot, 30_000);
    } catch (erro) {
      // Se alguma figura TikZ/imagem remota falhar, ainda permitimos imprimir os demais slides.
      console.warn('[nuwell:pdf] Aviso ao preparar figuras para PDF:', erro);
    }
    await Promise.all(
      Array.from(exportRoot.querySelectorAll('img'))
        .filter((image) => image.getAttribute('src'))
        .map((image) => image.decode().catch(() => {})),
    );
    await aguardarRealcesCodigoPendentes();
    await tick();
    exportRoot.querySelectorAll<HTMLElement>('[data-block]').forEach((block) => {
      block.dispatchEvent(new Event('contentgeometryfitnow'));
    });
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    capturarCanvasesParaImpressao(exportRoot);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }

  export async function open() {
    const width = editor.slideWidthPx;
    const height = editor.slideHeightPx;
    if (width < MIN_PDF_PAGE_PX || height < MIN_PDF_PAGE_PX || width > MAX_PDF_PAGE_PX || height > MAX_PDF_PAGE_PX) {
      editor.notificar(t('export.pdfDimensionsUnsupported'));
      return false;
    }
    if (!visibleSlides.length) {
      editor.notificar(t('export.pdfNoSlides'));
      return false;
    }
    if (exporting) return false;

    exporting = true;
    await tick();
    try {
      await waitForAssets();
      const widthMm = (width * MM_PER_PX).toFixed(2);
      const heightMm = (height * MM_PER_PX).toFixed(2);
      const regraPagina = `@page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }`;
      if (!exportRoot) throw new Error(t('export.pdfFailed'));
      // 1) Servidor que gera PDF com texto de verdade (o app rodando no computador).
      if (await servidorPdfDisponivel()) {
        try {
          await baixarPdf(exportRoot, regraPagina, editor.title);
          return true;
        } catch (erroServidor) {
          if (!(erroServidor instanceof PdfServidorIndisponivelError)) throw erroServidor;
        }
      }
      // 2) No site: o navegador desenha cada slide e o arquivo baixa direto.
      try {
        const pdf = await gerarPdfNoNavegador(exportRoot, {
          largura: width,
          altura: height,
          titulo: editor.title,
          aoProgredir: (feitas, total) => (progresso = { feitas, total }),
        });
        baixarArquivoPdf(pdf, editor.title);
      } catch (erroNavegador) {
        // 3) Navegador que não deixa ler o desenho (Safari): janela de impressão.
        if (!(erroNavegador instanceof PdfNoNavegadorIndisponivelError) || typeof window.print !== 'function') {
          throw erroNavegador;
        }
        console.warn('[nuwell:pdf] Sem desenho no navegador; abrindo a impressão.', erroNavegador);
        progresso = null;
        await imprimirPdfNativo(regraPagina, editor.title);
      }
      return true;
    } catch (error) {
      console.warn('[nuwell:pdf] Falha ao baixar o arquivo:', error);
      editor.announcement = t('export.pdfFailed');
      editor.actionRevision++;
      return false;
    } finally {
      limparSnapshotsCanvas();
      progresso = null;
      exporting = false;
    }
  }
</script>

{#if exporting}
  <div class="pdf-progresso" role="status" aria-live="polite" use:portalBody>
    <span class="pdf-progresso-giro" aria-hidden="true"></span>
    {progresso
      ? t('export.pdfProgress', { feitas: progresso.feitas, total: progresso.total })
      : t('export.pdfPreparing')}
  </div>
  <div
    use:portalBody
    bind:this={exportRoot}
    id="pdf-export-root"
    style:--slide-ratio={slideRatio}
    style:--deck-content-scale={escalaPdf}
    style:--pdf-page-width={`${editor.slideWidthPx}px`}
    style:--pdf-page-height={`${editor.slideHeightPx}px`}
  >
    {#each paginas as { slide, evento, etapaArtigo } (`${slide.id}:${evento ?? 0}:${etapaArtigo ?? 0}`)}
      <div class="pdf-export-page" data-pdf-page={slide.id}>
        <DeckSlide
          projeto={autossave.nome || ''}
          {slide}
          eventoTimeline={evento}
          {etapaArtigo}
          {equationNumbers}
          class="pdf-export-slide"
          ariaHidden
          skeleton={false}
          imageLoading="eager"
          alturaAcompanha={alturaAcompanhaPdf}
          showLabels={editor.showSlideLabels}
        />
      </div>
    {/each}
  </div>
{/if}

<style>
  .pdf-progresso {
    position: fixed;
    inset-block-end: 24px;
    inset-inline-start: 50%;
    z-index: var(--layer-notification);
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 16px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--panel);
    color: var(--ink);
    font: 500 14px/1.2 var(--font-ui, sans-serif);
    font-variant-numeric: tabular-nums;
    box-shadow: 0 6px 24px rgb(0 0 0 / 0.16);
    transform: translateX(-50%);
  }
  .pdf-progresso-giro {
    width: 14px;
    height: 14px;
    border: 2px solid color-mix(in srgb, var(--accent) 25%, transparent);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: pdf-progresso-giro 0.8s linear infinite;
  }
  @keyframes pdf-progresso-giro {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .pdf-progresso-giro {
      animation: none;
    }
  }
</style>
