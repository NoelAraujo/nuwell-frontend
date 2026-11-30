/** Luminância linear WCAG, compartilhada pela legenda e fundo dinâmico. */
export function luminanciaRGB(r: number, g: number, b: number): number {
  const linear = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}
export function luminanciaHex(hex: string): number {
  return luminanciaRGB(...([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]));
}
export function razaoContraste(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
/** Sobreposição preta em espaço linear: conservadora em relação à mistura sRGB do navegador. */
export function contrasteComVeu(luminancia: number, veu: number): number {
  return razaoContraste(1, Math.max(0, luminancia) * (1 - veu));
}
export function veuMinimo(luminancia: number): number {
  return Math.min(0.95, Math.max(0.15, 1 - (1.05 / 4.5 - 0.05) / Math.max(luminancia, 0.00001)));
}
export function luminanciaMedia(pixels: ArrayLike<number>): number {
  let soma = 0,
    peso = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const a = pixels[i + 3]! / 255;
    soma += luminanciaRGB(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!) * a;
    peso += a;
  }
  return peso ? soma / peso : 0;
}
