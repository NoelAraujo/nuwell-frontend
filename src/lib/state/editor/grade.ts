import { retangulos } from '../../deck/grade';
import type { PosicaoLivre } from '../../deck/layoutLivre';
import type { BlockId, Slide } from '../../types';

/** Converte a caixa de grade em coordenadas percentuais usadas por posições livres. */
export function posicaoNaGrade(slide: Slide, blockId: BlockId): PosicaoLivre | null {
  const caixa = retangulos(slide.grid).get(blockId);
  if (!caixa) return null;

  const colunas = slide.grid.colunas.length > 0 ? slide.grid.colunas : [1];
  const linhas = slide.grid.linhas.length > 0 ? slide.grid.linhas : [1];
  const deslocamentosColunas: number[] = [0];
  for (const peso of colunas)
    deslocamentosColunas.push(deslocamentosColunas[deslocamentosColunas.length - 1]! + (peso > 0 ? peso : 1));
  const deslocamentosLinhas: number[] = [0];
  for (const peso of linhas)
    deslocamentosLinhas.push(deslocamentosLinhas[deslocamentosLinhas.length - 1]! + (peso > 0 ? peso : 1));

  const somaColunas = deslocamentosColunas[deslocamentosColunas.length - 1]! || 1;
  const somaLinhas = deslocamentosLinhas[deslocamentosLinhas.length - 1]! || 1;
  const colunaInicial = Math.max(0, Math.min(caixa.c0, colunas.length));
  const colunaFinal = Math.max(colunaInicial, Math.min(caixa.c1, colunas.length));
  const linhaInicial = Math.max(0, Math.min(caixa.l0, linhas.length));
  const linhaFinal = Math.max(linhaInicial, Math.min(caixa.l1, linhas.length));

  return [
    Math.round((deslocamentosColunas[colunaInicial]! / somaColunas) * 10000) / 100,
    Math.round((deslocamentosLinhas[linhaInicial]! / somaLinhas) * 10000) / 100,
    Math.round(
      ((deslocamentosColunas[colunaFinal]! - deslocamentosColunas[colunaInicial]!) / somaColunas) * 10000,
    ) / 100,
    Math.round(((deslocamentosLinhas[linhaFinal]! - deslocamentosLinhas[linhaInicial]!) / somaLinhas) * 10000) / 100,
  ];
}
