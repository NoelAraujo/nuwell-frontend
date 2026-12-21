// Traçador de raios vetorial 3D. Puro: sem DOM e sem Three.js. Contrato em CONTRATO.md.
// Acréscimos aos impactos: coherent, radius, side, up, jones ({r, i} ou null), emitterRay.
import { indexOf, polarizationOf, rgbOf, WHITE } from './light.js';
import { cross, dot, unit } from './space.js';

const EPS = 1e-5;
const DEG = Math.PI / 180;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const sinc2 = (x) => (Math.abs(x) < 1e-9 ? 1 : (Math.sin(x) / x) ** 2);
// Complexos como [re, im].
const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const cdiv = (a, b) => {
  const q = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / q, (a[1] * b[0] - a[0] * b[1]) / q];
};
const cabs2 = (a) => a[0] * a[0] + a[1] * a[1];
/** Vetor ⟂ d estável (usa o eixo z do lab, ou x se d for quase vertical). */
const perp = (d) => unit(cross(d, Math.abs(d[2]) < 0.99 ? [0, 0, 1] : [1, 0, 0]));
/** Combinação de duas bases transversais com coeficientes complexos → { r, i }. */
const field = (c1, v1, c2, v2) => ({
  r: [0, 1, 2].map((k) => c1[0] * v1[k] + c2[0] * v2[k]),
  i: [0, 1, 2].map((k) => c1[1] * v1[k] + c2[1] * v2[k]),
});
const proj = (E, v) => [dot(E.r, v), dot(E.i, v)];
/** Remove a componente ao longo de d e normaliza; devolve null se sobrar nada. */
function fix(E, d) {
  if (!E) return null;
  const kr = dot(E.r, d),
    ki = dot(E.i, d);
  const r = sub(E.r, mul(d, kr)),
    i = sub(E.i, mul(d, ki));
  const n = Math.sqrt(dot(r, r) + dot(i, i));
  return n < 1e-12 ? null : { r: mul(r, 1 / n), i: mul(i, 1 / n) };
}
/** Polarização de um raio como { angle, degree } (ângulo a partir de `up` rumo a `side`). */
function polOf(r) {
  if (!r.E) return null;
  const e1 = unit(sub([0, 0, 1], mul(r.d, r.d[2]))),
    e2 = cross(e1, r.d);
  if (Math.abs(r.d[2]) > 0.99) return polarizationOf(proj(r.E, perp(r.d)), proj(r.E, cross(perp(r.d), r.d)));
  const p = polarizationOf(proj(r.E, e1), proj(r.E, e2));
  return { angle: p.angle, degree: p.degree, circular: p.circular };
}
/** Eixo transversal a `deg` graus de `up` rumo a `side`, projetado em ⟂ d. */
function axisOf(el, d, deg) {
  const a = add(mul(el.up, Math.cos(deg * DEG)), mul(el.side, Math.sin(deg * DEG)));
  return unit(sub(a, mul(d, dot(a, d))));
}

/** Interseção de raio com sólido convexo (faces com normais para fora). */
function convex(p, d, faces, inside) {
  let tIn = -Infinity,
    tOut = Infinity,
    fIn = null,
    fOut = null;
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i],
      dn = dot(d, f.n),
      num = dot(f.p, f.n) - dot(p, f.n);
    if (Math.abs(dn) < 1e-12) {
      if (num < -1e-9) return null;
      continue;
    }
    const t = num / dn;
    if (dn < 0) {
      if (t > tIn) [tIn, fIn] = [t, f];
    } else if (t < tOut) [tOut, fOut] = [t, f];
  }
  if (inside) return tOut > EPS ? { t: tOut, f: fOut } : null;
  return tIn > EPS && tIn < tOut ? { t: tIn, f: fIn } : null;
}

