// Geometria pura da bancada óptica: encaixe no feixe, pontaria e ângulos. Sem DOM nem Three.js.
// Vetores são [x, y, z] no espaço do laboratório (mm). Convenção do motor: o eixo +x da peça aponta para
// (cos turn, −sin turn) na horizontal; `bank` positivo inclina esse eixo para baixo; `lean` gira em torno dele.

const DEG = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => {
  const n = length(a);
  return n > 1e-9 ? scale(a, 1 / n) : [1, 0, 0];
};
/** Leva o ângulo para o intervalo (−180, 180]. */
function wrap(deg) {
  let d = ((((deg + 180) % 360) + 360) % 360) - 180;
  if (d === -180) d = 180;
  return d;
}
/** Giro `turn` e inclinação `bank` (graus) que fazem o eixo +x da peça apontar para `dir`. */
function anglesFor(dir) {
  const [x, y, z] = unit(dir);
  return { turn: wrap(Math.atan2(-y, x) / DEG), bank: -Math.asin(Math.max(-1, Math.min(1, z))) / DEG };
}
/** Direção (unitária) do eixo +x da peça com esses ângulos. */
function directionOf(turn, bank = 0) {
  const t = turn * DEG,
    b = bank * DEG;
  return [Math.cos(t) * Math.cos(b), -Math.sin(t) * Math.cos(b), -Math.sin(b)];
}
const heading = (v) => Math.atan2(v[1], v[0]) / DEG;
/** Normal da peça (lab) levada ao espaço do kit, desfazendo o giro atual: R⁻¹ = Ry(−bank) Rx(−lean) Rz(turn). */
function toKit(n, turn = 0, bank = 0, lean = 0) {
  const t = turn * DEG,
    l = lean * DEG,
    b = bank * DEG;
  let [x, y, z] = n;
  [x, y] = [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)];
  [y, z] = [y * Math.cos(l) + z * Math.sin(l), -y * Math.sin(l) + z * Math.cos(l)];
  [x, z] = [x * Math.cos(b) - z * Math.sin(b), x * Math.sin(b) + z * Math.cos(b)];
  return [x, y, z];
}
/** Giro que deixa a normal do kit `k` na horizontal de `want` (com bank = 0). */
function turnFor(k, want) {
  return wrap(heading(k) - heading(want));
}
/**
 * Giro e inclinação (lean = 0) que levam a normal do kit `k` até a direção `want` (lab).
 * A inclinação resolve a componente z; o giro, o plano horizontal.
 */
function anglesForNormal(k, want) {
  const n = unit(want),
    kk = unit(k),
    A = Math.hypot(kk[0], kk[2]);
  let bank = 0;
  if (A > 1e-6) {
    const phi = Math.atan2(kk[0], kk[2]) / DEG,
      c = Math.acos(Math.max(-1, Math.min(1, n[2] / A))) / DEG;
    // Das duas soluções, a de menor inclinação.
    bank = [c - phi, -c - phi].map(wrap).sort((p, q) => Math.abs(p) - Math.abs(q))[0];
  }
  const b = bank * DEG,
    mid = [kk[0] * Math.cos(b) + kk[2] * Math.sin(b), kk[1]];
  return { turn: wrap(heading(mid) - heading(n)), bank };
}
/** Perpendicular ao feixe: a normal da peça (kit `k`, padrão +x) fica na direção do feixe, ou oposta, a que girar menos. */
function perpendicularTurn(dir, current = 0, k = [1, 0, 0]) {
  const flat = [dir[0], dir[1], 0];
  const t = turnFor(k, flat),
    back = turnFor(k, [-dir[0], -dir[1], 0]);
  const away = (a) => Math.abs(wrap(a - current));
  return away(t) <= away(back) ? t : back;
}
/** Normal do espelho que leva o feixe `incident` (unitário, sentido da luz) até `target` a partir de `point`. */
function mirrorNormal(incident, point, target) {
  const out = unit(sub(target, point)),
    back = scale(unit(incident), -1);
  const sum = add(back, out);
  // Alvo exatamente atrás do feixe: o espelho vira de frente para a luz.
  return length(sum) < 1e-6 ? back : unit(sum);
}
/** Ângulo (graus, 0–90) entre o feixe e a normal. */
function incidenceAngle(dir, normal) {
  return Math.acos(Math.min(1, Math.abs(dot(unit(dir), unit(normal))))) / DEG;
}

/** Ponto de um segmento mais próximo de `p` medindo só na horizontal (xy). */
function closestOnSegment(p, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    len2 = dx * dx + dy * dy;
  const t = len2 > 1e-9 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  const point = [a[0] + dx * t, a[1] + dy * t, a[2] + (b[2] - a[2]) * t];
  return { t, point, distance: Math.hypot(p[0] - point[0], p[1] - point[1]) };
}
/**
 * Segmentos de feixe que a peça em `center` pode usar. Ignora o que ela mesma emite ou gera (segmentos que partem
 * dela) e prolonga o que termina nela, para ela poder deslizar além do ponto atual.
 */
