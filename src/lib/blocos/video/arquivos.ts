import { assetValido, nomeValido, urlDoAsset } from '../../deck/projetos.ts';
import { modoArmazenamento } from '../../projetos/modoArmazenamento.svelte.ts';

export function arquivoVideoDoProjeto(url: string): string | null {
  const match = /^(?:\/api\/projetos\/[a-z0-9-]+\/)?videos\/([\w.-]+)$/.exec(url);
  const arquivo = match?.[1];
  return arquivo && assetValido('videos', arquivo) ? arquivo : null;
}

export function enderecoVideo(url: string, projeto: string): string {
  const arquivo = arquivoVideoDoProjeto(url);
  return arquivo && !url.startsWith('/') && nomeValido(projeto) ? urlDoAsset(projeto, 'videos', arquivo) : url;
}

export async function lerVideoDoNavegador(url: string): Promise<Blob | null> {
  const ref = /^\/api\/projetos\/([a-z0-9][a-z0-9-]{0,59})\/videos\/([\w.-]+)$/i.exec(url);
  if (!modoArmazenamento.ehNavegador || !ref || !assetValido('videos', ref[2]!)) return null;

  const { bancoNavegador } = await import('../../projetos/bancoNavegador.ts');
  const blob = await bancoNavegador.lerAsset(ref[1]!, 'videos', ref[2]!);
  if (blob) return blob;

  const { pastaLocal } = await import('../../projetos/pastaLocal.svelte.ts');
  return pastaLocal.lerAsset(ref[1]!, 'videos', ref[2]!);
}
