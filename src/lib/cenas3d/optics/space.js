// Do espaço do kit para o laboratório: posiciona elementos ópticos. Puro (sem DOM nem Three.js).

/** Altura do eixo óptico acima da base das peças de bancada, em unidades do kit. */
const AXIS = 60;

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Produto de matrizes 4×4 coluna-maior (a · b). */
export function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const S = (s) => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1];
const Rx = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
};
const Ry = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
};
const Rz = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
};
const rad = (d) => ((d || 0) * Math.PI) / 180;
const widthOf = (l) => (l?.size ?? 100) / 100;
const heightOf = (l) => (widthOf(l) * (l?.ratio ?? 100)) / 100;

/**
 * Matriz kit → lab de um objeto da cena (replica o motor 3D sem Three.js).
 * @param {object} o objeto da camada: x, y, lift, size3, lean, bank, turn
 * @param {object} layer camada: size, ratio, pitch, roll
 * @param {{depth?: number, pitch?: number, roll?: number, bottom?: number}} [opts]
 *   `bottom`: fração da altura somada em peças sem fixture (motor: 0,5; padrão 0 = só `lift`).
 * @returns {{matrix: number[], scale: number}} matriz coluna-maior e fator kit → lab (size3/80)
 */
export function objectMatrix(o, layer, { depth = 0, pitch = layer?.pitch, roll = layer?.roll, bottom = 0 } = {}) {
  const s3 = o.size3 ?? 80;
  const group = mul(T(0, 0, depth), mul(Rx(rad(pitch)), Ry(rad(roll))));
  const holder = mul(
    T(o.x * widthOf(layer), -o.y * heightOf(layer), (o.lift || 0) + (o.fixture ? 0 : s3 * bottom)),
    mul(Rz(-rad(o.turn)), mul(Rx(rad(o.lean)), mul(Ry(rad(o.bank)), S(s3)))),
  );
  return { matrix: mul(group, mul(holder, S(1 / 80))), scale: s3 / 80 };
}

/**
 * Leva um elemento óptico do kit para o lab. Mantém campos físicos (f, R, lines, µm…) e
 * escala só posições e aberturas. Acrescenta `side` (= up × normal) e, para `solid`/`block`,
 * `faces` convexas: { p, n, a?, b?, n0?, n1? } com normais para fora (n0/n1 = normais suaves).
 * @param {object} el elemento de `optics(v, o)` (pode levar `object`)
 * @param {number[]} m matriz 4×4 coluna-maior (Matrix4.elements)
 * @param {number} [scale] fator kit → lab
 */
export function place(el, m, scale = 1) {
  const P = (v) => [
    m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12],
    m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13],
    m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14],
  ];
  const D = (v) =>
    unit([
      m[0] * v[0] + m[4] * v[1] + m[8] * v[2],
      m[1] * v[0] + m[5] * v[1] + m[9] * v[2],
      m[2] * v[0] + m[6] * v[1] + m[10] * v[2],
    ]);
  const out = { ...el };
  const normal = D(el.normal || [1, 0, 0]);
  let up = D(el.up || [0, 0, 1]);
  const k = dot(up, normal);
  up = unit([up[0] - k * normal[0], up[1] - k * normal[1], up[2] - k * normal[2]]);
  if (Math.abs(k) > 0.999) up = unit(cross(normal, Math.abs(normal[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  out.normal = normal;
  out.up = up;
  out.side = unit(cross(up, normal));
  out.at = P(el.at || [0, 0, AXIS]);
  out.scale = scale;
  for (const f of ['radius', 'outer', 'beam']) if (el[f] != null) out[f] = el[f] * scale;
  if (el.type === 'source' && el.width != null) out.width = el.width * scale;
  if (el.size) out.size = [el.size[0] * scale, el.size[1] * scale];
  if (el.points) out.points = el.points.map(P);
  if (el.type === 'fiber') {
    if (el.outAt) out.outAt = P(el.outAt);
    if (el.outNormal) out.outNormal = D(el.outNormal);
    if (el.path) out.path = el.path.map(P);
  }
  if (el.birefringent?.axis) out.birefringent = { ...el.birefringent, axis: D(el.birefringent.axis) };
  if (el.type === 'block' && el.box) {
    const [a, b] = el.box;
    const c = [];
    for (const x of [a[0], b[0]]) for (const y of [a[1], b[1]]) for (const z of [a[2], b[2]]) c.push(P([x, y, z]));
    out.corners = c;
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    out.at = P(mid);
    out.faces = [];
    for (let ax = 0; ax < 3; ax++)
      for (const sg of [-1, 1]) {
        const n = [0, 0, 0],
          q = mid.slice();
        n[ax] = sg;
        q[ax] = sg < 0 ? Math.min(a[ax], b[ax]) : Math.max(a[ax], b[ax]);
        out.faces.push({ p: P(q), n: D(n) });
      }
  }
  if (el.type === 'solid' && el.polygon) {
    const V = el.polygon,
      n = V.length,
      [z0, z1] = el.z || [0, 40];
    const en = V.map((v, i) => {
      const w = V[(i + 1) % n];
      const e = [w[0] - v[0], w[1] - v[1]];
      const l = Math.hypot(e[0], e[1]) || 1;
      return [e[1] / l, -e[0] / l];
    });
    const crease = Math.cos((35 * Math.PI) / 180);
    // Normal de vértice: média das arestas vizinhas se a dobra for suave; senão a da própria aresta.
    const vn = (i, edge) => {
      const o = en[(i + n) % n],
        mine = en[edge];
      if (!el.smooth || o[0] * mine[0] + o[1] * mine[1] < crease) return mine;
      const s = [o[0] + mine[0], o[1] + mine[1]],
        l = Math.hypot(s[0], s[1]) || 1;
      return [s[0] / l, s[1] / l];
    };
    out.faces = V.map((v, i) => {
      const w = V[(i + 1) % n],
        N = en[i];
      const a = [v[0], v[1], z0],
        b = [w[0], w[1], z0];
      const n0 = vn(i - 1, i),
        n1 = vn(i + 1, i);
      return { p: P(a), n: D([N[0], N[1], 0]), a: P(a), b: P(b), n0: D([n0[0], n0[1], 0]), n1: D([n1[0], n1[1], 0]) };
    });
    const cx = V.reduce((s, v) => s + v[0], 0) / n,
      cy = V.reduce((s, v) => s + v[1], 0) / n;
    out.faces.push({ p: P([cx, cy, z0]), n: D([0, 0, -1]) }, { p: P([cx, cy, z1]), n: D([0, 0, 1]) });
    if (!el.at) out.at = P([cx, cy, (z0 + z1) / 2]);
  }
  return out;
}

export { AXIS };
