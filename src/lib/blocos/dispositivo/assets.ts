import { arquivoValido, extensaoPelosBytes, TIPOS_DE_IMAGEM } from '../../deck/projetos.ts';

export interface AssetDispositivoPreparado {
  readonly blob: Blob;
  readonly extensao: string;
  readonly tipo: string;
  readonly largura: number;
  readonly altura: number;
}

const preparados = new WeakSet<object>();

/** Valida assinatura e decodificação sem impor teto próprio de bytes ou dimensões. */
export async function prepararImagemDispositivo(blob: Blob): Promise<AssetDispositivoPreparado> {
  if (!(blob instanceof Blob) || blob.size === 0) throw new Error('A imagem está vazia. Escolha outro arquivo.');
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = new Uint8Array(await blob.arrayBuffer());
  } catch {
    throw new Error('Não foi possível ler a imagem. Selecione o arquivo novamente.');
  }
  const extensao = extensaoPelosBytes(bytes);
  if (!extensao || !arquivoValido(`imagem.${extensao}`))
    throw new Error('Escolha uma imagem PNG, JPEG, WebP, GIF, SVG ou AVIF válida.');
  const tipo = TIPOS_DE_IMAGEM[extensao];
  if (!tipo) throw new Error('O formato da imagem não é aceito pelo projeto.');
  const copia = new Blob([bytes], { type: tipo });
  let largura: number, altura: number;
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(copia);
      largura = bitmap.width;
      altura = bitmap.height;
      bitmap.close();
    } catch {
      ({ largura, altura } = await decodificarComImage(copia));
    }
  } else {
    ({ largura, altura } = await decodificarComImage(copia));
  }
  if (!Number.isFinite(largura) || !Number.isFinite(altura) || largura < 1 || altura < 1)
    throw new Error('A imagem não tem dimensões válidas.');
  const preparado = Object.freeze({ blob: copia, extensao, tipo, largura, altura });
  preparados.add(preparado);
  return preparado;
}

/** Fallback importante para SVG: createImageBitmap não decodifica todos os SVGs válidos. */
async function decodificarComImage(blob: Blob): Promise<{ largura: number; altura: number }> {
  const url = URL.createObjectURL(blob);
  try {
    const imagem = new Image();
    imagem.src = url;
    await imagem.decode();
    return { largura: imagem.naturalWidth || imagem.width, altura: imagem.naturalHeight || imagem.height };
  } catch {
    throw new Error('Não foi possível decodificar a imagem. Escolha outro arquivo.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function assetDispositivoPreparado(valor: unknown): valor is AssetDispositivoPreparado {
  return typeof valor === 'object' && valor !== null && preparados.has(valor);
}
