/**
 * polar-grid.js
 *
 * Malha polar para superfícies cujo domínio é um disco, uma elipse ou o
 * EXTERIOR de uma elipse (anel).
 *
 * Superfícies do tipo `z = ±sqrt(C − A(x−cx)² − B(y−cy)²)` (esfera, elipsoide)
 * existem só DENTRO de uma elipse; as do tipo `z = ±sqrt(A(x−cx)² + B(y−cy)² − C)`
 * (hiperboloide de uma folha) existem só FORA dela. Amostrar qualquer uma das
 * duas numa grade quadrada tem os mesmos defeitos:
 *
 *   1. a grade joga fora as células fora do domínio (os cantos, no disco; o
 *      miolo, no anel) — área morta e caixa maior que o dado;
 *   2. a fronteira elíptica vira uma ESCADA e as duas folhas `+`/`−` não fecham
 *      na mesma borda: no disco aparece dente de serra na silhueta e no anel uma
 *      "coroa" serrilhada na garganta do hiperboloide.
 *
 * Com a malha alinhada ao domínio o anel interno cai exatamente sobre a elipse e
 * a densidade de amostras aumenta na borda onde a superfície fica vertical
 * (`d/dρ sqrt(±(ρ²−1)) → ∞`).
 */

function assertPositiveRadii(radiusX, radiusY) {
  if (!Number.isFinite(radiusX) || !Number.isFinite(radiusY) || radiusX <= 0 || radiusY <= 0) {
    throw new Error('Malha polar exige raios positivos e finitos.');
  }
}

/**
 * Malha anular (ou disco, quando `innerRatio` é 0).
 *
 * @param {{centerX?: number, centerY?: number, radiusX: number, radiusY: number,
 *          innerRatio?: number, outerRatio?: number|((theta: number) => number)}} domain
 * @param {{radialSamples?: number, angularSamples?: number, edgeClusterPower?: number,
 *          cluster?: 'inner'|'outer'}} [options]
 * @returns {{xGrid: number[][], yGrid: number[][], radialSamples: number, angularSamples: number}}
 */
export function buildAnnularGrid(domain, options = {}) {
  const {
    centerX = 0,
    centerY = 0,
    radiusX,
    radiusY,
    innerRatio = 0,
    // `outerRatio` aceita número ou função de θ. Pode vir no domínio (forma
    // canônica) ou nas opções (conveniência); o domínio tem precedência.
    outerRatio = options.outerRatio ?? 1,
  } = domain || {};
  assertPositiveRadii(radiusX, radiusY);

  const {
    radialSamples = 24,
    angularSamples = 96,
    edgeClusterPower = 2,
    // A borda "vertical" é a interna no anel (garganta) e a externa no disco.
    cluster = innerRatio > 0 ? 'inner' : 'outer',
  } = options;

  const resolveOuter = typeof outerRatio === 'function' ? outerRatio : () => outerRatio;
  const xGrid = [];
  const yGrid = [];

  for (let i = 0; i <= radialSamples; i += 1) {
    const u = i / radialSamples;
    // t concentra amostras na borda pedida: 'outer' → 1 − (1−u)^p; 'inner' → u^p.
    const t = cluster === 'inner' ? Math.pow(u, edgeClusterPower) : 1 - Math.pow(1 - u, edgeClusterPower);
    const rowX = [];
    const rowY = [];
    for (let j = 0; j <= angularSamples; j += 1) {
      const theta = (j / angularSamples) * 2 * Math.PI;
      const outer = Math.max(innerRatio, Number(resolveOuter(theta)) || innerRatio);
      const rho = innerRatio + (outer - innerRatio) * t;
      rowX.push(centerX + radiusX * rho * Math.cos(theta));
      rowY.push(centerY + radiusY * rho * Math.sin(theta));
    }
    xGrid.push(rowX);
    yGrid.push(rowY);
  }

  return { xGrid, yGrid, radialSamples, angularSamples };
}

/**
 * Disco/elipse cheia — caso particular do anel com `innerRatio = 0`.
 *
 * @param {{centerX?: number, centerY?: number, radiusX: number, radiusY: number}} domain
 * @param {{radialSamples?: number, angularSamples?: number, edgeClusterPower?: number}} [options]
 */
export function buildPolarGrid(domain, options = {}) {
  return buildAnnularGrid({ ...(domain || {}), innerRatio: 0, outerRatio: 1 }, options);
}

/**
 * Razão ρ em que o raio de ângulo `theta` sai da caixa de amostragem.
 *
 * Serve para recortar o anel do hiperboloide na MESMA extensão que a grade
 * quadrada usaria (`x ∈ [xMin, xMax]`, `y ∈ [yMin, yMax]`): o domínio do
 * hiperboloide é ilimitado, então a extensão tem de vir de algum lugar — e o
 * lugar natural é a caixa que o usuário já via antes.
 *
 * @param {number} theta
 * @param {{centerX?: number, centerY?: number, radiusX: number, radiusY: number}} domain
 * @param {{xMin: number, xMax: number, yMin: number, yMax: number}} box
 * @returns {number}
 */
export function resolveBoxClipRatio(theta, domain, box) {
  const { centerX = 0, centerY = 0, radiusX, radiusY } = domain || {};
  if (!box) return 1;
  const dx = radiusX * Math.cos(theta);
  const dy = radiusY * Math.sin(theta);
  const limits = [];
  if (Math.abs(dx) > 1e-12) {
    limits.push((box.xMax - centerX) / dx, (box.xMin - centerX) / dx);
  }
  if (Math.abs(dy) > 1e-12) {
    limits.push((box.yMax - centerY) / dy, (box.yMin - centerY) / dy);
  }
  const positive = limits.filter((value) => Number.isFinite(value) && value > 0);
  return positive.length ? Math.min(...positive) : 1;
}
