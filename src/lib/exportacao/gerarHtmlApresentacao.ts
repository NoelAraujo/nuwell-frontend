/**
 * Montador puro do pacote HTML enxuto (arquivo único `.html` ou `.zip` com `index.html` + `assets/`).
 * Sem dependência de Svelte: roda no navegador e em testes Node.
 */

import { strToU8, zipSync } from 'fflate';
import type { RecursosHtmlDeck } from './htmlRecursos.ts';
import type { SlideTransition } from '../slides/presentationMotionConfig.ts';
import { cssCascaPlayer, cssTransicoesSelecionadas } from './htmlCss.ts';
import { ZOOM_MAX, ZOOM_MIN } from '../zoom/zoomLimits.ts';
import { declaracoesHarmonicas } from '../block-studio/cores.ts';

export interface ScriptsPlayerHtml {
  nucleo: string;
  flow?: string;
  morph?: string;
  etapas?: string;
  miniaturas?: string;
  midia?: string;
  /** Inícios dos blocos 3D: pequenos, sem Three.js. */
  objeto3d?: string;
  cena3d?: string;
  css3d?: string;
  /** Arquivos ES dos blocos 3D usados (Three.js uma vez), abertos por blob: sob demanda. */
  modulos3d?: Readonly<Record<string, string>>;
  /** Núcleo do encaixe de conteúdo, já como script (`comoScriptDeEncaixe`). */
  encaixe?: string;
}

/**
 * Transforma `actions/encaixe/nucleo.js` (módulo ES) em script comum para o player: tira o `export` das declarações
 * de cima e publica as funções em `window.__NUWELL_ENCAIXE__`.
 */
export function comoScriptDeEncaixe(modulo: string): string {
  const corpo = modulo.replace(/^export (?=(?:async )?function |const |let )/gm, '');
  return `(function () {\n${corpo}\nwindow.__NUWELL_ENCAIXE__ = { medirTransbordo: medirTransbordo, encaixarBloco: encaixarBloco, alinharMoldura: alinharMoldura, encaixarLegenda: encaixarLegenda, encaixarImagemNoQuadro: encaixarImagemNoQuadro };\n})();`;
}

export interface SlideHtmlCapturado {
  id: number;
  html: string;
  notes?: string;
  transition?: SlideTransition;
  transitionSpeed?: number;
}

export interface OpcoesGeracaoHtml {
  titulo: string;
  idioma: 'pt-BR' | 'en-US';
  tema: string;
  accent: string;
  width: number;
  height: number;
  initialZoom: number;
  transition: SlideTransition;
  transitionSpeed: number;
  incluirNotas: boolean;
  slides: readonly SlideHtmlCapturado[];
  cssConteudo: string;
  recursos: RecursosHtmlDeck;
  /** Código-fonte dos micro-módulos Vanilla JS do player. */
  scripts: ScriptsPlayerHtml;
}

export interface ResultadoHtmlUnico {
  html: string;
  bytes: number;
  modulosIncluidos: string[];
  assetsDeduplicados: number;
}

export interface ResultadoHtmlZip {
  zipBytes: Uint8Array;
  htmlBytes: number;
  totalAssets: number;
  modulosIncluidos: string[];
}

