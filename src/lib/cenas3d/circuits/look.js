// Materiais, texturas e componentes realistas do laboratório de eletrônica. Assinaturas em LOOK.md.
// Só importa o Three.js: nada de DOM no carregamento (a CLI em Node lê o catálogo).
import { roundedBox, T } from '../three.js';

export const COLORS = {
  lead: '#b8c0c8',
  copper: '#c9773f',
  epoxy: '#1d1f24',
  ceramic: '#d9b98a',
  pcb: '#14633f',
  board: '#b9b6aa',
};
const PI = Math.PI;
const TAU = PI * 2;
const UP = () => new T.Vector3(0, 0, 1);
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const v3 = (p) => new T.Vector3(p[0], p[1], p[2]);
const noRaycast = () => {};

/* ================= Texturas ================= */

const textures = new Map();
const TEXTURE_LIMIT = 160;

function canvasMap(w, h, paint, { srgb = true, repeat } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d'), w, h);
  const map = new T.CanvasTexture(canvas);
  if (srgb) map.colorSpace = T.SRGBColorSpace;
  if (repeat) {
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.repeat.set(...repeat);
  }
  map.anisotropy = 8;
  return map;
}
/** Textura em canvas cacheada por chave. Descartar a cena não a invalida: o Three.js a reenvia à GPU. */
export function texture(key, w, h, paint, opts) {
  let map = textures.get(key);
  if (!map) {
    map = canvasMap(w, h, paint, opts);
    if (textures.size >= TEXTURE_LIMIT) textures.delete(textures.keys().next().value);
    textures.set(key, map);
  }
  return map;
}

