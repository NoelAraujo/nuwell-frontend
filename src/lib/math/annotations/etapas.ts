import { analisarEstruturaEquacao } from './structure.ts';
import { codificarIdAnotacao } from './render.ts';
import type { DocumentoAnotacoesEquacao } from './types.ts';

export interface RevelacaoAnotada {
  /** Valores de `data-annotation-node` das linhas ainda não reveladas. */
  linhasOcultas: string[];
  comentariosOcultos: Set<string>;
  marcasOcultas: Set<string>;
}

/**
 * Com `visiveis` linhas do `aligned` externo na tela, o que ainda espera: as linhas
 * seguintes e as anotações que apontam para elas. Alvo fora do `aligned` aparece sempre.
 */
export function revelacaoAnotada(
  fonte: string,
  documento: DocumentoAnotacoesEquacao,
  visiveis: number,
): RevelacaoAnotada {
  const estrutura = analisarEstruturaEquacao(fonte);
  const externa = estrutura.matrizes.find((matriz) => matriz.latex.startsWith('\\begin{aligned'));
  const linhas = estrutura.nos.filter((no) => no.tipo === 'linha' && no.matriz === externa?.id);
  const alvosOcultos = new Set<string>();
  for (const alvo of documento.alvos) {
    let seletor = alvo.seletor;
    if (seletor.tipo === 'regiaoMatriz') {
      const matriz = seletor.matriz;
      seletor = documento.alvos.find((item) => item.id === matriz)?.seletor ?? seletor;
    }
    if (seletor.tipo !== 'trecho' && seletor.tipo !== 'matriz') continue;
    const { inicio } = seletor;
    const linha = linhas.find((no) => no.inicio <= inicio && inicio < no.fim);
    if (linha && (linha.linha ?? 0) >= visiveis) alvosOcultos.add(alvo.id);
  }
  const doAlvoOculto = (itens: { id: string; alvo: string }[]) =>
    new Set(itens.filter((item) => alvosOcultos.has(item.alvo)).map((item) => item.id));
  return {
    linhasOcultas: linhas.filter((no) => (no.linha ?? 0) >= visiveis).map((no) => codificarIdAnotacao(no.id)),
    comentariosOcultos: doAlvoOculto(documento.comentarios),
    marcasOcultas: doAlvoOculto(documento.marcas ?? []),
  };
}
