/** Contrato de catálogo: somente metadados; arquivos passam pelo mesmo validador GLB do upload. */
export interface ArquivoCatalogo3d {
  variante: 'full' | 'light';
  bytes: number;
  url: string;
}
export interface ModeloCatalogo3d {
  id: string;
  nome: string;
  categoria: string;
  categoriaNome: string;
  resumo: string;
  miniatura: string;
  fonte: string;
  autor: string;
  licenca: string;
  geradoComIA: boolean;
  termos: string;
  arquivos: ArquivoCatalogo3d[];
}
const objeto = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const texto = (v: unknown) => (typeof v === 'string' ? v : '');
export function urlGrab3d(valor: unknown, arquivo = false): string {
  if (typeof valor !== 'string') return '';
  try {
    const url = new URL(valor);
    if (url.protocol !== 'https:' || url.hostname !== 'grab3d.com' || url.port || url.username || url.password)
      return '';
    if (arquivo && !/^\/dl\/[a-z0-9-]+\/[a-z0-9][a-z0-9._-]*\.glb$/i.test(url.pathname)) return '';
    return url.href;
  } catch {
    return '';
  }
}
export function normalizarGrab3d(valor: unknown): ModeloCatalogo3d[] {
  if (!objeto(valor) || !Array.isArray(valor.models))
    throw new Error('O catálogo retornou um formato inesperado. Tente novamente.');
  return valor.models.flatMap((item: unknown): ModeloCatalogo3d[] => {
    if (!objeto(item) || !/^[a-z0-9][a-z0-9-]*$/.test(texto(item.slug)) || item.license !== 'CC0-1.0') return [];
    const nome = objeto(item.name) ? texto(item.name.en) || texto(item.name.es) : texto(item.name);
    const media = objeto(item.media) ? item.media : {},
      origem = objeto(item.origin) ? item.origin : {};
    const arquivos: ArquivoCatalogo3d[] = Array.isArray(item.files)
      ? item.files.flatMap((file: unknown): ArquivoCatalogo3d[] => {
          if (!objeto(file) || file.format !== 'glb' || (file.variant !== 'full' && file.variant !== 'light'))
            return [];
          const url = urlGrab3d(file.url, true);
          if (!url) return [];
          return [
            {
              variante: file.variant,
              bytes: typeof file.bytes === 'number' && Number.isFinite(file.bytes) ? Math.max(0, file.bytes) : 0,
              url,
            },
          ];
        })
      : [];
    if (!nome || !arquivos.length) return [];
    return [
      {
        id: texto(item.slug),
        nome,
        categoria: texto(item.category),
        categoriaNome: texto(item.categoryName),
        resumo: texto(item.summary),
        miniatura: urlGrab3d(media.thumbnailSmall) || urlGrab3d(media.thumbnail),
        fonte: urlGrab3d(item.page) || `https://grab3d.com/models/${item.slug}/`,
        autor: texto(item.author) || 'Grab3D',
        licenca: 'CC0-1.0',
        geradoComIA: origem.aiContent === true,
        termos: [
          nome,
          ...(objeto(item.name) ? Object.values(item.name).map(texto) : []),
          texto(item.summary),
          texto(item.categoryName),
          ...(Array.isArray(item.tags) ? item.tags.map(texto) : []),
        ].join(' '),
        arquivos,
      },
    ];
  });
}
const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
const traducoes: Record<string, string> = {
  coracao: 'heart',
  cerebro: 'brain',
  cranio: 'skull',
  osso: 'bone',
  anatomia: 'anatomy',
  animal: 'animal',
  animais: 'animal',
  tubarao: 'shark',
  golfinho: 'dolphin',
  dinossauro: 'dinosaur',
  carro: 'car',
  arvore: 'tree',
  arvores: 'tree',
  planta: 'plant',
  casa: 'house',
  cadeira: 'chair',
  mesa: 'table',
  celular: 'phone',
  camera: 'camera',
  aviao: 'airplane',
  barco: 'boat',
  planeta: 'planet',
  terra: 'earth',
  olho: 'eye',
  mao: 'hand',
  humano: 'human',
  robo: 'robot',
  foguete: 'rocket',
  instrumento: 'instrument',
  guitarra: 'guitar',
  violao: 'guitar',
};
export function filtrarModelosCatalogo(modelos: ModeloCatalogo3d[], busca: string, categoria = '') {
  const palavras = normalizar(busca).trim().split(/\s+/).filter(Boolean);
  return modelos.filter(
    (m) =>
      (!categoria || m.categoria === categoria) &&
      palavras.every((p) => {
        const termos = normalizar(m.termos);
        return termos.includes(p) || Boolean(traducoes[p] && termos.includes(traducoes[p]!));
      }),
  );
}
export const urlCatalogo3d = '/api/modelos3d/catalogo';
export function urlMiniaturaCatalogo3d(id: string): string {
  return `/api/modelos3d/miniatura?id=${encodeURIComponent(id)}`;
}
export function urlDownloadCatalogo3d(id: string, variante: 'full' | 'light'): string {
  return `/api/modelos3d/arquivo?id=${encodeURIComponent(id)}&variante=${variante}`;
}
export async function baixarModeloCatalogo3d(
  modelo: ModeloCatalogo3d,
  variante: 'full' | 'light',
  signal: AbortSignal,
  progresso: (n: number) => void,
): Promise<Blob> {
  const resposta = await fetch(urlDownloadCatalogo3d(modelo.id, variante), { signal });
  if (!resposta.ok || !resposta.body)
    throw new Error('Não foi possível baixar o modelo. Tente novamente ou escolha outro.');
  const reader = resposta.body.getReader(),
    total = Number(resposta.headers.get('content-length'));
  let lidos = 0;
  const partes: BlobPart[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      signal.throwIfAborted();
      partes.push(value);
      lidos += value.length;
      progresso(total ? lidos / total : 0);
    }
  } finally {
    reader.releaseLock();
  }
  return new Blob(partes, { type: 'model/gltf-binary' });
}
