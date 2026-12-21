// Ondas no anteparo: manchas, difração de Fraunhofer e interferência. Puro (sem DOM).
import { rgbOf } from './light.js';

const sinc2 = (x) => (Math.abs(x) < 1e-9 ? 1 : (Math.sin(x) / x) ** 2);

/** Função de Bessel de primeira espécie J₁(x), precisão < 1e-6 em toda a reta real. */
export function j1(x) {
  const sg = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  if (ax === 0) return 0;
  if (ax <= 10) {
    const h = ax * 0.5,
      h2 = -h * h;
    let term = h,
      sum = h;
    for (let k = 1; k <= 30; k++) {
      term *= h2 / (k * (k + 1));
      sum += term;
      if (Math.abs(term) < 1e-16 * Math.abs(sum)) break;
    }
    return sg * sum;
  }
  const inv8x = 1 / (8 * ax);
  let a = 1,
    P = 1,
    Q = 0;
  for (let k = 1; k <= 7; k++) {
    const odd = 2 * k - 1;
    a *= ((4 - odd * odd) * inv8x) / k;
    if (k & 1) Q += k & 2 ? -a : a;
    else P += k & 2 ? -a : a;
  }
  const chi = ax - (3 * Math.PI) / 4;
  return sg * Math.sqrt(2 / (Math.PI * ax)) * (P * Math.cos(chi) - Q * Math.sin(chi));
}

/** Padrão de Airy (2·J₁(x)/x)² de abertura circular de diâmetro dUm (µm) a distância L (mm) e raio r (mm). */
export function airyPattern(dUm, nm, L, r) {
  const s = r / Math.hypot(r, L || 1000);
  const x = (Math.PI * dUm * 1e-3 * s) / (nm * 1e-6);
  if (Math.abs(x) < 1e-9) return 1;
  const v = (2 * j1(x)) / x;
  return v * v;
}

/** Espaçamento das franjas de fenda dupla no anteparo (mm): λ L / d. λ em nm, d em µm, L em mm. */
export function fringeSpacing(nm, dUm, Lmm) {
  return (nm * 1e-6 * Lmm) / (dUm * 1e-3);
}
/** Período (mm) de franjas retas entre dois feixes com ângulo relativo de seno `sinDelta`. */
export function tiltFringePeriod(nm, sinDelta) {
  return (nm * 1e-6) / Math.abs(sinDelta);
}
/**
 * Intensidade relativa (pico 1) de um padrão de fendas { count, width µm, spacing µm } a uma
 * distância transversal `x` (mm) do eixo, com o anteparo a `L` mm da fenda.
 */
export function slitPattern(p, nm, L, x) {
  if (p.shape === 'circle') return airyPattern(p.width, nm, L, Math.abs(x));
  const s = x / Math.hypot(x, L || 1000),
    lam = nm * 1e-6;
  const beta = (Math.PI * p.width * 1e-3 * s) / lam;
  if (p.shape === 'wire') return sinc2(beta);
  const alpha = (Math.PI * p.spacing * 1e-3 * s) / lam;
  let I = sinc2(beta);
  const N = p.count || 1;
  if (N === 2) I *= Math.cos(alpha) ** 2;
  else if (N > 2) {
    const den = N * Math.sin(alpha);
    I *= Math.abs(den) < 1e-9 ? 1 : (Math.sin(N * alpha) / den) ** 2;
  }
  return I;
}

/**
 * Campo de intensidade linear (RGB, Float32Array w·h·3) da face do anteparo.
 * `hits` são os impactos no anteparo (local u,v em mm). `magnify` amplia em torno do centro do feixe.
 */