const random = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Granulado fino sobre o que já está desenhado. */
function speckle(ctx, w, h, amount = 0.06, count = (w * h) / 14, seed = 77) {
  const rand = random(seed);
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${amount})` : `rgba(0,0,0,${amount})`;
    ctx.fillRect(rand() * w, rand() * h, 1.5, 1.5);
  }
}
const grainMap = () =>
  texture(
    'grain',
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      speckle(ctx, w, h, 0.45, 3500);
    },
    { srgb: false, repeat: [3, 3] },
  );
const brushedMap = () =>
  texture(
    'brushed',
    256,
    256,
    (ctx, w, h) => {
      const rand = random(1337);
      ctx.fillStyle = '#b0b0b0';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) {
        const v = Math.round(140 + rand() * 90);
        ctx.fillStyle = `rgba(${v},${v},${v},0.5)`;
        ctx.fillRect(rand() * w - 40, rand() * h, 30 + rand() * 160, 1);
      }
    },
    { srgb: false, repeat: [1, 1] },
  );

/* ================= Materiais ================= */

const PRESETS = {
  epoxy: { roughness: 0.48, metalness: 0.02, envMapIntensity: 0.45, bump: 0.35 },
  plastic: { roughness: 0.4, metalness: 0.02, envMapIntensity: 0.45 },
  rubber: { roughness: 0.88, metalness: 0, envMapIntensity: 0.2, bump: 0.5 },
  paint: { roughness: 0.55, metalness: 0.15, envMapIntensity: 0.4, bump: 0.3 },
  gloss: { roughness: 0.3, metalness: 0.02, clearcoat: 0.8, clearcoatRoughness: 0.18, envMapIntensity: 0.55 },
  ceramic: { roughness: 0.42, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.3, envMapIntensity: 0.45, bump: 0.4 },
  chrome: { roughness: 0.18, metalness: 0.95, envMapIntensity: 1 },
  metal: { roughness: 0.34, metalness: 0.88, envMapIntensity: 0.9 },
  brushed: { roughness: 0.55, metalness: 0.85, envMapIntensity: 0.9, brushed: true },
  enamel: { roughness: 0.28, metalness: 0.75, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.95 },
};
/**
 * Material novo (cada malha tem o seu; as texturas são compartilhadas).
 * kind: epoxy | plastic | rubber | paint | gloss | ceramic | chrome | metal | brushed | enamel
 */
export function material(color, kind = 'plastic', extra = {}) {
  const { bump, brushed, clearcoat, clearcoatRoughness, ...props } = PRESETS[kind] ?? PRESETS.plastic;
  const params = { color, ...props, ...extra };
  if (bump && !params.map) Object.assign(params, { bumpMap: grainMap(), bumpScale: bump });
  if (brushed) params.roughnessMap = brushedMap();
  const Kind = clearcoat || extra.clearcoat ? T.MeshPhysicalMaterial : T.MeshStandardMaterial;
  if (Kind === T.MeshPhysicalMaterial) {
    params.clearcoat ??= clearcoat ?? 1;
    params.clearcoatRoughness ??= clearcoatRoughness ?? 0.1;
  }
  return new Kind(params);
}

/* ================= Geometria ================= */

/** Acrescenta uma malha ao kit. Opções: at, to, rot [x,y,z], shadow (projeta sombra). */
export function put(k, geometry, mat, { at, to = k.root, rot, shadow = true } = {}) {
  const node = new T.Mesh(geometry, mat);
  if (at) node.position.set(...at);
  if (rot) node.rotation.set(...rot);
  node.castShadow = shadow && !mat.transparent;
  node.receiveShadow = !mat.transparent;
  to.add(node);
  return node;
}
export function group(k, at, to = k.root) {
  const g = new T.Group();
  if (at) g.position.set(...at);
  to.add(g);
  return g;
}
const rbox = (w, d, h, r = 1.5) => roundedBox(w, d, h, 3, Math.min(r, w / 2.05, d / 2.05, h / 2.05));
function cyl(r, h, { axis = 'z', top = r, sides = 40, open = false } = {}) {
  const g = new T.CylinderGeometry(top, r, h, sides, 1, open);
  if (axis === 'z') g.rotateX(PI / 2);
  if (axis === 'x') g.rotateZ(-PI / 2);
  return g;
}
/** Revolução: profile [[raio, posição no eixo]]. Em z, u = 0 fica na frente (−Y); em x, u = 0 fica em cima. */
function lathe(profile, axis = 'z', sides = 64) {
  const g = new T.LatheGeometry(
    profile.map(([r, s]) => new T.Vector2(r, s)),
    sides,
  );
  if (axis === 'z') g.rotateX(PI / 2);
  if (axis === 'x') g.rotateZ(-PI / 2);
  if (axis === 'y') g.rotateY(PI);
  return g;
}
const sphere = (r, sides = 24) => new T.SphereGeometry(r, sides, Math.round(sides * 0.7));

/** Caminho com cantos arredondados (raio `bend`). */
function bentPath(points, bend) {
  const p = points.map(v3),
    path = new T.CurvePath();
  let from = p[0];
  for (let i = 1; i < p.length - 1; i++) {
    const before = p[i - 1].clone().sub(p[i]),
      after = p[i + 1].clone().sub(p[i]);
    const cut = Math.min(bend, before.length() / 2, after.length() / 2);
    const a = p[i].clone().add(before.setLength(cut)),
      b = p[i].clone().add(after.setLength(cut));
    if (from.distanceTo(a) > 0.01) path.add(new T.LineCurve3(from, a));
    path.add(new T.QuadraticBezierCurve3(a, p[i], b));
    from = b;
  }
  path.add(new T.LineCurve3(from, p.at(-1)));
  return path;
}

/** Terminal metálico em arame estanhado: pontos [x,y,z] com dobras arredondadas. */
export function lead(k, points, { radius = 1.4, to = k.root, color = COLORS.lead, bend = 5 } = {}) {
  // Pontos repetidos deixam o tubo sem tangente.
  points = points.filter((p, i) => !i || p.some((n, j) => Math.abs(n - points[i - 1][j]) > 0.01));
  const path = bentPath(points, bend);
  const segments = Math.min(220, Math.max(12, Math.ceil(path.getLength() / 1.6)));
  const mat = material(color, 'metal');
  const node = put(k, new T.TubeGeometry(path, segments, radius, 10), mat, { to });
  for (const end of [points[0], points.at(-1)]) put(k, sphere(radius, 10), mat, { at: end, to });
  return node;
}
/**
 * Perna de componente: o primeiro ponto é o terminal (z = 4, um furo da protoboard). A perna desce em pé
 * dentro do furo e sai dele dobrada na altura `lift`; os pontos seguintes não ficam abaixo dela.
 */
export function leg(k, [[x, y], ...rest], { lift = 10, ...opts } = {}) {
  const points = [[x, y, 0.6], [x, y, lift], ...rest.map(([a, b, z]) => [a, b, Math.max(z, lift)])];
  return lead(k, points, { bend: 4, ...opts });
}
/** Ponto de ligação no terminal (gota de solda). */
export function pad(k, at, { to = k.root } = {}) {
  const g = sphere(3.4, 24).scale(1, 1, 0.8);
  return put(k, g, material('#c9d0d8', 'metal', { roughness: 0.26 }), { at, to });
}

/* ================= Sombra de contato, brilho e rótulos impressos ================= */

/** Fora da máscara do contorno de seleção (que troca o material da cena): senão o plano vira um retângulo. */
function unoutlined(node) {
  node.onBeforeRender = (renderer, scene, camera, geometry) =>
    geometry.setDrawRange(0, scene.overrideMaterial ? 0 : Infinity);
  return node;
}

/** Sombra macia sob a peça (não há chão para receber a sombra da luz). Não é clicável. */
export function contactShadow(k, w, d, { at = [0, 0, 0], to = k.root, opacity = 0.32 } = {}) {
  const map = texture('contact-shadow', 128, 128, (ctx) => {
    ctx.filter = 'blur(12px)';
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.roundRect(28, 28, 72, 72, 30);
    ctx.fill();
  });
  const mat = new T.MeshBasicMaterial({ map, color: 0x000000, transparent: true, opacity, depthWrite: false });
  const node = unoutlined(new T.Mesh(new T.PlaneGeometry(w * 1.75, d * 1.75), mat));
  node.userData.effect = true;
  node.position.set(at[0], at[1], at[2] + 0.25);
  node.renderOrder = -1;
  node.raycast = noRaycast;
  to.add(node);
  return node;
}

const radial = (key, stops) =>
  texture(key, 128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [at, color] of stops) g.addColorStop(at, color);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });

/** Halo luminoso que encara a câmera. `.set(0..1)` regula a intensidade. */
export function glow(k, { at = [0, 0, 0], to = k.root, color = '#ffcc55', size = 60, level = 1 } = {}) {
  const c = new T.Color(color),
    hex = '#' + c.getHexString();
  const map = radial('glow' + hex, [
    [0, '#ffffffee'],
    [0.16, hex + 'cc'],
    [0.45, hex + '55'],
    [1, hex + '00'],
  ]);
  const node = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthWrite: false }));
  node.position.set(...at);
  node.scale.set(size, size, 1);
  node.raycast = noRaycast;
  node.renderOrder = 5;
  node.set = (x) => {
    node.material.opacity = clamp(x, 0, 1);
    node.visible = x > 0.01;
  };
  node.set(level);
  to.add(node);
  return node;
}

/**
 * Serigrafia ou etiqueta impressa: plano w×h com fundo transparente, deitado (normal +Z).
 * face 'front' fica em pé olhando para −Y. draw(ctx, W, H) em pixels (6 px por mm).
 */
export function decal(k, key, w, h, draw, { at, to = k.root, face = 'top', density = 6 } = {}) {
  const map = texture('decal:' + key, Math.round(w * density), Math.round(h * density), draw);
  const geometry = new T.PlaneGeometry(w, h);
  if (face === 'front') geometry.rotateX(PI / 2);
  const mat = new T.MeshStandardMaterial({
    map,
    transparent: true,
    depthWrite: false,
    roughness: 0.55,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const node = unoutlined(put(k, geometry, mat, { at, to, shadow: false }));
  node.receiveShadow = true;
  return node;
}
function printed(lines, { color = '#b4bac2', font = 'ui-monospace, "DejaVu Sans Mono", monospace' } = {}) {
  return (ctx, W, H) => {
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const step = H / lines.length;
    lines.forEach((line, i) => {
      let size = step * 0.82;
      ctx.font = `700 ${size}px ${font}`;
      const wide = ctx.measureText(line).width;
      if (wide > W * 0.94) ctx.font = `700 ${(size *= (W * 0.94) / wide)}px ${font}`;
      ctx.fillText(line, W / 2, step * (i + 0.5));
    });
  };
}

/** 4700 → "4,7 k". */
export function si(x, unit = '') {
  if (!x) return '0 ' + unit;
  const e = clamp(Math.floor(Math.log10(Math.abs(x)) / 3 + 1e-9), -4, 3);
  const n = Number((x / 1000 ** e).toPrecision(3)).toLocaleString('pt-BR');
  return `${n} ${['p', 'n', 'µ', 'm', '', 'k', 'M', 'G'][e + 4]}${unit}`;
}
/** Como `si`, mas o resíduo numérico do solver (abaixo de 0,1 µ) aparece como zero. */
export const siZero = (x, unit) => si(Math.abs(x) < 1e-7 ? 0 : x, unit);

/**
 * Escritor de texto impresso de um arquivo do catálogo. `face: 'front'` fica em pé olhando para −Y; `turn` gira o
 * texto deitado. `prefix` separa o cache de texturas; `ratio` é a altura da letra em relação à do rótulo.
 */
export const inkWith =
  (prefix, ratio, ink) =>
  (k, text, w, h, at, { color = ink, face = 'top', turn = 0, to } = {}) => {
    const node = decal(
      k,
      `${prefix}:${text}:${w}x${h}:${color}`,
      w,
      h,
      (ctx, W, H) => {
        ctx.fillStyle = color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        let size = H * ratio;
        ctx.font = `700 ${size}px system-ui, sans-serif`;
        const wide = ctx.measureText(text).width;
        if (wide > W * 0.95) ctx.font = `700 ${(size *= (W * 0.95) / wide)}px system-ui, sans-serif`;
        ctx.fillText(text, W / 2, H / 2);
      },
      { at, to, face },
    );
    if (turn) node.rotation.z = turn;
    return node;
  };

/* ================= Resistor ================= */

const CODE = ['preto', 'marrom', 'vermelho', 'laranja', 'amarelo', 'verde', 'azul', 'violeta', 'cinza', 'branco'];
const BAND_RGB = {
  preto: '#16161a',
  marrom: '#6b3a1c',
  vermelho: '#c8241f',
  laranja: '#ee7412',
  amarelo: '#f4cf1a',
  verde: '#1f8a45',
  azul: '#2251c4',
  violeta: '#7b3fb5',
  cinza: '#83878c',
  branco: '#f4f3ee',
  ouro: '#c9a13b',
  prata: '#c3c8cc',
};
const TOLERANCE = {
  10: 'prata',
  5: 'ouro',
  2: 'vermelho',
  1: 'marrom',
  0.5: 'verde',
  0.25: 'azul',
  0.1: 'violeta',
  0.05: 'cinza',
};

/** Faixas do código de cores: 4 faixas para 5 % e 10 %; 5 faixas para 2 % ou menos. */
export function resistorBands(ohms, tol = 5) {
  if (!(ohms >= 0.1)) return ['preto'];
  const digits = tol <= 2 ? 3 : 2;
  let e = Math.max(-2, Math.floor(Math.log10(ohms) + 1e-9) - (digits - 1));
  let s = Math.round(ohms / 10 ** e);
  if (s >= 10 ** digits) {
    s = Math.round(s / 10);
    e++;
  }
  const value = [...String(s).padStart(digits, '0')].map((d) => CODE[d]);
  const mult = e === -1 ? 'ouro' : e === -2 ? 'prata' : CODE[Math.min(9, e)];
  return [...value, mult, TOLERANCE[tol] ?? 'ouro'];
}

/**
 * Resistor axial com as faixas do valor. Terminais em x = ±span/2, z = 4.
 * Opções: ohms, tol (%), span, scale (1 = 1/4 W; 1,35 ≈ 1 W), at, to, shadow.
 */
export function resistor(k, { ohms = 1000, tol = 5, span = 100, scale = 1, at, to, shadow = true } = {}) {
  const g = group(k, at, to);
  const L = 48 * scale,
    R = 9.6 * scale,
    z = 4 + R + 3,
    N = 96;
  const half = span / 2;
  for (const s of [-1, 1])
    leg(
      k,
      [
        [s * half, 0, 4],
        [s * (L / 2 - 3), 0, z],
      ],
      { lift: z, to: g, radius: 1.3 * Math.sqrt(scale), bend: 6 },
    );
  // Amostras igualmente espaçadas: a coordenada v da textura vira posição ao longo do corpo.
  const profile = [];
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  for (let i = 0; i <= N; i++) {
    const t = i / N,
      edge = Math.min(t, 1 - t) * L; // mm até a ponta
    let r = R * (1 - 0.17 * smooth(0.23 * L, 0.31 * L, edge));
    if (edge < 4 * scale) r *= Math.sqrt(Math.max(0.05, 1 - (1 - edge / (4 * scale)) ** 2));
    profile.push([Math.max(1.4, r), -L / 2 + t * L]);
  }
  const bands = resistorBands(ohms, tol);
  const five = bands.length === 5;
  const at4 = bands.length === 1 ? [0.5] : five ? [0.16, 0.29, 0.4, 0.51, 0.8] : [0.17, 0.33, 0.46, 0.79];
  const width = five ? 0.065 : 0.08;
  const body = five ? '#5d9fc4' : '#d9b484';
  const key = 'res:' + bands.join() + body;
  const paintBands = (ctx, w, h, color) =>
    bands.forEach((name, i) => {
      ctx.fillStyle = color(name);
      ctx.fillRect(0, (1 - at4[i] - width / 2) * h, w, width * h);
    });
  const map = texture(key, 128, 512, (ctx, w, h) => {
    ctx.fillStyle = body;
    ctx.fillRect(0, 0, w, h);
    paintBands(ctx, w, h, (name) => BAND_RGB[name]);
    speckle(ctx, w, h, 0.07);
  });
  const metalnessMap = texture(
    key + ':m',
    4,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      paintBands(ctx, w, h, (name) => (name === 'ouro' || name === 'prata' ? '#c8c8c8' : '#000'));
    },
    { srgb: false },
  );
  const mat = material('#ffffff', 'gloss', { map, metalnessMap, metalness: 1, roughness: 0.36 });
  put(k, lathe(profile, 'x', 48), mat, { at: [0, 0, z], to: g });
  if (shadow) contactShadow(k, L, R * 1.7, { to: g });
  return g;
}

/* ================= Capacitores ================= */

/**
 * Eletrolítico radial: luva impressa, faixa de polaridade (lado −), topo de alumínio com vinco.
 * Terminais: + em x = −span/2 e − em x = +span/2 (inverta com plusLeft: false).
 */
export function electrolytic(
  k,
  { farads = 470e-6, volts = 25, span = 100, plusLeft = true, color = '#1b2f63', at, to, shadow = true } = {},
) {
  const g = group(k, at, to);
  const R = clamp(12 + 3.2 * Math.log10(farads / 1e-6), 11, 23),
    H = R * 2.25,
    z0 = 8;
  const minus = plusLeft ? 1 : -1;
  for (const s of [-1, 1])
    leg(
      k,
      [
        [(s * span) / 2, 0, 4],
        [s * R * 0.45, 0, z0],
        [s * R * 0.45, 0, z0 + 2],
      ],
      { lift: z0, to: g, bend: 3 },
    );
  const label = si(farads, 'F'),
    key = `ele:${label}:${volts}:${minus}:${color}`;
  const map = texture(key, 768, 320, (ctx, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    // u = 0 é a frente; a faixa fica a 45° para o lado do terminal negativo.
    const stripe = minus > 0 ? 0.17 : 0.83,
      text = minus > 0 ? 0.95 : 0.05;
    const sw = 0.13 * w;
    ctx.fillStyle = '#d5dbe6';
    ctx.fillRect(stripe * w - sw / 2, 0, sw, h);
    ctx.fillStyle = color;
    for (let y = h * 0.14; y < h; y += h * 0.27) ctx.fillRect(stripe * w - sw * 0.28, y, sw * 0.56, h * 0.045);
    ctx.fillStyle = '#e6ebf5';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines = [
      [label, 0.3, 58],
      [`${volts} V`, 0.52, 50],
      ['105 °C (M)', 0.73, 30],
      ['NW 2652', 0.86, 24],
    ];
    for (const [line, y, size] of lines) {
      ctx.font = `700 ${size}px system-ui, sans-serif`;
      for (const dx of [-w, 0, w]) ctx.fillText(line, text * w + dx, y * h, w * 0.23);
    }
    speckle(ctx, w, h, 0.04);
  });
  const profile = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40,
      s = t * H;
    let r = R;
    r -= 1.9 * Math.exp(-(((s - H * 0.13) / 1.8) ** 2)); // frisado da vedação
    if (s < 1.5) r -= 1.5 - s;
    if (H - s < 2.6) r -= (2.6 - (H - s)) * 0.75;
    profile.push([r, z0 + s]);
  }
  put(k, lathe(profile, 'z', 56), material('#ffffff', 'gloss', { map, roughness: 0.34 }), { to: g });
  const top = texture('ele-top', 256, 256, (ctx) => {
    ctx.fillStyle = '#c6cbd1';
    ctx.fillRect(0, 0, 256, 256);
    for (let r = 4; r < 128; r += 3) {
      ctx.strokeStyle = r % 6 ? '#ffffff30' : '#00000018';
      ctx.beginPath();
      ctx.arc(128, 128, r, 0, TAU);
      ctx.stroke();
    }
    ctx.lineCap = 'round';
    for (const [color_, width, off] of [
      ['#ffffffd0', 5, 3],
      ['#555c66', 6, 0],
    ]) {
      ctx.strokeStyle = color_;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (const a of [-PI / 2, PI / 6, (5 * PI) / 6]) {
        ctx.moveTo(128 + off, 128 + off);
        ctx.lineTo(128 + off + Math.cos(a) * 92, 128 + off + Math.sin(a) * 92);
      }
      ctx.stroke();
    }
  });
  put(k, new T.CircleGeometry(R - 1.9, 48), material('#ffffff', 'metal', { map: top, roughness: 0.38 }), {
    at: [0, 0, z0 + H - 0.5],
    to: g,
  });
  put(k, new T.TorusGeometry(R - 2.3, 0.9, 8, 48), material('#cfd4da', 'metal'), { at: [0, 0, z0 + H - 0.3], to: g });
  put(k, cyl(R - 2.5, 2), material('#22242a', 'rubber'), { at: [0, 0, z0 + 0.5], to: g });
  if (shadow) contactShadow(k, R * 1.8, R * 1.8, { to: g });
  return g;
}

/** Código de três dígitos em pF: 100 nF → "104". */
export function capCode(farads) {
  const pF = farads * 1e12;
  if (pF < 10) return String(Number(pF.toPrecision(2))).replace('.', 'R');
  if (pF < 100) return String(Math.round(pF));
  let e = Math.floor(Math.log10(pF) + 1e-9) - 1,
    d = Math.round(pF / 10 ** e);
  if (d === 100) {
    d = 10;
    e++;
  }
  return `${d}${e}`;
}

/** Cerâmico de disco, em pé, com o código impresso na frente. Terminais em x = ±span/2. */
export function ceramicCap(k, { farads = 100e-9, volts = 50, span = 100, at, to, shadow = true } = {}) {
  const g = group(k, at, to);
  const R = 16,
    half = 4.5,
    z = 30;
  for (const s of [-1, 1])
    leg(
      k,
      [
        [(s * span) / 2, 0, 4],
        [s * 13, 0, 10],
        [s * 6, 0, 14],
        [s * 6, 0, z - R * 0.6],
      ],
      { to: g, radius: 1.2 },
    );
  const profile = [[0.1, -half]];
  for (let i = 0; i <= 10; i++) {
    const a = -PI / 2 + (i / 10) * PI;
    profile.push([R - half + Math.cos(a) * half, Math.sin(a) * half]);
  }
  profile.push([0.1, half]);
  const mat = material('#cf7d24', 'ceramic');
  put(k, lathe(profile, 'y', 48), mat, { at: [0, 0, z], to: g });
  for (const s of [-1, 1]) put(k, sphere(3.6, 16).scale(1, 0.9, 1.9), mat, { at: [s * 6, 0, z - R + 2], to: g });
  const code = capCode(farads);
  decal(k, `cer:${code}:${volts}`, 22, 17, printed([code, `${volts}V`], { color: '#2b1606' }), {
    at: [0, -half - 0.15, z + 1],
    to: g,
    face: 'front',
  });
  if (shadow) contactShadow(k, R * 1.8, 12, { to: g });
  return g;
}

/** Poliéster encapsulado (caixa). Terminais em x = ±span/2. */
export function filmCap(
  k,
  { farads = 220e-9, volts = 250, span = 100, color = '#a8281f', at, to, shadow = true } = {},
) {
  const g = group(k, at, to);
  const W = 38,
    D = 17,
    H = 28,
    z0 = 9;
  for (const s of [-1, 1])
    leg(
      k,
      [
        [(s * span) / 2, 0, 4],
        [s * 13, 0, z0],
        [s * 13, 0, z0 + 2],
      ],
      { lift: z0, to: g, radius: 1.2, bend: 3 },
    );
  put(k, rbox(W, D, H, 5), material(color, 'gloss'), { at: [0, 0, z0 + H / 2], to: g });
  const lines = [`${capCode(farads)}J`, `${volts}V~  MKT`];
  decal(k, 'film:' + lines.join() + color, W - 8, H - 10, printed(lines, { color: '#f6e9d8' }), {
    at: [0, -D / 2 - 0.15, z0 + H / 2],
    to: g,
    face: 'front',
  });
  if (shadow) contactShadow(k, W, D, { to: g });
  return g;
}

/* ================= Indutor ================= */

/** Indutor toroidal: núcleo pintado e enrolamento de cobre esmaltado. Terminais em x = ±span/2. */
export function toroid(k, { turns = 24, span = 100, core = '#d9c53a', at, to, shadow = true } = {}) {
  const g = group(k, at, to);
  const R = 24,
    r = 8,
    wire = 1.6,
    w = r + wire * 0.8,
    z = w + wire + 2;
  const ring = new T.TorusGeometry(R, r, 20, 72);
  put(k, ring, material(core, 'paint', { roughness: 0.5 }), { at: [0, 0, z], to: g });
  const n = clamp(Math.round(turns), 6, 34),
    gap = 0.9, // abertura na frente, entre as duas pontas
    a0 = -PI / 2 + gap / 2,
    sweep = TAU - gap;
  const points = [];
  for (let i = 0; i <= n * 16; i++) {
    const t = i / (n * 16),
      phi = a0 + t * sweep,
      psi = t * n * TAU + PI;
    const rho = R + w * Math.cos(psi);
    points.push(new T.Vector3(rho * Math.cos(phi), rho * Math.sin(phi), z + w * Math.sin(psi)));
  }
  const enamel = material('#b8602a', 'enamel');
  put(k, new T.TubeGeometry(new T.CatmullRomCurve3(points), n * 26, wire, 8), enamel, { to: g });
  for (const [end, s] of [
    [points[0], 1],
    [points.at(-1), -1],
  ]) {
    const p = end.toArray();
    // A ponta que começa em a0 está à direita da abertura.
    leg(k, [[(s * span) / 2, 0, 4], [p[0] + s * 3, p[1] - 8, 9], p], {
      lift: 9,
      to: g,
      radius: wire,
      color: '#b8602a',
      bend: 7,
    });
  }
  if (shadow) contactShadow(k, (R + r) * 1.8, (R + r) * 1.8, { to: g });
  return g;
}

/* ================= Diodos e LED ================= */

/**
 * Diodo axial; ânodo em x = −span/2, cátodo (anel) em +span/2.
 * kind: 'rectifier' (epóxi preto) | 'signal' (vidro, 1N4148) | 'zener'.
 */
export function diode(k, { kind = 'rectifier', label, span = 100, at, to, shadow = true } = {}) {
  const g = group(k, at, to);
  const glass = kind !== 'rectifier';
  const L = glass ? 30 : 42,
    R = glass ? 7.5 : 10.5,
    z = R + 6;
  const text = label ?? (kind === 'signal' ? '4148' : kind === 'zener' ? '5V1' : '1N4007');
  for (const s of [-1, 1])
    leg(
      k,
      [
        [(s * span) / 2, 0, 4],
        [s * (L / 2 - 2), 0, z],
      ],
      { lift: z, to: g, radius: glass ? 1.1 : 1.6, bend: 6 },
    );
  const base = glass ? '#e0671c' : '#1b1c20',
    band = glass ? '#141416' : '#c4c9ce',
    ink = glass ? '#1b0c02' : '#c9ced4';
  const map = texture(`diode:${kind}:${text}`, 512, 384, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = band;
    ctx.fillRect(0, h * (1 - 0.87), w, h * 0.13); // perto do cátodo (+x)
    // Texto ao longo do eixo, virado para a frente e um pouco para cima.
    ctx.translate(w * 0.17, h * 0.6);
    ctx.rotate(-PI / 2);
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 62px ui-monospace, monospace';
    ctx.scale((h * 0.5) / Math.max(1, ctx.measureText(text).width), 1);
    ctx.fillText(text, 0, 0);
  });
  const profile = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40,
      edge = Math.min(t, 1 - t) * L;
    profile.push([edge < 2.5 ? Math.max(1.4, R * Math.sqrt(1 - (1 - edge / 2.5) ** 2)) : R, -L / 2 + t * L]);
  }
  const mat = glass
    ? material('#ffffff', 'gloss', { map, transparent: true, opacity: 0.8, roughness: 0.08, clearcoat: 1 })
    : material('#ffffff', 'epoxy', { map });
  if (glass) {
    put(k, cyl(3.4, 7, { axis: 'x' }), material('#8b939c', 'metal'), { at: [0, 0, z], to: g });
    for (const s of [-1, 1])
      put(k, cyl(2.6, L / 2 - 4, { axis: 'x' }), material('#b9a18a', 'metal'), { at: [(s * L) / 4, 0, z], to: g });
  }
  const body = put(k, lathe(profile, 'x', 48), mat, { at: [0, 0, z], to: g });
  body.castShadow = true;
  if (shadow) contactShadow(k, L, R * 1.7, { to: g });
  return g;
}

export const LED_COLORS = {
  red: '#ff2b1f',
  green: '#16d24a',
  blue: '#2568ff',
  yellow: '#ffc30f',
  orange: '#ff7a12',
  white: '#eef4ff',
};

/**
 * LED de 5 mm com cúpula translúcida, bigorna interna e halo. Ânodo em x = −span/2, cátodo (chanfro) em +span/2.
 * `.set(amperes)` acende conforme a corrente (imax = brilho total).
 */
export function led(k, { color = 'red', current = 0, imax = 0.02, span = 100, at, to, shadow = true } = {}) {
  const g = group(k, at, to);
  const hue = LED_COLORS[color] ?? color;
  const R = 13,
    z0 = 11,
    H = 20;
  for (const s of [-1, 1])
    leg(
      k,
      [
        [(s * span) / 2, 0, 4],
        [s * 6, 0, 9],
        [s * 6, 0, z0 + 2],
      ],
      { lift: 9, to: g, radius: 1.2, bend: 3 },
    );
  const shell = (opacity) =>
    material(hue, 'gloss', {
      transparent: true,
      opacity,
      depthWrite: false,
      roughness: 0.06,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.1,
      emissive: new T.Color(hue),
      emissiveIntensity: 0,
    });
  // Aba com chanfro do lado do cátodo.
  const flat = Math.acos(0.86);
  const outline = new T.Shape();
  outline.absarc(0, 0, R * 1.16, flat * 0.9, TAU - flat * 0.9, false);
  const rimMat = shell(0.82);
  put(k, new T.ExtrudeGeometry(outline, { depth: 3.6, bevelEnabled: false, curveSegments: 40 }), rimMat, {
    at: [0, 0, z0],
    to: g,
  });
  const profile = [
    [R, z0 + 3.6],
    [R, z0 + H],
  ];
  for (let i = 1; i <= 12; i++) {
    const a = (i / 12) * (PI / 2);
    profile.push([Math.max(0.05, R * Math.cos(a)), z0 + H + R * Math.sin(a)]);
  }
  // Interior: hastes, bigorna com refletor, pastilha e fio de ouro.
  const inner = material('#c7ccd2', 'metal');
  put(k, rbox(2.4, 3, 13, 0.6), inner, { at: [-5, 0, z0 + 10], to: g });
  put(k, rbox(2.4, 3, 9, 0.6), inner, { at: [5, 0, z0 + 8], to: g });
  put(k, cyl(3.2, 7, { top: 6, sides: 24 }), inner, { at: [3, 0, z0 + 15], to: g });
  const die = put(k, rbox(3.4, 3.4, 1.8, 0.3), new T.MeshBasicMaterial({ color: '#4a4f57' }), {
    at: [3, 0, z0 + 19.2],
    to: g,
  });
  lead(
    k,
    [
      [-5, 0, z0 + 16.5],
      [-2, 0, z0 + 23],
      [3, 0, z0 + 20],
    ],
    { to: g, radius: 0.35, color: '#e0b84a', bend: 4 },
  );
  const domeMat = shell(0.52);
  const dome = put(k, lathe(profile, 'z', 48), domeMat, { to: g });
  dome.renderOrder = 2;
  const halo = glow(k, { at: [0, 0, z0 + H], to: g, color: hue, size: R * 7, level: 0 });
  const spill = new T.Mesh(
    new T.PlaneGeometry(R * 9, R * 9),
    new T.MeshBasicMaterial({
      map: radial('spill', [
        [0, '#ffffffaa'],
        [0.4, '#ffffff50'],
        [1, '#ffffff00'],
      ]),
      color: hue,
      transparent: true,
      depthWrite: false,
    }),
  );
  unoutlined(spill).userData.effect = true;
  spill.position.z = 0.6;
  spill.raycast = noRaycast;
  g.add(spill);
  const off = new T.Color('#4a4f57'),
    hot = new T.Color(hue).lerp(new T.Color('#ffffff'), 0.75);
  g.set = (amperes) => {
    const b = amperes > imax * 0.004 ? clamp((amperes / imax) ** 0.55, 0, 1) : 0;
    domeMat.emissiveIntensity = rimMat.emissiveIntensity = b * 0.9;
    domeMat.opacity = 0.52 + 0.18 * b;
    die.material.color.copy(off).lerp(hot, Math.min(1, b * 1.6));
    halo.set(b * 0.9);
    spill.material.opacity = b * 0.7;
    spill.visible = b > 0.01;
  };
  g.set(current);
  if (shadow) contactShadow(k, R * 1.9, R * 1.9, { to: g });
  return g;
}

/* ================= Transistores e circuitos integrados ================= */

/**
 * TO-92: corpo em D com a face plana para a frente. terminals: três pontos, na ordem dos pinos
 * (esquerda, meio, direita, vistos de frente).
 */
export function to92(
  k,
  {
    label = ['BC547', 'B'],
    terminals = [
      [-25, 0, 4],
      [0, 0, 4],
      [25, 0, 4],
    ],
    at,
    to,
    shadow = true,
  } = {},
) {
  const g = group(k, at, to);
  const R = 15,
    flat = -5,
    z0 = 19,
    H = 27;
  terminals.forEach((p, i) => {
    const x = (i - 1) * 7.5;
    leg(k, [p, [x, 0, 16], [x, 0, z0 + 2]], { to: g, radius: 1.2 });
  });
  const a = Math.asin(flat / R);
  const outline = new T.Shape();
  outline.absarc(0, 0, R, a, PI - a, false);
  put(
    k,
    new T.ExtrudeGeometry(outline, {
      depth: H - 2,
      bevelEnabled: true,
      bevelSize: 0.8,
      bevelOffset: -0.8,
      bevelThickness: 1,
      curveSegments: 40,
    }),
    material(COLORS.epoxy, 'epoxy'),
    { at: [0, 0, z0 + 1], to: g },
  );
  const lines = [].concat(label);
  decal(k, 'to92:' + lines.join(), 23, H - 5, printed(lines), {
    at: [0, flat - 0.15, z0 + H / 2],
    to: g,
    face: 'front',
  });
  if (shadow) contactShadow(k, R * 1.7, R, { to: g });
  return g;
}

/**
 * TO-220 com aba furada e, opcionalmente, dissipador aletado atrás. terminals: três pontos na ordem dos pinos.
 */
export function to220(
  k,
  {
    label = ['LM7805', 'NW 2652'],
    terminals = [
      [-25, 0, 4],
      [0, 0, 4],
      [25, 0, 4],
    ],
    heatsink = true,
    at,
    to,
    shadow = true,
  } = {},
) {
  const g = group(k, at, to);
  const W = 42,
    D = 17,
    H = 38,
    z0 = 19;
  terminals.forEach((p, i) => {
    const x = (i - 1) * 12;
    leg(k, [p, [x, 0, 15], [x, 0, z0 + 2]], { to: g, radius: 1.7 });
    put(k, rbox(5.5, 3, 8, 0.5), material(COLORS.lead, 'metal'), { at: [x, 0, z0 - 3], to: g });
  });
  put(k, rbox(W, D, H, 1.5), material(COLORS.epoxy, 'epoxy'), { at: [0, 0, z0 + H / 2], to: g });
  const tab = new T.Shape();
  const top = H + 26;
  tab.moveTo(-W / 2, 0);
  tab.lineTo(W / 2, 0);
  tab.lineTo(W / 2, top - 4);
  tab.lineTo(W / 2 - 4, top);
  tab.lineTo(-W / 2 + 4, top);
  tab.lineTo(-W / 2, top - 4);
  tab.closePath();
  const hole = new T.Path();
  hole.absarc(0, H + 13, 7, 0, TAU, true);
  tab.holes.push(hole);
  const tabGeometry = new T.ExtrudeGeometry(tab, { depth: 5, bevelEnabled: false });
  tabGeometry.rotateX(PI / 2);
  put(k, tabGeometry, material('#c3c9d0', 'metal', { roughness: 0.3 }), { at: [0, D / 2 + 4, z0], to: g });
  const lines = [].concat(label);
  decal(k, 'to220:' + lines.join(), W - 6, H - 8, printed(lines), {
    at: [0, -D / 2 - 0.15, z0 + H / 2],
    to: g,
    face: 'front',
  });
  if (heatsink) {
    const alu = () => material('#2a2e36', 'brushed', { metalness: 0.7, roughness: 0.6 });
    const y = D / 2 + 7;
    put(k, rbox(72, 6, 70, 1), alu(), { at: [0, y, z0 + 35 + 5], to: g });
    for (let i = 0; i < 8; i++) put(k, rbox(3.6, 24, 70, 1), alu(), { at: [-34.2 + i * 9.77, y + 14, z0 + 40], to: g });
    // Parafuso que prende a aba ao dissipador.
    put(k, cyl(8.5, 3, { axis: 'y' }), material('#d8dde2', 'chrome'), { at: [0, D / 2 - 2, z0 + H + 13], to: g });
    for (const rot of [0, PI / 2])
      put(k, rbox(10, 1, 1.8, 0.3), material('#4b525c', 'metal'), {
        at: [0, D / 2 - 3.6, z0 + H + 13],
        rot: [0, rot + 0.5, 0],
        to: g,
      });
  }
  if (shadow) contactShadow(k, heatsink ? 72 : W, heatsink ? 48 : D, { at: [0, heatsink ? 12 : 0, 0], to: g });
  return g;
}

/**
 * Posições dos pinos de um DIP, pino 1 à frente à esquerda, numeração anti-horária vista de cima.
 * Devolve [[x, y, 4], …] para usar nos terminais do circuito. O padrão cai nos furos da protoboard, a cavalo no canal.
 */
export function dipPins(pins = 8, { pitch = 12.5, row = 18.75 } = {}) {
  const n = pins / 2,
    x0 = -Math.floor((n - 1) / 2) * pitch;
  return Array.from({ length: pins }, (_, i) =>
    i < n ? [x0 + i * pitch, -row, 4] : [x0 + (pins - 1 - i) * pitch, row, 4],
  );
}

/**
 * Circuito integrado DIP-8/14/16 com inscrição, chanfro e ponto do pino 1. `names` (pino 1 primeiro) imprime
 * a pinagem no topo, cada nome ao lado do seu pino.
 */
export function dip(
  k,
  { pins = 8, label = ['NE555P', 'NW 2652'], names, pitch = 12.5, row = 18.75, at, to, shadow = true } = {},
) {
  const g = group(k, at, to);
  const points = dipPins(pins, { pitch, row });
  const first = points[0][0],
    last = points[pins / 2 - 1][0],
    cx = (first + last) / 2,
    W = last - first + pitch * 0.92,
    D = row * 1.5,
    z0 = 8,
    H = 14;
  const tin = () => material('#c5ccd4', 'metal', { roughness: 0.3 });
  for (const [x, y] of points) {
    const s = Math.sign(y);
    put(k, rbox(5, row - D / 2 + 1.6, 1.8, 0.4), tin(), { at: [x, s * ((row + D / 2) / 2 - 0.4), 15], to: g });
    put(k, rbox(5, 1.8, 10, 0.4), tin(), { at: [x, y, 10.6], to: g });
    lead(
      k,
      [
        [x, y, 7],
        [x, y, 0.6],
      ],
      { to: g, radius: 1.2 },
    );
  }
  put(k, rbox(W, D, H, 1.5), material(COLORS.epoxy, 'epoxy'), { at: [cx, 0, z0 + H / 2], to: g });
  const top = z0 + H + 0.15,
    lines = [].concat(label);
  decal(
    k,
    `dip:${pins}:${lines.join()}:${names?.join() ?? ''}`,
    W,
    D,
    (ctx, w, h) => {
      const px = w / W;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#c9ced4';
      ctx.textAlign = 'center';
      // Nome do chip na faixa do meio (ou no topo todo, sem pinagem).
      const room = (names ? D * 0.3 : D * 0.7) * px,
        step = room / (names ? 1 : lines.length);
      (names ? lines.slice(0, 1) : lines).forEach((line, i) => {
        ctx.font = `700 ${step * 0.85}px ui-monospace, "DejaVu Sans Mono", monospace`;
        ctx.fillText(line, w / 2 + 2 * px, h / 2 - room / 2 + step * (i + 0.5), w - 12 * px);
      });
      names?.forEach((name, i) => {
        const [x, y] = points[i];
        ctx.save();
        ctx.translate((x - cx + W / 2) * px, y > 0 ? 1 * px : h - 1 * px);
        ctx.rotate(-PI / 2);
        ctx.textAlign = y > 0 ? 'right' : 'left';
        ctx.font = `700 ${4.6 * px}px system-ui, sans-serif`;
        ctx.fillStyle = '#eef1f5';
        ctx.fillText(name, 0, 0, D * 0.34 * px);
        ctx.restore();
      });
      // Meia-lua na ponta esquerda e ponto do pino 1.
      ctx.strokeStyle = '#ffffff70';
      ctx.lineWidth = 0.6 * px;
      ctx.beginPath();
      ctx.arc(0, h / 2, 3.6 * px, -PI / 2, PI / 2);
      ctx.stroke();
      ctx.fillStyle = '#c9ced4';
      ctx.beginPath();
      ctx.arc(5 * px, h / 2 + 5.5 * px, 1.3 * px, 0, TAU);
      ctx.fill();
    },
    { at: [cx, 0, top], to: g, density: 10 },
  );
  if (shadow) contactShadow(k, W, D, { at: [cx, 0, 0], to: g });
  return g;
}

/* ================= Bornes, plugues e cabos ================= */

export const WIRE_COLORS = {
  red: '#d42a25',
  black: '#1b1d22',
  blue: '#1f57c9',
  green: '#178a4c',
  yellow: '#eeb215',
  white: '#e8eaee',
  orange: '#e86a14',
};

/** Borne banana fêmea voltado para a frente (−Y); o furo fica no ponto do terminal `at`. */
export function bananaJack(k, { at = [0, 0, 4], color = 'red', to } = {}) {
  const g = group(k, at, to);
  const plastic = material(WIRE_COLORS[color] ?? color, 'gloss');
  put(k, cyl(10, 3, { axis: 'y', sides: 6 }), material('#c9ced5', 'chrome'), { at: [0, 5.5, 0], to: g });
  put(k, cyl(8.4, 6, { axis: 'y' }), plastic, { at: [0, 2, 0], to: g });
  put(k, new T.TorusGeometry(6.4, 1.9, 12, 40).rotateX(PI / 2), plastic, { at: [0, -1, 0], to: g });
  put(k, new T.TorusGeometry(3.7, 1.1, 10, 32).rotateX(PI / 2), material('#d8dde3', 'chrome'), {
    at: [0, -1.4, 0],
    to: g,
  });
  put(k, new T.CircleGeometry(3.4, 28).rotateX(PI / 2), new T.MeshBasicMaterial({ color: '#07080a' }), {
    at: [0, -1.3, 0],
    to: g,
    shadow: false,
  });
  return g;
}

/**
 * Cabo flexível de `from` a `to`. ends: 'pin' (ponta estanhada) | 'plug' (plugue banana em pé) | 'none'.
 * `.place(from, to)` refaz o traçado. rise: altura do arco.
 */
export function wire(
  k,
  {
    from = [-50, 0, 4],
    to: end = [50, 0, 4],
    color = 'red',
    radius = 2.8,
    rise,
    ends = 'pin',
    parent,
    bow = 0.07,
  } = {},
) {
  const g = group(k, undefined, parent);
  const pvc = material(WIRE_COLORS[color] ?? color, 'gloss', { roughness: 0.38, clearcoat: 0.55 });
  const cable = put(k, new T.BufferGeometry(), pvc, { to: g });
  const terminals = [0, 1].map(() => {
    const t = group(k, undefined, g);
    if (ends === 'pin') {
      // Jumper: pino que entra no furo e capa preta que encaixa nele.
      put(k, cyl(1.2, 9), material('#c5ccd4', 'metal'), { at: [0, 0, 1], to: t });
      put(k, rbox(6, 6, 9, 0.8), material('#17181d', 'plastic'), { at: [0, 0, 9.5], to: t });
    } else if (ends === 'plug') {
      put(k, cyl(3.2, 8), material('#d8dde3', 'chrome'), { at: [0, 0, 3], to: t });
      put(k, cyl(6.5, 22, { top: 5.4 }), material(WIRE_COLORS[color] ?? color, 'gloss'), { at: [0, 0, 18], to: t });
      for (let i = 0; i < 4; i++)
        put(k, new T.TorusGeometry(6.4, 0.8, 8, 32), material(WIRE_COLORS[color] ?? color, 'plastic'), {
          at: [0, 0, 10 + i * 3.4],
          to: t,
        });
    }
    return t;
  });
  g.place = (a, b) => {
    const p = v3(a),
      q = v3(b),
      span = p.distanceTo(q),
      h = rise ?? clamp(span * 0.22, ends === 'pin' ? 10 : 20, ends === 'pin' ? 55 : 80),
      stem = ends === 'plug' ? 27 : ends === 'pin' ? 14 : 0;
    const side = new T.Vector3(p.y - q.y, q.x - p.x, 0).multiplyScalar(bow);
    const start = p.clone().add(new T.Vector3(0, 0, stem)),
      stop = q.clone().add(new T.Vector3(0, 0, stem));
    const c1 = start
        .clone()
        .add(new T.Vector3(0, 0, h))
        .addScaledVector(q.clone().sub(p), 0.08)
        .add(side),
      c2 = stop
        .clone()
        .add(new T.Vector3(0, 0, h))
        .addScaledVector(p.clone().sub(q), 0.08)
        .add(side);
    cable.geometry.dispose();
    cable.geometry = new T.TubeGeometry(
      new T.CubicBezierCurve3(start, c1, c2, stop),
      clamp(Math.round(span / 3), 32, 120),
      radius,
      12,
    );
    terminals[0].position.copy(p);
    terminals[1].position.copy(q);
  };
  g.place(from, end);
  return g;
}

/* ================= Controles ================= */

/** Orienta um grupo montado com o eixo em +Z para a face frontal (−Y). */
function facing(k, at, to, axis) {
  const g = group(k, at, to);
  if (axis === 'y') g.rotation.x = PI / 2;
  return g;
}

/**
 * Botão giratório serrilhado com escala de 270°. value de 0 a 1; `.set(fração)`.
 * axis 'y' (painel frontal) ou 'z' (sobre a bancada). labels: textos distribuídos na escala.
 */
export function knob(
  k,
  { at, to, r = 18, value = 0.5, axis = 'y', color = '#23262d', scale = true, labels = [], ink = '#232a36' } = {},
) {
  const g = facing(k, at, to, axis);
  if (scale) {
    const size = r * 3.8;
    decal(
      k,
      `dial:${r}:${labels.join()}:${ink}`,
      size,
      size,
      (ctx, W) => {
        const c = W / 2,
          px = W / size;
        ctx.strokeStyle = ctx.fillStyle = ink;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 ${r * 0.27 * px}px system-ui, sans-serif`;
        for (let i = 0; i <= 20; i++) {
          const a = PI * 0.75 + (i / 20) * PI * 1.5,
            long = i % 5 ? r * 1.3 : r * 1.42;
          ctx.lineWidth = (i % 5 ? 0.6 : 1.1) * px;
          ctx.beginPath();
          ctx.moveTo(c + Math.cos(a) * r * 1.18 * px, c + Math.sin(a) * r * 1.18 * px);
          ctx.lineTo(c + Math.cos(a) * long * px, c + Math.sin(a) * long * px);
          ctx.stroke();
        }
        labels.forEach((text, i) => {
          const a = PI * 0.75 + (i / Math.max(1, labels.length - 1)) * PI * 1.5;
          ctx.fillText(text, c + Math.cos(a) * r * 1.67 * px, c + Math.sin(a) * r * 1.67 * px);
        });
      },
      { at: [0, 0, 0.3], to: g },
    );
  }
  const turn = group(k, undefined, g);
  put(k, cyl(r * 1.05, r * 0.16), material(color, 'plastic'), { at: [0, 0, r * 0.08], to: turn });
  const body = cyl(r * 0.9, r * 0.8, { sides: 144, top: r * 0.84 });
  const p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      rho = Math.hypot(x, y);
    if (rho < r * 0.5) continue;
    const ridge = 1 + 0.035 * Math.sign(Math.cos(Math.atan2(y, x) * 36));
    p.setXY(i, x * ridge, y * ridge);
  }
  body.computeVertexNormals();
  put(k, body, material(color, 'plastic', { flatShading: true }), { at: [0, 0, r * 0.56], to: turn });
  put(k, cyl(r * 0.66, r * 0.12), material('#d5d9df', 'brushed'), { at: [0, 0, r * 1.0], to: turn });
  put(k, rbox(r * 0.12, r * 0.55, r * 0.08, 0.2), material('#161a20', 'plastic'), {
    at: [0, r * 0.38, r * 1.07],
    to: turn,
  });
  put(k, rbox(r * 0.12, r * 0.3, r * 0.2, 0.2), material('#f4f6f9', 'plastic'), {
    at: [0, r * 0.82, r * 0.93],
    to: turn,
  });
  g.set = (x) => (turn.rotation.z = (135 - 270 * clamp(x, 0, 1)) * (PI / 180));
  g.set(value);
  return g;
}

