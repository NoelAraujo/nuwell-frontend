import { ALINHAMENTOS_VAZADO } from './modelo.ts';
import type { AlinhamentoVazado } from './modelo.ts';
import { parseMathText } from '../../math/mathText.ts';

export interface EntradaGeometriaTextoVazado {
  larguraQuadro: number;
  alturaQuadro: number;
  largurasLinhasPx: readonly number[];
  tamanhoCqw: number;
  larguraMaxima: number;
  /** Altura do texto no tamanho pedido. Presente: o texto também satura na altura e não sai do quadro. */
  alturaTextoPx?: number;
  posicaoVertical: number;
  alinhamento: AlinhamentoVazado;
}

export interface GeometriaTextoVazado {
  tamanhoCqw: number;
  larguraMaximaPx: number;
  centroYpx: number;
  alinhamento: AlinhamentoVazado;
}

export function latexDeLinhaVazado(linha: string): string {
  if (!linha.startsWith('$') || linha.startsWith('$$') || !linha.endsWith('$') || linha.endsWith('$$')) return '';
  const partes = parseMathText(linha);
  return partes.length === 1 && partes[0]?.latex !== undefined && !partes[0].display ? partes[0].latex.trim() : '';
}

export function linhaVazadoTemFormulaMista(linha: string): boolean {
  if (latexDeLinhaVazado(linha)) return false;
  return parseMathText(linha).some((parte) => parte.latex !== undefined);
}

export function cqwParaPx(valorCqw: number, larguraQuadro: number): number | null {
  if (!Number.isFinite(valorCqw) || !Number.isFinite(larguraQuadro) || larguraQuadro <= 0) return null;
  return (valorCqw * larguraQuadro) / 100;
}

export function pxParaCqw(valorPx: number, larguraQuadro: number): number | null {
  if (!Number.isFinite(valorPx) || !Number.isFinite(larguraQuadro) || larguraQuadro <= 0) return null;
  return (valorPx * 100) / larguraQuadro;
}

/** Medidas finitas, alinhamento conhecido e larguras de linha não negativas. */
function entradaValida(entrada: EntradaGeometriaTextoVazado): boolean {
  const { larguraQuadro, alturaQuadro, largurasLinhasPx, tamanhoCqw, larguraMaxima, posicaoVertical, alinhamento } =
    entrada;
  return (
    Number.isFinite(larguraQuadro) &&
    larguraQuadro > 0 &&
    Number.isFinite(alturaQuadro) &&
    alturaQuadro > 0 &&
    Number.isFinite(tamanhoCqw) &&
    tamanhoCqw > 0 &&
    Number.isFinite(larguraMaxima) &&
    larguraMaxima > 0 &&
    larguraMaxima <= 1 &&
    Number.isFinite(posicaoVertical) &&
    posicaoVertical >= 0 &&
    posicaoVertical <= 1 &&
    ALINHAMENTOS_VAZADO.includes(alinhamento) &&
    largurasLinhasPx.length > 0 &&
    largurasLinhasPx.every((largura) => Number.isFinite(largura) && largura >= 0)
  );
}

/** Fração da altura do quadro que o texto pode ocupar. */
const OCUPACAO_MAXIMA_ALTURA = 0.94;

export function calcularGeometriaTextoVazado(entrada: EntradaGeometriaTextoVazado): GeometriaTextoVazado | null {
  if (!entradaValida(entrada)) return null;
  const { larguraQuadro, alturaQuadro, largurasLinhasPx, tamanhoCqw, larguraMaxima, posicaoVertical, alinhamento } =
    entrada;

  const larguraMaximaPx = larguraQuadro * larguraMaxima;
  const maiorLinhaPx = Math.max(...largurasLinhasPx);
  const escalaLargura = maiorLinhaPx > larguraMaximaPx && maiorLinhaPx > 0 ? larguraMaximaPx / maiorLinhaPx : 1;
  const { alturaTextoPx } = entrada;
  const limita = alturaTextoPx !== undefined && Number.isFinite(alturaTextoPx) && alturaTextoPx > 0;
  const escala = limita
    ? Math.min(escalaLargura, (alturaQuadro * OCUPACAO_MAXIMA_ALTURA) / alturaTextoPx)
    : escalaLargura;
  // Perto da borda, o centro recua o necessário para o texto inteiro ficar no quadro.
  const meiaAltura = limita ? (alturaTextoPx * escala) / 2 : 0;
  const centroPedido = alturaQuadro * posicaoVertical;
  return {
    tamanhoCqw: tamanhoCqw * escala,
    larguraMaximaPx,
    centroYpx: limita ? Math.min(alturaQuadro - meiaAltura, Math.max(meiaAltura, centroPedido)) : centroPedido,
    alinhamento,
  };
}