/** Normal de uma face no ponto (interpola normais suaves se houver). */
function faceNormal(f, smooth, q) {
  if (!smooth || !f.a) return f.n;
  const e = sub(f.b, f.a),
    s = Math.min(1, Math.max(0, dot(sub(q, f.a), e) / dot(e, e)));
  return unit(add(mul(f.n0, 1 - s), mul(f.n1, s)));
}

/** Coeficientes de Fresnel complexos (rs, rp) para n = n2/n1; `sin2` = sen² do ângulo incidente. */
function fresnel(cosi, cost, n1, n2, sin2) {
  if (cost == null) {
    const n = n2 / n1,
      b = [0, Math.sqrt(Math.max(0, sin2 - n * n))];
    const rs = cdiv([cosi - b[0], -b[1]], [cosi + b[0], b[1]]);
    const rp = cdiv([n * n * cosi - b[0], -b[1]], [n * n * cosi + b[0], b[1]]);
    return { rs, rp, tir: true };
  }
  const rs = (n1 * cosi - n2 * cost) / (n1 * cosi + n2 * cost),
    rp = (n2 * cosi - n1 * cost) / (n2 * cosi + n1 * cost);
  return { rs: [rs, 0], rp: [rp, 0], tir: false };
}

/**
 * Traça a luz de todas as fontes entre os elementos posicionados (saída de `place`).
 * @param {object[]} placed elementos no lab, com `object` e `element`
 * @param {{maxDepth?: number, minPower?: number, escape?: number, maxSegments?: number}} [opts]
 *   `minPower` é fração da potência inicial de cada raio da fonte.
 * @returns {{segments: object[], hits: object[], paths: object}}
 */
