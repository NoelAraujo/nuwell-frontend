import { $, stage } from '../core/dom.js';
import { commit, restore } from '../core/history.js';
import { createLayer, editor } from '../core/state.js';
import { drawPath, drawWater } from './current.js';
import { defaults, tab, widthOf } from '../layers/appearance.js';

function presetMagic() {
  const names = ['Lua', 'Gigante azul', 'Sol'];
  const stack = names.map((name, i) => ({
    ...createLayer(name),
    scene: 'Sistema planetário',
    star: ['moon', 'planet', 'sun'][i],
    size: [55, 100, 80][i],
    speed: 4,
    effect: i === 2 ? 'embers' : 'orbit',
    ink: i === 1 ? '#77dcff' : '#ff9963',
  }));
  stack[1].target = stack[0].uid;
  stack[2].target = stack[1].uid;
  const frames = [
    [175, 0, 76, 100],
    [145, -40, 48, 112],
    [202, 35, 85, 100],
  ].map((v, i) => {
    const values = v.concat([0, 0, 0]);
    return { name: ['Visão geral', 'Aproximação', 'Alinhamento'][i], values, initial: values };
  });
  editor.editing = false;
  restore(JSON.stringify({ layers: stack, index: 1, steps: { frames, current: 0 } }));
  tab(true);
  commit();
}
let magicFrame;
function magicScene(flows, nodes, scale, angle) {
  cancelAnimationFrame(magicFrame);
  const canvas = $('magic'),
    ctx = canvas.getContext('2d');
  const night = nodes.some(({ l }) => l.star);
  stage.classList.toggle('night', night);
  const w = stage.clientWidth,
    h = stage.clientHeight,
    dpr = Math.min(devicePixelRatio, 2);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const { sin, cos, PI } = Math,
    tau = PI * 2;
  const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches;
  function dot(x, y, r, c, alpha = 1) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    ctx.fill();
  }
  function glow(x, y, r, c, a) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, c);
    g.addColorStop(1, c + '00');
    dot(x, y, r, g, a);
  }
  function line(points, c, width, alpha) {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = c;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.stroke();
  }
  function ring(x, y, r, c, a, slope = 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.18 + 0.55 * cos(angle)), slope, 0, tau);
    ctx.globalAlpha = a;
    ctx.strokeStyle = c;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  function body({ l, p: [x, y] }, time) {
    if (!l.star || !l.visible) return;
    const r = scale * widthOf(l) * 67;
    const c = { sun: '#ff9d40', moon: '#d5d9ef', planet: '#58caff' }[l.star];
    if (c) {
      glow(x, y, r * 1.8, c, 0.55);
      const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.42, 0, x, y, r);
      g.addColorStop(0, l.star === 'sun' ? '#fff8b0' : '#ffffff');
      g.addColorStop(0.5, c);
      g.addColorStop(0.94, l.star === 'sun' ? '#f04b17' : '#15184b');
      g.addColorStop(1, c);
      dot(x, y, r, g);
      ctx.save();
      ctx.clip();
      for (let k = 0; k < 24; k++) {
        const v = (k / 12 - 1) * r;
        line(
          Array.from({ length: 32 }, (_, j) => [
            x - r + (j * r) / 15,
            y + v + sin(j * 0.25 + k * 0.18 + time * 0.25) * r * 0.11,
          ]),
          k % 2 ? c : '#ffffff',
          r * 0.043,
          0.14,
        );
      }
      ctx.restore();
      if (l.star === 'planet')
        for (let k = 0; k < 9; k++) ring(x, y, r * (1.33 + k * 0.059), '#abddff', 0.52 - k * 0.045, -0.23);
    }
  }
  const draw = makeEmitter(ctx, { dot, glow, line, ring }, scale, angle);
  function paint(ms) {
    ctx.clearRect(0, 0, w, h);
    const t = reduced ? 1.8 : ms / 1000;
    if (night)
      for (let k = 1; k < 320; k++) {
        const x = ((k * 0.618034) % 1) * w,
          y = ((k * k * 0.754877) % 1) * h;
        dot(x, y, k % 14 ? 0.8 : 1.65, '#e5e4ff', 0.52 + 0.36 * sin(k + t));
      }
    for (const f of flows) {
      draw(f.l, f.a, f.b, t);
      if (f.l.both) draw(f.l, f.b, f.a, t);
    }
    nodes.forEach((n) => body(n, t));
    if (!reduced && (flows.length || night) && !editor.editing && $('studio').open)
      magicFrame = requestAnimationFrame(paint);
  }
  paint(performance.now());
}

