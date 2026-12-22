// MEMÓRIA: não remover este import. Use ./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar-optica.mjs
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
//
// Teste numérico do traçador de óptica (puro, sem navegador): lente, espelho, Snell, prisma, rede,
// polarização, Fresnel, fendas, Michelson e a matriz do objeto.
import '../../scripts/exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { indexOf, rgbOf } from '../../src/lib/cenas3d/optics/light.js';
import { objectMatrix, place } from '../../src/lib/cenas3d/optics/space.js';
import { trace } from '../../src/lib/cenas3d/optics/trace.js';
import { fringeSpacing, profile, screenField, screenImage } from '../../src/lib/cenas3d/optics/waves.js';

const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const DEG = Math.PI / 180;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: obtido ${a}, esperado ${b} ± ${tol}`);
const unitv = (v) => {
  const l = Math.hypot(...v);
  return v.map((x) => x / l);
};
let counter = 0;
/** Posiciona elementos no lab (matriz identidade) e traça. */
function run(list, opts) {
  const placed = list.map((e) =>
    place({ at: [0, 0, 0], ...e, object: e.object || 'o' + counter, element: 'e' + counter++ }, I4, 1),
  );
  return trace(placed, opts);
}
const src = (o = {}) => ({ type: 'source', at: [-200, 0, 0], normal: [1, 0, 0], wavelength: 633, power: 1, ...o });
const aboutX = (res, x, f = () => true) => res.segments.filter((s) => Math.abs(s.a[0] - x) < 1e-6 && f(s));
/** x em que um segmento cruza y = 0. */
const crossX = (s) => s.a[0] + (s.b[0] - s.a[0]) * (-s.a[1] / (s.b[1] - s.a[1]));
const angleOf = (s) => (Math.atan2(s.b[1] - s.a[1], s.b[0] - s.a[0]) * 180) / Math.PI;
const lastDir = (res) => {
  const p = Object.values(res.paths)[0];
  const a = p[p.length - 2].point,
    b = p[p.length - 1].point;
  return (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
};
const meterPower = (res) => res.hits.filter((h) => h.type === 'meter').reduce((s, h) => s + h.power, 0);
const meter = { type: 'meter', at: [150, 0, 0], radius: 80 };

// 1. Lente fina f = 100: raios paralelos focam a 100 mm (convergente e divergente).
{
  const r = run([src({ rays: 5, width: 20 }), { type: 'lens', f: 100, radius: 50 }]);
  for (const s of aboutX(r, 0, (s) => Math.abs(s.a[1]) > 1)) near(crossX(s), 100, 1e-6, 'foco da lente');
  const d = run([src({ rays: 5, width: 20 }), { type: 'lens', f: -100, radius: 50 }]);
  for (const s of aboutX(d, 0, (s) => Math.abs(s.a[1]) > 1))
    near(crossX(s), -100, 1e-6, 'foco virtual da lente divergente');
}
// 2. Espelho plano: ângulo de reflexão = incidência.
{
  const n = [-Math.cos(30 * DEG), Math.sin(30 * DEG), 0];
  const r = run([src(), { type: 'mirror', normal: n, radius: 50 }]);
  const s = aboutX(r, 0)[0];
  const d = unitv([s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]]);
  near((Math.acos(d[0] * n[0] + d[1] * n[1]) * 180) / Math.PI, 30, 1e-6, 'ângulo de reflexão');
}
// 3. Espelho côncavo R = 200 foca a 100 mm; convexo diverge.
{
  const r = run([
    src({ at: [-300, 0, 0], rays: 5, width: 20 }),
    { type: 'mirror', normal: [-1, 0, 0], R: 200, radius: 50 },
  ]);
  for (const s of aboutX(r, 0, (s) => Math.abs(s.a[1]) > 1)) near(crossX(s), -100, 1e-6, 'foco do espelho côncavo');
  const v = run([
    src({ at: [-300, 0, 0], rays: 5, width: 20 }),
    { type: 'mirror', normal: [-1, 0, 0], R: -200, radius: 50 },
  ]);
  for (const s of aboutX(v, 0, (s) => Math.abs(s.a[1]) > 1)) near(crossX(s), 100, 1e-6, 'foco virtual do convexo');
}
const slab = (n, x0 = 0, x1 = 100) => ({
  type: 'solid',
  polygon: [
    [x0, -50],
    [x1, -50],
    [x1, 50],
    [x0, 50],
  ],
  z: [0, 40],
  n,
});
// 4. Snell n = 1,5 e ângulo crítico (41,8°).
{
  const a = 30 * DEG;
  const r = run([src({ at: [-50, -50 * Math.tan(a), 20], normal: [Math.cos(a), Math.sin(a), 0] }), slab(1.5)]);
  const s = aboutX(r, 0, (q) => q.b[0] > q.a[0])[0];
  near(Math.sin(angleOf(s) * DEG), Math.sin(a) / 1.5, 1e-6, 'Snell');
  let crit = null;
  for (let t = 40; t < 44; t += 0.05) {
    const q = run([src({ at: [50, 0, 20], normal: [Math.cos(t * DEG), Math.sin(t * DEG), 0] }), slab(1.5)]);
    if (Object.values(q.paths)[0][1].event === 'tir') {
      crit = t;
      break;
    }
  }
  near(crit, Math.asin(1 / 1.5) / DEG, 0.1, 'ângulo crítico');
}
// 5. Prisma de 60°: desvio mínimo = 2·asin(n sen30°) − 60° e dispersão (azul desvia mais).
{
  const prism = (n) => ({
    type: 'solid',
    polygon: [
      [0, 0],
      [100, 0],
      [50, 86.6025],
    ],
    z: [0, 40],
    n,
  });
  const dev = (phi, n, nm = 633) => {
    const d = [Math.cos(phi * DEG), Math.sin(phi * DEG), 0];
    const r = run([src({ at: [50 - 200 * d[0], 40 - 200 * d[1], 20], normal: d, wavelength: nm }), prism(n)]);
    assert.ok(Object.values(r.paths)[0].length >= 4, 'raio atravessa o prisma');
    return Math.abs(lastDir(r) - phi);
  };
  let min = 99;
  for (let p = 5; p <= 35; p += 0.25) min = Math.min(min, dev(p, 1.5));
  near(min, (2 * Math.asin(1.5 * Math.sin(30 * DEG))) / DEG - 60, 0.3, 'desvio mínimo do prisma');
  assert.ok(dev(30, 'vidro', 450) > dev(30, 'vidro', 650), 'dispersão: azul desvia mais que vermelho');
}
// 6. Rede de 600 linhas/mm a 633 nm: θ1 = 22,3°.
{
  const r = run([src(), { type: 'grating', lines: 600, orders: 2, radius: 50 }]);
  const ss = aboutX(r, 0);
  const ang = ss.map(angleOf).sort((a, b) => a - b);
  near(ang[ang.length - 1], Math.asin(0.633e-3 * 600) / DEG, 1e-6, 'ordem 1 da rede');
  near(ang[0], -ang[ang.length - 1], 1e-6, 'ordem −1 da rede');
  assert.equal(ss.length, 3, 'só ordens 0 e ±1 (a = d/2 anula a 2ª)');
}
// 7. Polarização: Malus, λ/2, λ/4.
{
  const pol = (axis) => ({ type: 'polarizer', axis, radius: 60, at: [50, 0, 0] });
  near(meterPower(run([src({ polarization: 0 }), pol(30), meter])), Math.cos(30 * DEG) ** 2, 1e-9, 'Malus 30°');
  near(meterPower(run([src({ polarization: 0 }), pol(90), meter])), 0, 1e-9, 'polarizadores cruzados');
  near(meterPower(run([src({ polarization: null }), pol(30), meter])), 0.5, 1e-9, 'luz natural: 50%');
  const w = (axis, ret) => ({ type: 'waveplate', axis, retardance: ret, radius: 60, at: [50, 0, 0] });
  const h = run([src({ polarization: 0 }), w(22.5, 0.5), meter]).hits.find((x) => x.type === 'meter');
  near(Math.abs(h.pol.angle), 45, 1e-6, 'λ/2 a 22,5° gira 45°');
  const q = run([src({ polarization: 0 }), w(45, 0.25), { ...pol(17), at: [100, 0, 0] }, meter]);
  near(meterPower(q), 0.5, 1e-9, 'λ/4 a 45° + polarizador qualquer');
  const c = run([src({ polarization: 0 }), w(45, 0.25), meter]).hits.find((x) => x.type === 'meter');
  near(Math.abs(c.pol.circular), 1, 1e-9, 'λ/4 faz luz circular');
}
// 8. Fresnel: ~4% em incidência normal; Brewster no vidro (~56,6°) anula Rp.
{
  const n = indexOf('vidro', 589);
  const reflected = (t, pol) => {
    const d = [Math.cos(t * DEG), Math.sin(t * DEG), 0];
    const r = run(
      [
        src({
          at: [-50 - 0 * d[0], -(-50) * 0 - 50 * Math.tan(t * DEG), 20],
          normal: d,
          wavelength: 589,
          polarization: pol,
        }),
        slab('vidro'),
      ],
      { minPower: 1e-12 },
    );
    return Math.max(0, ...aboutX(r, 0, (s) => s.b[0] < s.a[0]).map((x) => x.power));
  };
  near(reflected(0, null), ((n - 1) / (n + 1)) ** 2, 1e-9, 'Fresnel normal');
  assert.ok(reflected(0, null) > 0.039 && reflected(0, null) < 0.044, 'cerca de 4%');
  const tb = Math.atan(n) / DEG;
  near(tb, 56.6, 0.1, 'ângulo de Brewster');
  assert.ok(reflected(tb, 90) < 1e-9, 'Rp = 0 em Brewster');
  const ci = Math.cos(tb * DEG),
    ct = Math.sqrt(1 - (Math.sin(tb * DEG) / n) ** 2);
  near(reflected(tb, 0), ((ci - n * ct) / (ci + n * ct)) ** 2, 1e-9, 'Rs em Brewster');
}
// 9. Dupla fenda: franjas λL/d medidas na imagem do anteparo.
{
  const L = 1000,
    W = 40,
    w = 800;
  const r = run([
    src(),
    { type: 'slit', count: 2, width: 40, spacing: 250, size: [20, 20] },
    { type: 'screen', at: [L, 0, 0], size: [W, W], normal: [-1, 0, 0] },
  ]);
  const hits = r.hits.filter((h) => h.type === 'screen');
  const img = screenImage(hits, { w, h: 20, width: W, height: W });
  const row = Array.from({ length: w }, (_, i) => img[(10 * w + i) * 4]);
  const peaks = [];
  for (let i = 2; i < w - 2; i++) if (row[i] >= row[i - 1] && row[i] > row[i + 1] && row[i] > 120) peaks.push(i);
  const pk = peaks.filter((i) => Math.abs(i - w / 2) < 200);
  assert.ok(pk.length >= 7, 'franjas visíveis (' + pk.length + ')');
  const mm = ((pk[pk.length - 1] - pk[0]) / (pk.length - 1)) * (W / w);
  near(mm, fringeSpacing(633, 250, L), 0.08, 'espaçamento das franjas');
}
// 10. Michelson: Δopl = λ/2 → centro escuro; Δopl = 0 → claro.
{
  const center = (delta) => {
    const r = run([
      src({ at: [-100, 0, 0] }),
      { type: 'splitter', ratio: 0.5, normal: [1, -1, 0], radius: 40 },
      { type: 'mirror', at: [100, 0, 0], normal: [-1, 0, 0], radius: 40 },
      { type: 'mirror', at: [0, 100 + delta, 0], normal: [0, -1, 0], radius: 40 },
      { type: 'screen', at: [0, -200, 0], normal: [0, 1, 0], size: [20, 20] },
    ]);
    const hs = r.hits.filter((h) => h.type === 'screen');
    assert.equal(hs.length, 2, 'dois feixes no anteparo');
    const f = screenField(hs, { w: 33, h: 33, width: 20, height: 20 });
    const o = (16 * 33 + 16) * 3;
    return f[o] + f[o + 1] + f[o + 2];
  };
  const dark = center(0.633e-3 / 4),
    bright = center(0);
  assert.ok(dark < bright * 0.01, `Michelson: escuro ${dark} vs claro ${bright}`);
}
// 11. objectMatrix: turn positivo é horário visto de cima; eixo óptico e escala.
{
  const layer = { size: 100, ratio: 100 };
  const { matrix: m, scale } = objectMatrix({ x: 0, y: 0, lift: 5, size3: 80, turn: 90, lean: 0 }, layer);
  near(scale, 1, 1e-12, 'escala');
  near(m[0], 0, 1e-12, 'x do kit → x');
  near(m[1], -1, 1e-12, '+x do kit → −y do lab com turn 90');
  const { matrix: g, scale: s2 } = objectMatrix(
    { x: 2, y: 1, lift: 5, size3: 160, turn: 0, lean: 0 },
    { size: 200, ratio: 100 },
  );
  near(s2, 2, 1e-12, 'escala 2');
  near(g[12], 4, 1e-9, 'x × largura da camada');
  near(g[13], -2, 1e-9, '−y × altura da camada');
  near(g[8] * 0 + g[10] * 60 + g[14], 5 + 120, 1e-9, 'eixo óptico em z');
  const p = place({ type: 'lens', at: [0, 0, 60], normal: [1, 0, 0], radius: 30, f: 100 }, m, scale);
  near(p.normal[1], -1, 1e-12, 'normal girada');
  near(p.at[2], 65, 1e-9, 'at.z');
  near(p.f, 100, 0, 'f não escala');
}
// 12. Cor, caminho e desempenho.
{
  assert.ok(rgbOf(650)[0] > 0.9 && rgbOf(532)[1] > 0.9 && rgbOf(450)[2] > 0.9, 'cores do espectro');
  const r = run([src(), { type: 'lens', f: 100, radius: 50, at: [0, 0, 0] }, { ...meter, at: [100, 0, 0] }]);
  assert.deepEqual(
    Object.values(r.paths)[0].map((e) => e.event),
    ['emit', 'refract', 'absorb'],
  );
  const list = [src({ rays: 200, width: 40, spread: 0 })];
  for (let i = 0; i < 40; i++)
    list.push({ type: i % 2 ? 'filter' : 'polarizer', at: [10 + i * 10, 0, 0], radius: 80, axis: 10 });
  const placed = list.map((e, i) => place({ ...e, object: 'p' + i, element: 'e' }, I4, 1));
  let best = 1e9;
  for (let k = 0; k < 8; k++) {
    const t = performance.now();
    trace(placed);
    best = Math.min(best, performance.now() - t);
  }
  console.log(`trace 40 elementos × 200 raios: ${best.toFixed(2)} ms`);
  assert.ok(best < 15, 'desempenho (pior caso: todo raio cruza os 40 elementos)');
}
// 13. Fonte com várias linhas e pesos.
{
  const r = run([src({ wavelength: [486, 656], weights: [1, 3], power: 4 }), meter]);
  const hs = r.hits.filter((h) => h.type === 'meter').sort((a, b) => a.wavelength - b.wavelength);
  assert.equal(hs.length, 2, 'duas linhas no medidor');
  assert.equal(hs[0].wavelength, 486, 'linha 486 nm');
  assert.equal(hs[1].wavelength, 656, 'linha 656 nm');
  near(hs[0].power, 1, 1e-9, 'potência da linha 486 nm');
  near(hs[1].power, 3, 1e-9, 'potência da linha 656 nm');
}
// 14. Fibra óptica: aceitação por NA e atenuação em dB/km.
{
  const fib = {
    type: 'fiber',
    at: [0, 0, 0],
    normal: [1, 0, 0],
    radius: 20,
    na: 0.22,
    length: 5000,
    attenuation: 0.2,
    outAt: [100, 30, 0],
    outNormal: [1, 0, 0],
    path: [
      [0, 0, 0],
      [50, 15, 0],
      [100, 30, 0],
    ],
    coneRays: 1,
  };
  const mOut = { type: 'meter', at: [200, 30, 0], radius: 60 };
  const aIn = 5 * DEG;
  const rIn = run([
    src({ at: [-100 * Math.cos(aIn), -100 * Math.sin(aIn), 0], normal: [Math.cos(aIn), Math.sin(aIn), 0] }),
    fib,
    mOut,
  ]);
  near(meterPower(rIn), 10 ** ((-0.2 * 5) / 10), 1e-9, 'fibra: aceita dentro da NA com atenuação exata');
  const aOut = 25 * DEG;
  const rOut = run([
    src({ at: [-100 * Math.cos(aOut), -100 * Math.sin(aOut), 0], normal: [Math.cos(aOut), Math.sin(aOut), 0] }),
    fib,
    mOut,
  ]);
  near(meterPower(rOut), 0, 1e-9, 'fibra: rejeita acima da NA');
}
// 15. Anéis de Airy (abertura circular) e fio (princípio de Babinet).
{
  const L = 1000,
    W = 20,
    n = 1001;
  const r = run([
    src({ wavelength: 633 }),
    { type: 'slit', shape: 'circle', width: 200, size: [20, 20] },
    { type: 'screen', at: [L, 0, 0], size: [W, W], normal: [-1, 0, 0] },
  ]);
  const hits = r.hits.filter((h) => h.type === 'screen');
  const p = profile(hits, { n, width: W });
  const mid = (n - 1) >> 1;
  let iMin = -1;
  for (let i = mid + 1; i < n - 1; i++) {
    if (p[i] <= p[i - 1] && p[i] < p[i + 1]) {
      iMin = i;
      break;
    }
  }
  assert.ok(iMin > mid, 'primeiro mínimo de Airy encontrado');
  const rMin = Math.abs(((iMin + 0.5) / n - 0.5) * W);
  near(rMin, (1.22 * 633e-6 * L) / 0.2, 0.15, 'primeiro mínimo de Airy (1,22 λL/D)');

  // Babinet: fio fino tem o mesmo padrão de difração de fenda simples de mesma largura.
  const rw = run([
    src({ wavelength: 633 }),
    { type: 'slit', shape: 'wire', width: 50, size: [20, 20] },
    { type: 'screen', at: [L, 0, 0], size: [W, W], normal: [-1, 0, 0] },
  ]);
  const rs = run([
    src({ wavelength: 633 }),
    { type: 'slit', count: 1, width: 50, size: [20, 20] },
    { type: 'screen', at: [L, 0, 0], size: [W, W], normal: [-1, 0, 0] },
  ]);
  const pw = profile(
    rw.hits.filter((h) => h.type === 'screen'),
    { n: 201, width: W },
  );
  const ps = profile(
    rs.hits.filter((h) => h.type === 'screen'),
    { n: 201, width: W },
  );
  for (let i = 0; i < pw.length; i++) near(pw[i], ps[i], 1e-6, 'Babinet fio = fenda simples');
}
// 16. Birrefringência (calcita): dupla refração com polarizações ortogonais.
{
  const calcite = {
    ...slab('calcita_o', 0, 100),
    birefringent: { axis: [Math.SQRT1_2, Math.SQRT1_2, 0] },
  };
  const m = { type: 'meter', at: [200, 0, 20], radius: 80 };
  const r = run([src({ at: [-50, 0, 20], normal: [1, 0, 0], wavelength: 589, polarization: null }), calcite, m], {
    minPower: 0.01,
  });
  const hs = r.hits.filter((h) => h.type === 'meter');
  assert.equal(hs.length, 2, 'calcita divide luz natural em 2 raios');
  const sep = Math.abs(hs[0].point[1] - hs[1].point[1]);
  assert.ok(sep > 5, `separação lateral na calcita (${sep.toFixed(2)} mm)`);
  const d0 = hs[0].dir,
    d1 = hs[1].dir;
  near(d0[0] * d1[0] + d0[1] * d1[1] + d0[2] * d1[2], 1, 1e-6, 'raios o e e saem paralelos');
  const e0 = hs[0].jones.r,
    e1 = hs[1].jones.r;
  near(Math.abs(e0[0] * e1[0] + e0[1] * e1[1] + e0[2] * e1[2]), 0, 1e-6, 'polarizações o e e ortogonais (90°)');

  // Polarizado ao longo de o (vertical = 0°): só raio ordinário, sem desvio lateral.
  const ro = run([src({ at: [-50, 0, 20], normal: [1, 0, 0], wavelength: 589, polarization: 0 }), calcite, m], {
    minPower: 0.01,
  });
  const ho = ro.hits.filter((h) => h.type === 'meter');
  assert.equal(ho.length, 1, 'polarização o gera apenas 1 raio');
  near(ho[0].point[1], 0, 1e-6, 'raio o não sofre walk-off');

  // Polarizado ao longo de e (horizontal = 90°): só raio extraordinário, com desvio lateral.
  const re = run([src({ at: [-50, 0, 20], normal: [1, 0, 0], wavelength: 589, polarization: 90 }), calcite, m], {
    minPower: 0.01,
  });
  const he = re.hits.filter((h) => h.type === 'meter');
  assert.equal(he.length, 1, 'polarização e gera apenas 1 raio');
  assert.ok(Math.abs(he[0].point[1]) > 5, 'raio e sofre walk-off');
}
console.log('Óptica OK');
