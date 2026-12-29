import { coresDoTemaNoHtml } from '../math/coresFormula.ts';
import { prepareTikzSource, type PreparedTikzSource } from './source';
import { CacheLru, chaveCompilacaoTikz } from './cache.ts';
import { svgsEmDisco } from './disco.ts';

const VERSION = '1.6.0';
const MAX_CACHE_ENTRIES = 40;
const RENDER_TIMEOUT_MS = 45_000;
const cache = new CacheLru<string>(MAX_CACHE_ENTRIES);
const inFlight = new Map<string, Promise<string>>();
let runtimePromise: Promise<void> | undefined;

declare global {
  interface Window {
    TikzJax?: boolean;
    TikzJaxOptions?: Record<string, unknown>;
  }
}

function assetUrl(path: string): string {
  const base = import.meta.env.BASE_URL || '/';
  return `${base.replace(/\/$/, '')}/vendor/tikzjax/${path}`;
}

/** As fontes do SVG compilado. Uma figura vinda do disco precisa delas sem carregar o compilador. */
function carregarFontes(): void {
  const href = assetUrl('fonts.min.css');
  if (document.querySelector(`link[href="${href}"]`)) return;
  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = href;
  document.head.append(stylesheet);
}

function loadRuntime(): Promise<void> {
  if (runtimePromise) return runtimePromise;
  runtimePromise = new Promise<void>((resolve, reject) => {
    const href = assetUrl('tikzjax.min.js');
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${href}"]`);
    if (existing) {
      if (window.TikzJax) return resolve();
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Não foi possível carregar o compilador TikZ local.')),
        { once: true },
      );
      return;
    }

    carregarFontes();

    window.TikzJaxOptions = {
      ...(window.TikzJaxOptions ?? {}),
      assetBaseUrl: assetUrl(''),
      workerMode: 'direct',
      renderTimeout: RENDER_TIMEOUT_MS,
      maxRetries: 1,
      restartWorkerOnFail: true,
      workerPool: { enabled: true, maxWorkers: 1, reserveCpuCores: 1 },
    };

    const script = document.createElement('script');
    script.src = href;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      // Um <script> que já falhou nunca dispara de novo: sem removê-lo, a próxima tentativa o reaproveitaria e penduraria.
      script.remove();
      reject(new Error('Não foi possível carregar o compilador TikZ local.'));
    };
    document.head.append(script);
  }).catch((error) => {
    runtimePromise = undefined;
    throw error;
  });
  return runtimePromise;
}

/** Elementos que nunca têm lugar num SVG de figura: executam código, abrem outro documento ou animam atributos. */
const TAGS_PROIBIDAS =
  'script, foreignObject, iframe, object, embed, style, link, meta, animate, animateMotion, animateTransform, set, discard, handler, listener';

