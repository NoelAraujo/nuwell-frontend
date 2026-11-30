/**
 * Detecta se um bloco de texto contém apenas uma URL solta de mídia
 * (imagem, GIF ou vídeo incorporável/direto) para renderizá-la automaticamente
 * como mídia embutida sem exigir conversão manual de bloco.
 */
import { isDirectVideoUrl, resolveVideoEmbed, type VideoEmbedDescriptor } from './video/embed.ts';

export type AutoEmbedResultado =
  | { tipo: 'imagem'; url: string; alt: string; gif: boolean }
  | { tipo: 'video'; url: string; embed: VideoEmbedDescriptor | null };

const EXTENSOES_IMAGEM = /\.(?:png|jpe?g|webp|gif|svg|avif|bmp|ico)(?:[?#].*)?$/i;

const HOSTS_GIF_DIRETO = new Set([
  'media.giphy.com',
  'i.giphy.com',
  'media0.giphy.com',
  'media1.giphy.com',
  'media2.giphy.com',
  'media3.giphy.com',
  'media4.giphy.com',
  'media.tenor.com',
  'c.tenor.com',
]);

/**
 * Extrai a URL se o texto inteiro for apenas uma URL solta (ou um link Markdown
 * puro `[...](url)` / `<url>` sem texto adicional).
 */
export function extrairUrlUnica(texto: string): { url: string; rotulo: string } | null {
  const limpo = String(texto ?? '').trim();
  if (!limpo || limpo.includes('\n')) return null;

  // Link Markdown solto: [texto opcional](https://...)
  const mdLink = /^\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$/.exec(limpo);
  if (mdLink) {
    return { url: mdLink[2], rotulo: mdLink[1].trim() };
  }

  // Autolink Markdown: <https://...>
  const autoLink = /^<(https?:\/\/[^\s>]+)>$/.exec(limpo);
  if (autoLink) {
    return { url: autoLink[1], rotulo: '' };
  }

  // URL pura em linha única, sem espaços
  if (/^https?:\/\/\S+$/i.test(limpo)) {
    return { url: limpo, rotulo: '' };
  }

  return null;
}

function normalizarHost(url: URL): string {
  return url.hostname.replace(/^www\./i, '').toLowerCase();
}

export function isImageOrGifUrl(raw: string): { match: boolean; gif: boolean } {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { match: false, gif: false };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { match: false, gif: false };
  }
  const path = parsed.pathname || '';
  if (EXTENSOES_IMAGEM.test(path)) {
    return { match: true, gif: /\.gif$/i.test(path) };
  }
  const host = normalizarHost(parsed);
  if (HOSTS_GIF_DIRETO.has(host)) {
    return { match: true, gif: true };
  }
  // Giphy/Imgur/Unsplash com parâmetro de formato explícito (?fm=jpg|png|webp|gif)
  const fm = (parsed.searchParams.get('fm') || parsed.searchParams.get('format') || '').toLowerCase();
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'].includes(fm)) {
    return { match: true, gif: fm === 'gif' };
  }
  return { match: false, gif: false };
}

/**
 * Classifica um texto de bloco. Devolve `null` se houver mais texto além da URL
 * ou se a URL não for imagem, GIF ou vídeo reconhecido.
 */
export function detectarUrlSolta(texto: string): AutoEmbedResultado | null {
  const extraido = extrairUrlUnica(texto);
  if (!extraido) return null;

  const embed = resolveVideoEmbed(extraido.url);
  if (embed) {
    return { tipo: 'video', url: extraido.url, embed };
  }

  if (isDirectVideoUrl(extraido.url)) {
    return { tipo: 'video', url: extraido.url, embed: null };
  }

  const img = isImageOrGifUrl(extraido.url);
  if (img.match) {
    return {
      tipo: 'imagem',
      url: extraido.url,
      alt: extraido.rotulo || (img.gif ? 'GIF incorporado' : 'Imagem incorporada'),
      gif: img.gif,
    };
  }

  return null;
}
