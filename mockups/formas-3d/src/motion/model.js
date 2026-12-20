import { activeLayer } from '../core/state.js';
import { lib3, vec } from '../viewport/three.js';

// Parse arithmetic only. Formula input is never executed as JavaScript.
function expression(source, scope = null) {
  const text = '(' + source.replaceAll('^', '**') + ')';
  if (text.length > 400) throw Error('Expressão muito longa.');
  const tree = lib3.parseExpressionAt(text, 0, { ecmaVersion: 2022, preserveParens: true });
  if (tree.end !== text.length) throw Error('Expressão incompleta.');
  const funcs = {
    sinh: Math.sinh,
    cosh: Math.cosh,
    tanh: Math.tanh,
    sin: Math.sin,
    sen: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    sqrt: Math.sqrt,
    exp: Math.exp,
    abs: Math.abs,
    log: Math.log,
  };
  const ops = {
    '+': (a, b) => a + b,
    '-': (a, b) => a - b,
    '*': (a, b) => a * b,
    '/': (a, b) => a / b,
    '**': (a, b) => a ** b,
  };
  function parse(n) {
    if (n.type === 'ParenthesizedExpression') return parse(n.expression);
    if (n.type === 'Literal' && typeof n.value === 'number') return () => n.value;
    if (n.type === 'Identifier' && scope && Object.hasOwn(scope, n.name)) return () => scope[n.name];
    if (n.type === 'Identifier' && n.name === 't') return (t) => t;
    if (n.type === 'Identifier' && n.name === 'pi') return () => Math.PI;
    if (n.type === 'UnaryExpression' && ['-', '+'].includes(n.operator)) {
      const f = parse(n.argument);
      return (t) => (n.operator === '-' ? -f(t) : f(t));
    }
    if (n.type === 'BinaryExpression' && Object.hasOwn(ops, n.operator)) {
      const a = parse(n.left),
        b = parse(n.right);
      return (t) => ops[n.operator](a(t), b(t));
    }
    if (n.type === 'CallExpression' && Object.hasOwn(funcs, n.callee.name) && n.arguments.length === 1) {
      const f = parse(n.arguments[0]);
      return (t) => funcs[n.callee.name](f(t));
    }
    throw Error('Use números, t, pi, + − * / ^ e funções como sin(t).');
  }
  return parse(tree);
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
function readTikz(text) {
  const result = lib3.compile(text);
  const paths = [],
    markers = [];
  for (const e of result.figura.elementos) {
    if (e.oculto) continue;
    if (e.tipo === 'traco') {
      for (const part of e.trechos) {
        const pts = part.pontos.slice();
        if (part.fechado) pts.push(pts[0]);
        if (pts.length > 1)
          paths.push({
            pts,
            name: e.nome || 'Curva ' + (paths.length + 1),
            color: e.cor || { vermelho: '#dc4431', azul: '#326dd7', verde: '#119678' }[e.papel] || '#485677',
            arrow: e.setaFim,
          });
      }
    } else if (e.tipo === 'esfera' || e.tipo === 'ponto' || e.tipo === 'texto') {
      markers.push({ point: e.centro || e.pos, r: e.raio, text: e.tex });
    }
  }
  if (!paths.length && !markers.length) throw Error('Nenhum elemento 3D compatível.');
  return { paths, markers, warnings: result.avisos.map((a) => a.mensagem).join(' ') };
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