/** Só http(s) e âncoras locais para links; imagens aceitam também data:image raster/SVG e caminho relativo. */
function urlSvgPermitida(valor: string, tipo: 'link' | 'imagem'): boolean {
  const limpo = valor.trim();
  if (!limpo) return false;
  for (const caractere of limpo) if ((caractere.codePointAt(0) ?? 0) < 0x20) return false;
  if (/^#/.test(limpo)) return tipo === 'link' || tipo === 'imagem';
  if (/^https?:\/\//i.test(limpo)) return true;
  if (tipo !== 'imagem') return false;
  if (/^data:image\/(?:png|jpe?g|gif|webp|avif|svg\+xml)(?:;[a-z0-9=+./-]+)*,/i.test(limpo)) return true;
  return /^[a-z0-9][a-z0-9._/-]*$/i.test(limpo);
}

/** Remove do SVG o que pode executar JavaScript ou abrir um documento ativo, preservando a geometria. */
export function sanitizarSvgTikz(markup: string): string {
  const documentSvg = new DOMParser().parseFromString(markup, 'image/svg+xml');
  const root = documentSvg.documentElement;
  if (root.localName !== 'svg' || documentSvg.querySelector('parsererror')) {
    throw new Error(
      `O compilador retornou uma figura inválida: ${documentSvg.querySelector('parsererror')?.textContent?.slice(0, 200) ?? 'raiz não é svg'}`,
    );
  }

  root.querySelectorAll(TAGS_PROIBIDAS).forEach((node) => node.remove());
  [root, ...root.querySelectorAll('*')].forEach((node) => {
    for (const attribute of [...node.attributes]) {
      const name = attribute.name.toLowerCase();
      const valor = attribute.value;
      if (name.startsWith('on')) {
        node.removeAttribute(attribute.name);
        continue;
      }
      if (name === 'href' || name.endsWith(':href') || name === 'src') {
        const tipo = node.localName === 'a' ? 'link' : 'imagem';
        if (!urlSvgPermitida(valor, tipo)) node.removeAttribute(attribute.name);
        continue;
      }
      if (
        name === 'style' &&
        /(?:url\s*\(\s*['"]?\s*(?:javascript|vbscript|data:text|file|blob)\s*:)|expression\s*\(|@import|behavior\s*:|-moz-binding/i.test(
          valor,
        )
      ) {
        node.removeAttribute(attribute.name);
      }
    }
  });
  return coresDoTemaNoHtml(new XMLSerializer().serializeToString(root));
}

async function compileUncached(key: string, prepared: PreparedTikzSource): Promise<string> {
  await loadRuntime();
  const stage = document.createElement('div');
  stage.setAttribute('aria-hidden', 'true');
  stage.style.cssText = 'position:fixed;left:-100000px;top:0;width:800px;visibility:hidden;pointer-events:none';
  document.body.append(stage);

  try {
    const script = document.createElement('script');
    script.type = 'text/tikz';
    if (prepared.libraries.length) script.dataset.tikzLibraries = prepared.libraries.join(',');
    if (prepared.packages.length) script.dataset.texPackages = prepared.packages.join(',');
    script.textContent = prepared.source;

    const result = await new Promise<string>((resolve, reject) => {
      let settled = false;
      const finish = (callback: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        observer.disconnect();
        document.removeEventListener('tikzjax-load-finished', onFinished);
        callback();
      };
      const onFinished = (event: Event) => {
        if (!stage.contains(event.target as Node)) return;
        const svg = (event.target as Element).closest('svg');
        if (!svg) return;
        finish(() => resolve(sanitizarSvgTikz(svg.outerHTML)));
      };
      const observer = new MutationObserver(() => {
        const failed = stage.querySelector('.tikzjax-broken-wrapper');
        if (failed)
          finish(() => reject(new Error('O TikZ não compilou. Confira os comandos, bibliotecas e pacotes usados.')));
      });
      const timeout = window.setTimeout(
        () =>
          finish(() =>
            reject(new Error('A compilação excedeu 45 segundos. Revise o código ou tente uma figura menor.')),
          ),
        RENDER_TIMEOUT_MS,
      );
      document.addEventListener('tikzjax-load-finished', onFinished);
      observer.observe(stage, { childList: true, subtree: true });
      stage.append(script);
    });
    cache.guardar(key, result);
    return result;
  } finally {
    stage.remove();
  }
}

async function lerDoDiscoOuCompilar(key: string, prepared: PreparedTikzSource): Promise<string> {
  const salvo = await svgsEmDisco.obter(key);
  if (salvo) {
    try {
      const svg = sanitizarSvgTikz(salvo);
      carregarFontes();
      cache.guardar(key, svg);
      return svg;
    } catch {
      /* entrada estragada: compila de novo e sobrescreve */
    }
  }
  const svg = await compileUncached(key, prepared);
  void svgsEmDisco.guardar(key, svg);
  return svg;
}

/** Returns the cached SVG synchronously when available, avoiding loading flashes on re-renders. */
export function getCachedTikz(source: string): string | null {
  try {
    return cache.obter(chaveCompilacaoTikz(prepareTikzSource(source), VERSION)) || null;
  } catch {
    return null;
  }
}

/** Reads a cached result using an already prepared source without losing metadata. */
export function getCachedPreparedTikz(prepared: PreparedTikzSource): string | null {
  return cache.obter(chaveCompilacaoTikz(prepared, VERSION)) || null;
}

/** Compiles TikZ with the local WebAssembly TeX engine and caches SVG output. */
export async function compileTikz(source: string): Promise<string> {
  return compilePreparedTikz(prepareTikzSource(source));
}

/** Compiles a prepared source while retaining its libraries and packages. */
export async function compilePreparedTikz(prepared: PreparedTikzSource): Promise<string> {
  const key = chaveCompilacaoTikz(prepared, VERSION);
  const cached = cache.obter(key);
  if (cached) return cached;
  const pending = inFlight.get(key);
  if (pending) return pending;
  const promise = lerDoDiscoOuCompilar(key, prepared).finally(() => inFlight.delete(key));
  inFlight.set(key, promise);
  return promise;
}

export function clearTikzCache(): void {
  cache.limpar();
  void svgsEmDisco.limpar();
}