export function screenField(hits, { w, h, width, height, magnify = 1 }) {
  const out = new Float32Array(w * h * 3);
  if (!hits?.length) return out;
  let cu = 0,
    cv = 0,
    ps = 0;
  for (const k of hits) {
    cu += k.local[0] * k.power;
    cv += k.local[1] * k.power;
    ps += k.power;
  }
  cu /= ps || 1;
  cv /= ps || 1;
  const m = magnify;
  // Pixel ↔ coordenada local (mm): U = (px/w − ½)·width; u = cu + (U − cu)/m.
  const toU = (px) => cu + (((px + 0.5) / w - 0.5) * width - cu) / m;
  const toV = (py) => cv + ((0.5 - (py + 0.5) / h) * height - cv) / m;
  const fromU = (u) => (((u - cu) * m + cu) / width + 0.5) * w - 0.5;
  const fromV = (v) => (0.5 - ((v - cv) * m + cv) / height) * h - 0.5;
  const pxmm = Math.max(width / (w * m), height / (h * m));

  const groups = new Map();
  hits.forEach((k, i) => {
    const key = k.coherent === false ? 'i' + i : `${k.source}|${k.emitter}|${k.ray}|${k.wavelength}`;
    (groups.get(key) || groups.set(key, []).get(key)).push(k);
  });
  for (const G of groups.values()) {
    const nm = G[0].wavelength,
      lam = nm * 1e-6,
      rgb = G[0].rgb || rgbOf(nm);
    const coh = G.length > 1;
    const vec = coh && G.every((k) => k.jones);
    const info = G.map((k) => {
      const sig = Math.max((k.radius ?? 1) / 2, 0.7 * pxmm);
      return {
        k,
        sig,
        pat: k.pattern?.length ? k.pattern : null,
        L: k.distance || 1000,
        a: k.side || [0, 1, 0],
        b: k.up || [0, 0, 1],
      };
    });
    let x0 = 0,
      x1 = w - 1,
      y0 = 0,
      y1 = h - 1;
    if (info.every((q) => !q.pat)) {
      x0 = w;
      x1 = -1;
      y0 = h;
      y1 = -1;
      for (const q of info) {
        const r = 4 * q.sig,
          [u, v] = q.k.local;
        x0 = Math.min(x0, Math.floor(fromU(u - r)));
        x1 = Math.max(x1, Math.ceil(fromU(u + r)));
        y0 = Math.min(y0, Math.floor(fromV(v + r)));
        y1 = Math.max(y1, Math.ceil(fromV(v - r)));
      }
      x0 = Math.max(0, x0);
      y0 = Math.max(0, y0);
      x1 = Math.min(w - 1, x1);
      y1 = Math.min(h - 1, y1);
    }
    const o0 = G[0].opl;
    for (let py = y0; py <= y1; py++) {
      const v = toV(py);
      for (let px = x0; px <= x1; px++) {
        const u = toU(px);
        let I = 0,
          sr = [0, 0, 0],
          si = [0, 0, 0],
          qr = 0,
          qi = 0;
        for (const q of info) {
          const du = u - q.k.local[0],
            dv = v - q.k.local[1];
          let amp = q.k.power,
            r2 = du * du + dv * dv;
          if (q.pat) {
            let first = true;
            for (const p of q.pat) {
              if (p.shape === 'circle') {
                const r = Math.hypot(du, dv);
                amp *= airyPattern(p.width, nm, q.L, r);
                r2 = 0;
              } else {
                const ax = p.axis,
                  x =
                    du * (ax[0] * q.a[0] + ax[1] * q.a[1] + ax[2] * q.a[2]) +
                    dv * (ax[0] * q.b[0] + ax[1] * q.b[1] + ax[2] * q.b[2]);
                amp *= slitPattern(p, nm, q.L, x);
                if (first) r2 = Math.max(0, r2 - x * x);
              }
              first = false;
            }
          }
          const g = Math.exp(-r2 / (2 * q.sig * q.sig));
          amp *= g;
          if (!coh) {
            I += amp;
            continue;
          }
          const d = q.k.dir,
            ph =
              ((2 * Math.PI) / lam) *
              (q.k.opl -
                o0 +
                d[0] * (du * q.a[0] + dv * q.b[0]) +
                d[1] * (du * q.a[1] + dv * q.b[1]) +
                d[2] * (du * q.a[2] + dv * q.b[2]));
          const A = Math.sqrt(amp),
            c = Math.cos(ph) * A,
            s = Math.sin(ph) * A;
          if (vec)
            for (let j = 0; j < 3; j++) {
              sr[j] += c * q.k.jones.r[j] - s * q.k.jones.i[j];
              si[j] += s * q.k.jones.r[j] + c * q.k.jones.i[j];
            }
          else {
            qr += c;
            qi += s;
          }
        }
        if (coh)
          I = vec ? sr[0] ** 2 + sr[1] ** 2 + sr[2] ** 2 + si[0] ** 2 + si[1] ** 2 + si[2] ** 2 : qr * qr + qi * qi;
        const o = (py * w + px) * 3;
        out[o] += I * rgb[0];
        out[o + 1] += I * rgb[1];
        out[o + 2] += I * rgb[2];
      }
    }
  }
  return out;
}

/**
 * Imagem RGBA (w×h) da face do anteparo (width × height mm), com mapeamento tonal por gama.
 * @returns {Uint8ClampedArray}
 */
export function screenImage(hits, opts) {
  const { w, h } = opts;
  const f = screenField(hits, opts),
    img = new Uint8ClampedArray(w * h * 4);
  let M = 0;
  for (let i = 0; i < f.length; i++) if (f[i] > M) M = f[i];
  for (let i = 0; i < w * h; i++) {
    for (let c = 0; c < 3; c++) {
      const v = M > 0 ? Math.pow(f[i * 3 + c] / M, 0.45) : 0;
      img[i * 4 + c] = Math.round(10 + 245 * v);
    }
    img[i * 4 + 3] = 255;
  }
  return img;
}

/** Perfil 1D (luminância linear, n amostras) ao longo de u, na linha v do centro do feixe. */
export function profile(hits, { n = 512, width, magnify = 1 }) {
  const f = screenField(hits, { w: n, h: 1, width, height: 1e9, magnify });
  const p = new Float32Array(n);
  for (let i = 0; i < n; i++) p[i] = f[i * 3] + f[i * 3 + 1] + f[i * 3 + 2];
  return p;
}