/** Chave de alavanca. Ligada inclina para +X (axis 'z') ou para cima (axis 'y'). `.set(boolean)`. */
export function toggleSwitch(k, { at, to, on = false, axis = 'z' } = {}) {
  const g = facing(k, at, to, axis);
  const chrome = () => material('#d5dae0', 'chrome');
  put(k, cyl(12, 2), chrome(), { at: [0, 0, 1], to: g });
  put(k, cyl(9.5, 5, { sides: 6 }), chrome(), { at: [0, 0, 4], to: g });
  put(k, cyl(6, 8), material('#aab2bc', 'metal', { roughness: 0.45 }), { at: [0, 0, 8], to: g });
  const lever = group(k, [0, 0, 9], g);
  put(k, cyl(2.8, 22, { top: 3.8 }), chrome(), { at: [0, 0, 12], to: lever });
  put(k, sphere(4.2), chrome(), { at: [0, 0, 23], to: lever });
  g.set = (state) => {
    lever.rotation.set(axis === 'y' ? (state ? -0.42 : 0.42) : 0, axis === 'y' ? 0 : state ? 0.42 : -0.42, 0);
  };
  g.set(on);
  return g;
}

/** Botão de pressão. `.set(apertado)`. */
export function pushButton(k, { at, to, pressed = false, color = 'red', axis = 'z', r = 11 } = {}) {
  const g = facing(k, at, to, axis);
  put(k, cyl(r * 1.4, 5), material('#2a2e36', 'plastic'), { at: [0, 0, 2.5], to: g });
  put(k, new T.TorusGeometry(r * 1.12, 1.6, 10, 40), material('#d5dae0', 'chrome'), { at: [0, 0, 5], to: g });
  const cap = group(k, undefined, g);
  const paint = material(WIRE_COLORS[color] ?? color, 'gloss');
  put(
    k,
    lathe(
      [
        [r, 3],
        [r, 10],
        [r * 0.9, 12],
        [r * 0.55, 12.8],
        [0.05, 12.4],
      ],
      'z',
      40,
    ),
    paint,
    { to: cap },
  );
  g.set = (down) => (cap.position.z = down ? -4 : 0);
  g.set(pressed);
  return g;
}

