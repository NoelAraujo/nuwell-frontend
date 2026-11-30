/**
 * Reconhece URLs de provedores de vídeo incorporáveis (YouTube, Vimeo, Dailymotion)
 * e resolve URL de player com privacidade (`youtube-nocookie`) + thumbnail estático.
 *
 * Portado de `nuwell-backend/src/parsers/formats/shared/video-embed.js` e
 * `nuwell-frontend/src/pages/SlidesView/slides/supportsCredentiallessIframe.ts`.
 */

export type VideoEmbedProviderId = 'youtube' | 'vimeo' | 'dailymotion';

export interface VideoEmbedDescriptor {
  provider: VideoEmbedProviderId;
  label: string;
  videoId: string;
  sourceUrl: string;
  playerUrl: string;
  thumbnailUrl: string;
}

interface ProviderDefinition {
  id: VideoEmbedProviderId;
  label: string;
  match: (url: URL) => { videoId: string } | null;
  toPlayerUrl: (ids: { videoId: string }) => string;
  toThumbnailUrl: (ids: { videoId: string }) => string;
}

function normalizeHost(url: URL): string {
  return url.hostname.replace(/^www\./i, '').toLowerCase();
}

function firstPathSegment(url: URL): string {
  return (
    String(url.pathname || '')
      .split('/')
      .filter(Boolean)[0] ?? ''
  );
}

function isYoutubeVideoId(value: string): boolean {
  return /^[A-Za-z0-9_-]{11}$/.test(value);
}

export const VIDEO_EMBED_PROVIDERS: readonly ProviderDefinition[] = [
  {
    id: 'youtube',
    label: 'YouTube',
    match(url) {
      const host = normalizeHost(url);
      if (!/^(youtu\.be|youtube\.com|m\.youtube\.com|music\.youtube\.com)$/.test(host)) {
        return null;
      }
      if (host === 'youtu.be') {
        const videoId = firstPathSegment(url);
        return isYoutubeVideoId(videoId) ? { videoId } : null;
      }
      const vParam = url.searchParams.get('v');
      if (vParam && isYoutubeVideoId(vParam)) return { videoId: vParam };

      const [, segment, candidate] = /^\/([a-z]+)\/([^/?#]+)/i.exec(url.pathname) || [];
      if (candidate && /^(embed|shorts|live|v)$/i.test(segment || '')) {
        return isYoutubeVideoId(candidate) ? { videoId: candidate } : null;
      }
      return null;
    },
    toPlayerUrl({ videoId }) {
      return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?rel=0`;
    },
    toThumbnailUrl({ videoId }) {
      return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
    },
  },
  {
    id: 'vimeo',
    label: 'Vimeo',
    match(url) {
      const host = normalizeHost(url);
      if (!/^(vimeo\.com|player\.vimeo\.com)$/.test(host)) return null;
      const numericId = [...url.pathname.split('/').filter(Boolean)]
        .reverse()
        .find((segment) => /^\d{6,}$/.test(segment));
      return numericId ? { videoId: numericId } : null;
    },
    toPlayerUrl({ videoId }) {
      return `https://player.vimeo.com/video/${encodeURIComponent(videoId)}`;
    },
    toThumbnailUrl() {
      return '';
    },
  },
  {
    id: 'dailymotion',
    label: 'Dailymotion',
    match(url) {
      const host = normalizeHost(url);
      if (!/^(dailymotion\.com|dai\.ly)$/.test(host)) return null;
      const fromWatch = /^\/video\/([A-Za-z0-9]+)/i.exec(url.pathname);
      if (fromWatch) return { videoId: fromWatch[1] };
      const short = /^\/([A-Za-z0-9]{6,})$/i.exec(url.pathname);
      if (host === 'dai.ly' && short) return { videoId: short[1] };
      return null;
    },
    toPlayerUrl({ videoId }) {
      return `https://www.dailymotion.com/embed/video/${encodeURIComponent(videoId)}`;
    },
    toThumbnailUrl({ videoId }) {
      return `https://www.dailymotion.com/thumbnail/video/${encodeURIComponent(videoId)}`;
    },
  },
];

function parseLooseUrl(source: string): URL | null {
  if (/^https?:\/\//i.test(source)) {
    try {
      return new URL(source);
    } catch {
      return null;
    }
  }
  if (/^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+([/?#]|$)/.test(source)) {
    try {
      return new URL(`https://${source}`);
    } catch {
      return null;
    }
  }
  return null;
}

export function resolveVideoEmbed(rawUrl: string): VideoEmbedDescriptor | null {
  const source = String(rawUrl || '').trim();
  if (!source) return null;

  const parsed = parseLooseUrl(source);
  if (!parsed) return null;

  for (const provider of VIDEO_EMBED_PROVIDERS) {
    const ids = provider.match(parsed);
    if (!ids) continue;
    return {
      provider: provider.id,
      label: provider.label,
      videoId: ids.videoId,
      sourceUrl: parsed.href,
      playerUrl: provider.toPlayerUrl(ids),
      thumbnailUrl: provider.toThumbnailUrl(ids) || '',
    };
  }
  return null;
}

export function isEmbeddableVideoUrl(rawUrl: string): boolean {
  return resolveVideoEmbed(rawUrl) !== null;
}

const DIRECT_VIDEO_EXT = /\.(?:mp4|webm|ogv|ogg|mov|m4v)(?:[?#].*)?$/i;

export function isDirectVideoUrl(rawUrl: string): boolean {
  const source = String(rawUrl || '').trim();
  if (!source) return false;
  if (/^\/[^\s]+/.test(source)) return DIRECT_VIDEO_EXT.test(source);
  try {
    const parsed = new URL(source);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return DIRECT_VIDEO_EXT.test(parsed.pathname || '');
  } catch {
    return false;
  }
}

/**
 * Sob COEP (`require-corp`), iframes cross-origin como YouTube exigem o atributo
 * `credentialless` (Chromium). Sem ele, degradamos para abrir no site original.
 */
export function supportsCredentiallessIframe(): boolean {
  return typeof HTMLIFrameElement !== 'undefined' && 'credentialless' in HTMLIFrameElement.prototype;
}

/**
 * Em ambientes sem crossOriginIsolated, iframes funcionam normalmente mesmo sem
 * `credentialless`. Quando `crossOriginIsolated === true`, exigimos `credentialless`.
 */
export function canEmbedVideoIframe(): boolean {
  if (typeof window === 'undefined') return true;
  if (!window.crossOriginIsolated) return true;
  return supportsCredentiallessIframe();
}
