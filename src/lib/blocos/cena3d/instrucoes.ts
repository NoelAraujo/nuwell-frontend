// Separado de ./modelo.ts para o player do HTML não levar o índice de todas as cenas.

/** Rótulo do canvas para quem usa teclado ou leitor de tela. */
export const instrucoesDaCamera = (en: boolean) =>
  en
    ? 'Rotate the scene: arrow keys turn it, Shift with arrows moves it, plus and minus zoom, Home restores the view.'
    : 'Girar a cena: as setas giram, Shift com setas desloca, mais e menos aproximam, Home volta à vista da etapa.';