function usableSegments(segments, center, own, { reach = 1400, tolerance = 3 } = {}) {
  const near = (p) => Math.hypot(p[0] - center[0], p[1] - center[1], p[2] - center[2]) < tolerance;
  const list = [];
  for (const s of segments || []) {
    if (own != null && s.source === own && !near(s.b)) continue;
    if (near(s.a)) continue;
    if (!near(s.b)) {
      list.push(s);
      continue;
    }
    const d = unit(sub(s.b, s.a));
    list.push({ ...s, b: add(s.a, scale(d, Math.max(reach, length(sub(s.b, s.a))))) });
  }
  return list;
}
/**
 * Encaixe magnético: o segmento mais próximo (na horizontal) de `center`, se estiver a menos de `radius` mm.
 * `prefer` é o segmento já usado (histerese). Devolve { point, dir, segment, distance } ou null.
 */
function snapToBeam(center, segments, radius = 20, prefer = null) {
  let best = null;
  for (const s of segments || []) {
    if (length(sub(s.b, s.a)) < 1e-6) continue;
    const c = closestOnSegment(center, s.a, s.b);
    // Quem já estava encaixado ganha um pouco de folga para não pular de feixe.
    const score = c.distance - (s === prefer ? radius * 0.4 : 0);
    if (c.distance < radius && (!best || score < best.score))
      best = { ...c, segment: s, dir: unit(sub(s.b, s.a)), score };
  }
  return best && { point: best.point, dir: best.dir, segment: best.segment, distance: best.distance };
}
/** Recorta o segmento ao quadrado ±limit (xy). Devolve [a, b] ou null. */
function clipToBox(a, b, limit = 440) {
  let t0 = 0,
    t1 = 1;
  for (const k of [0, 1]) {
    const d = b[k] - a[k];
    for (const edge of [-limit, limit]) {
      // a + t d dentro do lado `edge`.
      if (Math.abs(d) < 1e-9) {
        if (edge < 0 ? a[k] < edge : a[k] > edge) return null;
        continue;
      }
      const t = (edge - a[k]) / d;
      if (edge < 0 === d > 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
    }
  }
  if (t0 >= t1) return null;
  const at = (t) => add(a, scale(sub(b, a), t));
  return [at(t0), at(t1)];
}
/** Meio do trecho livre mais longo dentro da bancada. Devolve { point, dir, segment, span } ou null. */
function longestFreeSpan(segments, { exclude = null, limit = 440 } = {}) {
  let best = null;
  for (const s of segments || []) {
    if (exclude && exclude(s)) continue;
    const clipped = clipToBox(s.a, s.b, limit);
    if (!clipped) continue;
    const span = length(sub(clipped[1], clipped[0]));
    if (span > 1e-6 && (!best || span > best.span))
      best = {
        span,
        segment: s,
        dir: unit(sub(s.b, s.a)),
        point: scale(add(clipped[0], clipped[1]), 0.5),
      };
  }
  return best;
}
/** Ponto médio de um arco de `angle` graus entre `a` e `b` (unitários), no raio `r`, em passos para desenhar. */
function arcPoints(center, a, b, r, steps = 12) {
  const A = unit(a),
    B = unit(b),
    cos = Math.max(-1, Math.min(1, dot(A, B))),
    theta = Math.acos(cos);
  if (theta < 1e-6) return [add(center, scale(A, r))];
  const sin = Math.sin(theta);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const u = i / steps,
      w = add(scale(A, Math.sin((1 - u) * theta) / sin), scale(B, Math.sin(u * theta) / sin));
    return add(center, scale(w, r));
  });
}
/** Comprimento legível: mm abaixo de 10 cm, cm acima. */
function formatLength(mm) {
  const n = (v, d) => v.toLocaleString('pt-BR', { maximumFractionDigits: d });
  return mm < 100 ? n(mm, 0) + ' mm' : n(mm / 10, 1) + ' cm';
}
/** Potência legível em mW (ou µW). */
function formatPower(mw) {
  const n = (v, d) => v.toLocaleString('pt-BR', { maximumFractionDigits: d });
  if (mw >= 100) return n(mw, 0) + ' mW';
  if (mw >= 0.1) return n(mw, 1) + ' mW';
  return n(mw * 1000, 0) + ' µW';
}

export {
  anglesFor,
  anglesForNormal,
  arcPoints,
  clipToBox,
  closestOnSegment,
  directionOf,
  formatLength,
  formatPower,
  incidenceAngle,
  longestFreeSpan,
  mirrorNormal,
  perpendicularTurn,
  snapToBeam,
  toKit,
  turnFor,
  usableSegments,
  wrap,
};
