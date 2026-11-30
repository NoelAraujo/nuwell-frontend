// Contrato de dados puro do bloco `video` (local ou embed YouTube/Vimeo/Dailymotion).

export interface DadosVideo {
  /** URL do vídeo (YouTube/Vimeo/Dailymotion ou arquivo local/direto .mp4/.webm). */
  url: string;
  /** Legenda opcional exibida abaixo do vídeo. */
  legenda?: string;
  /** Imagem de capa opcional para vídeos locais. */
  poster?: string;
  /** Repete o vídeo local ao chegar ao fim. */
  loop?: boolean;
  /** Inicia vídeo local sem áudio. */
  mudo?: boolean;
}

export function criarDadosVideo(_idioma: 'pt-BR' | 'en-US' = 'pt-BR'): DadosVideo {
  return { url: '' };
}

export function completarDadosVideo(bruto: Record<string, unknown>): DadosVideo {
  const url = typeof bruto.url === 'string' ? bruto.url.trim() : '';
  const legenda = typeof bruto.legenda === 'string' ? bruto.legenda : '';
  const poster = typeof bruto.poster === 'string' && bruto.poster.trim() ? bruto.poster.trim() : undefined;
  const loop = bruto.loop === true ? true : undefined;
  const mudo = bruto.mudo === true ? true : undefined;
  return {
    url,
    ...(legenda ? { legenda } : {}),
    ...(poster ? { poster } : {}),
    ...(loop ? { loop } : {}),
    ...(mudo ? { mudo } : {}),
  };
}

export function tirarPadroesVideo(dados: DadosVideo): Record<string, unknown> {
  const saida: Record<string, unknown> = { url: dados.url ?? '' };
  if (dados.legenda?.trim()) saida.legenda = dados.legenda;
  if (dados.poster?.trim()) saida.poster = dados.poster;
  if (dados.loop) saida.loop = true;
  if (dados.mudo) saida.mudo = true;
  return saida;
}

export function validarDadosVideo(dados: unknown): string | null {
  if (typeof dados !== 'object' || dados === null || Array.isArray(dados)) {
    return 'bloco video precisa de um objeto de dados.';
  }
  const obj = dados as Record<string, unknown>;
  if (typeof obj.url !== 'string') return 'bloco video precisa de "url" (texto).';
  if (obj.legenda !== undefined && typeof obj.legenda !== 'string') {
    return 'legenda do bloco video precisa ser texto.';
  }
  if (obj.poster !== undefined && typeof obj.poster !== 'string') {
    return 'poster do bloco video precisa ser texto.';
  }
  for (const campo of ['loop', 'mudo'] as const) {
    if (obj[campo] !== undefined && typeof obj[campo] !== 'boolean') {
      return `${campo} do bloco video precisa ser booleano.`;
    }
  }
  return null;
}

export const ESQUEMA_DADOS_VIDEO = {
  type: 'object',
  required: ['url'],
  properties: {
    url: { type: 'string', description: 'URL de vídeo local (.mp4/.webm) ou embed (YouTube, Vimeo, Dailymotion).' },
    legenda: { type: 'string', description: 'Legenda opcional do vídeo.' },
    poster: { type: 'string', description: 'Imagem de poster opcional para vídeo local.' },
    loop: { type: 'boolean', description: 'Repete vídeo local continuamente.' },
    mudo: { type: 'boolean', description: 'Inicia vídeo local silenciado.' },
  },
  additionalProperties: false,
} as const;
