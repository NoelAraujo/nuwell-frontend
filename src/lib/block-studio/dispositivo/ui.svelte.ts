/** Estado transitório exclusivo da janela. Nunca entra no deck. */
export const uiDispositivo = $state({
  ocupado: false,
  erro: '',
  capturar: null as null | ((proporcao?: number) => Promise<Blob>),
  proporcao: 1,
});
