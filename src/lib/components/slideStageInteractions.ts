import type { PosicaoLivre } from '../deck/layoutLivre';
import type { AcaoDeGrade } from './deckSlideTipos';

/** Geometria efetivamente visível de um bloco durante a seleção por laço. */
export function caixasDoLaco(elemento: HTMLElement): DOMRect[] {
  const formula = elemento.querySelector('[data-equacao-latex] .latex-math');
  if (formula) return [formula.getBoundingClientRect()];

  const texto = elemento.querySelector(':scope > p, :scope > h1');
  if (texto && (elemento.dataset.blockType === 'texto' || elemento.dataset.blockType === 'titulo')) {
    const intervalo = document.createRange();
    intervalo.selectNodeContents(texto);
    const caixas = Array.from(intervalo.getClientRects()).filter((caixa) => caixa.width && caixa.height);
    if (caixas.length) return caixas;
  }

  return [elemento.getBoundingClientRect()];
}

export function retanguloDoLaco(
  origemX: number,
  origemY: number,
  destinoX: number,
  destinoY: number,
  limite: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
) {
  const x0 = Math.max(0, Math.min(origemX, destinoX) - limite.left);
  const y0 = Math.max(0, Math.min(origemY, destinoY) - limite.top);
  const x1 = Math.min(limite.width, Math.max(origemX, destinoX) - limite.left);
  const y1 = Math.min(limite.height, Math.max(origemY, destinoY) - limite.top);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Posiciona um bloco recém-criado com mouse, aplicando os limites usados pelo palco. */
export function posicaoDoBlocoCriado(
  inicioX: number,
  inicioY: number,
  fimX: number,
  fimY: number,
  area: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  arrastou: boolean,
  textoDireto: boolean,
): PosicaoLivre {
  if (arrastou && area.width > 0 && area.height > 0) {
    const x = Math.max(0, Math.min(82, ((Math.min(inicioX, fimX) - area.left) / area.width) * 100));
    const y = Math.max(0, Math.min(86, ((Math.min(inicioY, fimY) - area.top) / area.height) * 100));
    const largura = Math.max(18, Math.min(100 - x, (Math.abs(fimX - inicioX) / area.width) * 100));
    const altura = Math.max(12, Math.min(96 - y, (Math.abs(fimY - inicioY) / area.height) * 100));
    return [Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(largura * 10) / 10,
      Math.round(altura * 10) / 10];
  }

  const x = Math.max(2, Math.min(64, ((inicioX - area.left) / Math.max(1, area.width)) * 100));
  const y = Math.max(2, Math.min(76, ((inicioY - area.top) / Math.max(1, area.height)) * 100));
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10, 34, textoDireto ? 14 : 28];
}

/** Aplica o passo de teclado ao retângulo livre, mantendo-o dentro do slide. */
export function moverPosicaoLivreComSeta(
  posicao: PosicaoLivre,
  tecla: string,
  deslocamento: number,
): PosicaoLivre | null {
  const deslocamentos: Record<string, [number, number]> = {
    ArrowLeft: [-deslocamento, 0],
    ArrowRight: [deslocamento, 0],
    ArrowUp: [0, -deslocamento],
    ArrowDown: [0, deslocamento],
  };
  const delta = deslocamentos[tecla];
  if (!delta) return null;

  const [x, y, largura, altura] = posicao;
  return [
    Math.max(0, Math.min(100 - largura, x + delta[0])),
    Math.max(0, Math.min(100 - altura, y + delta[1])),
    largura,
    altura,
  ];
}

/** Ignora gestos de redimensionamento quando o palco está em modo de leitura. */
export function aplicarRedimensionamentoDaGrade(
  somenteLeitura: boolean,
  acao: AcaoDeGrade,
  aplicarGesto: (acao: AcaoDeGrade) => void,
): boolean {
  if (somenteLeitura) return false;
  aplicarGesto(acao);
  return true;
}
