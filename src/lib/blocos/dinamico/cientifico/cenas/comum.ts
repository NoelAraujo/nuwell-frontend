/*
 * Auxiliares determinísticos compartilhados pelas cenas científicas.
 *
 * Só entra aqui fórmula idêntica, termo a termo, nas cenas de origem: mudar um
 * valor daqui muda o desenho de TODOS os temas. Cores, tempos, sementes e
 * composição continuam sendo de cada cena.
 */

/** Parte fracionária de x (x − ⌊x⌋), também para x negativo. */
export function frac(x: number): number {
  return x - Math.floor(x);
}

/** Ruído determinístico em [0, 1) a partir de uma semente numérica. */
export function ruido(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Limita v ao intervalo [a, b]. */
export function limitar(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

/** Smoothstep: clampa x em [0, 1] e suaviza as pontas. */
export function suavizar(x: number): number {
  const c = x < 0 ? 0 : x > 1 ? 1 : x;
  return c * c * (3 - 2 * c);
}

/** Smoothstep entre a e b; com a > b a rampa desce. */
export function suaveEntre(a: number, b: number, x: number): number {
  return suavizar((x - a) / (b - a));
}

/** Módulo sempre positivo: resto de a por n em [0, n). */
export function modulo(a: number, n: number): number {
  return ((a % n) + n) % n;
}

/** '#rrggbb' → 'rgba(...)'. Outros formatos voltam intactos. */
export function comAlfa(hex: string, a: number): string {
  if (hex.length !== 7 || hex.charCodeAt(0) !== 35) return hex;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  if (Number.isNaN(r + g + b)) return hex;
  return `rgba(${r},${g},${b},${limitar(a, 0, 1).toFixed(3)})`;
}
