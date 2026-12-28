import { RoundedBoxGeometry, T, vec } from '../three.js';

/**
 * Ferramentas para montar as peças do catálogo. Um kit pertence a uma peça.
 *
 * Unidades: 80 unidades valem o tamanho padrão. Z aponta para cima, X para a direita e Y para o fundo.
 * A base da peça fica em z = 0. Pontos são arrays [x, y, z].
 *
 * Opções comuns: at [x,y,z] · to (grupo pai) · look 'matte' | 'metal' | 'glass' | 'glow' | 'flat' · opacity.
 */
const palette = {
  dark: '#273548',
  black: '#172338',
  steel: '#8ea2bb',
  light: '#dfe6f0',
  white: '#f8fafc',
  wood: '#b98a5b',
  copper: '#c9773f',
  brass: '#d4a843',
  glass: '#a9dcf2',
  water: '#3b9bd9',
  red: '#e0433f',
  orange: '#ee7d2b',
  yellow: '#f0b429',
  green: '#1d9a68',
  teal: '#148eb1',
  blue: '#3659d6',
  purple: '#6f52d9',
  pink: '#d64a8b',
};
const UP = vec(0, 0, 1);
const point = (p) => (p.isVector3 ? p : vec(...p));

/** Número no formato brasileiro, com algarismos significativos e potência de dez quando preciso. */
function num(x, digits = 3) {
  if (!Number.isFinite(x)) return '—';
  if (x === 0) return '0';
  const size = Math.abs(x);
  if (size >= 1e5 || size < 1e-3) {
    const power = Math.floor(Math.log10(size));
    const sup = String(power).replace(/[-\d]/g, (c) => ({ '-': '⁻' })[c] || '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]);
    return num(x / 10 ** power, digits) + '×10' + sup;
  }
  return Number(x.toPrecision(digits)).toLocaleString('pt-BR', { maximumFractionDigits: 8 });
}

/** Texturas procedurais leves (128×128) cacheadas uma única vez para dar acabamento realista de laboratório. */
let surfaceMaps = null;
function getSurfaceMaps() {
  if (surfaceMaps || typeof document === 'undefined') return surfaceMaps;
  const make = (size, draw, repeat = [2, 2]) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    draw(c.getContext('2d'), size);
    const tex = new T.CanvasTexture(c);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
    tex.anisotropy = 4;
    return tex;
  };
  // Metal escovado/anodizado: riscos horizontais finos e sutis.
  const brushed = make(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#909090';
      ctx.fillRect(0, 0, s, s);
      let seed = 1337;
      const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let y = 0; y < s; y++) {
        const v = Math.round(126 + (rand() - 0.5) * 44);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(0, y, s, 1);
      }
      for (let i = 0; i < 60; i++) {
        const v = Math.round(115 + rand() * 55);
        ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
        ctx.fillRect(rand() * s, rand() * s, 24 + rand() * 64, 1);
      }
    },
    [2, 2],
  );
  // Serrilhado em losango (knurling) para botões e tambores micrométricos.
  const knurl = make(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#707070';
      ctx.fillRect(0, 0, s, s);
      const step = 16;
      ctx.lineWidth = 3.2;
      for (let i = -s; i < s * 2; i += step) {
        ctx.strokeStyle = '#d8d8d8';
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + s, s);
        ctx.moveTo(i + s, 0);
        ctx.lineTo(i, s);
        ctx.stroke();
        ctx.strokeStyle = '#383838';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(i + 4, 0);
        ctx.lineTo(i + s + 4, s);
        ctx.moveTo(i + s - 4, 0);
        ctx.lineTo(i - 4, s);
        ctx.stroke();
        ctx.lineWidth = 3.2;
      }
    },
    [3, 2],
  );
  // Micro-grão fosco (pintura eletrostática de bancada).
  const grain = make(
    128,
    (ctx, s) => {
      const img = ctx.createImageData(s, s);
      let seed = 4242;
      const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.round(128 + (rand() - 0.5) * 32);
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    },
    [3, 3],
  );
  surfaceMaps = { brushed, knurl, grain };
  return surfaceMaps;
}

