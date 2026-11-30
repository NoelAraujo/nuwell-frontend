import { amostrarImagemVazado, dimensoesAmostra } from './amostragem.ts';
import { medirContrastePixels, type ResultadoContrasteVazado } from './contraste.ts';
import type { DadosVazado } from './modelo.ts';

interface MedicaoContrasteVazado {
  dados: DadosVazado;
  projeto: string;
  svgMascara: SVGSVGElement;
  largura: number;
  altura: number;
  signal: AbortSignal;
}

function pixelsFundo(fundo: DadosVazado['fundo'], largura: number, altura: number): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(largura * altura * 4);
  const rgb = (cor: string) => [1, 3, 5].map((indice) => Number.parseInt(cor.slice(indice, indice + 2), 16));
  if (fundo.tipo === 'cor') {
    const cor = rgb(fundo.cor);
    for (let indice = 0; indice < largura * altura; indice++) {
      pixels.set([...cor, 255], indice * 4);
    }
    return pixels;
  }
  const inicio = rgb(fundo.gradiente.inicio);
  const fim = rgb(fundo.gradiente.fim);
  const rad = (fundo.gradiente.angulo * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dy = -Math.cos(rad);
  const comprimento = Math.abs(dx) + Math.abs(dy);
  for (let y = 0; y < altura; y++)
    for (let x = 0; x < largura; x++) {
      const px = (x + 0.5) / largura - 0.5;
      const py = (y + 0.5) / altura - 0.5;
      const t = Math.max(0, Math.min(1, 0.5 + (px * dx + py * dy) / comprimento));
      const indice = (y * largura + x) * 4;
      for (let canal = 0; canal < 3; canal++)
        pixels[indice + canal] = inicio[canal]! + (fim[canal]! - inicio[canal]!) * t;
      pixels[indice + 3] = 255;
    }
  return pixels;
}

/** Rasteriza a máscara apenas para a medição; o efeito visual continua SVG. */
async function mascaraDeTexto(
  svgMascara: SVGSVGElement,
  larguraAmostra: number,
  alturaAmostra: number,
): Promise<Uint8ClampedArray> {
  const copia = svgMascara.cloneNode(true) as SVGSVGElement;
  copia.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copia.setAttribute('width', String(svgMascara.viewBox.baseVal.width));
  copia.setAttribute('height', String(svgMascara.viewBox.baseVal.height));
  const retanguloVelado = copia.querySelector('rect[mask]');
  if (!retanguloVelado) throw new Error('Máscara de texto indisponível.');
  retanguloVelado.setAttribute('fill', '#fff');
  retanguloVelado.removeAttribute('fill-opacity');
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copia)], { type: 'image/svg+xml' }));
  try {
    const imagem = new Image();
    await new Promise<void>((resolve, reject) => {
      imagem.onload = () => resolve();
      imagem.onerror = () => reject(new Error('Não foi possível rasterizar a máscara de texto.'));
      imagem.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = larguraAmostra;
    canvas.height = alturaAmostra;
    try {
      const contexto = canvas.getContext('2d', { willReadFrequently: true });
      if (!contexto) throw new Error('Não foi possível amostrar a máscara de texto.');
      contexto.drawImage(imagem, 0, 0, larguraAmostra, alturaAmostra);
      const rgba = contexto.getImageData(0, 0, larguraAmostra, alturaAmostra).data;
      const mascara = new Uint8ClampedArray(larguraAmostra * alturaAmostra);
      for (let indice = 0; indice < mascara.length; indice++) mascara[indice] = 255 - rgba[indice * 4 + 3]!;
      return mascara;
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function medirContrasteVazado({
  dados,
  projeto,
  svgMascara,
  largura,
  altura,
  signal,
}: MedicaoContrasteVazado): Promise<ResultadoContrasteVazado | null> {
  const proporcao = largura / altura;
  if (dados.fundo.tipo === 'imagem') {
    if (!dados.fundo.imagem) return null;
    const amostra = await amostrarImagemVazado(dados.fundo.imagem, projeto, {
      proporcao,
      foco: dados.fundo.foco,
      signal,
    });
    const mascara = await mascaraDeTexto(svgMascara, amostra.largura, amostra.altura);
    return medirContrastePixels(amostra.pixels, dados.veu, { mascara });
  }
  const { largura: larguraAmostra, altura: alturaAmostra } = dimensoesAmostra(proporcao);
  const mascara = await mascaraDeTexto(svgMascara, larguraAmostra, alturaAmostra);
  return medirContrastePixels(pixelsFundo(dados.fundo, larguraAmostra, alturaAmostra), dados.veu, { mascara });
}
