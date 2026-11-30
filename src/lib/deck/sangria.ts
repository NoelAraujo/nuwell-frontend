import { CAPACIDADE_SANGRIA } from './catalogo.ts';

/** Forma mínima dos blocos necessária à decisão, sem dependência de DOM. */
export interface BlocoParaSangria {
  id: string;
  type: string;
  data: object;
}

export interface ResultadoSangria {
  id: string;
  rotulos: boolean;
}

/**
 * Decide se o slide deve ocupar a tela toda.
 * Recebe apenas blocos reais (vagas reservadas vazias não entram em `blocks`).
 * Com um único bloco, tipos automáticos ocupam a tela salvo `sangria: false`;
 * tipos opcionais só ocupam com `sangria: true`. `rolagem` não participa da
 * decisão, portanto a sangria prevalece sobre layouts que normalmente rolam.
 */
export function sangriaDoSlide(slide: { blocks: readonly BlocoParaSangria[] }): ResultadoSangria | null {
  if (slide.blocks.length !== 1) return null;
  const bloco = slide.blocks[0]!;
  const dados = bloco.data as {
    sangria?: boolean;
    rotulosSangria?: boolean;
    /** 'sangria' é legado do Dinâmico; Vazado usa 'automatica'. Só 'grade' desliga a tela cheia. */
    tela?: { modo?: 'sangria' | 'automatica' | 'grade'; rotulos?: boolean };
    tikz?: string;
    mermaid?: string;
    figuraModelo?: unknown;
    edicaoFigura?: unknown;
  };
  const capacidade = CAPACIDADE_SANGRIA[bloco.type as keyof typeof CAPACIDADE_SANGRIA];
  const ocupa =
    capacidade === 'automatica'
      ? dados.sangria !== false && dados.tela?.modo !== 'grade'
      : capacidade === 'opcional' && dados.sangria === true;
  if (!ocupa) return null;
  if (
    bloco.type === 'figura' &&
    (dados.tikz !== undefined || dados.mermaid !== undefined || dados.figuraModelo !== undefined) &&
    !dados.edicaoFigura
  )
    return null;
  return {
    id: bloco.id,
    rotulos: dados.rotulosSangria ?? dados.tela?.rotulos ?? false,
  };
}