/** Chave faca didática em base de porcelana. Terminais em x = ±span/2, z = 4. `.set(fechada)`. */
export function knifeSwitch(k, { at, to, closed = false, span = 100, shadow = true } = {}) {
  const g = group(k, at, to);
  const brass = () => material('#d6a93f', 'metal', { roughness: 0.3 });
  put(k, rbox(span + 30, 44, 8, 3), material('#cbc8bd', 'ceramic'), { at: [0, 0, 4], to: g });
  const hinge = 30;
  for (const s of [-1, 1]) {
    put(k, rbox(24, 14, 1.6, 0.6), brass(), { at: [s * (span / 2 - 9), 0, 8.6], to: g });
    put(k, cyl(6, 4), brass(), { at: [(s * span) / 2, 0, 11], to: g });
    put(k, rbox(9, 1.8, 1.4, 0.3), material('#6b531c', 'metal'), {
      at: [(s * span) / 2, 0, 13.2],
      rot: [0, 0, 0.6],
      to: g,
    });
    for (const y of [-3.6, 3.6]) put(k, rbox(10, 2.4, 14, 0.8), brass(), { at: [s * hinge, y, 15], to: g });
  }
  put(k, cyl(2.6, 14, { axis: 'y' }), material('#d5dae0', 'chrome'), { at: [-hinge, 0, 18], to: g });
  const blade = group(k, [-hinge, 0, 18], g);
  put(k, rbox(hinge * 2 + 9, 4, 7, 1), material('#c8763f', 'metal'), { at: [hinge + 2, 0, 0], to: blade });
  put(k, cyl(3, 6), material('#2a2e36', 'plastic'), { at: [hinge * 2 + 3, 0, 5], to: blade });
  put(
    k,
    lathe(
      [
        [3, 0],
        [6, 5],
        [7, 14],
        [5, 20],
        [0.05, 21],
      ],
      'z',
      32,
    ),
    material('#c32b24', 'gloss'),
    {
      at: [hinge * 2 + 3, 0, 6],
      to: blade,
    },
  );
  g.set = (state) => (blade.rotation.y = state ? 0 : -0.85);
  g.set(closed);
  if (shadow) contactShadow(k, span + 30, 44, { to: g });
  return g;
}

