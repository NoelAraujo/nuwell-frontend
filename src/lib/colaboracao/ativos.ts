// Arquivos de projeto que um bloco cita por nome (modelo 3D e seu poster). Só o NOME vai no
// documento da sala; o arquivo sobe à parte (com consentimento) e cada navegador o grava no
// próprio projeto com o mesmo nome. O mapa `ativos` do documento liga o nome ao hash do arquivo.
import type { Deck } from '../deck/ndjson';
import { assetValido, tipoDoAsset, urlDoAsset, type PastaAsset } from '../deck/projetos';
import { arquivoVideoDoProjeto, lerVideoDoNavegador } from '../blocos/video/arquivos';
import { abrirAssetObjeto3d } from '../blocos/objeto3d/arquivos';
import { salvarAssetProjeto } from '../projetos/api';
import type { Imagem } from './midia';
import { sha256 } from './sha256';

const REFERENCIA = /^(modelos|imagens|videos)\/[\w.-]{1,160}$/;
const HASH = /^[0-9a-f]{64}$/;

/** Referências locais que acompanham a apresentação na sala. */
export function referenciasDoDeck(deck: Deck): string[] {
  const nomes = new Set<string>();
  for (const slide of deck.slides)
    for (const bloco of slide.blocks) {
      if (bloco.type === 'video') {
        const arquivo = arquivoVideoDoProjeto(bloco.data.url);
        // Só os nomes aleatórios gerados pelo envio do estúdio são compartilhados.
        if (arquivo && /^video-[0-9a-f-]{32,36}\.(mp4|webm)$/.test(arquivo)) nomes.add(`videos/${arquivo}`);
      }
      if (bloco.type !== 'objeto3d') continue;
      const { modelo, poster } = bloco.data;
      for (const ref of [modelo?.arquivo, poster?.imagem]) if (ref && referenciaValida(ref)) nomes.add(ref);
    }
  return [...nomes];
}

export function referenciaValida(ref: string): boolean {
  const [pasta, arquivo] = ref.split('/');
  return REFERENCIA.test(ref) && assetValido(pasta as PastaAsset, arquivo ?? '');
}

export const hashValido = (hash: unknown): hash is string => typeof hash === 'string' && HASH.test(hash);

/** O arquivo, se este navegador (ou o servidor local) o tem. */
export async function lerAtivo(ref: string, projeto: string): Promise<Imagem | null> {
  let aberto;
  try {
    aberto = await abrirAssetObjeto3d(ref, projeto);
  } catch {
    return null;
  }
  try {
    const resposta = await fetch(aberto.url);
    if (!resposta.ok) return null;
    const blob = await resposta.blob();
    return {
      tipo: ref.startsWith('modelos/') ? 'model/gltf-binary' : blob.type || 'image/png',
      bytes: new Uint8Array(await blob.arrayBuffer()),
    };
  } catch {
    return null;
  } finally {
    aberto.liberar();
  }
}

export const hashDoAtivo = (arquivo: Imagem): string => sha256(arquivo.bytes);

/** Grava o arquivo recebido no projeto aberto, com o mesmo nome. */
export async function gravarAtivo(ref: string, projeto: string, arquivo: Imagem): Promise<void> {
  if (!referenciaValida(ref) || (ref.startsWith('modelos/') && arquivo.tipo !== 'model/gltf-binary')) return;
  const [pasta, nome] = ref.split('/') as [PastaAsset, string];
  const blob = new Blob([arquivo.bytes.slice().buffer], { type: arquivo.tipo });
  await salvarAssetProjeto(projeto, pasta, nome, blob);
  const { pastaLocal } = await import('../projetos/pastaLocal.svelte');
  await pastaLocal.espelharAsset(projeto, pasta, nome, blob);
}


export async function lerAtivoVideo(ref: string, projeto: string, signal: AbortSignal): Promise<Blob | null> {
  const arquivo = ref.slice('videos/'.length);
  const url = urlDoAsset(projeto, 'videos', arquivo);
  const local = await lerVideoDoNavegador(url);
  if (local) return local;
  const resposta = await fetch(url, { signal });
  if (!resposta.ok || resposta.headers.get('content-type') !== tipoDoAsset('videos', arquivo)) return null;
  return resposta.blob();
}

export async function temAtivoVideo(ref: string, projeto: string, signal: AbortSignal): Promise<boolean> {
  const arquivo = ref.slice('videos/'.length);
  const url = urlDoAsset(projeto, 'videos', arquivo);
  if (await lerVideoDoNavegador(url)) return true;
  const resposta = await fetch(url, { method: 'HEAD', signal });
  return resposta.ok && resposta.headers.get('content-type') === tipoDoAsset('videos', arquivo);
}
