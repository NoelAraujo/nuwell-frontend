/** Tipos do núcleo do encaixe (`nucleo.js`, JavaScript puro para caber também no player HTML). */

/** Menus flutuantes (`position: fixed`) vivem dentro do bloco mas não fazem parte do conteúdo medido nem recebem `zoom`. */
export declare const FLUTUANTES: string;

export interface MedidorDeTransbordo {
  /** Filhos diretos visíveis: são eles que recebem o `zoom` do encaixe. */
  readonly filhos: HTMLElement[];
  /** Verdadeiro quando não há texto corrido com quebra de linha (escala monotônica com `zoom`). */
  readonly linear?: boolean;
  /** O conteúdo atual cabe no bloco? */
  cabe(): boolean;
  /** As linhas que não quebram (título da moldura) dentro de `elemento` aparecem inteiras? */
  linhasCabem(elemento: Element): boolean;
}

/** Fotografa a geometria do bloco e responde se o conteúdo cabe nele (ver `nucleo.js`). */
export declare function medirTransbordo(raiz: HTMLElement, opcoes?: { vertical?: boolean }): MedidorDeTransbordo;

/** Maior fator (0–`teto`) em que o conteúdo cabe. `cabe` aplica o fator e diz se coube. */
export declare function buscarMaiorFator(cabe: (fator: number) => boolean, teto: number): number;

/** Ajusta a subida do corpo da caixa com moldura quando título e corpo têm zooms diferentes. */
export declare function alinharMoldura(raiz: HTMLElement): void;

/**
 * Encaixa o bloco: teto próprio para o filho com linha cortada e um fator comum para todos (ver `nucleo.js`).
 * Devolve o fator comum.
 */
export declare function encaixarBloco(
  raiz: HTMLElement,
  opcoes?: { vertical?: boolean; teto?: number; originais?: Map<Element, number>; medidor?: MedidorDeTransbordo },
): number;

/** Tira o corte de linhas aplicado por `encaixarLegenda`. */
export declare function limparLegenda(legenda: HTMLElement): void;

/** Encaixa a legenda da figura na área da imagem; devolve a área da imagem medida (ou null). */
export declare function encaixarLegenda(legenda: HTMLElement): HTMLElement | null;

/** Área em que a imagem da figura se encaixa: o quadro, com a legenda abaixo; senão a figura. */
export declare function caixaDaImagem(imagem: HTMLElement): HTMLElement | null;

/** Imagem inteira no quadro (altura fixa) no zoom dado; devolve o tamanho aplicado (ou null). */
export declare function encaixarImagemNoQuadro(
  imagem: HTMLImageElement,
  zoom: number,
): { width: number; height: number } | null;