export function escaparHtml(texto: string): string {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const escaparFimDeScript = (codigo: string) => codigo.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

/** Escapa `</script>` e `<!--` dentro de JSON inline para evitar quebra de tag `<script>`. */
export function serializarJsonSeguro(valor: unknown): string {
  return JSON.stringify(valor).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

/** Remove atributos e artefatos de edição de uma string HTML de slide capturado. */
export function sanitizarHtmlSlide(html: string): string {
  return html
    .replace(/\scontenteditable(?:="[^"]*")?/gi, '')
    .replace(/\sdata-block-selectable(?:="[^"]*")?/gi, '')
    .replace(/\sdata-inline-editing(?:="[^"]*")?/gi, '')
    .replace(/<\/script/gi, '<\\/script');
}

const RE_IMG_DATA_SRC = /(<img\b[^>]*?)\bsrc="(data:image\/([a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+))"/gi;

function base64ParaBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

function extensaoDoMime(mimeSubtype: string): string {
  const s = mimeSubtype.toLowerCase();
  if (s === 'jpeg') return 'jpg';
  if (s === 'svg+xml') return 'svg';
  return s.replace(/[^a-z0-9]/g, '') || 'png';
}

/**
 * Deduplica `data:image/...` repetidos entre múltiplos slides (ex.: fundo de template):
 * ocorrências que aparecem >= 2 vezes vão para `assetsMap` (`a0`, `a1`, ...) e são
 * trocadas por `data-nw-asset="a0"`, evitando multiplicar o base64 por N slides.
 */
export function deduplicarImagensHtml(slidesHtml: readonly string[]): {
  slides: string[];
  assets: Record<string, string>;
} {
  const contagem = new Map<string, number>();
  for (const html of slidesHtml) {
    for (const m of html.matchAll(RE_IMG_DATA_SRC)) {
      const dataUrl = m[2]!;
      if (dataUrl.length < 1024) continue;
      contagem.set(dataUrl, (contagem.get(dataUrl) ?? 0) + 1);
    }
  }
  const chavePorUrl = new Map<string, string>();
  const assets: Record<string, string> = {};
  let seq = 0;
  for (const [url, count] of contagem) {
    if (count < 2) continue;
    const key = `a${seq++}`;
    chavePorUrl.set(url, key);
    assets[key] = url;
  }
  if (!seq) return { slides: [...slidesHtml], assets };

  const reescritos = slidesHtml.map((html) =>
    html.replace(RE_IMG_DATA_SRC, (match, prefixo: string, dataUrl: string) => {
      const key = chavePorUrl.get(dataUrl);
      if (!key) return match;
      return `${prefixo}src="" data-nw-asset="${key}"`;
    }),
  );
  return { slides: reescritos, assets };
}

/** Extrai todas as imagens `data:image/...` para arquivos binários `assets/img-N.ext` (modo `.zip`). */
export function extrairImagensParaZip(slidesHtml: readonly string[]): {
  slides: string[];
  arquivosAssets: Record<string, Uint8Array>;
} {
  const caminhoPorUrl = new Map<string, string>();
  const arquivosAssets: Record<string, Uint8Array> = {};
  let seq = 0;

  const reescritos = slidesHtml.map((html) =>
    html.replace(RE_IMG_DATA_SRC, (_match, prefixo: string, dataUrl: string, subtype: string, b64: string) => {
      let caminho = caminhoPorUrl.get(dataUrl);
      if (!caminho) {
        seq += 1;
        const ext = extensaoDoMime(subtype);
        caminho = `assets/img-${seq}.${ext}`;
        caminhoPorUrl.set(dataUrl, caminho);
        arquivosAssets[caminho] = base64ParaBytes(b64);
      }
      return `${prefixo}src="${caminho}"`;
    }),
  );
  return { slides: reescritos, arquivosAssets };
}

function montarDocumentoHtml(
  opcoes: OpcoesGeracaoHtml,
  slidesProcessados: readonly string[],
  assetsInline: Record<string, string>,
): { html: string; modulosIncluidos: string[] } {
  const { recursos } = opcoes;
  const mostrarNotas = opcoes.incluirNotas && recursos.temNotas;
  const pt = opcoes.idioma === 'pt-BR';

  const cssTotal = [
    opcoes.cssConteudo,
    cssCascaPlayer(mostrarNotas),
    cssTransicoesSelecionadas(recursos.transicoesUsadas),
    opcoes.scripts.css3d,
  ]
    .filter(Boolean)
    .join('\n');

  const scripts: Array<{ nome: string; codigo: string }> = [];
  if (recursos.usaMotorFlow && opcoes.scripts.flow) {
    scripts.push({ nome: 'player-flow', codigo: opcoes.scripts.flow });
  }
  if (recursos.usaEquationMorph && opcoes.scripts.morph) {
    scripts.push({ nome: 'player-morph', codigo: opcoes.scripts.morph });
  }
  if ((recursos.temTimelineEtapas || recursos.temFormasEtapas) && opcoes.scripts.etapas) {
    scripts.push({ nome: 'player-etapas', codigo: opcoes.scripts.etapas });
  }
  if (opcoes.scripts.encaixe) scripts.push({ nome: 'player-encaixe', codigo: opcoes.scripts.encaixe });
  if (opcoes.scripts.miniaturas) scripts.push({ nome: 'player-miniaturas', codigo: opcoes.scripts.miniaturas });
  scripts.push({ nome: 'player-core', codigo: opcoes.scripts.nucleo });
  if (opcoes.scripts.midia) scripts.push({ nome: 'player-midia', codigo: opcoes.scripts.midia });
  if (opcoes.scripts.objeto3d) scripts.push({ nome: 'player-objeto3d', codigo: opcoes.scripts.objeto3d });
  // Depois de etapas e núcleo: soma-se aos passos que eles já contam.
  if (opcoes.scripts.cena3d) scripts.push({ nome: 'player-cena3d', codigo: opcoes.scripts.cena3d });

  const config = {
    width: opcoes.width,
    height: opcoes.height,
    initialZoom: opcoes.initialZoom,
    zoomMin: ZOOM_MIN,
    zoomMax: ZOOM_MAX,
    transition: opcoes.transition,
    transitionSpeed: opcoes.transitionSpeed,
    labels: {
      noNotes: pt ? 'Sem notas neste slide.' : 'No notes on this slide.',
    },
    slides: opcoes.slides.map((s) => ({
      id: s.id,
      ...(mostrarNotas && s.notes?.trim() ? { notes: s.notes.trim() } : {}),
      ...(s.transition ? { transition: s.transition } : {}),
      ...(s.transitionSpeed ? { transitionSpeed: s.transitionSpeed } : {}),
    })),
  };

  const slidesMarkup = slidesProcessados
    .map((html, idx) => `<section class="nw-slide-wrap" data-nw-slide="${idx}">${html}</section>`)
    .join('\n');

  const notesButtonHtml = mostrarNotas
    ? `<span class="nw-sep" aria-hidden="true"></span><button id="nw-notes-btn" type="button" aria-pressed="false" title="${pt ? 'Bloco de notas (N)' : 'Speaker notes (N)'}">${pt ? 'Notas' : 'Notes'}</button>`
    : '';

  const notesPanelHtml = mostrarNotas
    ? `<aside id="nw-notes" class="nw-notes" hidden aria-label="${pt ? 'Notas do apresentador' : 'Speaker notes'}">
        <div class="nw-notes-head">
          <span>${pt ? 'Notas do apresentador' : 'Speaker notes'}</span>
          <button id="nw-notes-close" type="button" aria-label="${pt ? 'Fechar notas' : 'Close notes'}">×</button>
        </div>
        <div id="nw-notes-body" class="nw-notes-body"></div>
      </aside>`
    : '';

  const assetsScript =
    Object.keys(assetsInline).length > 0
      ? `<script>window.__NUWELL_ASSETS__=${serializarJsonSeguro(assetsInline)};</script>`
      : '';

  const modulos3d = Object.entries(opcoes.scripts.modulos3d ?? {})
    .map(([nome, codigo]) => `<script type="text/plain" data-nw-esm="${escaparHtml(nome)}">${escaparFimDeScript(codigo)}</script>`)
    .join('\n');
  const scriptsHtml = [modulos3d, ...scripts.map((s) => `<script data-nw-module="${s.nome}">\n${escaparFimDeScript(s.codigo)}\n</script>`)]
    .filter(Boolean)
    .join('\n');

  const tonsDoDestaque = Object.entries(declaracoesHarmonicas(opcoes.accent, opcoes.tema === 'dark'))
    .map(([nome, cor]) => `${nome}:${cor}`)
    .join(';');

  const html = `<!DOCTYPE html>
<html lang="${escaparHtml(opcoes.idioma)}" data-theme="${escaparHtml(opcoes.tema)}" style="--accent:${escaparHtml(opcoes.accent)};--deck-accent:${escaparHtml(opcoes.accent)};${escaparHtml(tonsDoDestaque)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="generator" content="Nuwell">
<title>${escaparHtml(opcoes.titulo || 'Apresentação')}</title>
<style id="nw-estilos">${cssTotal}</style>
</head>
<body>
<div id="nw-root" class="nw-root">
  <main id="nw-viewport" class="nw-viewport">
    <div id="nw-stage" class="nw-stage" data-tx="${escaparHtml(opcoes.transition)}">
      ${slidesMarkup}
    </div>
  </main>
  ${opcoes.scripts.miniaturas ? `<aside id="nw-miniaturas" class="nw-miniaturas" aria-labelledby="nw-miniaturas-titulo" hidden>
    <header class="nw-miniaturas-cabecalho">
      <h2 id="nw-miniaturas-titulo">Slides</h2>
      <button id="nw-miniaturas-fechar" type="button" aria-label="${pt ? 'Fechar miniaturas' : 'Close thumbnails'}">×</button>
    </header>
    <ol id="nw-miniaturas-lista" class="nw-miniaturas-lista"></ol>
  </aside>` : ''}
  <div class="nw-progress" aria-hidden="true"><span id="nw-progress-bar"></span></div>
  <nav class="nw-hud" aria-label="${pt ? 'Controles da apresentação' : 'Presentation controls'}">
    <button id="nw-prev-btn" type="button" aria-label="${pt ? 'Slide anterior' : 'Previous slide'}">‹</button>
    <span id="nw-counter" class="nw-counter"><input id="nw-goto" type="text" inputmode="numeric" autocomplete="off" value="1" aria-label="${pt ? 'Ir para o slide' : 'Go to slide'}" title="${pt ? 'Digite o número e pressione Enter' : 'Type a number and press Enter'}"> / ${slidesProcessados.length}</span>
    <button id="nw-next-btn" type="button" aria-label="${pt ? 'Próximo slide' : 'Next slide'}">›</button>
    <span class="nw-sep" aria-hidden="true"></span>
    <label class="nw-zoom" title="${pt ? 'Zoom (+ / - / 0)' : 'Zoom (+ / - / 0)'}">
      <span>${pt ? 'Zoom' : 'Zoom'}</span>
      <input id="nw-zoom-input" type="range" min="${ZOOM_MIN * 100}" max="${ZOOM_MAX * 100}" step="5" value="${Math.round(opcoes.initialZoom * 100)}" aria-label="Zoom">
      <span id="nw-zoom-val" class="nw-zoom-val">${Math.round(opcoes.initialZoom * 100)}%</span>
    </label>
    ${notesButtonHtml}
    <span class="nw-sep" aria-hidden="true"></span>
    ${opcoes.scripts.miniaturas ? `<button id="nw-miniaturas-btn" type="button" aria-controls="nw-miniaturas" aria-expanded="false">
      <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="12" height="10" rx="1"/><path d="M10 3v10m2-7h1m-1 2h1m-1 2h1"/></svg>
      ${pt ? 'Miniaturas' : 'Thumbnails'}
    </button>
    <button id="nw-movimento-btn" type="button" role="switch" aria-checked="true">
      <span class="nw-movimento-indicador" aria-hidden="true"></span>
      ${pt ? 'Animações e transições' : 'Animations and transitions'}
    </button>` : ''}
    <button id="nw-fs-btn" type="button" title="${pt ? 'Tela cheia (F)' : 'Fullscreen (F)'}">⛶</button>
  </nav>
  ${notesPanelHtml}
</div>
<script>window.__NUWELL_CONFIG__=${serializarJsonSeguro(config)};</script>
${assetsScript}
${scriptsHtml}
</body>
</html>`;

  return { html, modulosIncluidos: scripts.map((s) => s.nome) };
}

/** Gera um arquivo único `.html` autocontido com deduplicação de imagens repetidas. */
export function gerarHtmlApresentacao(opcoes: OpcoesGeracaoHtml): ResultadoHtmlUnico {
  const sanitizados = opcoes.slides.map((s) => sanitizarHtmlSlide(s.html));
  const { slides, assets } = deduplicarImagensHtml(sanitizados);
  const { html, modulosIncluidos } = montarDocumentoHtml(opcoes, slides, assets);
  return {
    html,
    bytes: strToU8(html).byteLength,
    modulosIncluidos,
    assetsDeduplicados: Object.keys(assets).length,
  };
}

/** Gera um pacote `.zip` com `index.html` + pasta `assets/` (ideal para decks com mídia pesada). */
export function prepararEntradasZipHtml(opcoes: OpcoesGeracaoHtml) {
  const sanitizados = opcoes.slides.map((s) => sanitizarHtmlSlide(s.html));
  const { slides, arquivosAssets } = extrairImagensParaZip(sanitizados);
  const { html, modulosIncluidos } = montarDocumentoHtml(opcoes, slides, {});
  return { html, arquivosAssets, modulosIncluidos };
}

export function gerarZipApresentacao(opcoes: OpcoesGeracaoHtml): ResultadoHtmlZip {
  const { html, arquivosAssets, modulosIncluidos } = prepararEntradasZipHtml(opcoes);
  const htmlBytes = strToU8(html);
  const entradas: Record<string, Uint8Array> = {
    'index.html': htmlBytes,
    ...arquivosAssets,
  };
  const zipBytes = zipSync(entradas, { level: 6 });
  return {
    zipBytes,
    htmlBytes: htmlBytes.byteLength,
    totalAssets: Object.keys(arquivosAssets).length,
    modulosIncluidos,
  };
}