/* ================= Telas ================= */

function screenPlane(k, w, h, density, { at, to, face = 'front' }) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * density);
  canvas.height = Math.round(h * density);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  const geometry = new T.PlaneGeometry(w, h);
  if (face === 'front') geometry.rotateX(PI / 2);
  const node = put(k, geometry, new T.MeshBasicMaterial({ map }), { at, to, shadow: false });
  // Raster na CPU: tela redesenhada sobe muito mais rápido para a textura (ver canvasTexture no kit).
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return { node, ctx, map, W: canvas.width, H: canvas.height };
}
/** Moldura preta em volta de uma tela frontal. */
function bezel(k, g, w, h, margin, color = '#14161b') {
  const t = margin;
  const mat = () => material(color, 'plastic');
  for (const s of [-1, 1]) {
    put(k, rbox(w + 2 * t, 5, t, 1.4), mat(), { at: [0, 0, s * (h / 2 + t / 2)], to: g });
    put(k, rbox(t, 5, h, 1.4), mat(), { at: [s * (w / 2 + t / 2), 0, 0], to: g });
  }
}
function reflection(ctx, W, H, strength = 0.09) {
  const g = ctx.createLinearGradient(0, 0, W * 0.6, H);
  g.addColorStop(0, `rgba(255,255,255,${strength})`);
  g.addColorStop(0.42, `rgba(255,255,255,${strength * 0.35})`);
  g.addColorStop(0.43, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}
function inner(ctx, W, H, color) {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = H * 0.12;
  ctx.lineWidth = H * 0.08;
  ctx.strokeStyle = color;
  ctx.strokeRect(-H * 0.04, -H * 0.04, W + H * 0.08, H + H * 0.08);
  ctx.restore();
}

const SEGMENTS = {
  0: 'abcdef',
  1: 'bc',
  2: 'abged',
  3: 'abgcd',
  4: 'fgbc',
  5: 'afgcd',
  6: 'afgedc',
  7: 'abc',
  8: 'abcdefg',
  9: 'abcdfg',
  '-': 'g',
  ' ': '',
  O: 'abcdef',
  L: 'def',
};
/** Dígitos de sete segmentos no canvas, de (x, y) = canto superior esquerdo. Aceita ponto/vírgula. Devolve a largura. */
export function sevenSegment(ctx, text, x, y, h, { color = '#ff4032', off = '#ffffff12', glow = true } = {}) {
  const w = h * 0.52,
    t = h * 0.11,
    step = w + h * 0.22;
  const seg = {
    a: [t / 2, 0, w - t / 2, 0],
    b: [w, t / 2, w, h / 2 - t / 2],
    c: [w, h / 2 + t / 2, w, h - t / 2],
    d: [t / 2, h, w - t / 2, h],
    e: [0, h / 2 + t / 2, 0, h - t / 2],
    f: [0, t / 2, 0, h / 2 - t / 2],
    g: [t / 2, h / 2, w - t / 2, h / 2],
  };
  let cx = x;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = t;
  for (const ch of String(text)) {
    if (ch === '.' || ch === ',') {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(cx - h * 0.1, y + h, t * 0.65, 0, TAU);
      ctx.fill();
      continue;
    }
    const lit = SEGMENTS[ch.toUpperCase()] ?? '';
    for (const [name, [x1, y1, x2, y2]] of Object.entries(seg)) {
      const on = lit.includes(name);
      ctx.strokeStyle = on ? color : off;
      ctx.shadowColor = color;
      ctx.shadowBlur = on && glow ? t * 1.6 : 0;
      // inclinação leve dos displays reais
      const slant = (yy) => (h - yy) * 0.07;
      ctx.beginPath();
      ctx.moveTo(cx + x1 + slant(y1), y + y1);
      ctx.lineTo(cx + x2 + slant(y2), y + y2);
      ctx.stroke();
    }
    cx += step;
  }
  ctx.restore();
  return cx - x;
}

const LCD_STYLES = {
  green: { back: ['#a9cf6a', '#8fb956'], ink: '#16260c', ghost: '#16260c0d' },
  blue: { back: ['#2f6fe0', '#1c4fb8'], ink: '#eef6ff', ghost: '#ffffff0d' },
  grey: { back: ['#c3ccc0', '#aab5a8'], ink: '#1b211c', ghost: '#0000000b' },
};
/**
 * Display em pé (olha para −Y) com moldura. style: 'green' | 'blue' | 'grey' | 'led' (sete segmentos vermelhos).
 * lines: texto(s); em 'led' só dígitos, ponto, '-'. `.write(lines)` atualiza (só redesenha se mudar).
 */
export function lcd(k, { w = 100, h = 40, at, to, lines = [''], style = 'green', frame = 5 } = {}) {
  const g = group(k, at, to);
  const screen = screenPlane(k, w, h, Math.min(8, 640 / w), { to: g, at: [0, -1.6, 0] });
  const { ctx, map, W, H } = screen;
  if (frame) bezel(k, g, w, h, frame);
  let last;
  g.write = (value) => {
    const list = [].concat(value).map(String),
      key = list.join('\n');
    if (key === last) return;
    last = key;
    const p = LCD_STYLES[style];
    if (style === 'led') {
      ctx.fillStyle = '#180507';
      ctx.fillRect(0, 0, W, H);
      const text = list[0],
        cells = [...text].filter((c) => c !== '.' && c !== ',').length || 1;
      const size = Math.min(H * 0.7, (W * 0.9) / (cells * 0.74));
      sevenSegment(ctx, text, (W - cells * size * 0.74) / 2 + size * 0.08, (H - size) / 2, size);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, p.back[0]);
      grad.addColorStop(1, p.back[1]);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      const cols = Math.max(8, ...list.map((s) => s.length)),
        row = (H * 0.86) / list.length;
      const size = Math.min(row * 0.9, (W * 0.9) / cols / 0.61);
      ctx.font = `700 ${size}px ui-monospace, "DejaVu Sans Mono", monospace`;
      ctx.textBaseline = 'middle';
      list.forEach((line, i) => {
        const y = H * 0.07 + row * (i + 0.5);
        ctx.fillStyle = p.ghost;
        ctx.fillText('█'.repeat(cols), W * 0.05, y);
        ctx.fillStyle = '#00000028';
        ctx.fillText(line, W * 0.05 + 3, y + 3);
        ctx.fillStyle = p.ink;
        ctx.fillText(line, W * 0.05, y);
      });
      // Malha de pontos do cristal líquido.
      ctx.fillStyle = style === 'blue' ? '#00000018' : '#ffffff14';
      for (let x = 0; x < W; x += 5) ctx.fillRect(x, 0, 1, H);
      for (let y = 0; y < H; y += 5) ctx.fillRect(0, y, W, 1);
    }
    inner(ctx, W, H, '#000000b0');
    reflection(ctx, W, H);
    map.needsUpdate = true;
  };
  g.write(lines);
  return g;
}

