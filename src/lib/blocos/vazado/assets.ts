import {
  arquivoValido,
  extensaoPelosBytes,
  TIPOS_DE_IMAGEM,
  validarMetadadosImagemProjeto,
} from '../../deck/projetos.ts';

export interface AssetVazadoPreparado {
  readonly blob: Blob;
  readonly extensao: string;
  readonly tipo: string;
  readonly largura: number;
  readonly altura: number;
}
const preparados = new WeakSet<object>();
export function assetVazadoPreparado(valor: unknown): valor is AssetVazadoPreparado {
  return typeof valor === 'object' && valor !== null && preparados.has(valor);
}

/** Decodifica um Blob local. A URL temporária e o bitmap sempre são liberados. */
export async function decodificarImagemVazado<T>(
  blob: Blob,
  usar: (imagem: CanvasImageSource, largura: number, altura: number) => T,
  signal?: AbortSignal,
): Promise<T> {
  signal?.throwIfAborted();
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | undefined;
    try {
      bitmap = await createImageBitmap(blob);
    } catch {
      /* SVG pode precisar de Image. */
    }
    if (bitmap) {
      try {
        signal?.throwIfAborted();
        return usar(bitmap, bitmap.width, bitmap.height);
      } finally {
        bitmap.close();
      }
    }
  }
  const url = URL.createObjectURL(blob);
  const imagem = new Image();
  const abortar = () => {
    imagem.src = '';
  };
  let removerAborto = () => {};
  try {
    const cancelada = new Promise<never>((_, reject) => {
      if (!signal) return;
      const cancelar = () => {
        abortar();
        reject(signal.reason ?? new DOMException('Cancelado', 'AbortError'));
      };
      signal.addEventListener('abort', cancelar, { once: true });
      removerAborto = () => signal.removeEventListener('abort', cancelar);
    });
    imagem.src = url;
    signal?.throwIfAborted();
    await Promise.race([imagem.decode(), cancelada]);
    signal?.throwIfAborted();
    return usar(imagem, imagem.naturalWidth || imagem.width, imagem.naturalHeight || imagem.height);
  } catch (erro) {
    if (signal?.aborted) throw signal.reason;
    throw erro instanceof Error ? erro : new Error('Não foi possível decodificar a imagem.');
  } finally {
    removerAborto();
    imagem.src = '';
    URL.revokeObjectURL(url);
  }
}

/** Inspeciona só o cabeçalho (2 KiB), preservando bytes e formato originais.
 * Não confia na extensão do nome nem no MIME informado pelo navegador. */
export async function prepararImagemVazado(blob: Blob, signal?: AbortSignal): Promise<AssetVazadoPreparado> {
  if (!(blob instanceof Blob)) throw new Error('Escolha um arquivo de imagem.');
  const erroTamanho = validarMetadadosImagemProjeto(blob.size);
  if (erroTamanho) throw new Error(erroTamanho);
  signal?.throwIfAborted();
  const extensao = extensaoPelosBytes(new Uint8Array(await blob.slice(0, 2048).arrayBuffer()));
  if (!extensao || !arquivoValido(`imagem.${extensao}`))
    throw new Error('Escolha uma imagem PNG, JPEG, WebP, GIF, SVG ou AVIF válida.');
  const tipo = TIPOS_DE_IMAGEM[extensao]!;
  const copia = new Blob([blob], { type: tipo });
  let dimensoes: { largura: number; altura: number };
  try {
    dimensoes = await decodificarImagemVazado(copia, (_, largura, altura) => ({ largura, altura }), signal);
  } catch (erro) {
    if (signal?.aborted) throw erro;
    throw new Error('Não foi possível decodificar a imagem. Escolha outro arquivo.', { cause: erro });
  }
  const erro = validarMetadadosImagemProjeto(copia.size, dimensoes.largura, dimensoes.altura);
  if (erro) throw new Error(erro);
  const asset = Object.freeze({ blob: copia, extensao, tipo, ...dimensoes });
  preparados.add(asset);
  return asset;
}