// Stable particle seeds keep each emitter continuous across camera changes.
const seeds = Array.from({ length: 2048 }, (_, i) => Math.abs(Math.sin(i * 121.345 + 2) * 12841.67) % 1);
function makeEmitter(ctx, { dot, glow, line, ring }, scale, angle) {
  const { sin, cos, PI } = Math,
    tau = PI * 2;
  function oval(x, y, w, h, c, alpha) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, 0, 0, tau);
    ctx.fill();
  }
  const tools = { dot, glow, oval, line };
  function waterfall(a, b, t, r, c, density) {
    drawWater(ctx, tools, a, b, t, r, c, density, scale, angle);
  }
  return function emit(l, a, b, time) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      length = Math.hypot(dx, dy);
    const t = (time * (l.speed || 5)) / 5,
      c = l.ink || defaults.ink,
      r = Math.max(2, scale * (l.spread ?? 75) * 0.55);
    const density = (l.density ?? 90) / 100,
      effect = l.effect || defaults.effect;
    if (effect === 'water') {
      if (Math.abs(dy) >= Math.abs(dx) * 0.55) return waterfall(a, b, t, r, c, density);
      // Keep the width across the current when looking down on a diagonal fall.
      ctx.save();
      ctx.translate(...a);
      ctx.rotate(Math.atan2(dy, dx) - PI / 2);
      waterfall([0, 0], [0, length], t, r, c, density);
      ctx.restore();
      return;
    }
    if (length < 5) return;
    if (effect === 'path') return drawPath(ctx, tools, a, b, t, r, c, density);
    const count = Math.ceil(
      density * ({ orbit: 6, rain: 115, bubbles: 38, embers: 96, vortex: 154, pulse: 4, dots: 60 }[effect] || 60),
    );
    for (let i = 0; i < count; i++) {
      const f = seeds[i],
        g = seeds[300 + i],
        j = seeds[600 + i];
      const p = (t * (0.26 + 0.42 * g) + j) % 1,
        envelope = sin(PI * p);
      const x = a[0] + p * dx,
        y = a[1] + p * dy;
      const drift = r * (2 * f - 1),
        size = scale * (1.4 + g * 3.3);
      if (effect === 'orbit') {
        for (let k = 0; k < 28; k++) {
          const q = Math.max(0, p - 0.004 * k),
            offset = r * sin(PI * q) * cos(tau * q + i * 4 + t);
          const px = a[0] + dx * q - (dy * offset) / length,
            py = a[1] + dy * q + (dx * offset) / length;
          dot(px, py, size * (1 - k / 28), c, envelope * (1 - k / 28));
          if (!k) {
            glow(px, py, 16 * scale, c, envelope);
            dot(px, py, size * 0.55, '#fff', envelope);
          }
        }
      } else if (effect === 'rain') {
        const xx = x + drift * 1.6,
          yy = y + r * 0.26 * cos(i);
        line(
          [
            [xx, yy],
            [xx + dx * 0.035, yy + dy * 0.035],
          ],
          c,
          1.6 * scale,
          0.8 * envelope,
        );
        if (p > 0.8) ring(b[0] + drift * 1.6, b[1] + r * 0.26 * cos(i), r * (p - 0.8), c, 1 - (p - 0.8) * 5);
      } else if (effect === 'bubbles') {
        const xx = x + drift * 0.85 + r * 0.17 * sin(i + p * 10),
          s = size * (1 + 2 * p);
        dot(xx, y, s, c, envelope * 0.27);
        ctx.strokeStyle = c;
        ctx.globalAlpha = envelope;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        dot(xx - s * 0.33, y - s * 0.38, s * 0.23, 'white', envelope);
      } else if (effect === 'embers') {
        const xx = x + drift * (1 - p * 0.6) + r * 0.19 * sin(i + 9 * p + t);
        glow(xx, y, size * 3.5, c, envelope * 0.67);
        dot(xx, y, size * 0.54, i % 3 ? c : '#ffc85b', envelope);
      } else if (effect === 'vortex') {
        const theta = 5 * tau * p + t * 2,
          rad = r * (0.14 + Math.abs(2 * p - 1)) * (0.8 + 0.2 * f);
        dot(x + rad * cos(theta), y + rad * sin(theta) * 0.31, size * 0.62, c, 0.86);
      } else if (effect === 'pulse') {
        const q = (t * 0.45 + i / count) % 1;
        ring(a[0] + q * dx, a[1] + q * dy, r * (0.35 + q * 0.6), c, sin(q * PI));
      } else dot(x + drift * envelope, y + r * 0.28 * cos(i) * envelope, size, c, envelope);
    }
  };
}

export { magicScene, presetMagic, seeds };
