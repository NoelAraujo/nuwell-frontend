// Luz: cor do espectro, índices de refração (Cauchy) e álgebra de Jones. Puro (sem DOM).

/** Os 7 comprimentos de onda da luz branca, em nm. */
export const WHITE = [410, 450, 490, 530, 570, 610, 650];

/** Cor aproximada de um comprimento de onda (nm) → [r, g, b] em 0–1 (fora de 380–750: preto). */
export function rgbOf(nm) {
  let r = 0,
    g = 0,
    b = 0;
  if (nm >= 380 && nm < 440) ((r = (440 - nm) / 60), (b = 1));
  else if (nm < 490) ((g = (nm - 440) / 50), (b = 1));
  else if (nm < 510) ((g = 1), (b = (510 - nm) / 20));
  else if (nm < 580) ((r = (nm - 510) / 70), (g = 1));
  else if (nm < 645) ((r = 1), (g = (645 - nm) / 65));
  else if (nm <= 750) r = 1;
  else return [0, 0, 0];
  if (nm < 380) return [0, 0, 0];
  // Brilho cai nas pontas do espectro visível.
  const k = nm < 420 ? 0.3 + (0.7 * (nm - 380)) / 40 : nm > 700 ? 0.3 + (0.7 * (750 - nm)) / 50 : 1;
  return [r, g, b].map((c) => Math.pow(c * k, 0.8));
}

/**
 * Coeficientes de Cauchy n(λ) = A + B/λ² (λ em µm), ajustados a n_d e ao número de Abbe:
 * vidro BK7 (n_d 1,517; V 64), flint F2 (1,620; V 36), acrílico PMMA (1,492; V 57),
 * água (1,333; V 56), diamante (2,417; V 55).
 */
export const MATERIALS = {
  vidro: { A: 1.5046, B: 0.0042 },
  flint: { A: 1.5941, B: 0.00897 },
  acrilico: { A: 1.4788, B: 0.00449 },
  agua: { A: 1.324, B: 0.003126 },
  alcool: { A: 1.3526, B: 0.00291 },
  oleo: { A: 1.454, B: 0.0055 },
  glicerina: { A: 1.459, B: 0.0049 },
  calcita_o: { A: 1.635, B: 0.008 },
  calcita_e: { A: 1.472, B: 0.0049 },
  diamante: { A: 2.378, B: 0.01349 },
  ar: { A: 1, B: 0 },
};
const ALIAS = { bk7: 'vidro', pmma: 'acrilico', f2: 'flint', água: 'agua', álcool: 'alcool', óleo: 'oleo' };

/** Índice de refração de um material (nome) ou número constante, em λ nm. */
export function indexOf(material, nm = 589) {
  if (typeof material === 'number') return material;
  const key = String(material ?? 'vidro').toLowerCase();
  const m = MATERIALS[ALIAS[key] || key] || MATERIALS.vidro;
  const um = nm / 1000;
  return m.A + m.B / (um * um);
}

// ---- Jones 2D: vetor = [[re, im], [re, im]]; matriz = [[a, b], [c, d]] com a..d = [re, im].
const cm = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const ca = (a, b) => [a[0] + b[0], a[1] + b[1]];

/** Vetor de Jones de luz linear a `deg` graus do eixo 1 (rumo ao eixo 2). */
export function jonesLinear(deg) {
  const a = (deg * Math.PI) / 180;
  return [
    [Math.cos(a), 0],
    [Math.sin(a), 0],
  ];
}
/** Aplica matriz de Jones 2×2 a um vetor de Jones. */
export function applyJones(M, v) {
  return [ca(cm(M[0][0], v[0]), cm(M[0][1], v[1])), ca(cm(M[1][0], v[0]), cm(M[1][1], v[1]))];
}
/** Matriz de Jones de um polarizador com eixo a `deg` graus. */
export function polarizerMatrix(deg) {
  const a = (deg * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  return [
    [
      [c * c, 0],
      [c * s, 0],
    ],
    [
      [c * s, 0],
      [s * s, 0],
    ],
  ];
}
/** Matriz de uma lâmina de onda com eixo rápido a `deg` graus e retardo `ondas` (0,25 = λ/4, 0,5 = λ/2). */
export function waveplateMatrix(deg, ondas) {
  const a = (deg * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a),
    d = 2 * Math.PI * ondas,
    e = [Math.cos(d), Math.sin(d)];
  // R(a) · diag(1, e^{iδ}) · R(−a)
  const m = (x, y) => ca(cm([x, 0], [1, 0]), cm([y, 0], e));
  return [
    [m(c * c, s * s), ca([c * s, 0], cm([-c * s, 0], e))],
    [ca([c * s, 0], cm([-c * s, 0], e)), m(s * s, c * c)],
  ];
}
/** Intensidade |a|² + |b|² de um vetor de Jones. */
export function intensityOf(v) {
  return v[0][0] ** 2 + v[0][1] ** 2 + v[1][0] ** 2 + v[1][1] ** 2;
}
/**
 * Polarização de um vetor de Jones: ângulo do eixo maior (graus, −90…90, a partir do eixo 1),
 * grau de polarização linear (0–1) e circularidade (−1…1, Stokes S3/S0).
 */
export function polarizationOf(a, b) {
  const aa = a[0] ** 2 + a[1] ** 2,
    bb = b[0] ** 2 + b[1] ** 2,
    s0 = aa + bb || 1e-30,
    s1 = aa - bb,
    s2 = 2 * (a[0] * b[0] + a[1] * b[1]),
    s3 = 2 * (a[1] * b[0] - a[0] * b[1]);
  return {
    angle: (0.5 * Math.atan2(s2, s1) * 180) / Math.PI,
    degree: Math.hypot(s1, s2) / s0,
    circular: s3 / s0,
  };
}