export const TRACE_COLORS = ['#f7e948', '#4fe3ff', '#ff6bd0', '#8dff6a'];
/**
 * Tela de osciloscópio (olha para −Y) com retículo 10×8 e traços com brilho.
 * `.plot(traces, info)`: traces [{ points: [[x, y]], color?, width? }] com x de 0 a 10 divisões e y de −4 a 4;
 * info: textos nos cantos ['CH1 1 V', 'M 1 ms', …]. Atualize no máximo ~15 vezes por segundo.
 */
export function crt(k, { w = 150, h = 120, at, to, frame = 7, traces = [], info = [], back = '#07140f' } = {}) {
  const g = group(k, at, to);
  const { ctx, map, W, H } = screenPlane(k, w, h, Math.min(6, 720 / w), { to: g, at: [0, -1.6, 0] });
  if (frame) bezel(k, g, w, h, frame);
  // Retículo pronto em um canvas próprio: redesenhar o quadro fica barato.
  const grid = texture(`crt-grid:${W}x${H}:${back}`, W, H, (c) => {
    const glowing = c.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W * 0.7);
    glowing.addColorStop(0, '#12301f');
    glowing.addColorStop(1, back);
    c.fillStyle = glowing;
    c.fillRect(0, 0, W, H);
    c.strokeStyle = '#8fc7a640';
    c.lineWidth = 1.2;
    for (let i = 0; i <= 10; i++) c.strokeRect((i * W) / 10, -2, 0, H + 4);
    for (let i = 0; i <= 8; i++) c.strokeRect(-2, (i * H) / 8, W + 4, 0);
    c.strokeStyle = '#b5e5c88a';
    for (let i = 0; i <= 50; i++) c.strokeRect((i * W) / 50, H / 2 - 4, 0, 8);
    for (let i = 0; i <= 40; i++) c.strokeRect(W / 2 - 4, (i * H) / 40, 8, 0);
    inner(c, W, H, '#000000d0');
  }).image;
  g.plot = (list = [], text = []) => {
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(grid, 0, 0);
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.globalCompositeOperation = 'lighter';
    list.forEach(({ points, color = TRACE_COLORS[0], width = 1 }, i) => {
      if (!points?.length) return;
      ctx.beginPath();
      for (const [x, y] of points) ctx.lineTo((x * W) / 10, H / 2 - (y * H) / 8);
      // Três passadas imitam o fósforo sem o custo de shadowBlur.
      for (const [wide, alpha] of [
        [9, 0.1],
        [4.5, 0.25],
        [2, 1],
      ]) {
        ctx.strokeStyle = color ?? TRACE_COLORS[i];
        ctx.globalAlpha = alpha;
        ctx.lineWidth = wide * width * (H / 480);
        ctx.stroke();
      }
    });
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.font = `600 ${H * 0.052}px ui-monospace, monospace`;
    ctx.fillStyle = '#d5f5e3';
    ctx.textBaseline = 'middle';
    text.forEach((line, i) => {
      ctx.textAlign = i % 2 ? 'right' : 'left';
      ctx.fillText(line, i % 2 ? W - 14 : 14, i < 2 ? H * 0.055 : H * 0.945);
    });
    ctx.textAlign = 'left';
    reflection(ctx, W, H, 0.07);
    map.needsUpdate = true;
  };
  g.plot(traces, info);
  return g;
}

