import { apiFetch } from './apiFetch';
import { resolveLiveActivityAssetUrl } from './liveActivityApi';

/** Só imagens raster conhecidas viram object URL (SVG ficaria de fora: executa markup). */
const TIPO_IMAGEM = /^image\/(?:png|jpe?g|gif|webp)$/i;

export type BuscadorDeImagem = (url: string, token: string) => Promise<Blob>;

/** Busca a imagem protegida com `Authorization: Bearer` (um `<img src>` não manda cabeçalho). */
export async function buscarImagemAutenticada(url: string, token: string): Promise<Blob> {
  const alvo = resolveLiveActivityAssetUrl(url);
  if (!alvo) throw new Error('URL de imagem inválida.');
  const resposta = await apiFetch(alvo, { token, cache: 'no-store' });
  if (!resposta.ok) throw new Error(`Falha ao carregar imagem (${resposta.status}).`);
  const blob = await resposta.blob();
  if (!TIPO_IMAGEM.test(blob.type)) throw new Error('Tipo de imagem não suportado.');
  return blob;
}

export interface CacheDeImagens {
  /** Object URL da imagem (cacheado por `contentKey`; pedidos simultâneos compartilham a busca). */
  obter(contentKey: string, url: string, token: string): Promise<string>;
  /** Revoga todos os object URLs e esquece as buscas em andamento. */
  liberar(): void;
}

export function criarCacheDeImagens(
  buscar: BuscadorDeImagem = buscarImagemAutenticada,
  criarUrl: (blob: Blob) => string = (blob) => URL.createObjectURL(blob),
  revogar: (url: string) => void = (url) => URL.revokeObjectURL(url),
): CacheDeImagens {
  const revogados = new Set<string>();
  const revogarUrl = (url: string) => {
    if (revogados.has(url)) return;
    revogados.add(url);
    revogar(url);
  };
  const entradas = new Map<string, Promise<string>>();
  let geracao = 0;

  return {
    obter(contentKey, url, token) {
      const existente = entradas.get(contentKey);
      if (existente) return existente;
      const minha = geracao;
      const promessa = buscar(url, token).then((blob) => {
        const objeto = criarUrl(blob);
        // `liberar()` rodou durante a busca: ninguém mais consome este URL.
        if (minha !== geracao) revogarUrl(objeto);
        return objeto;
      });
      // Falha não fica em cache: a próxima tentativa busca de novo.
      promessa.catch(() => {
        if (entradas.get(contentKey) === promessa) entradas.delete(contentKey);
      });
      entradas.set(contentKey, promessa);
      return promessa;
    },
    liberar() {
      geracao += 1;
      const antigas = [...entradas.values()];
      entradas.clear();
      for (const promessa of antigas) promessa.then(revogarUrl, () => {});
    },
  };
}
