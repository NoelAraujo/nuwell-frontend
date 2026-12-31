<script lang="ts">
  import { tick } from 'svelte';
  import { autossave } from '../projetos/autossave.svelte';
  import { slugDoTitulo } from '../deck/projetos';
  import { numerarEquacoes } from '../math/equationNumbering';
  import { editor } from '../state/editor.svelte';
  import { idioma } from '../state/idioma.svelte';
  import { contentScale } from '../zoom/contentScale.svelte';
  import { prepararFigurasParaExportacao } from '../tikz/exportacao';
  import { aguardarRealcesCodigoPendentes } from '../deck/syntaxHighlighting';
  import { aguardarComponentesSlidePendentes } from './deckSlideCarregamento';
  import {
    presentationMotion,
    resolveSlideAnimation,
    resolveSlideTransition,
  } from '../slides/presentationMotion.svelte';
  import { detectarRecursosHtml } from '../exportacao/htmlRecursos';
  import { coletarCssDoDocumento, embutirFontesNoCss } from '../exportacao/htmlCss';
  import {
    gerarHtmlApresentacao,
    gerarZipApresentacao,
    prepararEntradasZipHtml,
    type SlideHtmlCapturado,
  } from '../exportacao/gerarHtmlApresentacao';
  import { MidiaHtml } from '../exportacao/midiaHtml';
  import type { Slide } from '../types';
  import DeckSlide from './DeckSlide.svelte';
  import { estadosDeExportacaoTimeline } from '../blocos/timeline/ligacao';

  let dialogEl = $state<HTMLDialogElement>();
  let exportRoot = $state<HTMLDivElement>();
  let capturing = $state(false);
  let exporting = $state(false);
  let formato = $state<'html' | 'zip'>('html');
  let incluirNotas = $state(true);
  let embutirFontesOffline = $state(true);

  const label = (pt: string, en: string) => (idioma.atual === 'pt-BR' ? pt : en);
  const visibleSlides = $derived(editor.slides.filter((slide) => !slide.hidden));
  // Uma captura por evento da linha do tempo; o player alterna entre elas a cada avanço.
  const capturas = $derived(
    visibleSlides.flatMap((slide) => {
      const estados = estadosDeExportacaoTimeline(slide);
      return Array.from({ length: estados }, (_, i) => ({ slide, evento: estados > 1 ? i : undefined }));
    }),
  );
  const equationNumbers = $derived(numerarEquacoes(editor.slides));
  const recursosPrevios = $derived(
    detectarRecursosHtml({
      slides: visibleSlides,
      transicaoGlobal: presentationMotion.transition,
      animacaoGlobal: presentationMotion.animation,
    }),
  );

  function portalBody(node: HTMLElement) {
    document.body.appendChild(node);
    return {
      destroy() {
        if (node.parentNode === document.body) node.remove();
      },
    };
  }

  export function open() {
    if (!visibleSlides.length) {
      editor.notificar(label('Nenhum slide visível para exportar.', 'No visible slides to export.'));
      return;
    }
    incluirNotas = recursosPrevios.temNotas;
    embutirFontesOffline = recursosPrevios.temMatematica;
    formato = 'html';
    if (dialogEl && !dialogEl.open) dialogEl.showModal();
  }

  function close() {
    if (exporting) return;
    if (dialogEl?.open) dialogEl.close();
  }

  async function urlParaDataUrl(url: string, cache: Map<string, string>): Promise<string> {
    if (!url || url.startsWith('data:')) return url;
    const cached = cache.get(url);
    if (cached !== undefined) return cached;
    try {
      const resp = await fetch(url);
      if (!resp.ok) return url;
      const blob = await resp.blob();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : url);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
      cache.set(url, dataUrl);
      return dataUrl;
    } catch {
      return url;
    }
  }

  async function prepararSlideClonado(slide: Slide, slideNode: HTMLElement, cacheUrls: Map<string, string>, midia: MidiaHtml): Promise<string> {
    // 1) Anota dimensões base nas imagens visíveis (para o zoom do player) e congela canvases.
    const origCanvases = Array.from(slideNode.querySelectorAll<HTMLCanvasElement>('canvas'));
    const canvasDataUrls = origCanvases.map((c) => {
      try {
        return c.width > 0 && c.height > 0 ? c.toDataURL('image/png') : '';
      } catch {
        return '';
      }
    });

    const origImgs = Array.from(slideNode.querySelectorAll<HTMLImageElement>('img'));
    const imgRects = origImgs.map((img) => {
      const r = img.getBoundingClientRect();
      return { w: r.width, h: r.height };
    });

    const clone = slideNode.cloneNode(true) as HTMLElement;

    // Remove quaisquer elementos de edição inline/toolbar que não pertencem ao modo leitura
    clone
      .querySelectorAll('.figure-inline-editor, [data-editor-only], .block-tools-layer')
      .forEach((el) => el.remove());

    // Substitui canvases por snapshots <img>
    const cloneCanvases = Array.from(clone.querySelectorAll<HTMLCanvasElement>('canvas'));
    cloneCanvases.forEach((c, idx) => {
      const dataUrl = canvasDataUrls[idx];
      if (c.closest('.objeto3d') || !dataUrl || dataUrl === 'data:,') return;
      const img = document.createElement('img');
      img.src = dataUrl;
      img.alt = '';
      img.style.width = '100%';
      img.style.height = '100%';
      img.style.objectFit = 'contain';
      c.replaceWith(img);
    });

    // Converte URLs blob: e /api/projetos/... para data: e anota dimensões base
    const cloneImgs = Array.from(clone.querySelectorAll<HTMLImageElement>('img'));
    await Promise.all(
      cloneImgs.map(async (img, idx) => {
        const src = img.getAttribute('src') ?? '';
        if (src && !src.startsWith('data:')) {
          const dataUrl = await urlParaDataUrl(src, cacheUrls);
          img.setAttribute('src', dataUrl);
        }
        const rect = imgRects[idx];
        const isBg = Boolean(img.closest('.deck-slide-bg'));
        if (!isBg && rect && rect.w > 0 && rect.h > 0) {
          img.setAttribute('data-nw-base-w', String(Math.round(rect.w)));
          img.setAttribute('data-nw-base-h', String(Math.round(rect.h)));
        }
      }),
    );

    await midia.preparar(slide, clone, autossave.nome || slugDoTitulo(editor.title), formato);
    return clone.outerHTML;
  }

  /** Junta as linhas do tempo das capturas extras ao lado da primeira, escondidas. */
  function juntarEventos(base: HTMLElement, extras: HTMLElement[]) {
    // Altera o próprio nó (fora da tela e descartado após a captura): cloná-lo apagaria os canvases.
    const outras = extras.map((node) => Array.from(node.querySelectorAll('.timeline')));
    base.querySelectorAll<HTMLElement>('.timeline').forEach((linha, posicao) => {
      const versoes = [linha, ...outras.map((lista) => lista[posicao]!.cloneNode(true) as HTMLElement)];
      versoes.forEach((versao, indice) => {
        versao.setAttribute('data-nw-evento', String(indice));
        versao.setAttribute('data-nw-eventos', String(versoes.length));
        if (indice) versao.style.display = 'none';
      });
      linha.after(...versoes.slice(1));
    });
  }

  function baixarBlob(blob: Blob, nome: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = nome;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  export async function baixarPeloAssistente() {
    if (exporting || dialogEl?.open) return false;
    formato = 'html';
    incluirNotas = false;
    embutirFontesOffline = recursosPrevios.temMatematica;
    return executarExportacao();
  }

  async function executarExportacao() {
    if (exporting || !visibleSlides.length) return false;
    exporting = true;
    capturing = true;
    await tick();

    try {
      if (!exportRoot) throw new Error(label('Falha ao preparar slides.', 'Failed to prepare slides.'));
      await aguardarComponentesSlidePendentes();
      await tick();
      await document.fonts.ready;
      try {
        await prepararFigurasParaExportacao(exportRoot, 30_000);
      } catch (erro) {
        console.warn('[nuwell:html] Aviso ao preparar figuras para HTML:', erro);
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

      const sinaisDom = {
        temKatex: exportRoot.querySelector('.katex') !== null,
        temFragmentos: exportRoot.querySelector('[data-fragment]') !== null,
        temEquationMorph: exportRoot.querySelector('.equation-morph-fragment') !== null,
      };

      const recursos = detectarRecursosHtml({
        slides: visibleSlides,
        transicaoGlobal: presentationMotion.transition,
        animacaoGlobal: presentationMotion.animation,
        sinaisDom,
      });

      const cacheUrls = new Map<string, string>();
      const midia = new MidiaHtml();
      const slideNodes = Array.from(
        exportRoot.querySelectorAll<HTMLElement>(':scope > .html-export-slot > .deck-slide'),
      );
      const slidesCapturados: SlideHtmlCapturado[] = [];

      for (const slide of visibleSlides) {
        const [node, ...extras] = slideNodes.filter((_, i) => capturas[i]?.slide === slide);
        if (!node) continue;
        juntarEventos(node, extras);
        const html = await prepararSlideClonado(slide, node, cacheUrls, midia);
        const trans = resolveSlideTransition(slide, {
          transition: presentationMotion.transition,
          transitionSpeed: presentationMotion.transitionSpeed,
        });
        slidesCapturados.push({
          id: slide.id,
          html,
          ...(slide.notes?.trim() ? { notes: slide.notes } : {}),
          ...(trans.transition !== presentationMotion.transition ? { transition: trans.transition } : {}),
          ...(trans.speed !== presentationMotion.transitionSpeed ? { transitionSpeed: trans.speed } : {}),
        });
      }

      const { css: cssBase, urlsFontesKatex, urlsFontesDoSlide, urlsEntornosArtigo, enderecos } = coletarCssDoDocumento(document, recursos);
      // A fonte do texto vai sempre: sem ela o HTML quebra as linhas em outros pontos que o editor.
      const fontes = [
        ...urlsFontesDoSlide,
        ...urlsEntornosArtigo,
        ...(embutirFontesOffline && recursos.temMatematica ? urlsFontesKatex : []),
      ];
      const cssConteudo = await embutirFontesNoCss(cssBase, fontes, (url) => enderecos.get(url) ?? url);

      const { SCRIPTS_PLAYER_HTML, SCRIPT_MIDIA_HTML, carregarPlayer3d } = await import('../exportacao/carregarPlayerHtml');
      const slug = autossave.nome || slugDoTitulo(editor.title) || 'apresentacao';

      const opcoes = {
        titulo: editor.title,
        idioma: idioma.atual,
        tema: document.documentElement.dataset.theme || 'light',
        // A cor já resolvida: o estado `accent` guarda o nome da opção ("petroleo"), que como cor CSS é inválido
        // e apagava a cor das caixas, bordas e títulos no arquivo.
        accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#356fd1',
        width: editor.slideWidthPx,
        height: editor.slideHeightPx,
        initialZoom: contentScale.value,
        transition: presentationMotion.transition,
        transitionSpeed: presentationMotion.transitionSpeed,
        incluirNotas,
        slides: slidesCapturados,
        cssConteudo,
        recursos,
        scripts: {
          ...SCRIPTS_PLAYER_HTML,
          ...(midia.temArquivos ? { midia: SCRIPT_MIDIA_HTML } : {}),
          ...(await carregarPlayer3d({ modelos: midia.temModelos, disciplinas: midia.disciplinasDeCenas, palco: midia.temPalco })),
        },
      };

      if (formato === 'zip') {
        const res = midia.temArquivos
          ? await (async () => {
              const { html, arquivosAssets } = prepararEntradasZipHtml(opcoes);
              return midia.pacote(html, arquivosAssets);
            })()
          : (() => {
              const { zipBytes, totalAssets } = gerarZipApresentacao(opcoes);
              return { blob: new Blob([new Uint8Array(zipBytes)], { type: 'application/zip' }), totalAssets };
            })();
        baixarBlob(res.blob, `${slug}-html.zip`);
        const kb = Math.round(res.blob.size / 1024);
        editor.notificar(
          label(
            `Pacote HTML exportado (${kb} KB, ${res.totalAssets} mídia(s)).`,
            `HTML package exported (${kb} KB, ${res.totalAssets} media file(s)).`,
          ),
        );
      } else {
        const res = gerarHtmlApresentacao(opcoes);
        const blob = await midia.documento(res.html);
        baixarBlob(blob, `${slug}.html`);
        const kb = Math.round(blob.size / 1024);
        editor.notificar(label(`HTML da apresentação baixado (${kb} KB).`, `Presentation HTML downloaded (${kb} KB).`));
      }

      if (dialogEl?.open) dialogEl.close();
      return true;
    } catch (erro) {
      console.error('[nuwell:html] Falha ao exportar HTML:', erro);
      editor.notificar(
        erro instanceof Error ? erro.message : label('Não foi possível exportar o HTML da apresentação.', 'Could not export the presentation HTML.'),
      );
      return false;
    } finally {
      capturing = false;
      exporting = false;
    }
  }
</script>

<dialog
  bind:this={dialogEl}
  class="html-export-dialog"
  aria-labelledby="html-export-title"
  oncancel={(e) => {
    if (exporting) e.preventDefault();
  }}
>
  <form
    class="html-export-form"
    method="dialog"
    onsubmit={(e) => {
      e.preventDefault();
      void executarExportacao();
    }}
  >
    <header class="html-export-head">
      <h2 id="html-export-title">{label('Gerar HTML', 'Generate HTML')}</h2>
      <button
        type="button"
        class="html-export-close"
        onclick={close}
        disabled={exporting}
        aria-label={label('Fechar', 'Close')}
      >
        ×
      </button>
    </header>

    <p class="html-export-desc">
      {label(
        'Gera uma versão somente leitura e animada (com transições, zoom e bloco de notas), incluindo apenas os recursos usados neste deck.',
        'Generates a read-only animated version (with transitions, zoom and speaker notes), bundling only the features used in this deck.',
      )}
    </p>

    <fieldset class="html-export-group">
      <legend>{label('Formato do download', 'Download format')}</legend>
      <label class="html-export-radio">
        <input type="radio" name="formato" value="html" bind:group={formato} disabled={exporting} />
        <span>
          <strong>{label('Arquivo único (.html)', 'Single file (.html)')}</strong>
          <small>
            {label(
              'Abre com duplo clique offline; imagens repetidas são deduplicadas.',
              'Opens offline with a double click; repeated images are deduplicated.',
            )}
          </small>
        </span>
      </label>
      <label class="html-export-radio">
        <input type="radio" name="formato" value="zip" bind:group={formato} disabled={exporting} />
        <span>
          <strong>{label('Pacote (.zip com index.html + assets/)', 'Package (.zip with index.html + assets/)')}</strong>
          <small>
            {label(
              'Melhor para apresentações com muitas fotos pesadas.',
              'Best for presentations with many heavy images.',
            )}
          </small>
        </span>
      </label>
    </fieldset>

    <div class="html-export-checks">
      {#if recursosPrevios.temNotas}
        <label class="html-export-check">
          <input type="checkbox" bind:checked={incluirNotas} disabled={exporting} />
          <span>
            {label('Incluir bloco de notas do apresentador (atalho N)', 'Include speaker notes panel (shortcut N)')}
          </span>
        </label>
      {/if}
      {#if recursosPrevios.temMatematica}
        <label class="html-export-check">
          <input type="checkbox" bind:checked={embutirFontesOffline} disabled={exporting} />
          <span>
            {label('Embutir fontes KaTeX para uso 100% offline', 'Embed KaTeX fonts for 100% offline viewing')}
          </span>
        </label>
      {/if}
    </div>

    <div class="html-export-modules" aria-label={label('Módulos detectados', 'Detected modules')}>
      <span class="html-export-pill">Player enxuto</span>
      {#if recursosPrevios.temFragmentos}<span class="html-export-pill">{label('Animações', 'Animations')}</span>{/if}
      {#if recursosPrevios.usaMotorFlow}<span class="html-export-pill">Flow</span>{/if}
      {#if recursosPrevios.usaEquationMorph}<span class="html-export-pill">Equation Morph</span>{/if}
      {#if recursosPrevios.temMatematica}<span class="html-export-pill">KaTeX</span>{/if}
      {#if recursosPrevios.temCodigo}<span class="html-export-pill">{label('Código', 'Code')}</span>{/if}
      {#if recursosPrevios.temTimelineEtapas || recursosPrevios.temFormasEtapas}<span class="html-export-pill">
          {label('Etapas', 'Steps')}
        </span>{/if}
      {#if incluirNotas && recursosPrevios.temNotas}<span class="html-export-pill">{label('Notas', 'Notes')}</span>{/if}
    </div>

    <footer class="html-export-actions">
      <button type="button" class="btn-secondary" onclick={close} disabled={exporting}>
        {label('Cancelar', 'Cancel')}
      </button>
      <button type="submit" class="btn-primary" disabled={exporting}>
        {exporting
          ? label('Gerando HTML…', 'Generating HTML…')
          : formato === 'zip'
            ? label('Baixar pacote .zip', 'Download .zip package')
            : label('Baixar arquivo .html', 'Download .html file')}
      </button>
    </footer>
  </form>
</dialog>

{#if capturing}
  <div
    id="html-export-root"
    class="html-export-offscreen"
    aria-hidden="true"
    use:portalBody
    bind:this={exportRoot}
    style:--deck-content-scale={contentScale.css}
  >
    {#each capturas as { slide, evento } (`${slide.id}:${evento ?? 0}`)}
      {@const anim = resolveSlideAnimation(slide, presentationMotion.animation).animation}
      <div class="html-export-slot" style:width={`${editor.slideWidthPx}px`} style:height={`${editor.slideHeightPx}px`}>
        <DeckSlide
          {slide}
          eventoTimeline={evento}
          showLabels={editor.showSlideLabels}
          {equationNumbers}
          projeto={autossave.nome}
          imageLoading="eager"
          unlabelled
          alturaAcompanha={contentScale.alturaAcompanha}
          presentation={{
            mode: anim.mode,
            step: 0,
            granularity: anim.granularity,
            appearStyle: anim.appearStyle,
            spotlightStyle: anim.spotlightStyle,
            equationMorph: anim.equationMorph,
            equationMorphStyle: anim.equationMorphStyle,
            equationMorphCompletionView: anim.equationMorphCompletionView,
            speed: anim.speed,
            active: true,
          }}
        />
      </div>
    {/each}
  </div>
{/if}

<style>
  .html-export-offscreen {
    position: fixed;
    left: -200vw;
    top: 0;
    pointer-events: none;
    visibility: hidden;
  }
  .html-export-slot {
    overflow: hidden;
  }
  .html-export-dialog {
    padding: 0;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-panel, 12px);
    background: var(--panel);
    color: var(--ink);
    width: min(460px, calc(100vw - 24px));
    box-shadow: var(--shadow-lg);
    font-family: var(--font-ui);
  }
  .html-export-dialog::backdrop {
    background: rgba(10, 18, 24, 0.52);
    backdrop-filter: blur(2px);
  }
  .html-export-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 18px 20px;
  }
  .html-export-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .html-export-head h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
  }
  .html-export-close {
    appearance: none;
    border: 0;
    background: transparent;
    color: var(--ink-muted);
    font-size: 20px;
    line-height: 1;
    cursor: pointer;
    padding: 4px 6px;
    border-radius: 6px;
  }
  .html-export-close:hover {
    background: var(--surface-sunken);
    color: var(--ink);
  }
  .html-export-desc {
    margin: 0;
    font-size: 13px;
    line-height: 1.45;
    color: var(--ink-muted);
  }
  .html-export-group {
    margin: 0;
    padding: 0;
    border: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .html-export-group legend {
    font-size: 12px;
    font-weight: 600;
    color: var(--ink-muted);
    margin-bottom: 4px;
  }
  .html-export-radio {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 9px 11px;
    border: 1px solid var(--line);
    border-radius: 8px;
    cursor: pointer;
    font-size: 13px;
  }
  .html-export-radio:has(input:checked) {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 7%, transparent);
  }
  .html-export-radio span {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .html-export-radio small {
    font-size: 11.5px;
    color: var(--ink-muted);
  }
  .html-export-checks {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .html-export-check {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    cursor: pointer;
  }
  .html-export-modules {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .html-export-pill {
    font-size: 11px;
    padding: 3px 8px;
    border-radius: 999px;
    background: var(--surface-sunken);
    border: 1px solid var(--line);
    color: var(--ink-muted);
  }
  .html-export-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 4px;
  }
  .btn-secondary,
  .btn-primary {
    padding: 8px 14px;
    border-radius: 8px;
    font: 13px/1.2 var(--font-ui);
    font-weight: 500;
    cursor: pointer;
  }
  .btn-secondary {
    border: 1px solid var(--line-strong);
    background: transparent;
    color: var(--ink);
  }
  .btn-primary {
    border: 0;
    background: var(--accent);
    color: #fff;
  }
  .btn-primary:disabled,
  .btn-secondary:disabled {
    opacity: 0.6;
    cursor: wait;
  }
</style>