/* ================= Instrumentos ================= */

/** Ferramentas de serigrafia em milímetros: origem no centro do painel, x à direita, y para cima. */
function silkTools(ctx, W, H, w, h, ink) {
  const s = W / w,
    X = (x) => W / 2 + x * s,
    Y = (y) => H / 2 - y * s;
  return {
    ctx,
    X,
    Y,
    s,
    text(str, x, y, { size = 7, color = ink, bold = true, align = 'center' } = {}) {
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.font = `${bold ? 700 : 500} ${size * s}px system-ui, sans-serif`;
      ctx.fillText(str, X(x), Y(y));
    },
    line(x1, y1, x2, y2, { width = 0.7, color = ink } = {}) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width * s;
      ctx.beginPath();
      ctx.moveTo(X(x1), Y(y1));
      ctx.lineTo(X(x2), Y(y2));
      ctx.stroke();
    },
    /** Retângulo centrado em (x, y). */
    box(x, y, bw, bh, { color = ink, fill, r = 3, width = 0.7 } = {}) {
      ctx.beginPath();
      ctx.roundRect(X(x - bw / 2), Y(y + bh / 2), bw * s, bh * s, r * s);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (color) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width * s;
        ctx.stroke();
      }
    },
    circle(x, y, r, { color = ink, fill, width = 0.7 } = {}) {
      ctx.beginPath();
      ctx.arc(X(x), Y(y), r * s, 0, TAU);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (color) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width * s;
        ctx.stroke();
      }
    },
  };
}

/**
 * Painel de instrumento serigrafado, em pé (olha para −Y) ou deitado (flat: true).
 * paint(g) usa g.text / g.line / g.box / g.circle em mm. Dê `key` (inclua os valores desenhados) para cachear.
 */
export function faceplate(
  k,
  {
    w = 200,
    h = 100,
    at,
    to,
    color = '#d7dbe1',
    ink = '#1d2532',
    key,
    paint = () => {},
    flat = false,
    screws = true,
  } = {},
) {
  const density = Math.min(6, 1400 / Math.max(w, h));
  const draw = (ctx, W, H) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, W, H);
    const rand = random(99);
    for (let i = 0; i < H * 1.2; i++) {
      ctx.fillStyle = rand() > 0.5 ? '#ffffff10' : '#0000000c';
      ctx.fillRect(rand() * W - 60, rand() * H, 40 + rand() * 300, 1);
    }
    const light = ctx.createLinearGradient(0, 0, 0, H);
    light.addColorStop(0, '#ffffff1c');
    light.addColorStop(1, '#00000018');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, W, H);
    paint(silkTools(ctx, W, H, w, h, ink));
  };
  const W = Math.round(w * density),
    H = Math.round(h * density);
  const map = key ? texture(`plate:${key}:${w}x${h}:${color}:${ink}`, W, H, draw) : canvasMap(W, H, draw);
  const geometry = new T.PlaneGeometry(w, h);
  if (!flat) geometry.rotateX(PI / 2);
  const g = group(k, at, to);
  const mat = new T.MeshStandardMaterial({
    map,
    roughness: 0.48,
    metalness: 0.2,
    envMapIntensity: 0.4,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  put(k, geometry, mat, { to: g, shadow: false });
  if (screws)
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        const x = sx * (w / 2 - 6),
          v = sy * (h / 2 - 6);
        const head = group(k, flat ? [x, v, 0.6] : [x, -0.6, v], g);
        if (!flat) head.rotation.x = PI / 2;
        put(k, cyl(3, 1.4, { top: 2.4 }), material('#aeb5be', 'chrome'), { to: head });
        put(k, rbox(4.2, 0.8, 0.5, 0.1), material('#3b414b', 'metal'), {
          at: [0, 0, 0.8],
          rot: [0, 0, sx * 0.7],
          to: head,
        });
      }
  return g;
}

/**
 * Gabinete de bancada w×d×h sobre pés de borracha, com friso frontal e rasgos de ventilação.
 * A face frontal fica em y = −d/2: ponha faceplate em [0, −d/2 − 0,4, h/2 + 6].
 */
export function instrumentCase(k, { w = 220, d = 130, h = 110, at, to, color = '#3d4553', shadow = true } = {}) {
  const g = group(k, at, to);
  const z = 6 + h / 2;
  put(k, rbox(w, d, h, 7), material(color, 'paint'), { at: [0, 0, z], to: g });
  put(k, rbox(w + 4, 9, h + 4, 4), material('#1f232b', 'plastic'), { at: [0, -d / 2 + 5, z], to: g });
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      put(k, cyl(9, 6, { top: 7.5 }), material('#17191e', 'rubber'), {
        at: [sx * (w / 2 - 18), sy * (d / 2 - 16), 3],
        to: g,
      });
  for (let i = 0; i < 9; i++)
    put(k, rbox(5, d * 0.45, 0.8, 0.4), material('#10131a', 'rubber'), {
      at: [-w * 0.3 + (i * w * 0.6) / 8, d * 0.08, 6 + h + 0.1],
      to: g,
      shadow: false,
    });
  if (shadow) contactShadow(k, w, d, { to: g, opacity: 0.4 });
  return g;
}

/**
 * Galvanômetro analógico em pé. `.set(valor)` move o ponteiro (com folga de fim de escala).
 */
export function analogMeter(
  k,
  { at, to, w = 130, h = 100, d = 45, value = 0, min = 0, max = 10, unit = 'V', color = '#252a33', shadow = true } = {},
) {
  const g = group(k, at, to);
  put(k, rbox(w, d, h, 9), material(color, 'gloss', { clearcoat: 0.4 }), { at: [0, 0, h / 2], to: g });
  const fw = w - 16,
    fh = h - 26,
    cz = h / 2 + 7,
    front = -d / 2 - 0.4;
  const pivot = -fh * 0.36,
    R = fh * 0.66,
    sweep = PI * 0.29;
  faceplate(k, {
    w: fw,
    h: fh,
    at: [0, front, cz],
    to: g,
    color: '#f4f1e6',
    screws: false,
    key: `meter:${min}:${max}:${unit}`,
    paint: (p) => {
      for (let i = 0; i <= 50; i++) {
        const a = -sweep + (i / 50) * sweep * 2,
          long = i % 10 ? (i % 5 ? 3 : 4.5) : 6.5;
        const s = Math.sin(a),
          c = Math.cos(a);
        p.line(s * R, pivot + c * R, s * (R + long), pivot + c * (R + long), { width: i % 10 ? 0.45 : 1 });
        if (i % 10 === 0)
          p.text(
            Number((min + ((max - min) * i) / 50).toPrecision(3)).toLocaleString('pt-BR'),
            s * (R + 12),
            pivot + c * (R + 12),
            {
              size: 6.5,
            },
          );
      }
      p.text(unit, 0, pivot + R * 0.5, { size: 13 });
      p.text('CLASSE 1,5  ⌓', 0, pivot + R * 0.26, { size: 4.5, bold: false });
    },
  });
  const needle = group(k, [0, front - 2, cz + pivot], g);
  put(k, rbox(1.1, 0.8, R + 3, 0.3), material('#c0211b', 'plastic'), { at: [0, 0, (R + 3) / 2], to: needle });
  put(k, cyl(7, 3, { axis: 'y' }), material('#17191e', 'plastic'), { at: [0, front - 2.5, cz + pivot], to: g });
  const glassMat = material('#dbeeff', 'gloss', {
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
    clearcoat: 1,
    roughness: 0.02,
  });
  put(k, rbox(fw, 1, fh, 0.4), glassMat, { at: [0, front - 6, cz], to: g });
  bezel(k, group(k, [0, front - 4, cz], g), fw, fh, 5);
  g.set = (x) => (needle.rotation.y = (clamp((x - min) / (max - min || 1), -0.04, 1.06) * 2 - 1) * sweep);
  g.set(value);
  if (shadow) contactShadow(k, w, d, { to: g });
  return g;
}

/* ================= Placas ================= */

