import type { Block } from '../../types.ts';

/** Ids são locais ao slide: ao tirar um bloco, nenhuma atividade pode continuar apontando para ele. Não muta a entrada. */
export function limparReferenciasAtividade(blocks: readonly Block[], idRemovido: string): Block[] {
  return blocks.map((bloco) => {
    if (bloco.type !== 'atividade' || !bloco.data.referencias?.includes(idRemovido)) return bloco;
    const { referencias, ...resto } = bloco.data;
    const restantes = referencias!.filter((id) => id !== idRemovido);
    return { ...bloco, data: restantes.length ? { ...resto, referencias: restantes } : resto };
  });
}

/**
 * Quando um bloco é absorvido por outro (ex.: `unirEquacoes` une `idAntigo` em `idNovo`),
 * substitui a referência na mesma posição sem duplicar caso `idNovo` já estivesse vinculado.
 */
export function substituirReferenciaAtividade(blocks: readonly Block[], idAntigo: string, idNovo: string): Block[] {
  if (idAntigo === idNovo) return [...blocks];
  return blocks.map((bloco) => {
    if (bloco.type !== 'atividade' || !bloco.data.referencias?.includes(idAntigo)) return bloco;
    const { referencias, ...resto } = bloco.data;
    const vistas = new Set<string>();
    const atualizadas: string[] = [];
    for (const id of referencias!) {
      const destino = id === idAntigo ? idNovo : id;
      if (destino !== bloco.id && !vistas.has(destino)) {
        vistas.add(destino);
        atualizadas.push(destino);
      }
    }
    return { ...bloco, data: atualizadas.length ? { ...resto, referencias: atualizadas } : resto };
  });
}

/** Atividade que muda de slide perde as referências: os blocos citados ficaram para trás. */
export function semReferenciasDeOutroSlide(bloco: Block): Block {
  if (bloco.type !== 'atividade' || !bloco.data.referencias) return bloco;
  const { referencias: _descartadas, ...resto } = bloco.data;
  return { ...bloco, data: resto };
}
