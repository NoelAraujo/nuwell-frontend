import type { DadosVazado } from './modelo.ts';

const RESOLUCAO_MAXIMA = 1280;

interface ImagemMovimento {
  imagem: HTMLImageElement;
  canvas: HTMLCanvasElement;
  larguraQuadro: number;
  alturaQuadro: number;
  larguraSlide: number;
  efeitos: DadosVazado['efeitos'];
  foco: DadosVazado['fundo']['foco'];
}

/** Pré-processa o quadro cover uma vez. Limita a resolução, preservando os efeitos em cqw. */
export function desenharImagemMovimento({
  imagem,
  canvas,
  larguraQuadro,
  alturaQuadro,
  larguraSlide,
  efeitos,
  foco,
}: ImagemMovimento): boolean {
  const escala = Math.min(1, RESOLUCAO_MAXIMA / Math.max(larguraQuadro, alturaQuadro));
  canvas.width = Math.max(1, Math.round(larguraQuadro * escala));
  canvas.height = Math.max(1, Math.round(alturaQuadro * escala));
  const contexto = canvas.getContext('2d');
  if (!contexto) return false;

  const desfoque = ((efeitos.desfoque * larguraSlide) / 100) * escala;
  contexto.filter = `blur(${desfoque}px) saturate(${efeitos.saturacao}) hue-rotate(${efeitos.matiz}deg)`;
  const escalaCover = Math.max(canvas.width / imagem.naturalWidth, canvas.height / imagem.naturalHeight);
  const larguraImagem = imagem.naturalWidth * escalaCover;
  const alturaImagem = imagem.naturalHeight * escalaCover;
  const inicio = performance.now();
  contexto.drawImage(
    imagem,
    (canvas.width - larguraImagem) * foco.x,
    (canvas.height - alturaImagem) * foco.y,
    larguraImagem,
    alturaImagem,
  );
  canvas.dataset.filtroAplicado = contexto.filter;
  canvas.dataset.preprocessamentoMs = (performance.now() - inicio).toFixed(1);
  return true;
}
