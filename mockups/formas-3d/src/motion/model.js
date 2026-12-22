import { compilar } from '../../../../src/lib/cenas3d/catalog/matematica/expressao.js';
import { desenhoDaFigura, usarLeitorTikz } from '../../../../src/lib/cenas3d/tikz.js';
import { activeLayer } from '../core/state.js';
import { lib3, vec } from '../viewport/three.js';

/** Fórmula de t. */
function expression(source) {
  const formula = compilar(source, ['t']);
  return (t) => formula({ t });
}
const sessions = new WeakMap();
function player(m) {
  if (!sessions.has(m)) sessions.set(m, { time: m.samples[0][0], playing: false, rate: 1 });
  return sessions.get(m);
}
function sampleAt(m, t) {
  const s = m.samples;
  let a = 0,
    b = s.length - 1;
  while (b - a > 1) {
    const k = (a + b) >> 1;
    if (s[k][0] > t) b = k;
    else a = k;
  }
  const lerp = (i, j) =>
    vec(...s[j].slice(1))
      .sub(vec(...s[i].slice(1)))
      .divideScalar(s[j][0] - s[i][0]);
  const p = vec(...s[a].slice(1)).addScaledVector(lerp(a, b), t - s[a][0]);
  const j = Math.max(1, Math.min(s.length - 2, a));
  const acc =
    s.length === 2
      ? vec()
      : lerp(j, j + 1)
          .sub(lerp(j - 1, j))
          .multiplyScalar(2 / (s[j + 1][0] - s[j - 1][0]));
  const v = lerp(a, b).addScaledVector(acc, t - (s[a][0] + s[b][0]) / 2);
  return { p, v, acc, a };
}
// O mockup já traz o compilador: as peças com TikZ leem o desenho na hora.
usarLeitorTikz((fonte) => lib3.compile(fonte).figura);
function readTikz(text) {
  const { figura, avisos } = lib3.compile(text);
  const { curvas, pontos } = desenhoDaFigura(figura);
  return {
    paths: curvas.map((c) => ({ pts: c.pontos, name: c.nome, color: c.cor, arrow: c.seta })),
    markers: pontos.map((p) => ({ point: p.ponto, r: p.raio, text: p.texto })),
    warnings: avisos.map((a) => a.mensagem).join(' '),
  };
}
function buildMotion(config) {
  const m = { ...config, path: true, trail: true, velocity: true, accel: false, grid: true, paths: [], markers: [] };
  let { method, t0, t1 } = m;
  if (method !== 'csv' && (!Number.isFinite(t1 - t0) || t1 <= t0)) throw Error('O fim deve ser posterior ao início.');
  if (method === 'formula') {
    const f = m.formulas.map(expression);
    m.samples = Array.from({ length: 401 }, (_, i) => {
      const t = t0 + ((t1 - t0) * i) / 400;
      return [t, ...f.map((fn) => fn(t))];
    });
  } else if (method === 'csv') {
    const rows = m.data.trim().split(/\r?\n/).filter(Boolean);
    if (/^t[,;\s]/i.test(rows[0])) rows.shift();
    m.samples = rows.map((row) =>
      row
        .trim()
        .split(/\s*[,;]\s*|\s+/)
        .map((x) => (x === '' ? NaN : Number(x))),
    );
  } else {
    if (method === 'tikz') {
      if (config.converted) Object.assign(m, config.converted);
      else Object.assign(m, readTikz(m.data));
      delete m.converted;
    } else m.paths = penPaths();
    const points = m.paths[m.pathIndex]?.pts;
    if (!points && m.markers.length) {
      m.static = true;
      m.samples = [
        [0, ...m.markers[0].point],
        [1, ...m.markers[0].point],
      ];
    } else {
      if (!points) throw Error('Desenhe um traço à mão livre na camada ou selecione outro caminho.');
      const arc = [0];
      for (let i = 1; i < points.length; i++)
        arc.push(arc.at(-1) + vec(...points[i]).distanceTo(vec(...points[i - 1])));
      m.samples = points
        .map((p, i) => [t0 + ((t1 - t0) * arc[i]) / arc.at(-1), ...p])
        .filter((p, i, a) => !i || p[0] > a[i - 1][0]);
    }
  }
  const s = m.samples;
  if (
    s.length < 2 ||
    s.length > 6000 ||
    s.some(
      (p, i) => p.length !== 4 || p.some((v) => !Number.isFinite(v) || Math.abs(v) > 1e7) || (i && p[0] <= s[i - 1][0]),
    )
  )
    throw Error('Use de 2 a 6000 amostras finitas em tempo crescente. Formato t,x,y,z.');
  m.t0 = s[0][0];
  m.t1 = s.at(-1)[0];
  return m;
}
function penPaths() {
  return activeLayer()
    .items.filter((s) => s.type === 'pen')
    .map((s, i) => ({
      name: 'Traço ' + (i + 1),
      pts: s.points.map(([x, y]) => [(s.x + x * s.w) / 40, (400 - s.y - y * s.h) / 40, 0]),
    }));
}

export { buildMotion, expression, penPaths, player, readTikz, sampleAt };
