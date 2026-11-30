/**
 * Geometria de uma janela flutuante: um retângulo em pixels do viewport, com o
 * canto superior esquerdo como referência.
 *
 * Módulo PURO — sem DOM, sem runas e sem armazenamento. É o contrato que
 * `scripts/janelas.test.mjs` cobre. As três pontas que mexem na geometria
 * (restaurar do armazenamento, arrastar, redimensionar) chamam a MESMA conta de
 * `encaixar`; é isso que impede a janela de "fugir" para fora da tela.
 */

export interface Retangulo {
  /** Distância da borda esquerda do viewport, em px. */
  x: number;
  /** Distância do topo do viewport, em px. */
  y: number;
  largura: number;
  altura: number;
}

export interface Tamanho {
  largura: number;
  altura: number;
}

export interface Viewport {
  largura: number;
  altura: number;
}

/** Margem de segurança entre a janela e a borda do viewport. */
export const MARGEM = 8;

/** Piso padrão do redimensionamento (o piso real encolhe se o viewport for menor). */
export const MINIMO: Tamanho = { largura: 280, altura: 240 };

const limitar = (valor: number, minimo: number, maximo: number) =>
  Math.min(Math.max(valor, minimo), Math.max(minimo, maximo));

/**
 * Devolve o retângulo que cabe no viewport: o piso nunca é maior que a área
 * disponível, então uma janela maior que a tela encolhe até a margem em vez de
 * vazar. Os quatro números saem arredondados (px inteiro evita borrão de borda).
 */
export function encaixar(
  retangulo: Retangulo,
  viewport: Viewport,
  minimo: Tamanho = MINIMO,
  margem = MARGEM,
): Retangulo {
  const disponivel: Tamanho = {
    largura: Math.max(1, viewport.largura - margem * 2),
    altura: Math.max(1, viewport.altura - margem * 2),
  };
  const largura = limitar(retangulo.largura, Math.min(minimo.largura, disponivel.largura), disponivel.largura);
  const altura = limitar(retangulo.altura, Math.min(minimo.altura, disponivel.altura), disponivel.altura);
  return {
    x: Math.round(limitar(retangulo.x, margem, viewport.largura - largura - margem)),
    y: Math.round(limitar(retangulo.y, margem, viewport.altura - altura - margem)),
    largura: Math.round(largura),
    altura: Math.round(altura),
  };
}

/** O retângulo padrão: o tamanho pedido, centralizado e encaixado no viewport. */
export function centralizar(tamanho: Tamanho, viewport: Viewport, margem = MARGEM): Retangulo {
  return encaixar(
    {
      x: (viewport.largura - tamanho.largura) / 2,
      y: (viewport.altura - tamanho.altura) / 2,
      largura: tamanho.largura,
      altura: tamanho.altura,
    },
    viewport,
    tamanho,
    margem,
  );
}

/** Compara com tolerância zero (os dois lados já vêm arredondados de `encaixar`). */
export function mesmoRetangulo(um: Retangulo | null, outro: Retangulo | null): boolean {
  if (um === null || outro === null) return um === outro;
  return um.x === outro.x && um.y === outro.y && um.largura === outro.largura && um.altura === outro.altura;
}
