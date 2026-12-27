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
export const OCUPACAO_MAXIMA_ALTURA = 0.94;

export interface LinhaVisivelVazado {
  texto: string;
  /** Índice da linha digitada de onde esta saiu. */
  origem: number;
}

export interface EntradaQuebraVazado {
  linhas: readonly string[];
  /** Largura em px no tamanho pedido. Recebe o índice da linha digitada, porque fórmulas não se medem como texto. */
  medir: (texto: string, origem: number) => number;
  /** Linhas que não se partem (fórmulas). */
  inteira: (origem: number) => boolean;
  larguraMaximaPx: number;
  /** Ausente: o bloco cresce com o texto e nada satura na altura. */
  alturaMaximaPx?: number;
  alturaDeUmaLinhaPx: number;
  passoLinhaPx: number;
}

function quebrar({ linhas, medir, inteira }: EntradaQuebraVazado, limitePx: number): LinhaVisivelVazado[] {
  return linhas.flatMap((linha, origem) => {
    if (inteira(origem) || medir(linha, origem) <= limitePx) return [{ texto: linha, origem }];
    const partes: LinhaVisivelVazado[] = [];
    let atual = '';
    for (const palavra of linha.split(/\s+/).filter(Boolean)) {
      const junta = atual ? `${atual} ${palavra}` : palavra;
      if (atual && medir(junta, origem) > limitePx) {
        partes.push({ texto: atual, origem });
        atual = palavra;
      } else atual = junta;
    }
    partes.push({ texto: atual, origem });
    return partes;
  });
}

/**
 * Quebra por palavras, como um parágrafo. A letra só encolhe (`escala < 1`) quando uma palavra sozinha não cabe
 * na largura, ou quando o bloco tem altura fixa e as linhas não cabem nela.
 */
export function quebrarTextoVazado(entrada: EntradaQuebraVazado): { linhas: LinhaVisivelVazado[]; escala: number } {
  const { medir, inteira, larguraMaximaPx, alturaMaximaPx, alturaDeUmaLinhaPx, passoLinhaPx } = entrada;
  const indivisiveis = entrada.linhas.flatMap((linha, origem) =>
    (inteira(origem) ? [linha] : linha.split(/\s+/)).map((trecho) => medir(trecho, origem)),
  );
  const maior = Math.max(0, ...indivisiveis);
  const teto = maior > larguraMaximaPx ? larguraMaximaPx / maior : 1;
  const tentar = (escala: number) => ({ linhas: quebrar(entrada, larguraMaximaPx / escala), escala });
  const cabe = ({ linhas, escala }: ReturnType<typeof tentar>) =>
    alturaMaximaPx === undefined ||
    ((linhas.length - 1) * passoLinhaPx + alturaDeUmaLinhaPx) * escala <= alturaMaximaPx;
  let melhor = tentar(teto);
  if (cabe(melhor)) return melhor;
  let abaixo = 0;
  let acima = teto;
  for (let i = 0; i < 12; i++) {
    const meio = (abaixo + acima) / 2;
    const tentativa = tentar(meio);
    if (cabe(tentativa)) {
      abaixo = meio;
      melhor = tentativa;
    } else acima = meio;
  }
  return melhor;
}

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
