import { assetValido, nomeValido, urlDoAsset, type PastaAsset } from '../../deck/projetos.ts';
import { salvarAssetProjeto } from '../../projetos/api.ts';
import { validarGlb, type EstatisticasGlb } from './validarGlb.ts';
import type { Deck } from '../../deck/ndjson.ts';
import type { DadosObjeto3d } from './modelo.ts';

export function urlAssetObjeto3d(referencia: string, projeto: string): string {
  const [pasta, arquivo, extra] = referencia.split('/');
  if (extra !== undefined || !assetValido(pasta!, arquivo ?? '') || !nomeValido(projeto))
    throw new Error('Referência de asset inválida.');
  return urlDoAsset(projeto, pasta as PastaAsset, arquivo!);
}
export async function enviarAssetObjeto3d(
  projeto: string,
  pasta: PastaAsset,
  blob: Blob,
  signal?: AbortSignal,
  progresso?: (n: number) => void,
) {
  const arquivo = `objeto3d-${crypto.randomUUID()}.${pasta === 'modelos' ? 'glb' : 'png'}`;
  await salvarAssetProjeto(projeto, pasta, arquivo, blob, signal, progresso);
  signal?.throwIfAborted();
  const { pastaLocal } = await import('../../projetos/pastaLocal.svelte');
  await pastaLocal.espelharAsset(projeto, pasta, arquivo, blob);
  signal?.throwIfAborted();
  return `${pasta}/${arquivo}`;
}
/** A entrada só é confirmada depois da decodificação real. Cancelamento descarta resultados atrasados. */
export async function prepararModeloObjeto3d(blob: Blob, signal: AbortSignal): Promise<EstatisticasGlb> {
  const stats = await validarGlb(blob);
  signal.throwIfAborted();
  const { decodificarGlb, descartarModelo } = await import('./carregador');
  let renderer;
  if (stats.extensoes.includes('KHR_texture_basisu')) {
    const { obterRenderizadorTikz } = await import('../../tikz/proprio/renderizador');
    renderer = obterRenderizadorTikz();
  }
  const gltf = await decodificarGlb(blob, stats, signal, renderer);
  descartarModelo(gltf.scene);
  signal.throwIfAborted();
  return stats;
}

/** Cada asset do bloco (o modelo e o poster) com a forma de trocar a referência pela cópia. */
function assetsDoBloco(dados: DadosObjeto3d): { referencia: string; trocar: (nova: string) => void }[] {
  const assets = [
    {
      referencia: dados.modelo.arquivo,
      trocar: (nova: string) => {
        dados.modelo.arquivo = nova;
      },
    },
  ];
  const { poster } = dados;
  if (poster)
    assets.push({
      referencia: poster.imagem,
      trocar: (nova) => {
        poster.imagem = nova;
      },
    });
  return assets.filter((asset) => asset.referencia);
}

export async function copiarAssetsObjeto3dNoDeck(
  deck: Deck,
  origem: string,
  destino: string,
  signal?: AbortSignal,
): Promise<Deck> {
  const novo = structuredClone(deck),
    copias = new Map<string, string>();
  for (const slide of novo.slides) {
    for (const bloco of slide.blocks) {
      if (bloco.type !== 'objeto3d') continue;
      for (const { referencia, trocar } of assetsDoBloco(bloco.data)) {
        let copia = copias.get(referencia);
        if (!copia) {
          copia = await copiarAsset(referencia, origem, destino, signal);
          copias.set(referencia, copia);
        }
        trocar(copia);
      }
    }
  }
  return novo;
}

async function copiarAsset(referencia: string, origem: string, destino: string, signal?: AbortSignal): Promise<string> {
  const resposta = await fetch(urlAssetObjeto3d(referencia, origem), { signal });
  if (!resposta.ok) throw new Error('Não foi possível copiar o modelo 3D ou seu poster.');
  const pasta: PastaAsset = referencia.startsWith('modelos/') ? 'modelos' : 'imagens';
  return enviarAssetObjeto3d(destino, pasta, await resposta.blob(), signal);
}
