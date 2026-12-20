import { seeds } from './magic.js';

// Screen-space waterfall. Each stream follows the same accelerating fall,
// with independent turbulence, aeration and breakup near the impact.
function drawWater(ctx, tools, a, b, t, r, c, density, scale, angle) {
  const { dot, glow, oval } = tools;
  const { sin, cos, PI, abs, sqrt } = Math;
  const [x, y] = a,
    [bx, by] = b,
    dx = bx - x,
    dy = by - y;
  const flat = Math.max(0.13, cos(angle)),
    foam = '#ebffff';
  const height = Math.hypot(dx, dy);
  const sign = dy < 0 ? -1 : 1;
  function ripple(cx, cy, radius, alpha) {
    ctx.beginPath();
    for (let i = 0; i <= 70; i++) {
      const theta = (i * PI) / 35;
      const rr = radius * (1 + 0.033 * cos(theta * 8 + t * 3) + 0.019 * sin(theta * 15 - t * 7));
      ctx.lineTo(cx + cos(theta) * rr, cy + flat * sin(theta) * rr);
    }
    ctx.lineWidth = 1.4 * scale;
    ctx.strokeStyle = foam;
    ctx.globalAlpha = alpha;
    ctx.stroke();
  }
  oval(bx, by, 1.64 * r, 1.64 * r * flat, c, 0.52);
  for (let i = 0; i < 4; i++) {
    const p = (t * 0.54 + i * 0.25) % 1;
    ripple(bx, by, r * (0.88 + p * 1.18), 0.69 * (1 - p));
  }
  if (height > 3) {
    const lip = Math.min(r * flat * 0.8, height * 0.18);
    oval(x, y, r * 0.85, lip, c, 0.72);
    ripple(x, y, r * 0.78, 0.54);
    const base = ctx.createLinearGradient(x, y, bx, by);
    for (const [p, color] of [
      [0, '#b2fff7'],
      [0.1, c],
      [0.53, c],
      [0.88, '#7ce2f9'],
      [1, foam],
    ])
      base.addColorStop(p, color);
    const point = (p, f) => {
      const fall = p * (0.24 + 0.76 * p);
      const wave = sin(12 * p - 6 * t + f * 5) + 0.48 * sin(28 * p - 10 * t + f * 12);
      const width = 0.78 - 0.21 * sin(p * PI) + 0.31 * p * p + 0.05 * wave;
      const xx = x + dx * p + r * (width * f + (0.017 + 0.053 * p) * wave + 0.04 * sin(p * 8 + f * 3));
      const yy = y + dy * fall + sign * lip * sqrt(Math.max(0, 1 - f * f)) * (1 - p) ** 3;
      return [xx, yy];
    };
    function ribbon(from, to, lo, hi, paint, alpha, steps) {
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) ctx.lineTo(...point(from + ((to - from) * i) / steps, lo));
      for (let i = steps; i >= 0; i--) ctx.lineTo(...point(from + ((to - from) * i) / steps, hi));
      ctx.fillStyle = paint;
      ctx.globalAlpha = alpha;
      ctx.fill();
    }
    ribbon(0, 1, -0.93, 0.9, base, 0.86, 38);
    for (let j = 0; j < 33; j++) {
      const f = j / 16 - 1,
        seed = seeds[j];
      const p = (t * 0.85 + seed) % 1;
      ribbon(
        0,
        1,
        f,
        f + 0.04 + 0.07 * seed,
        seed < 0.3 ? '#084f8f' : seed > 0.8 ? '#b7fbff' : base,
        0.26 + 0.27 * seed,
        28,
      );
      ribbon(0, 0.05 + 0.23 * p, f, f + 0.054, foam, 0.44 * (1 - p), 8);
    }
    ctx.lineCap = 'round';
    for (let i = 0; i < 165 * density; i++) {
      const f = 2.13 * seeds[300 + i] - 1.06;
      const p = (t * (0.78 + seeds[i] * 0.62) + seeds[i + 600]) % 1;
      const tail = 0.024 + 0.23 * seeds[i + 900];
      ctx.beginPath();
      for (let j = 0; j <= 6; j++) ctx.lineTo(...point(Math.max(0, p - (tail * j) / 6), f));
      ctx.lineWidth = scale * (0.45 + seeds[i] * 2);
      ctx.globalAlpha = (0.21 + 0.53 * seeds[i + 1100]) * sin(PI * p);
      ctx.strokeStyle = foam;
      ctx.stroke();
    }
    // Detached droplets leaving the edges of the falling sheet.
    for (let i = 0; i < 68 * density; i++) {
      const p = (t * (0.64 + 0.48 * seeds[i]) + seeds[450 + i]) % 1;
      const [u, v] = point(p, (i % 2 ? -1 : 1) * (1 + 0.42 * p * seeds[700 + i]));
      dot(u, v, scale * (0.6 + seeds[i] * 1.25), foam, sin(PI * p) * 0.86);
    }
  }
  for (let i = 0; i < 32; i++) {
    const p = (t * 0.56 + seeds[530 + i]) % 1;
    const u = bx + (seeds[i] - 0.5) * r * (2 + 1.3 * p);
    const v = by - sign * r * p * (0.45 + 0.43 * seeds[370 + i]);
    glow(u, v, r * (0.3 + 0.55 * p), foam, 0.39 * (1 - p));
  }
  for (let i = 0; i < 175 * density; i++) {
    const p = (t * (1 + seeds[i]) + seeds[540 + i]) % 1;
    const theta = 6.283 * seeds[830 + i],
      speed = seeds[400 + i];
    const radius = r * (0.55 + speed * p * 1.05);
    const u = bx + radius * cos(theta);
    const v = by + radius * flat * sin(theta) * 0.68 - sign * r * (p - p * p) * 2.48 * speed;
    dot(u, v, scale * (0.7 + 3.1 * (1 - p) ** 2), i % 5 ? foam : '#9aefff', 0.96 * (1 - p));
  }
}

function drawPath(ctx, tools, a, b, t, r, c, density) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    len = Math.hypot(dx, dy);
  const bend = r * 2;
  const at = (p) => [
    a[0] + dx * p + (dy / len) * bend * p * (1 - p) * 4,
    a[1] + dy * p - (dx / len) * bend * p * (1 - p) * 4,
  ];
  const pts = Array.from({ length: 65 }, (_, i) => at(i / 64));
  tools.line(pts, '#ffffff', 5, 0.74);
  tools.line(pts, c, 2, 0.87);
  for (const p of [a, b]) {
    tools.dot(...p, 7, 'white');
    tools.dot(...p, 4, c);
  }
  const n = Math.max(1, Math.round(density * 4));
  for (let i = 0; i < n; i++) {
    const p = (t * 0.37 + i / n) % 1;
    const [x, y] = at(p),
      [u, v] = at(p - 0.015);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(y - v, x - u));
    tools.line(
      [
        [-7, -5],
        [0, 0],
        [-7, 5],
      ],
      c,
      3.6,
      1,
    );
    ctx.restore();
  }
}

export { drawPath, drawWater };