export function trace(placed, opts = {}) {
  const maxDepth = opts.maxDepth ?? 40,
    minPower = opts.minPower ?? 1e-3,
    escape = opts.escape ?? 1400,
    maxSeg = opts.maxSegments ?? 4000;
  const segments = [],
    hits = [],
    paths = {};
  const els = placed.filter((e) => e.type !== 'source');
  const solids = els.map((e, i) => (e.faces ? i : -1)).filter((i) => i >= 0);

  for (const src of placed) {
    if (src.type !== 'source' || src.on === false) continue;
    const id = src.object ?? src.element ?? 'fonte';
    const lambdas = Array.isArray(src.wavelength)
      ? src.wavelength
      : src.wavelength === 'branca' || src.branca
        ? WHITE
        : [src.wavelength || 633];
    const rawW =
      Array.isArray(src.weights) && src.weights.length === lambdas.length ? src.weights : lambdas.map(() => 1);
    const sumW = rawW.reduce((s, w) => s + w, 0) || 1;
    const weights = rawW.map((w) => w / sumW);
    const n = Math.max(1, src.rays | 0 || 1);
    const pts = src.points?.length ? src.points : [src.at];
    const baseRay = (src.power ?? 1) / (n * pts.length);
    const thr = (baseRay / lambdas.length) * minPower;
    const midE = pts.length >> 1,
      midR = (n - 1) >> 1,
      midL = lambdas.length >> 1;
    let root = null;
    const stack = [];

    for (let e = 0; e < pts.length; e++)
      for (let i = 0; i < n; i++)
        for (let li = 0; li < lambdas.length; li++) {
          const rayPower = baseRay * weights[li];
          const f = n > 1 ? i / (n - 1) - 0.5 : 0;
          const ang = (src.spread || 0) * f * DEG;
          let d = unit(add(mul(src.normal, Math.cos(ang)), mul(src.side, Math.sin(ang))));
          let p = pts[e];
          if (!src.points?.length && n > 1) p = add(p, mul(src.side, f * (src.width || 0)));
          let E = null;
          if (src.polarization != null) {
            const e1 = unit(sub(src.up, mul(d, dot(src.up, d)))),
              e2 = cross(e1, d),
              a = src.polarization * DEG;
            E = { r: add(mul(e1, Math.cos(a)), mul(e2, Math.sin(a))), i: [0, 0, 0] };
          }
          const tracked = e === midE && i === midR && li === midL;
          const ray = {
            p,
            d,
            E,
            power: rayPower,
            lambda: lambdas[li],
            rgb: rgbOf(lambdas[li]),
            medium: -1,
            opl: 0,
            dslit: 0,
            dev: 0,
            pattern: [],
            ray: i,
            emitter: e,
            depth: 0,
            node: null,
          };
          for (const si of solids) {
            const s = els[si];
            if (s.type === 'solid' && s.faces.every((fc) => dot(sub(p, fc.p), fc.n) < 0)) ray.medium = si;
          }
          if (tracked) {
            ray.node = {
              entry: {
                object: id,
                element: src.element,
                type: 'source',
                event: 'emit',
                point: p,
                angle: 0,
                power: rayPower,
                wavelength: ray.lambda,
                distance: 0,
              },
              power: rayPower,
              kids: [],
            };
            root = ray.node;
          }
          stack.push(ray);
        }

    /** Registra um evento na árvore do raio central (se for rastreado). */
    const note = (r, el, event, point, angle) => {
      if (!r.node) return;
      const node = {
        entry: {
          object: el.object,
          element: el.element,
          type: el.type,
          event,
          point,
          angle,
          power: r.power,
          wavelength: r.lambda,
          distance: r.dev,
        },
        power: r.power,
        kids: [],
      };
      r.node.kids.push(node);
      r.node = node;
      r.dev = 0;
    };
    const base = { source: id, coherent: src.coherent !== false };
    const clone = (r, extra) => ({ ...r, ...extra, depth: r.depth + 1 });
    const alive = (r) => r.power >= thr && r.depth <= maxDepth;

    while (stack.length) {
      const r = stack.pop();
      // Interseção mais próxima.
      let best = Infinity,
        bi = -1,
        bf = null;
      for (let i = 0; i < els.length; i++) {
        const e = els[i];
        let t,
          cf = null;
        if (e.faces) {
          const h = convex(r.p, r.d, e.faces, r.medium === i);
          if (!h) continue;
          t = h.t;
          if (t >= best) continue;
          cf = h.f;
        } else {
          const nx = e.normal[0],
            ny = e.normal[1],
            nz = e.normal[2];
          const dn = r.d[0] * nx + r.d[1] * ny + r.d[2] * nz;
          if (dn < 1e-12 && dn > -1e-12) continue;
          t = ((e.at[0] - r.p[0]) * nx + (e.at[1] - r.p[1]) * ny + (e.at[2] - r.p[2]) * nz) / dn;
          if (t <= EPS || t >= best) continue;
          const qx = r.p[0] + r.d[0] * t - e.at[0],
            qy = r.p[1] + r.d[1] * t - e.at[1],
            qz = r.p[2] + r.d[2] * t - e.at[2];
          const u = qx * e.side[0] + qy * e.side[1] + qz * e.side[2],
            v = qx * e.up[0] + qy * e.up[1] + qz * e.up[2];
          const lim = e.type === 'aperture' ? (e.outer ?? Infinity) : e.radius;
          if (lim != null && u * u + v * v > lim * lim) continue;
          if (e.type !== 'aperture' && e.size && (Math.abs(u) > e.size[0] / 2 || Math.abs(v) > e.size[1] / 2)) continue;
        }
        best = t;
        bi = i;
        bf = cf;
      }

      const curEl = r.medium >= 0 ? els[r.medium] : null;
      const cur = curEl
        ? curEl.birefringent
          ? r.biref === 'o'
            ? indexOf(curEl.birefringent.no ?? 'calcita_o', r.lambda)
            : (r.neff ?? indexOf(curEl.birefringent.no ?? 'calcita_o', r.lambda))
          : indexOf(curEl.n, r.lambda)
        : 1;
      const len = bi < 0 ? escape : best;
      const b = add(r.p, mul(r.d, len));
      if (!src.hidden && segments.length < maxSeg)
        segments.push({ a: r.p, b, wavelength: r.lambda, power: r.power, rgb: r.rgb, radius: src.beam ?? 1, ...base });
      r.opl += len * cur;
      r.dslit += len;
      r.dev += len;
      if (bi < 0) {
        note(r, { object: id, element: null, type: 'escape' }, 'escape', b, 0);
        continue;
      }
      const e = els[bi];
      const bp = b;
      const q = sub(bp, e.at);
      let nrm = e.normal;
      if (bf) nrm = faceNormal(bf, e.smooth, bp);
      const cosd = dot(r.d, nrm);
      const angle = (Math.acos(Math.min(1, Math.abs(cosd))) * 180) / Math.PI;
      const hit = {
        object: e.object,
        element: e.element,
        type: e.type,
        point: bp,
        local: [dot(q, e.side), dot(q, e.up)],
        dir: r.d,
        angle,
        power: r.power,
        wavelength: r.lambda,
        rgb: r.rgb,
        pol: polOf(r),
        opl: r.opl,
        ray: r.ray,
        emitter: r.emitter,
        pattern: r.pattern,
        distance: r.dslit,
        radius: src.beam ?? 1,
        hidden: !!src.hidden,
        side: e.side,
        up: e.up,
        jones: r.E,
        ...base,
      };
      hits.push(hit);
      const after = (c, event, ang = angle) => {
        note(c, e, event, bp, ang);
        if (alive(c)) stack.push(c);
      };
      const next = (c) => ({ ...c, p: bp });

      switch (e.type) {
        case 'lens':
        case 'mirror': {
          if (e.type === 'mirror') {
            if (cosd > 0) {
              r.power = 0;
              note(r, e, 'absorb', bp, angle);
              break;
            }
            const f = e.R ? e.R / 2 : 0;
            let d = sub(r.d, mul(e.normal, 2 * cosd));
            if (f) d = refocus(r.d, nrm, e.at, bp, f, e, true);
            const c = next(clone(r, { d, power: r.power * (e.reflect ?? 0.98) }));
            c.E =
              r.E &&
              fix(
                {
                  r: add(mul(r.E.r, -1), mul(e.normal, 2 * dot(r.E.r, e.normal))),
                  i: add(mul(r.E.i, -1), mul(e.normal, 2 * dot(r.E.i, e.normal))),
                },
                d,
              );
            after(c, 'reflect');
          } else {
            const d = e.f ? refocus(r.d, e.normal, e.at, bp, e.f, e, false) : r.d;
            const c = next(clone(r, { d }));
            c.E = fix(r.E, d);
            after(c, 'refract');
          }
          break;
        }
        case 'splitter': {
          const ratio = e.ratio ?? 0.5;
          const dR = sub(r.d, mul(e.normal, 2 * cosd));
          let fr = ratio,
            ft = 1 - ratio,
            ER = null,
            ET = r.E;
          if (e.polarizing) {
            let s = cross(r.d, e.normal);
            s = Math.hypot(...s) < 1e-6 ? perp(r.d) : unit(s);
            const pp = unit(cross(s, r.d));
            if (r.E) {
              const sr = dot(r.E.r, s),
                si = dot(r.E.i, s);
              fr = sr * sr + si * si;
              ft = 1 - fr;
              ER = fr > 1e-9 ? { r: mul(s, sr / Math.sqrt(fr)), i: mul(s, si / Math.sqrt(fr)) } : null;
              ET = ft > 1e-9 ? fix({ r: sub(r.E.r, mul(s, sr)), i: sub(r.E.i, mul(s, si)) }, r.d) : null;
            } else {
              fr = ft = 0.5;
              ER = { r: s, i: [0, 0, 0] };
              ET = { r: pp, i: [0, 0, 0] };
            }
          } else if (r.E)
            ER = {
              r: sub(mul(e.normal, 2 * dot(r.E.r, e.normal)), r.E.r),
              i: sub(mul(e.normal, 2 * dot(r.E.i, e.normal)), r.E.i),
            };
          const cr = next(clone(r, { d: dR, power: r.power * fr, E: fix(ER, dR) }));
          const ct = next(clone(r, { power: r.power * ft, E: ET }));
          after(ct, 'split');
          after(cr, 'split');
          break;
        }
        case 'solid': {
          const exit = r.medium === bi;
          const nn = cosd < 0 ? nrm : mul(nrm, -1);
          const cosi = Math.min(1, -dot(r.d, nn)),
            sin2 = Math.max(0, 1 - cosi * cosi);
          if (e.birefringent) {
            const no = indexOf(e.birefringent.no ?? 'calcita_o', r.lambda);
            const ne = indexOf(e.birefringent.ne ?? 'calcita_e', r.lambda);
            const c = unit(e.birefringent.axis || [0, 0, 1]);
            const dR = add(r.d, mul(nn, 2 * cosi));
            if (!exit) {
              let eo = cross(r.d, c);
              eo = Math.hypot(...eo) < 1e-6 ? perp(r.d) : unit(eo);
              const ee = unit(cross(eo, r.d));
              let fo = 0.5,
                fe = 0.5;
              if (r.E) {
                fo = cabs2(proj(r.E, eo));
                fe = cabs2(proj(r.E, ee));
              }
              // Refletido parcial aproximado com índice médio.
              const nAvg = (no + ne) / 2;
              const etaAvg = 1 / nAvg;
              const costAvg = Math.sqrt(Math.max(0, 1 - etaAvg * etaAvg * sin2));
              const Favg = fresnel(cosi, costAvg, 1, nAvg, sin2);
              const Ravg = (cabs2(Favg.rs) + cabs2(Favg.rp)) / 2;
              const refl = next(clone(r, { d: dR, power: r.power * Ravg, E: fix(r.E, dR) }));
              // Raio ordinário (o).
              const etaO = 1 / no;
              const costO = Math.sqrt(Math.max(0, 1 - etaO * etaO * sin2));
              const dO = unit(add(mul(r.d, etaO), mul(nn, etaO * cosi - costO)));
              const Fo = fresnel(cosi, costO, 1, no, sin2);
              const Ro = (cabs2(Fo.rs) + cabs2(Fo.rp)) / 2;
              const rayO = next(
                clone(r, {
                  d: dO,
                  power: r.power * fo * (1 - Ro),
                  E: fix({ r: eo, i: [0, 0, 0] }, dO),
                  medium: bi,
                  biref: 'o',
                  waveDir: null,
                  neff: null,
                }),
              );
              // Raio extraordinário (e): Snell autoconsistente + walk-off de Poynting.
              let neff = no;
              let dWave;
              for (let it = 0; it < 5; it++) {
                const etaE = 1 / neff;
                const costE = Math.sqrt(Math.max(0, 1 - etaE * etaE * sin2));
                dWave = unit(add(mul(r.d, etaE), mul(nn, etaE * cosi - costE)));
                const cosG = dot(dWave, c);
                const sin2G = Math.max(0, 1 - cosG * cosG);
                neff = 1 / Math.sqrt((cosG * cosG) / (no * no) + sin2G / (ne * ne));
              }
              const etaE = 1 / neff;
              const costE = Math.sqrt(Math.max(0, 1 - etaE * etaE * sin2));
              dWave = unit(add(mul(r.d, etaE), mul(nn, etaE * cosi - costE)));
              const rawCosG = dot(dWave, c);
              const cDir = rawCosG >= 0 ? c : mul(c, -1);
              const cosG = Math.min(1, Math.abs(rawCosG));
              const sinG = Math.sqrt(Math.max(0, 1 - cosG * cosG));
              const cPerp = sub(cDir, mul(dWave, cosG));
              const cPerpLen = Math.hypot(...cPerp);
              let dE = dWave;
              if (cPerpLen > 1e-7) {
                const uPerp = mul(cPerp, 1 / cPerpLen);
                const tanA = ((no * no - ne * ne) * sinG * cosG) / (no * no * cosG * cosG + ne * ne * sinG * sinG);
                const alpha = Math.atan(tanA);
                dE = unit(sub(mul(dWave, Math.cos(alpha)), mul(uPerp, Math.sin(alpha))));
              }
              const Fe = fresnel(cosi, costE, 1, neff, sin2);
              const Re = (cabs2(Fe.rs) + cabs2(Fe.rp)) / 2;
              const rayE = next(
                clone(r, {
                  d: dE,
                  power: r.power * fe * (1 - Re),
                  E: fix({ r: ee, i: [0, 0, 0] }, dE),
                  medium: bi,
                  biref: 'e',
                  waveDir: dWave,
                  neff,
                }),
              );
              after(rayO, 'refract');
              after(rayE, 'refract');
              after(refl, 'reflect');
            } else {
              const isE = r.biref === 'e';
              const dIn = isE && r.waveDir ? r.waveDir : r.d;
              const n1 = isE ? (r.neff ?? ne) : no;
              const cosiEx = Math.min(1, -dot(dIn, nn));
              const sin2Ex = Math.max(0, 1 - cosiEx * cosiEx);
              const st2 = n1 * n1 * sin2Ex;
              const tir = st2 >= 1;
              const cost = tir ? null : Math.sqrt(1 - st2);
              const F = fresnel(cosiEx, cost, n1, 1, sin2Ex);
              const Rp = (cabs2(F.rs) + cabs2(F.rp)) / 2;
              const dWaveR = isE && r.waveDir ? add(r.waveDir, mul(nn, 2 * cosiEx)) : null;
              const refl = next(clone(r, { d: dR, power: r.power * Rp, E: fix(r.E, dR), waveDir: dWaveR }));
              if (tir) {
                after(refl, 'tir');
                break;
              }
              const dT = unit(add(mul(dIn, n1), mul(nn, n1 * cosiEx - cost)));
              const tr = next(
                clone(r, {
                  d: dT,
                  power: r.power * (1 - Rp),
                  E: fix(r.E, dT),
                  medium: -1,
                  biref: null,
                  waveDir: null,
                  neff: null,
                }),
              );
              after(tr, 'refract');
              after(refl, 'reflect');
            }
            break;
          }
          const ng = indexOf(e.n, r.lambda),
            n1 = exit ? ng : 1,
            n2 = exit ? 1 : ng;
          const eta = n1 / n2,
            st2 = eta * eta * sin2;
          const tir = st2 >= 1;
          const cost = tir ? null : Math.sqrt(1 - st2);
          const F = fresnel(cosi, cost, n1, n2, sin2);
          let s = cross(r.d, nn);
          s = Math.hypot(...s) < 1e-7 ? perp(r.d) : unit(s);
          const dR = add(r.d, mul(nn, 2 * cosi));
          const pI = cross(s, r.d),
            pR = cross(s, dR);
          const Es = r.E ? proj(r.E, s) : null,
            Ep = r.E ? proj(r.E, pI) : null;
          // Refletido (parcial ou total).
          let Rp,
            ER = null;
          if (r.E) {
            const a = cmul(F.rs, Es),
              b2 = cmul(F.rp, Ep);
            Rp = cabs2(a) + cabs2(b2);
            if (Rp > 1e-12) {
              ER = field(a, s, b2, pR);
              const k = 1 / Math.sqrt(Rp);
              ER = { r: mul(ER.r, k), i: mul(ER.i, k) };
            }
          } else Rp = (cabs2(F.rs) + cabs2(F.rp)) / 2;
          const refl = next(clone(r, { d: dR, power: r.power * Rp, E: ER }));
          if (tir) {
            after(refl, 'tir');
            break;
          }
          const dT = add(mul(r.d, eta), mul(nn, eta * cosi - cost));
          const pT = cross(s, dT);
          let Tp,
            ET = null;
          if (r.E) {
            const ts = Math.sqrt(1 - cabs2(F.rs)),
              tp = Math.sqrt(1 - cabs2(F.rp));
            const a = [Es[0] * ts, Es[1] * ts],
              b2 = [Ep[0] * tp, Ep[1] * tp];
            Tp = cabs2(a) + cabs2(b2);
            if (Tp > 1e-12) {
              ET = field(a, s, b2, pT);
              const k = 1 / Math.sqrt(Tp);
              ET = { r: mul(ET.r, k), i: mul(ET.i, k) };
            }
          } else Tp = 1 - Rp;
          const tr = next(clone(r, { d: dT, power: r.power * Tp, E: ET, medium: exit ? -1 : bi }));
          after(tr, 'refract');
          after(refl, 'reflect');
          break;
        }
        case 'grating': {
          const lines = e.lines || 600,
            lam = r.lambda * 1e-6;
          const ds0 = dot(r.d, e.side),
            du = dot(r.d, e.up);
          const sg = (cosd >= 0 ? 1 : -1) * (e.reflective ? -1 : 1);
          const m = e.orders ?? 2;
          const outs = [];
          let tot = 0;
          for (let k = -m; k <= m; k++) {
            const ds = ds0 + k * lam * lines,
              rest = 1 - ds * ds - du * du;
            if (rest <= 1e-9) continue;
            const w = sinc2((Math.PI * k) / 2);
            if (w < 1e-9) continue;
            tot += w;
            outs.push({ k, w, d: add(add(mul(e.side, ds), mul(e.up, du)), mul(e.normal, sg * Math.sqrt(rest))) });
          }
          for (const o of outs) {
            const c = next(
              clone(r, { d: unit(o.d), power: r.power * (o.w / tot) * (e.reflective ? (e.reflect ?? 0.9) : 1) }),
            );
            c.E = fix(r.E, c.d);
            after(c, o.k ? 'diffract' : 'transmit');
          }
          break;
        }
        case 'polarizer': {
          const a = axisOf(e, r.d, e.axis || 0);
          if (!r.E) {
            const c = next(clone(r, { power: r.power * 0.5, E: { r: a, i: [0, 0, 0] } }));
            after(c, 'polarize');
          } else {
            const [cr, ci] = proj(r.E, a),
              f = cr * cr + ci * ci;
            const c = next(
              clone(r, {
                power: r.power * f,
                E: f > 1e-12 ? { r: mul(a, cr / Math.sqrt(f)), i: mul(a, ci / Math.sqrt(f)) } : null,
              }),
            );
            after(c, 'polarize');
          }
          break;
        }
        case 'waveplate': {
          const c = next(clone(r, {}));
          if (r.E) {
            const a = axisOf(e, r.d, e.axis || 0),
              bb = cross(a, r.d),
              d = 2 * Math.PI * (e.retardance ?? 0.25);
            const Ea = proj(r.E, a),
              Eb = cmul(proj(r.E, bb), [Math.cos(d), Math.sin(d)]);
            c.E = field(Ea, a, Eb, bb);
          }
          after(c, 'polarize');
          break;
        }
        case 'slit': {
          const pat = {
            count: e.count || 1,
            width: e.width || 50,
            spacing: e.spacing || 250,
            shape: e.shape || 'slit',
            axis: e.side,
            at: bp,
          };
          const c = next(clone(r, { pattern: [...r.pattern, pat], dslit: 0 }));
          after(c, 'diffract');
          break;
        }
        case 'fiber': {
          const na = e.na ?? 0.22;
          const sinTheta = Math.sqrt(Math.max(0, 1 - cosd * cosd));
          if (sinTheta > na) {
            r.power = 0;
            note(r, e, 'absorb', bp, angle);
            break;
          }
          const L_km = (e.length ?? 100) / 1000;
          const atten = e.attenuation ?? 0.2;
          const T = 10 ** ((-atten * L_km) / 10);
          const pOut = r.power * T;
          const outAt = e.outAt || e.path?.[e.path.length - 1] || bp;
          const outNormal = e.outNormal || e.normal;
          if (e.path?.length >= 2) {
            let prev = bp;
            for (let k = 1; k < e.path.length; k++) {
              const nxt = k === e.path.length - 1 ? outAt : e.path[k];
              if (segments.length < maxSeg)
                segments.push({
                  a: prev,
                  b: nxt,
                  wavelength: r.lambda,
                  power: pOut,
                  rgb: r.rgb,
                  radius: src.beam ?? 1,
                  ...base,
                });
              prev = nxt;
            }
          }
          const coneRays = Math.max(1, (e.coneRays ?? 1) | 0);
          if (coneRays === 1) {
            const c = clone(r, { p: outAt, d: outNormal, power: pOut, E: fix(r.E, outNormal) });
            after(c, 'transmit');
          } else {
            let outSide = cross(e.up, outNormal);
            outSide = Math.hypot(...outSide) < 1e-6 ? perp(outNormal) : unit(outSide);
            const maxHalf = Math.asin(Math.min(0.999, na));
            const half = Math.min(maxHalf, Math.max(Math.asin(Math.min(0.999, sinTheta)), 0.35 * maxHalf));
            for (let k = 0; k < coneRays; k++) {
              const f = (k / (coneRays - 1)) * 2 - 1;
              const a = f * half;
              const dir = unit(add(mul(outNormal, Math.cos(a)), mul(outSide, Math.sin(a))));
              const c = clone(r, { p: outAt, d: dir, power: pOut / coneRays, E: fix(r.E, dir) });
              after(c, 'transmit');
            }
          }
          break;
        }
        case 'aperture': {
          const pass = Math.hypot(...q) <= (e.radius ?? Infinity) || (e.outer != null && Math.hypot(...q) > e.outer);
          if (pass) after(next(clone(r, {})), 'transmit');
          else {
            r.power = 0;
            note(r, e, 'absorb', bp, angle);
          }
          break;
        }
        case 'filter': {
          const band = e.band;
          if (band && (r.lambda < band[0] || r.lambda > band[1])) {
            r.power = 0;
            note(r, e, 'absorb', bp, angle);
          } else after(next(clone(r, { power: r.power * (e.transmit ?? 1) })), 'transmit');
          break;
        }
        default: {
          // screen, meter, block: absorvem.
          const c = next(clone(r, {}));
          note(c, e, 'absorb', bp, angle);
        }
      }
    }

    // Caminho: do raio central, o ramo de maior potência em cada bifurcação.
    const path = [];
    for (let nd = root; nd;) {
      path.push(nd.entry);
      nd = nd.kids.reduce((m, k) => (!m || k.power > m.power ? k : m), null);
    }
    if (!src.hidden) paths[id] = path;
  }
  return { segments, hits, paths };
}

/**
 * Lente fina ideal vetorial: o raio sai pelo ponto do plano focal por onde passaria o raio
 * paralelo que cruza o centro. Espelho: usa-se a lente equivalente e reflete-se o resultado.
 */
function refocus(d, nrm, at, p, f, el, mirror) {
  let a = el.normal;
  if (mirror) a = mul(el.normal, -1);
  if (dot(d, a) < 0) a = mul(a, -1);
  const q = add(at, mul(d, f / dot(d, a)));
  let out = unit(f > 0 ? sub(q, p) : sub(p, q));
  if (mirror) out = sub(out, mul(el.normal, 2 * dot(out, el.normal)));
  return out;
}