function makeKit(root) {
  function material(color, { look = 'matte', opacity = 1, double = false } = {}) {
    const glass = look === 'glass',
      mirror = look === 'mirror',
      metal = look === 'metal',
      knurl = look === 'knurl',
      alpha = glass && opacity === 1 ? 0.28 : opacity;
    const common = {
      color,
      transparent: alpha < 1,
      opacity: alpha,
      depthWrite: alpha >= 1,
      side: glass || double ? T.DoubleSide : T.FrontSide,
    };
    if (look === 'flat') return new T.MeshBasicMaterial(common);
    const maps = getSurfaceMaps();
    if (glass || mirror) {
      return new T.MeshPhysicalMaterial({
        ...common,
        metalness: mirror ? 0.94 : 0.05,
        roughness: mirror ? 0.05 : 0.06,
        clearcoat: 1,
        clearcoatRoughness: mirror ? 0.03 : 0.05,
        reflectivity: 0.92,
        envMapIntensity: mirror ? 1.05 : 0.9,
      });
    }
    return new T.MeshStandardMaterial({
      ...common,
      metalness: metal ? 0.72 : knurl ? 0.76 : 0.06,
      roughness: metal ? 0.34 : knurl ? 0.42 : look === 'glow' ? 0.45 : 0.62,
      bumpMap: maps ? (metal ? maps.brushed : knurl ? maps.knurl : look === 'matte' ? maps.grain : null) : null,
      bumpScale: metal ? 0.24 : knurl ? 0.75 : 0.14,
      roughnessMap: maps ? (metal ? maps.brushed : knurl ? maps.knurl : null) : null,
      envMapIntensity: metal || knurl ? 0.65 : 0.28,
      emissive: look === 'glow' ? color : 0,
      emissiveIntensity: 0.75,
    });
  }
  function add(node, { at, to = root } = {}) {
    if (at) node.position.set(...at);
    to.add(node);
    return node;
  }
  /** Qualquer geometria do Three.js. */
  const mesh = (geometry, color, opts = {}) => {
    const mat = material(color, opts);
    const node = add(new T.Mesh(geometry, mat), opts);
    const translucent = opts.look === 'glass' || opts.look === 'glow' || (opts.opacity ?? 1) < 0.9;
    node.castShadow = opts.castShadow ?? !translucent;
    node.receiveShadow = opts.receiveShadow ?? (opts.look !== 'glow' && opts.look !== 'flat');
    return node;
  };
  const group = (at, to = root) => add(new T.Group(), { at, to });
  function turned(geometry, axis = 'z') {
    if (axis === 'z') geometry.rotateX(Math.PI / 2);
    if (axis === 'x') geometry.rotateZ(-Math.PI / 2);
    return geometry;
  }

  /** Caixa centrada em `at`. Largura em X, profundidade em Y, altura em Z. */
  const box = (w, d, h, color, opts = {}) =>
    mesh(new RoundedBoxGeometry(w, d, h, 2, opts.round ?? Math.min(1.6, w / 6, d / 6, h / 6)), color, opts);
  const sphere = (r, color, opts) => mesh(new T.SphereGeometry(r, 40, 24), color, opts);
  /** Cilindro ou cone truncado centrado em `at`. Opções: axis 'x'|'y'|'z', top (raio final), open, sides. */
  const cylinder = (r, h, color, opts = {}) =>
    mesh(
      turned(new T.CylinderGeometry(opts.top ?? r, r, h, opts.sides ?? 40, 1, !!opts.open), opts.axis),
      color,
      opts.open ? { double: true, ...opts } : opts,
    );
  const cone = (r, h, color, opts = {}) => cylinder(r, h, color, { ...opts, top: 0 });
  /** Anel cujo eixo é `axis` (padrão z, deitado). `arc` em radianos. */
  function torus(R, r, color, opts = {}) {
    const geometry = new T.TorusGeometry(R, r, 14, 72, opts.arc ?? Math.PI * 2);
    if (opts.axis === 'x') geometry.rotateY(Math.PI / 2);
    if (opts.axis === 'y') geometry.rotateX(Math.PI / 2);
    return mesh(geometry, color, opts);
  }
  /** Sólido de revolução em torno de Z. `profile` = [[raio, z], ...] de baixo para cima. */
  function lathe(profile, color, opts = {}) {
    const geometry = new T.LatheGeometry(
      profile.map(([r, z]) => new T.Vector2(r, z)),
      opts.sides ?? 56,
    ).rotateX(Math.PI / 2);
    return mesh(geometry, color, { double: true, ...opts });
  }
  /** Polígono [[x, y], ...] no plano XY com espessura em Z. Use `plane: 'xz'` para deixá-lo em pé. */
  function prism(outline, depth, color, opts = {}) {
    const geometry = new T.ExtrudeGeometry(new T.Shape(outline.map(([x, y]) => new T.Vector2(x, y))), {
      depth,
      bevelEnabled: false,
      curveSegments: 24,
    });
    geometry.translate(0, 0, -depth / 2);
    if (opts.plane === 'xz') geometry.rotateX(Math.PI / 2);
    return mesh(geometry, color, opts);
  }

  function align(node, a, b) {
    const from = point(a),
      to = point(b),
      dir = to.clone().sub(from),
      length = dir.length() || 1e-4;
    node.position.copy(from);
    node.quaternion.setFromUnitVectors(UP, dir.divideScalar(length));
    return length;
  }
  /** Haste reta de a até b. `.place(a, b)` reposiciona. */
  function rod(a, b, r, color, opts = {}) {
    const node = mesh(turned(new T.CylinderGeometry(r, r, 1, opts.sides ?? 20).translate(0, 0.5, 0)), color, {
      ...opts,
      at: undefined,
    });
    node.place = (from, to) => (node.scale.z = align(node, from, to));
    node.place(a, b);
    return node;
  }
  /** Seta de a até b para vetores. `.place(a, b)` reposiciona e some se o vetor for quase nulo. */
  function arrow(a, b, color, opts = {}) {
    const r = opts.r ?? 1.6,
      node = group(undefined, opts.to),
      look = { look: 'glow', ...opts, at: undefined, to: node };
    const shaft = mesh(turned(new T.CylinderGeometry(r, r, 1, 16).translate(0, 0.5, 0)), color, look),
      head = mesh(turned(new T.ConeGeometry(r * 2.6, r * 6, 24).translate(0, r * 3, 0)), color, look);
    node.place = (from, to) => {
      const length = align(node, from, to),
        tip = Math.min(r * 6, length * 0.6);
      node.visible = length > 0.8;
      head.scale.setScalar(tip / (r * 6));
      head.position.z = length - tip;
      shaft.scale.z = length - tip;
    };
    node.place(a, b);
    return node;
  }
  /** Tubo que passa pelos pontos. Opções: closed, smooth (false mantém os cantos). `.place(points)` refaz. */
  function tube(points, r, color, opts = {}) {
    const { closed = false, smooth = true, sides = 10 } = opts;
    const shape = (list) => {
      const at = list.map(point);
      let curve;
      if (smooth) curve = new T.CatmullRomCurve3(at, closed, 'centripetal');
      else {
        curve = new T.CurvePath();
        const ring = closed ? [...at, at[0]] : at;
        for (let i = 1; i < ring.length; i++) curve.add(new T.LineCurve3(ring[i - 1], ring[i]));
      }
      return new T.TubeGeometry(curve, Math.min(600, Math.max(8, list.length * (smooth ? 4 : 12))), r, sides, closed);
    };
    const node = mesh(shape(points), color, opts);
    node.place = (list) => {
      node.geometry.dispose();
      node.geometry = shape(list);
    };
    return node;
  }
  /** Linha fina, barata de atualizar por quadro. `.place(points)` aceita até o número inicial de pontos. */
  function line(points, color, opts = {}) {
    const data = new Float32Array(points.length * 3),
      geometry = new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(data, 3));
    const Kind = opts.pairs ? T.LineSegments : T.Line;
    const dash = opts.dashed ? { dashSize: 4, gapSize: 3 } : null;
    const props = { color, transparent: (opts.opacity ?? 1) < 1, opacity: opts.opacity ?? 1 };
    const node = add(
      new Kind(geometry, dash ? new T.LineDashedMaterial({ ...props, ...dash }) : new T.LineBasicMaterial(props)),
      opts,
    );
    node.frustumCulled = false;
    node.place = (list) => {
      const count = Math.min(list.length, points.length);
      for (let i = 0; i < count; i++)
        (list[i].isVector3 ? list[i].toArray() : list[i]).forEach((c, k) => (data[i * 3 + k] = c));
      geometry.attributes.position.needsUpdate = true;
      geometry.setDrawRange(0, count);
      geometry.computeBoundingSphere();
      if (dash) node.computeLineDistances();
    };
    node.place(points);
    return node;
  }
  /** Mola helicoidal de a até b. `.place(a, b)` estica sem refazer a malha. */
  function spring(a, b, { turns = 9, r = 8, wire = 1.2, color = palette.steel, ...opts } = {}) {
    const points = [[0, 0, 0]];
    for (let i = 0; i <= turns * 14; i++) {
      const angle = (i / 14) * Math.PI * 2;
      points.push([r * Math.cos(angle), r * Math.sin(angle), 0.08 + (0.84 * i) / (turns * 14)]);
    }
    points.push([0, 0, 1]);
    const length = point(a).distanceTo(point(b)) || 1;
    const node = tube(
      points.map(([x, y, z]) => [x, y, z * length]),
      wire,
      color,
      { look: 'metal', sides: 8, ...opts },
    );
    node.place = (from, to) => (node.scale.z = align(node, from, to) / length);
    node.place(a, b);
    return node;
  }
  /** Superfície z = f(u, v), u e v de 0 a 1; f devolve [x, y, z]. `.place(f)` atualiza. */
  function surface(f, color, { nu = 40, nv = 40, colors, ...opts } = {}) {
    const geometry = new T.PlaneGeometry(1, 1, nu, nv),
      at = geometry.attributes.position;
    if (colors) geometry.setAttribute('color', new T.BufferAttribute(new Float32Array(at.count * 3), 3));
    const node = mesh(geometry, colors ? '#ffffff' : color, { double: true, ...opts });
    if (colors) node.material.vertexColors = true;
    const tint = new T.Color();
    node.place = (fn) => {
      for (let j = 0, k = 0; j <= nv; j++)
        for (let i = 0; i <= nu; i++, k++) {
          const p = fn(i / nu, j / nv);
          at.setXYZ(k, p[0], p[1], p[2]);
          if (colors) geometry.attributes.color.setXYZ(k, ...tint.set(colors(i / nu, j / nv, p)).toArray());
        }
      at.needsUpdate = true;
      if (colors) geometry.attributes.color.needsUpdate = true;
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
    };
    node.place(f);
    return node;
  }
  /** Muitas esferas iguais em uma só malha. `.place(points)` move todas. `colors` é opcional, uma por ponto. */
  function dots(points, r, color, { colors, ...opts } = {}) {
    const node = add(
      new T.InstancedMesh(new T.SphereGeometry(r, 16, 10), material(colors ? '#ffffff' : color, opts), points.length),
      opts,
    );
    const matrix = new T.Matrix4();
    node.place = (list) => {
      node.count = Math.min(points.length, list.length);
      for (let i = 0; i < node.count; i++) node.setMatrixAt(i, matrix.makeTranslation(...list[i]));
      node.instanceMatrix.needsUpdate = true;
      node.computeBoundingSphere();
    };
    if (colors) colors.forEach((c, i) => node.setColorAt(i, new T.Color(c)));
    node.place(points);
    return node;
  }

  function canvasTexture(w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    // Raster na CPU: subir para a GPU um canvas acelerado redesenhado várias vezes por segundo (tela do
    // osciloscópio) custava dezenas de ms por vez.
    return { ctx: canvas.getContext('2d', { willReadFrequently: true }), map };
  }
  /** Texto que sempre encara a câmera e fica visível por cima da peça. `.write(text)` troca o texto. */
  function label(text, at, { size = 11, color = '#172338', plate = true, to } = {}) {
    const node = add(new T.Sprite(new T.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false })), {
      at,
      to,
    });
    node.renderOrder = 30;
    // Camada 5: a cena redesenha os rótulos por cima do contorno de seleção.
    node.layers.enable(5);
    // O rótulo não intercepta o clique na peça.
    node.raycast = () => {};
    let current;
    node.write = (value) => {
      if (value === current) return;
      current = value;
      const font = '600 44px system-ui, sans-serif';
      const measure = document.createElement('canvas').getContext('2d');
      measure.font = font;
      const w = Math.ceil(measure.measureText(value).width) + 36,
        { ctx, map } = canvasTexture(w, 64);
      if (plate) {
        ctx.fillStyle = '#ffffffe0';
        ctx.beginPath();
        ctx.roundRect(1, 1, w - 2, 62, 16);
        ctx.fill();
      }
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(value, w / 2, 34);
      node.material.map?.dispose();
      node.material.map = map;
      node.material.needsUpdate = true;
      node.scale.set((size * w) / 64, size, 1);
    };
    node.write(String(text));
    return node;
  }
  /** Painel plano com desenho 2D (gráficos, telas). draw(ctx, w, h) usa pixels. `.redraw(draw)` atualiza.
   *  Fica em pé, virado para a frente (-Y). Use `flat: true` para deitá-lo no plano XY. */
  function panel(w, h, draw, opts = {}) {
    const density = opts.density ?? 5,
      { ctx, map } = canvasTexture(Math.round(w * density), Math.round(h * density));
    if (opts.alpha) {
      map.generateMipmaps = false;
      map.minFilter = T.LinearFilter;
    }
    const geometry = new T.PlaneGeometry(w, h);
    if (!opts.flat) geometry.rotateX(Math.PI / 2);
    // O deslocamento de profundidade evita cintilação quando o painel encosta numa face.
    const common = {
      map,
      side: T.DoubleSide,
      ...(opts.alpha ? { alphaTest: 0.5 } : null),
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    };
    const surface = opts.lit
      ? new T.MeshStandardMaterial({
          ...common,
          metalness: opts.metalness ?? 0.35,
          roughness: opts.roughness ?? 0.42,
          envMapIntensity: 0.55,
        })
      : new T.MeshBasicMaterial(common);
    const node = add(new T.Mesh(geometry, surface), opts);
    if (opts.lit) node.receiveShadow = true;
    node.redraw = (paint) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = opts.background ?? '#ffffff';
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      paint(ctx, ctx.canvas.width, ctx.canvas.height);
      map.needsUpdate = true;
    };
    node.redraw(draw);
    return node;
  }
  /**
   * Gráfico cartesiano em um painel. series: [{ points: [[x, y]...], color, fill, dashed, width }].
   * marks: [{ at: [x, y], text, color }]. x e y: [mín, máx]. `.plot({ series, marks })` atualiza.
   */
  function chart(w, h, spec, opts = {}) {
    let state = spec;
    const paint = (ctx, W, H) => {
      const { x, y, xlabel = '', ylabel = '', title = '', series = [], marks = [] } = state;
      // Piso no tamanho do texto: gráficos baixos continuam legíveis.
      const s = Math.max(Math.min(W / 420, H / 300), Math.max(W, H) / 640),
        left = 48 * s,
        right = W - 18 * s,
        top = (title ? 44 : 26) * s,
        bottom = H - 42 * s;
      const X = (v) => left + ((v - x[0]) / (x[1] - x[0])) * (right - left),
        Y = (v) => bottom - ((v - y[0]) / (y[1] - y[0])) * (bottom - top);
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.strokeStyle = '#e3e8f0';
      ctx.lineWidth = 1.2 * s;
      for (let i = 1; i < 5; i++) {
        const gx = left + ((right - left) * i) / 5,
          gy = bottom - ((bottom - top) * i) / 5;
        ctx.beginPath();
        ctx.moveTo(gx, top);
        ctx.lineTo(gx, bottom);
        ctx.moveTo(left, gy);
        ctx.lineTo(right, gy);
        ctx.stroke();
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top - 2 * s, right - left, bottom - top + 4 * s);
      ctx.clip();
      for (const { points, color = palette.blue, fill, dashed, width = 4 } of series) {
        if (!points.length) continue;
        ctx.beginPath();
        for (const [a, b] of points) ctx.lineTo(X(a), Y(b));
        ctx.strokeStyle = color;
        ctx.lineWidth = width * s;
        ctx.setLineDash(dashed ? [10 * s, 8 * s] : []);
        ctx.stroke();
        if (fill) {
          ctx.lineTo(X(points.at(-1)[0]), Y(Math.max(y[0], 0)));
          ctx.lineTo(X(points[0][0]), Y(Math.max(y[0], 0)));
          ctx.closePath();
          ctx.globalAlpha = 0.18;
          ctx.fillStyle = color;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
      ctx.setLineDash([]);
      ctx.restore();
      ctx.strokeStyle = '#39455c';
      ctx.lineWidth = 2.5 * s;
      ctx.beginPath();
      ctx.moveTo(left, top - 8 * s);
      ctx.lineTo(left, bottom);
      ctx.lineTo(right + 8 * s, bottom);
      ctx.stroke();
      ctx.fillStyle = '#39455c';
      ctx.font = `${17 * s}px system-ui, sans-serif`;
      ctx.textBaseline = 'middle';
      // Os extremos alinham para dentro: números longos não saem do painel.
      x.forEach((v, i) => {
        ctx.textAlign = i ? 'right' : 'left';
        ctx.fillText(num(v, 3), X(v) + (i ? 4 : -4) * s, bottom + 13 * s);
      });
      ctx.textAlign = 'right';
      for (const v of y) ctx.fillText(num(v, 3), left - 6 * s, Y(v));
      ctx.font = `600 ${19 * s}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(xlabel, (left + right) / 2, H - 15 * s);
      ctx.save();
      ctx.translate(17 * s, (top + bottom) / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(ylabel, 0, 0);
      ctx.restore();
      if (title) ctx.fillText(title, W / 2, 17 * s);
      for (const { at, text, color = palette.red } of marks) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(X(at[0]), Y(at[1]), 6.5 * s, 0, 7);
        ctx.fill();
        if (!text) continue;
        const flip = X(at[0]) > right - 110 * s;
        ctx.textAlign = flip ? 'right' : 'left';
        ctx.fillText(text, X(at[0]) + (flip ? -11 : 11) * s, Math.max(top + 10 * s, Y(at[1]) - 12 * s));
      }
    };
    const node = panel(w, h, paint, opts);
    node.plot = (next) => {
      state = { ...state, ...next };
      node.redraw(paint);
    };
    return node;
  }

  /** Recebe a luz que chega à peça a cada traçado (src/optics/CONTRATO.md). */
  function onLight(fn) {
    root.userData.onLight = fn;
  }
  /** Recebe tensões, correntes e potência da peça a cada quadro simulado (src/circuits/CONTRATO.md). */
  function onCircuit(fn) {
    root.userData.onCircuit = fn;
  }
  return {
    T,
    vec,
    palette,
    num,
    root,
    material,
    mesh,
    group,
    box,
    sphere,
    cylinder,
    cone,
    torus,
    lathe,
    prism,
    rod,
    arrow,
    tube,
    line,
    spring,
    surface,
    dots,
    label,
    panel,
    chart,
    onLight,
    onCircuit,
  };
}

export { makeKit, num, palette };
