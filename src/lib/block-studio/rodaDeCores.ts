/**
 * Cores tiradas da roda a partir do destaque: ele e mais três tons a 90° um do outro (tétrade), em OKLCH, onde o mesmo
 * giro parece a mesma distância em qualquer cor. A luminosidade anda até o texto ficar legível no papel e varia um pouco
 * entre os tons, para eles não dependerem só do matiz (daltonismo).
 */
const GIROS = [90, 180, 270] as const;
const DESVIOS = [-0.07, 0.03, -0.03] as const;
const CROMA = 0.17;
/** Matiz de partida (azul) quando o destaque é cinza e não tem matiz próprio. */
const MATIZ_NEUTRO = 4.36;

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gama = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

function matizDe([r, g, b]: readonly number[]): number {
  const [R, G, B] = [linear(r! / 255), linear(g! / 255), linear(b! / 255)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const b2 = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return Math.hypot(a, b2) < 0.03 ? MATIZ_NEUTRO : Math.atan2(b2, a);
}

function paraRgb(L: number, C: number, h: number): number[] {
  const [a, b] = [C * Math.cos(h), C * Math.sin(h)];
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** A cor mais viva daquele matiz e luminosidade que a tela mostra. */
function naTela(L: number, h: number): [number, number, number] {
  let C: number = CROMA;
  let rgb = paraRgb(L, C, h);
  while (C > 0 && rgb.some((v) => v < -0.0005 || v > 1.0005)) rgb = paraRgb(L, (C = Math.max(0, C - 0.004)), h);
  return rgb.map((v) => gama(Math.min(1, Math.max(0, v))) * 255) as [number, number, number];
}

/** Os três tons que acompanham o destaque. `legivel` diz se a cor já contrasta com o papel. */
export function tonsDaRoda(
  destaque: readonly number[],
  escuro: boolean,
  legivel: (rgb: [number, number, number]) => boolean,
): [number, number, number][] {
  const h = matizDe(destaque);
  return GIROS.map((giro, i) => {
    const matiz = h + (giro * Math.PI) / 180;
    let L = (escuro ? 0.78 : 0.54) + DESVIOS[i]!;
    let cor = naTela(L, matiz);
    while (!legivel(cor) && L > 0.02 && L < 0.98) cor = naTela((L += escuro ? 0.01 : -0.01), matiz);
    return cor;
  });
}
