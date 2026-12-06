import { urlImagemLocal } from '../../projetos/imagemLocal.ts';
import { decodificarImagemVazado } from './assets.ts';
import { urlImagemVazado } from './arquivos.ts';

export interface AmostraImagemVazado {
  pixels: Uint8ClampedArray;
  largura: number;
  altura: number;
}

/** Lado maior da amostra usada pelo medidor de contraste, em pixels. */
const LADO_DA_AMOSTRA = 128;

/** Dimensões da amostra com o lado maior em `LADO_DA_AMOSTRA` e no mínimo 1 px por lado. */
export function dimensoesAmostra(proporcao: number): { largura: number; altura: number } {
  return proporcao >= 1
    ? { largura: LADO_DA_AMOSTRA, altura: Math.max(1, Math.round(LADO_DA_AMOSTRA / proporcao)) }
    : { largura: Math.max(1, Math.round(LADO_DA_AMOSTRA * proporcao)), altura: LADO_DA_AMOSTRA };
}

/** Amostra um quadro cover com foco igual a object-position. No máximo 128² pixels:
 * canvas serve apenas ao medidor; o efeito visual continua SVG, sem rasterização.
 * Só lê a API de imagens do projeto, sem URL externa nem redirecionamentos. */
export async function amostrarImagemVazado(
  referencia: string,
  projeto: string,
  opcoes: { proporcao?: number; foco?: { x: number; y: number }; signal?: AbortSignal } = {},
): Promise<AmostraImagemVazado> {
  const url = urlImagemVazado(referencia, projeto);
  if (!url) throw new Error('Escolha uma imagem para medir o contraste.');
  const proporcao = opcoes.proporcao ?? 16 / 9;
  const foco = opcoes.foco ?? { x: 0.5, y: 0.5 };
  if (
    !Number.isFinite(proporcao) ||
    proporcao <= 0 ||
    ![foco.x, foco.y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1)
  ) {
    throw new Error('Proporção ou foco da amostra inválidos.');
  }
  const signal = opcoes.signal
    ? AbortSignal.any([opcoes.signal, AbortSignal.timeout(15000)])
    : AbortSignal.timeout(15000);
  signal.throwIfAborted();
  let resposta = await fetch(url, { signal, redirect: 'error' }).catch(() => null);
  if (!resposta?.ok && referencia.startsWith('imagens/')) {
    // Sem servidor de projetos (site publicado): a imagem está na pasta ou no banco do navegador.
    const local = await urlImagemLocal(projeto, referencia.slice('imagens/'.length));
    if (local) {
      try {
        resposta = await fetch(local, { signal });
      } finally {
        URL.revokeObjectURL(local);
      }
    }
  }
  if (!resposta?.ok) throw new Error('Não foi possível ler a imagem para medir o contraste.');
  const blob = await resposta.blob();
  return decodificarImagemVazado(
    blob,
    (imagem, originalLargura, originalAltura) => {
      signal.throwIfAborted();
      if (originalLargura <= 0 || originalAltura <= 0) throw new Error('Dimensões de imagem inválidas.');
      const { largura, altura } = dimensoesAmostra(proporcao);
      const escala = Math.max(largura / originalLargura, altura / originalAltura);
      const corteLargura = largura / escala,
        corteAltura = altura / escala;
      const canvas = document.createElement('canvas');
      canvas.width = largura;
      canvas.height = altura;
      try {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('Não foi possível amostrar a imagem.');
        ctx.drawImage(
          imagem,
          (originalLargura - corteLargura) * foco.x,
          (originalAltura - corteAltura) * foco.y,
          corteLargura,
          corteAltura,
          0,
          0,
          largura,
          altura,
        );
        return { pixels: ctx.getImageData(0, 0, largura, altura).data, largura, altura };
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    },
    signal,
  );
}
