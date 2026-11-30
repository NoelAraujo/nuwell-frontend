import 'katex/dist/katex.min.css';
import { renderizarRotulo } from './rotulos.ts';
import type { IdentidadeFigura } from './identidade.ts';

export type RotuloCanvas = { id: string; tex: string; x: number; y: number; escala: number; cor: string };
export type LimitesRotulos = { minX: number; minY: number; maxX: number; maxY: number };
export type ResultadoRotulosCanvas = {
  limites: LimitesRotulos;
  rotulos: Array<{ id: string; x: number; y: number; largura: number; altura: number }>;
};
export type RotulosPreparados = ResultadoRotulosCanvas & {
  svg: string;
  estilos: string;
  fragmentos: Array<{ id: string; conteudo: string }>;
};
export type OpcoesRasterizacaoRotulos = { resolucao?: number; deslocX?: number; deslocY?: number };

const cssEmbutido = new Map<string, Promise<string>>();
const escapar = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

async function dadosFonte(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Falha ao carregar recurso de fonte ${url}`);
  const tipo = response.headers.get('content-type') || 'font/woff2';
  const bytes = new Uint8Array(await response.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${tipo};base64,${btoa(bin)}`;
}

async function converterUrls(css: string, base: string): Promise<string> {
  const matches = [...css.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/g)];
  for (const match of matches) {
    const url = match[2];
    if (!url || url.startsWith('data:') || url.startsWith('#')) continue;
    const whole = match[0];
    if (!/\.woff2(?:[?#]|$)/i.test(url)) {
      css = css.replace(whole, 'none');
      continue;
    }
    const embedded = await dadosFonte(new URL(url, base).href);
    css = css.replace(whole, `url("${embedded}")`);
  }
  return css;
}

async function estilosParaSvg(familiaTexto: string): Promise<string> {
  const chave = familiaTexto.trim();
  let cache = cssEmbutido.get(chave);
  if (!cache) {
    cache = (async () => {
      const regras: Array<{ texto: string; base: string }> = [];
      for (const folha of Array.from(document.styleSheets)) {
        const base = folha.href || document.baseURI;
        let cssRules: CSSRule[];
        try {
          cssRules = Array.from(folha.cssRules);
        } catch {
          continue;
        }
        for (const regra of cssRules) {
          const texto = regra.cssText;
          if (regra.type === CSSRule.FONT_FACE_RULE) {
            const nome = texto.match(/font-family:\s*["']?([^;"']+)/i)?.[1]?.trim() || '';
            if (nome === chave.split(',')[0].replace(/["']/g, '').trim() || /^KaTeX_/i.test(nome))
              regras.push({ texto, base });
          } else if (/\.katex(?:\b|[-\s.:#[])/i.test(texto)) regras.push({ texto, base });
        }
      }
      const incorporadas: string[] = [];
      for (const regra of regras) incorporadas.push(await converterUrls(regra.texto, regra.base));
      return incorporadas.join('\n');
    })();
    cssEmbutido.set(chave, cache);
    cache.catch(() => {
      if (cssEmbutido.get(chave) === cache) cssEmbutido.delete(chave);
    });
  }
  return cache;
}

/** Mede os rótulos (x/y são seus centros) e prepara SVG autocontido para rasterização posterior. */
export async function prepararRotulosCanvas(
  rotulos: RotuloCanvas[],
  identidade: IdentidadeFigura,
  resolucao = 2,
): Promise<RotulosPreparados> {
  if (rotulos.length === 0)
    return { rotulos: [], svg: '', estilos: '', fragmentos: [], limites: { minX: 0, minY: 0, maxX: 0, maxY: 0 } };
  const css = await estilosParaSvg(identidade.familiaTexto);
  const medidas: ResultadoRotulosCanvas['rotulos'] = [];
  const fragmentos: RotulosPreparados['fragmentos'] = [];
  const namespace = 'http://www.w3.org/1999/xhtml';
  for (const r of rotulos) {
    const html = await renderizarRotulo(r.tex);
    const el = document.createElement('div');
    el.style.cssText = `position:fixed;left:-100000px;top:0;display:inline-block;white-space:pre;font-family:${identidade.familiaTexto};font-size:${identidade.tamanhoTextoPx * r.escala}px;font-weight:${identidade.pesoTexto};line-height:normal;color:${r.cor};`;
    try {
      el.innerHTML = html;
      document.body.append(el);
      await document.fonts.ready;
      const rect = el.getBoundingClientRect();
      const largura = Math.max(1, rect.width),
        altura = Math.max(1, rect.height);
      const x = r.x - largura / 2,
        y = r.y - altura / 2;
      medidas.push({ id: r.id, x, y, largura, altura });
      const safeHtml = `<div xmlns="${namespace}" style="display:inline-block;white-space:pre;font-family:${escapar(identidade.familiaTexto)};font-size:${identidade.tamanhoTextoPx * r.escala}px;font-weight:${escapar(identidade.pesoTexto)};line-height:normal;color:${escapar(r.cor)}">${html}</div>`;
      fragmentos.push({
        id: r.id,
        conteudo: `<foreignObject x="${x}" y="${y}" width="${largura + 2}" height="${altura + 2}">${safeHtml}</foreignObject>`,
      });
    } finally {
      el.remove();
    }
  }
  return comporPreparacao(medidas, fragmentos, css, resolucao);
}

function comporPreparacao(
  medidas: ResultadoRotulosCanvas['rotulos'],
  fragmentos: RotulosPreparados['fragmentos'],
  estilos: string,
  resolucao: number,
): RotulosPreparados {
  const limites = medidas.length
    ? {
        minX: Math.min(...medidas.map((r) => r.x)),
        minY: Math.min(...medidas.map((r) => r.y)),
        maxX: Math.max(...medidas.map((r) => r.x + r.largura)),
        maxY: Math.max(...medidas.map((r) => r.y + r.altura)),
      }
    : { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  const w = Math.max(1, limites.maxX - limites.minX),
    h = Math.max(1, limites.maxY - limites.minY);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * resolucao}" height="${h * resolucao}" viewBox="${limites.minX} ${limites.minY} ${w} ${h}"><defs><style>${estilos}</style></defs>${fragmentos.map((f) => f.conteudo).join('')}</svg>`;
  return { rotulos: medidas, svg, limites, estilos, fragmentos };
}

/** Reutiliza fontes e medidas para compor apenas os rótulos desta camada. */
export function selecionarRotulosPreparados(
  preparado: RotulosPreparados,
  ids: ReadonlySet<string>,
  resolucao: number,
): RotulosPreparados {
  return comporPreparacao(
    preparado.rotulos.filter((r) => ids.has(r.id)),
    preparado.fragmentos.filter((f) => ids.has(f.id)),
    preparado.estilos,
    resolucao,
  );
}

/** Rasteriza uma preparação sem repetir medição; deslocX/Y convertem coordenadas globais em locais do canvas. */
export async function rasterizarRotulosPreparados(
  ctx: CanvasRenderingContext2D,
  preparado: RotulosPreparados,
  opcoes: OpcoesRasterizacaoRotulos = {},
): Promise<ResultadoRotulosCanvas> {
  const resolucao = Math.max(1, opcoes.resolucao ?? 1);
  if (!preparado.rotulos.length) return { limites: preparado.limites, rotulos: preparado.rotulos };
  const imagem = new Image();
  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(preparado.svg)}`;
  await new Promise<void>((resolve, reject) => {
    imagem.onload = () => resolve();
    imagem.onerror = () => reject(new Error('Falha ao rasterizar rótulos SVG'));
    imagem.src = uri;
  });
  const deslocX = opcoes.deslocX ?? 0,
    deslocY = opcoes.deslocY ?? 0;
  const { minX, minY, maxX, maxY } = preparado.limites;
  ctx.drawImage(
    imagem,
    (minX + deslocX) * resolucao,
    (minY + deslocY) * resolucao,
    (maxX - minX) * resolucao,
    (maxY - minY) * resolucao,
  );
  return { limites: preparado.limites, rotulos: preparado.rotulos };
}
