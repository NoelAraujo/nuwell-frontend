/**
 * Coleta seletiva de CSS para o HTML enxuto: inclui apenas estilos de apresentação,
 * o tema ativo, fragmentos (se usados), código (se usado) e KaTeX (se usado),
 * excluindo CSS do editor, dashboard, filmstrip, estúdios e painéis de autoria.
 */

import type { RecursosHtmlDeck } from './htmlRecursos.ts';
import type { SlideTransition } from '../slides/presentationMotionConfig.ts';

/** Seletores que pertencem exclusivamente ao editor/UI de autoria e nunca entram no HTML exportado. */
const RE_SELETOR_EDITOR =
  /(?:^|[\s,>+~(])(?:\.editor-|\.filmstrip|\.dash-|\.block-tools|\.block-studio|\.studio-|\.markdown-panel|\.estrutura-|\.global-settings|\.slide-settings|\.command-palette|\.shortcuts-|\.aviso-arquivo|\.pdf-export|#pdf-export-root|\.live-session|\.swap-)/i;

/** Minificação leve: só mexe em volta de `{};`. Em `+` quebraria o `calc` e antes de `:` mudaria o seletor. */
export function minificarCss(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{};])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim();
}

/** Verifica se uma regra CSS deve ser incluída de acordo com os recursos realmente usados. */
export function regraCssNecessaria(textoRegra: string, recursos: RecursosHtmlDeck): boolean {
  const seletor = textoRegra.split('{')[0] ?? '';
  if (RE_SELETOR_EDITOR.test(seletor)) return false;
  if (!recursos.temMatematica && /\.katex\b/i.test(seletor)) return false;
  if (!recursos.temCodigo && /(?:\.shiki\b|\.d-code\b|\.code-block\b)/i.test(seletor)) return false;
  if (
    !recursos.temFragmentos &&
    /data-fragment|data-presentation-mode|data-appear-style|data-spotlight-style/i.test(seletor)
  ) {
    return false;
  }
  const entornoArtigo = /\.artigo-palco\[data-entorno=['"]?([a-z0-9-]+)['"]?\]/i.exec(seletor)?.[1];
  if (entornoArtigo && entornoArtigo !== 'transparente' && !recursos.entornosArtigo?.includes(entornoArtigo)) {
    return false;
  }
  return true;
}

const RE_URL_WOFF2 = /url\(["']?([^"')]+?\.woff2(?:\?[^"')]+)?)["']?\)/gi;
const RE_URL_ENTORNO_ARTIGO = /url\(["']?([^"')]*\/artigos\/entornos\/[^"')]+?\.webp(?:\?[^"')]+)?)["']?\)/gi;

/**
 * Coleta regras de `document.styleSheets` filtrando fora o editor e recursos não usados.
 * `urlsFontesDoSlide` são as fontes do texto dos slides (Heros): sempre embutidas, porque um
 * HTML aberto do disco não alcança `/assets/` e o navegador trocaria a fonte, mudando a quebra
 * das linhas e o tamanho dos blocos. `enderecos` resolve cada `url()` como o navegador a leu.
 */
export function coletarCssDoDocumento(
  doc: Document,
  recursos: RecursosHtmlDeck,
): {
  css: string;
  urlsFontesKatex: string[];
  urlsFontesDoSlide: string[];
  urlsEntornosArtigo: string[];
  enderecos: Map<string, string>;
} {
  const blocos: string[] = [];
  const urlsFontesKatex = new Set<string>();
  const urlsFontesDoSlide = new Set<string>();
  const urlsEntornosArtigo = new Set<string>();
  const enderecos = new Map<string, string>();

  for (const sheet of Array.from(doc.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of Array.from(rules)) {
      const txt = rule.cssText;
      if (!txt) continue;
      if (rule.type === CSSRule.FONT_FACE_RULE) {
        const katex = /KaTeX/i.test(txt);
        if (!recursos.temMatematica && katex) continue;
        const doVazado = /Nw [a-z]+/.exec(txt)?.[0];
        if (doVazado && !recursos.fontesVazado?.includes(doVazado)) continue;
        for (const m of txt.matchAll(RE_URL_WOFF2)) {
          if (!m[1]) continue;
          (katex ? urlsFontesKatex : urlsFontesDoSlide).add(m[1]);
          try {
            enderecos.set(m[1], new URL(m[1], sheet.href ?? doc.baseURI).href);
          } catch {
            /* fica o texto original */
          }
        }
        blocos.push(txt);
        continue;
      }
      if (!regraCssNecessaria(txt, recursos)) continue;
      for (const m of txt.matchAll(RE_URL_ENTORNO_ARTIGO)) {
        if (!m[1]) continue;
        urlsEntornosArtigo.add(m[1]);
        try {
          enderecos.set(m[1], new URL(m[1], sheet.href ?? doc.baseURI).href);
        } catch {
          /* fica o texto original */
        }
      }
      blocos.push(txt);
    }
  }

  return {
    css: minificarCss(blocos.join('\n')),
    urlsFontesKatex: [...urlsFontesKatex],
    urlsFontesDoSlide: [...urlsFontesDoSlide],
    urlsEntornosArtigo: [...urlsEntornosArtigo],
    enderecos,
  };
}

/** Embute fontes KaTeX `.woff2` como data URLs dentro do CSS quando modo offline está ativo. */
export async function embutirFontesNoCss(
  css: string,
  urlsFontes: readonly string[],
  resolverUrl: (u: string) => string = (u) => u,
): Promise<string> {
  if (!urlsFontes.length) return css;
  let saida = css;
  await Promise.all(
    urlsFontes.map(async (urlOriginal) => {
      try {
        const resp = await fetch(resolverUrl(urlOriginal));
        if (!resp.ok) return;
        const buf = new Uint8Array(await resp.arrayBuffer());
        let bin = '';
        for (let i = 0; i < buf.length; i += 0x8000) {
          bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        }
        const dataUrl = `data:${/\.webp(?:[?#]|$)/i.test(urlOriginal) ? 'image/webp' : 'font/woff2'};base64,${btoa(bin)}`;
        saida = saida.split(urlOriginal).join(dataUrl);
      } catch {
        // Fonte opcional indisponível — mantém referência original sem quebrar o export.
      }
    }),
  );
  return saida;
}

/** CSS mínimo das transições nativas solicitadas pelo deck. */
export function cssTransicoesSelecionadas(transicoes: readonly SlideTransition[]): string {
  const usadas = new Set(transicoes);
  const partes: string[] = [
    `.nw-stage{position:relative;perspective:1400px;overflow:hidden}`,
    `.nw-slide-wrap{position:absolute;inset:0;display:grid;place-items:center;opacity:0;pointer-events:none;visibility:hidden;will-change:transform,opacity}`,
    `.nw-slide-wrap.is-active{opacity:1;pointer-events:auto;visibility:visible;z-index:var(--nw-z-active,2)}`,
    `.nw-slide-wrap.is-leaving{visibility:visible;z-index:var(--nw-z-leave,1);pointer-events:none}`,
  ];
  if (usadas.has('fade')) {
    partes.push(`.nw-stage[data-tx="fade"] .nw-slide-wrap{transition:opacity var(--nw-tx-ms,420ms) ease}`);
  }
  if (usadas.has('slide')) {
    partes.push(
      `.nw-stage[data-tx="slide"] .nw-slide-wrap{transition:transform var(--nw-tx-ms,420ms) cubic-bezier(.22,.8,.28,1),opacity var(--nw-tx-ms,420ms) ease}`,
      `.nw-stage[data-tx="slide"] .nw-slide-wrap.from-next{transform:translate3d(100%,0,0);opacity:1}`,
      `.nw-stage[data-tx="slide"] .nw-slide-wrap.from-prev{transform:translate3d(-100%,0,0);opacity:1}`,
      `.nw-stage[data-tx="slide"] .nw-slide-wrap.to-prev{transform:translate3d(-100%,0,0);opacity:0}`,
      `.nw-stage[data-tx="slide"] .nw-slide-wrap.to-next{transform:translate3d(100%,0,0);opacity:0}`,
    );
  }
  if (usadas.has('cube')) {
    partes.push(
      `.nw-stage[data-tx="cube"] .nw-slide-wrap{backface-visibility:hidden;transition:transform var(--nw-tx-ms,560ms) cubic-bezier(.22,.8,.28,1),opacity var(--nw-tx-ms,560ms) ease}`,
      `.nw-stage[data-tx="cube"] .nw-slide-wrap.from-next{transform:rotateY(90deg) translateZ(240px);opacity:0}`,
      `.nw-stage[data-tx="cube"] .nw-slide-wrap.from-prev{transform:rotateY(-90deg) translateZ(240px);opacity:0}`,
      `.nw-stage[data-tx="cube"] .nw-slide-wrap.to-prev{transform:rotateY(-90deg) translateZ(240px);opacity:0}`,
      `.nw-stage[data-tx="cube"] .nw-slide-wrap.to-next{transform:rotateY(90deg) translateZ(240px);opacity:0}`,
    );
  }
  if (usadas.has('flip')) {
    partes.push(
      `.nw-stage[data-tx="flip"] .nw-slide-wrap{backface-visibility:hidden;transition:transform var(--nw-tx-ms,520ms) cubic-bezier(.22,.8,.28,1),opacity var(--nw-tx-ms,520ms) ease}`,
      `.nw-stage[data-tx="flip"] .nw-slide-wrap.from-next{transform:rotateY(180deg);opacity:0}`,
      `.nw-stage[data-tx="flip"] .nw-slide-wrap.from-prev{transform:rotateY(-180deg);opacity:0}`,
      `.nw-stage[data-tx="flip"] .nw-slide-wrap.to-prev{transform:rotateY(-180deg);opacity:0}`,
      `.nw-stage[data-tx="flip"] .nw-slide-wrap.to-next{transform:rotateY(180deg);opacity:0}`,
    );
  }
  partes.push(
    `@media (prefers-reduced-motion:reduce){.nw-slide-wrap{transition:none!important;animation:none!important}}`,
  );
  return partes.join('');
}

/** CSS enxuto da casca do player (palco fullscreen, HUD discreto, zoom e bloco de notas). */
export function cssCascaPlayer(temNotas: boolean): string {
  const base = `
    *,*::before,*::after{box-sizing:border-box}
    html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#0b1117;color:#f1f5f9;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
    .nw-root{position:fixed;inset:0;display:flex;flex-direction:column;background:#0b1117}
    .nw-viewport{position:relative;flex:1 1 auto;min-height:0;display:grid;grid-template:100%/100%;place-items:center;overflow:hidden}
    .nw-stage{position:relative;width:var(--nw-slide-w,960px);height:var(--nw-slide-h,540px);transform:scale(var(--nw-fit,1));transform-origin:center center;box-shadow:0 24px 64px rgba(0,0,0,.45);border-radius:4px}
    .nw-stage{font-family:var(--font-ui,Heros,Arial,sans-serif);font-size:var(--font-size-lg);line-height:1.45;color:var(--ink)}
    .nw-slide-wrap>.deck-slide{width:100%!important;height:100%!important;max-width:none!important;max-height:none!important}
    .nw-progress{position:fixed;left:0;right:0;bottom:0;height:3px;background:rgba(255,255,255,.12);z-index:var(--nw-z-prog,20);pointer-events:none}
    .nw-progress>span{display:block;height:100%;background:var(--accent,#2563eb);transition:width 220ms ease}
    .nw-hud{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:999px;background:rgba(15,23,42,.82);backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.14);color:#f8fafc;font-size:12px;z-index:var(--nw-z-hud,30);opacity:0;transition:opacity 200ms ease}
    .nw-root.hud-visible .nw-hud,.nw-hud:focus-within,.nw-hud:hover{opacity:1}
    .nw-hud button{appearance:none;border:0;background:transparent;color:inherit;padding:4px 8px;border-radius:999px;cursor:pointer;font:inherit;line-height:1.2}
    .nw-hud button:hover,.nw-hud button:focus-visible{background:rgba(255,255,255,.14);outline:none}
    .nw-hud button[aria-pressed="true"]{background:var(--accent,#2563eb);color:#fff}
    .nw-counter{font-variant-numeric:tabular-nums;padding:0 6px;color:#cbd5e1;display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
    .nw-counter input{width:4ch;box-sizing:content-box;padding:2px 4px;border:1px solid rgba(255,255,255,.28);border-radius:6px;background:rgba(255,255,255,.08);color:#f8fafc;font:inherit;text-align:center}
    .nw-sep{width:1px;height:14px;background:rgba(255,255,255,.18);margin:0 2px}
    .nw-zoom{display:inline-flex;align-items:center;gap:6px;padding:0 4px}
    .nw-zoom input[type="range"]{width:84px;accent-color:var(--accent,#2563eb);cursor:pointer}
    .nw-zoom-val{min-width:34px;text-align:right;font-variant-numeric:tabular-nums;color:#cbd5e1}
    .nw-root{--nw-miniaturas-largura:0px;padding-inline-end:var(--nw-miniaturas-largura)}
    .nw-root.nw-miniaturas-abertas{--nw-miniaturas-largura:clamp(180px,18vw,280px)}
    .nw-hud{left:calc((100% - var(--nw-miniaturas-largura))/2);max-width:calc(100% - var(--nw-miniaturas-largura) - 16px);flex-wrap:wrap;justify-content:center}
    .nw-miniaturas-abertas .nw-hud{opacity:1}
    .nw-hud #nw-miniaturas-btn,.nw-hud #nw-movimento-btn{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;min-height:26px}
    .nw-hud #nw-miniaturas-btn[aria-expanded=true]{background:#233852}
    #nw-miniaturas-btn svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.4}
    .nw-movimento-indicador{position:relative;display:inline-block;width:24px;height:14px;border-radius:999px;background:#405269}
    .nw-movimento-indicador::after{content:'';position:absolute;inset-block:2px;inset-inline-start:2px;width:10px;border-radius:50%;background:white}
    [aria-checked=true] .nw-movimento-indicador{background:var(--accent,#2563eb)}
    [aria-checked=true] .nw-movimento-indicador::after{inset-inline-start:12px}
    .nw-miniaturas{position:absolute;inset-block:0 3px;inset-inline-end:0;width:var(--nw-miniaturas-largura);display:flex;flex-direction:column;background:#131f2d;color:#f1f5f9;border-inline-start:1px solid #29394d;z-index:var(--nw-z-hud,30);font:13px/1.35 system-ui,sans-serif}
    .nw-miniaturas[hidden]{display:none}
    .nw-miniaturas-cabecalho{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;border-block-end:1px solid #29394d}
    .nw-miniaturas-cabecalho h2{margin:0;font:inherit;font-weight:650}
    .nw-miniaturas button{appearance:none;border:1px solid transparent;background:transparent;color:inherit;font:inherit;cursor:pointer}
    .nw-miniaturas button:hover{background:#20324a}
    .nw-miniaturas button:focus-visible,.nw-hud :is(#nw-miniaturas-btn,#nw-movimento-btn):focus-visible{outline:2px solid #77a8ff;outline-offset:1px}
    #nw-miniaturas-fechar{width:30px;height:30px;border-radius:6px;font-size:18px}
    .nw-miniaturas-lista{list-style:none;margin:0;min-height:0;padding:8px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
    .nw-miniaturas-lista li+li{margin-block-start:6px}
    .nw-miniaturas .nw-miniatura{display:flex;flex-direction:column;align-items:stretch;gap:5px;width:100%;text-align:left;padding:5px;border-radius:6px}
    .nw-miniaturas .nw-miniatura[aria-current=true]{border-color:#77a8ff;background:#233852}
    .nw-miniatura-vista{display:block;position:relative;inline-size:100%;min-inline-size:0;overflow:hidden;aspect-ratio:var(--nw-miniatura-proporcao,16/9);border-radius:3px;background:#edf2f7;pointer-events:none}
    .nw-miniatura-legenda{display:flex;align-items:baseline;gap:6px;color:#b7c7da;font-size:12px}
    .nw-miniatura-numero{flex:none;color:#f1f5f9;font-variant-numeric:tabular-nums;font-weight:650}
    .nw-miniatura-titulo{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .nw-root[data-nw-movimento-desligado] .nw-stage,.nw-root[data-nw-movimento-desligado] .nw-stage *{animation:none!important;transition:none!important}
    @media(prefers-reduced-motion:reduce){.nw-stage,.nw-stage *{animation:none!important;transition:none!important}}
    @media(max-width:640px){
      .nw-root.nw-miniaturas-abertas{--nw-miniaturas-largura:min(42vw,185px)}
      .nw-hud{left:50%;max-width:calc(100% - 12px);bottom:8px}
      .nw-hud .nw-sep{display:none}
      .nw-miniaturas{inset-block-end:82px}
      .nw-miniaturas-lista{padding:5px}
      .nw-miniaturas-cabecalho{padding:5px 8px}
      .nw-hud button{padding-inline:6px}
    }
  `;
  const notas = temNotas
    ? `
    .nw-notes{position:fixed;right:calc(16px + var(--nw-miniaturas-largura));bottom:62px;width:min(420px,calc(100vw - var(--nw-miniaturas-largura) - 32px));max-height:42vh;display:flex;flex-direction:column;border-radius:12px;background:rgba(15,23,42,.92);backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,.16);color:#f8fafc;box-shadow:0 18px 42px rgba(0,0,0,.45);z-index:var(--nw-z-notes,35);overflow:hidden}
    .nw-notes[hidden]{display:none}
    .nw-notes-head{display:flex;align-items:center;justify-content:space-between;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,.12);font-size:12px;font-weight:600;color:#cbd5e1}
    .nw-notes-body{padding:12px 14px;overflow:auto;font-size:14px;line-height:1.55;white-space:pre-wrap;color:#f1f5f9}
    .nw-notes-empty{color:#94a3b8;font-style:italic}
    `
    : '';
  return minificarCss(base + notas);
}
