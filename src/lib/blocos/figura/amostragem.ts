import { luminanciaMedia } from './contraste';
/** Cache pequeno, apenas pixels da origem local; canvas nunca busca uma URL externa. */
const cache = new Map<string, number>();
export function amostrarLegenda(imagem: HTMLImageElement, legenda: HTMLElement): number | null {
  if (!imagem.complete || !imagem.naturalWidth) return null;
  const url = new URL(imagem.currentSrc || imagem.src, location.href);
  if (url.origin !== location.origin && !['blob:', 'data:'].includes(url.protocol)) return null;
  const a = imagem.getBoundingClientRect(),
    b = legenda.getBoundingClientRect();
  if (!a.width || !a.height) return null;
  // CSS cover/contain e foco usam a mesma geometria da imagem desenhada.
  const css = getComputedStyle(imagem),
    cover = css.objectFit === 'cover';
  const escala = (cover ? Math.max : Math.min)(a.width / imagem.naturalWidth, a.height / imagem.naturalHeight);
  const posicao = css.objectPosition.split(' ');
  if (posicao.length !== 2 || posicao.some((v) => !v.endsWith('%'))) return null;
  const [px, py] = posicao.map((v) => parseFloat(v) / 100);
  const w = imagem.naturalWidth * escala,
    h = imagem.naturalHeight * escala;
  const x = a.left + (a.width - w) * (Number.isFinite(px) ? px! : 0.5);
  const y = a.top + (a.height - h) * (Number.isFinite(py) ? py! : 0.5);
  const x0 = Math.max(b.left, x),
    x1 = Math.min(b.right, x + w);
  const y0 = Math.max(b.top, y),
    y1 = Math.min(b.bottom, y + h);
  const sx = (x0 - x) / escala,
    sy = (y0 - y) / escala;
  const sw = (x1 - x0) / escala,
    sh = (y1 - y0) / escala;
  if (sw <= 0 || sh <= 0) return null;
  const key = `${imagem.currentSrc}|${imagem.naturalWidth}|${[sx, sy, sw, sh].map(Math.round).join(',')}`;
  const anterior = cache.get(key);
  if (anterior !== undefined) return anterior;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 48;
    canvas.height = 32;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(imagem, sx, sy, sw, sh, 0, 0, 48, 32);
    const valor = luminanciaMedia(ctx.getImageData(0, 0, 48, 32).data);
    if (cache.size >= 64) cache.delete(cache.keys().next().value!);
    cache.set(key, valor);
    return valor;
  } catch {
    return null;
  }
}