/** Colunas de cada tamanho: mini, meia placa (400 pontos) e 830 pontos. */
const BOARD_COLUMNS = { pequena: 17, media: 30, grande: 63 };
/** y das trilhas: + por fora, − por dentro, nas duas bordas. Na mesma grade de 12,5 dos furos. */
const RAILS = [
  ['+cima', 106.25],
  ['−cima', 93.75],
  ['+baixo', -93.75],
  ['−baixo', -106.25],
];
/**
 * Geometria da protoboard (CONTRATO.md): furos { name, x, y }, tiras ligadas por dentro (`links`, nomes de furos),
 * largura w, profundidade d e centro cx do corpo. Pura: serve ao circuito e ao desenho.
 */
export function boardLayout(size = 'media') {
  const columns = BOARD_COLUMNS[size] ?? BOARD_COLUMNS.media,
    first = -Math.floor(columns / 2),
    holes = [],
    links = [],
    numbers = [];
  const strip = (list) => {
    holes.push(...list);
    links.push(list.map((h) => h.name));
  };
  for (let c = 0; c < columns; c++) {
    const x = (first + c) * 12.5;
    numbers.push([c + 1, x]);
    for (const [side, rows] of [
      [1, 'edcba'],
      [-1, 'fghij'],
    ])
      strip([...rows].map((row, j) => ({ name: row + (c + 1), x, y: side * (18.75 + j * 12.5) })));
  }
  // Trilhas em grupos de cinco; na de 830, recuadas duas colunas (50 furos cada).
  const from = columns === 63 ? 2 : 0,
    until = columns === 63 ? 61 : columns;
  const rails = [];
  for (let c = from; c < until; c++) if ((c - from) % 6 !== 5) rails.push((first + c) * 12.5);
  for (const [name, y] of RAILS) strip(rails.map((x, i) => ({ name: name + (i + 1), x, y })));
  return { size, columns, w: (columns - 1) * 12.5 + 50, d: 240, cx: (first + (columns - 1) / 2) * 12.5, holes, links, numbers };
}

/** Protoboard: furos nas coordenadas de `boardLayout`, numeração, letras, canal e trilhas. Topo em z = h. */
export function breadboard(k, { size = 'media', h = 4, at, to, shadow = true } = {}) {
  const g = group(k, at, to);
  const { w, d, cx, holes, numbers } = boardLayout(size);
  put(k, rbox(w, d, h, 1.5), material(COLORS.board, 'plastic', { roughness: 0.7, envMapIntensity: 0.25 }), {
    at: [cx, 0, h / 2],
    to: g,
  });
  const density = Math.min(4, 2400 / w);
  const map = texture(`bread:${size}`, Math.round(w * density), Math.round(d * density), (ctx, W, H) => {
    const p = silkTools(ctx, W, H, w, d, '#55544e');
    ctx.fillStyle = '#bcb9ad';
    ctx.fillRect(0, 0, W, H);
    speckle(ctx, W, H, 0.025);
    // Canal central.
    p.box(0, 0, w - 10, 11, { fill: '#a9a69b', color: '#918e84', r: 2 });
    for (const { x, y } of holes) {
      p.box(x - cx, y, 5.6, 5.6, { fill: '#a19e93', color: null, r: 1.2 });
      p.box(x - cx, y - 0.25, 3.6, 3.6, { fill: '#2b2a27', color: null, r: 0.6 });
    }
    const edge = w / 2 - 14;
    for (const s of [-1, 1]) {
      // As linhas seguem a cor da trilha: vermelha (+) e azul (−).
      const red = s > 0 ? 114 : -86,
        blue = s > 0 ? 86 : -114;
      p.line(-edge + 4, red, edge - 4, red, { width: 1.6, color: '#d2342c' });
      p.line(-edge + 4, blue, edge - 4, blue, { width: 1.6, color: '#2a5fc9' });
      for (const x of [-edge - 3, edge + 3]) {
        p.text('+', x, s > 0 ? 106.25 : -93.75, { size: 11, color: '#d2342c' });
        p.text('−', x, s > 0 ? 93.75 : -106.25, { size: 11, color: '#2a5fc9' });
      }
    }
    for (const [n, x] of numbers)
      if (n === 1 || n % 5 === 0) for (const y of [78, -78]) p.text(String(n), x - cx, y, { size: 7 });
    for (let j = 0; j < 5; j++)
      for (const x of [numbers[0][1] - cx - 13, numbers.at(-1)[1] - cx + 13]) {
        p.text('edcba'[j], x, 18.75 + j * 12.5, { size: 8 });
        p.text('fghij'[j], x, -18.75 - j * 12.5, { size: 8 });
      }
  });
  put(
    k,
    new T.PlaneGeometry(w, d),
    material('#ffffff', 'plastic', { map, roughness: 0.72, envMapIntensity: 0.25 }),
    { at: [cx, 0, h + 0.05], to: g, shadow: false },
  );
  if (shadow) contactShadow(k, w, d, { at: [cx, 0, 0], to: g });
  return g;
}

/**
 * Placa de circuito impresso. tracks: [[[x, y], …], …]; pads: [[x, y]]; silk: [{ text, at: [x, y], size? }],
 * coordenadas em mm com origem no centro. Topo em z = h.
 */
export function pcb(k, { w = 200, d = 140, h = 4, tracks = [], pads = [], silk = [], at, to, shadow = true } = {}) {
  const g = group(k, at, to);
  put(k, rbox(w, d, h, 0.8), material('#0f4a31', 'gloss'), { at: [0, 0, h / 2], to: g });
  const density = Math.min(5, 1400 / Math.max(w, d));
  const W = Math.round(w * density),
    H = Math.round(d * density),
    key = `pcb:${w}x${d}:${JSON.stringify([tracks, pads, silk])}`;
  const layer = (metal) => (ctx) => {
    const p = silkTools(ctx, W, H, w, d, '#f1f3ee');
    ctx.fillStyle = metal ? '#000' : COLORS.pcb;
    ctx.fillRect(0, 0, W, H);
    if (!metal) {
      // Malha de terra hachurada sob a máscara.
      ctx.strokeStyle = '#ffffff0b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = -H; i < W; i += 14) {
        ctx.moveTo(i, 0);
        ctx.lineTo(i + H, H);
      }
      ctx.stroke();
    }
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const track of tracks)
      for (const [width, color] of metal
        ? [[5, '#000']]
        : [
            [7.4, '#0c3f2a'],
            [5, '#2f9461'],
          ]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width * p.s;
        ctx.beginPath();
        for (const [x, y] of track) ctx.lineTo(p.X(x), p.Y(y));
        ctx.stroke();
      }
    for (const [x, y] of pads) {
      p.circle(x, y, 5.4, { fill: metal ? '#d0d0d0' : '#d9b34c', color: null });
      p.circle(x, y, 2, { fill: metal ? '#000' : '#0a1f16', color: null });
    }
    if (!metal)
      for (const {
        text,
        at: [x, y],
        size = 7,
      } of silk)
        p.text(text, x, y, { size });
  };
  const map = texture(key, W, H, layer(false));
  const metalnessMap = texture(key + ':m', W, H, layer(true), { srgb: false });
  put(
    k,
    new T.PlaneGeometry(w - 1.6, d - 1.6),
    material('#ffffff', 'gloss', { map, metalnessMap, metalness: 0.9, roughness: 0.36, clearcoat: 0.5 }),
    { at: [0, 0, h + 0.05], to: g, shadow: false },
  );
  if (shadow) contactShadow(k, w, d, { to: g });
  return g;
}

/* ================= Componente queimado ================= */

/**
 * Escurece `target` (grupo devolvido pelas funções acima) e solta fumaça a partir de `at` (coords do pai).
 * Devolve { set(queimado), tick(t) }. Chame tick na animação da peça.
 */
export function burnEffect(k, target, { at = [0, 0, 24], radius = 18, to = k.root } = {}) {
  const g = group(k, undefined, to);
  g.visible = false;
  const scorch = new T.Mesh(
    new T.PlaneGeometry(radius * 3.4, radius * 2.6),
    new T.MeshBasicMaterial({
      map: texture('scorch', 128, 128, (ctx) => {
        const rand = random(5);
        for (let i = 0; i < 70; i++) {
          const a = rand() * TAU,
            r = rand() * 34,
            x = 64 + Math.cos(a) * r,
            y = 64 + Math.sin(a) * r,
            s = 8 + rand() * 18;
          const grad = ctx.createRadialGradient(x, y, 0, x, y, s);
          grad.addColorStop(0, 'rgba(30,18,8,0.28)');
          grad.addColorStop(1, 'rgba(40,24,8,0)');
          ctx.fillStyle = grad;
          ctx.fillRect(x - s, y - s, s * 2, s * 2);
        }
      }),
      transparent: true,
      depthWrite: false,
    }),
  );
  unoutlined(scorch).userData.effect = true;
  scorch.position.set(at[0], at[1], 0.45);
  scorch.raycast = noRaycast;
  g.add(scorch);
  const puff = radial('smoke', [
    [0, '#6d6c70b0'],
    [0.55, '#85848a55'],
    [1, '#9a999f00'],
  ]);
  const smoke = Array.from({ length: 9 }, () => {
    const s = new T.Sprite(new T.SpriteMaterial({ map: puff, transparent: true, depthWrite: false }));
    s.raycast = noRaycast;
    s.renderOrder = 6;
    g.add(s);
    return s;
  });
  const ember = glow(k, { at, to: g, color: '#ff6a12', size: radius * 1.6, level: 0.6 });
  const soot = new T.Color('#140d08');
  function tick(t) {
    if (!g.visible) return;
    smoke.forEach((s, i) => {
      const life = (t * 0.32 + i / smoke.length) % 1,
        size = radius * (0.7 + life * 2.6);
      s.position.set(
        at[0] + Math.sin(life * 5 + i * 1.7) * radius * 0.5 * life,
        at[1] + Math.cos(life * 4 + i) * radius * 0.3 * life,
        at[2] + life * radius * 6,
      );
      s.scale.set(size, size, 1);
      s.material.opacity = Math.sin(PI * Math.min(1, life * 1.15)) * 0.75;
      s.material.rotation = i + life * 1.5;
    });
    ember.set(0.35 + 0.2 * Math.sin(t * 13) * Math.sin(t * 7.3));
  }
  function set(burnt) {
    g.visible = burnt;
    target.traverse((node) => {
      const m = node.material;
      if (!node.isMesh || !m.color || node.userData.effect) return;
      const was = (m.userData.was ??= { color: m.color.clone(), rough: m.roughness });
      // Mais fuligem perto do centro do corpo que nos terminais metálicos.
      const metal = m.metalness > 0.8 && !m.metalnessMap;
      m.color.copy(was.color).lerp(soot, burnt ? (metal ? 0.35 : 0.88) : 0);
      if (m.roughness !== undefined) m.roughness = burnt ? Math.max(was.rough, metal ? 0.55 : 0.85) : was.rough;
    });
    tick(0.6);
  }
  return { set, tick };
}
