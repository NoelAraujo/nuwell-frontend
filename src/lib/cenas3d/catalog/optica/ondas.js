// Peças e cenas de óptica ondulatória, polarização e detecção. Contrato em ../../optics/CONTRATO.md.
import { num, palette } from '../kit.js';
import { screenImage } from '../../optics/waves.js';

/*
 * Convenções:
 * - Centro óptico em z = 60 (AXIS); a luz chega por −x e segue para +x; as faces ativas ficam em x = 0.
 * - Vista da luz chegando (olhando para +x), a direita é −y. Em `u` (coordenada da superfície) o sentido positivo é +y.
 * - Ângulos de polarização/eixo: a partir da vertical (z), girando para +y.
 * - Impactos em hits[id] são tratados como o que CHEGA ao elemento (potência e polarização incidentes).
 */
const AXIS = 60;
const RAD = Math.PI / 180;
const LAMBDA0 = 633;
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
const hitsOf = (light, id) => light?.hits?.[id] || [];
/** Potência total respeitando interferência coerente (fase via opl) quando há múltiplos feixes coerentes. */
function coherentPower(hits) {
  if (!hits.length) return 0;
  const groups = new Map();
  hits.forEach((k, i) => {
    const key = k.coherent === false ? 'i' + i : `${k.source}|${k.emitter}|${k.ray}|${k.wavelength}`;
    (groups.get(key) || groups.set(key, []).get(key)).push(k);
  });
  let total = 0;
  for (const G of groups.values()) {
    if (G.length === 1) {
      total += G[0].power;
      continue;
    }
    const lam = G[0].wavelength * 1e-6;
    const o0 = G[0].opl || 0;
    let qr = 0,
      qi = 0;
    for (const k of G) {
      const a = Math.sqrt(Math.max(0, k.power));
      const ph = ((2 * Math.PI) / lam) * ((k.opl || 0) - o0);
      qr += a * Math.cos(ph);
      qi += a * Math.sin(ph);
    }
    total += qr * qr + qi * qi;
  }
  return total;
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const mW = (x) => (x < 5e-4 ? '0 mW' : num(x, 3) + ' mW');
const nm = (x) => num(x, 3) + ' nm';
const grau = (x) => num(x, 3) + '°';
const mm = (x) => num(x, 3) + ' mm';
const wavelengthOf = (hits) => (hits.length ? hits.reduce((a, b) => (b.power > a.power ? b : a)).wavelength : LAMBDA0);
const spread = (hits) => {
  const w = hits.map((h) => h.wavelength);
  return w.length ? [Math.min(...w), Math.max(...w)] : [LAMBDA0, LAMBDA0];
};

/* ---------- Desenho comum ---------- */

/** Base e poste de bancada até a altura `top`. */
function stand(k, top, { x = 0, depth = 30, width = 56, length = depth } = {}) {
  k.box(length, width, 6, palette.dark, { at: [x, 0, 3], look: 'metal' });
  k.cylinder(4, top - 5, palette.steel, { at: [x, 0, 5 + (top - 5) / 2], look: 'metal' });
}

/** Desenho 2D transparente numa face voltada para −x. draw(ctx) usa unidades da peça, origem no centro. */
function decal(k, w, h, draw, { at, density = 8 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * density);
  canvas.height = Math.round(h * density);
  const ctx = canvas.getContext('2d');
  ctx.scale(density, density);
  ctx.translate(w / 2, h / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineCap = ctx.lineJoin = 'round';
  draw(ctx);
  const map = new k.T.CanvasTexture(canvas);
  map.colorSpace = k.T.SRGBColorSpace;
  map.anisotropy = 4;
  const geometry = new k.T.PlaneGeometry(w, h).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2);
  const node = new k.T.Mesh(
    geometry,
    new k.T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: k.T.DoubleSide }),
  );
  node.position.set(...at);
  k.root.add(node);
  return node;
}

/** Escala graduada circular (a cada 10°, números a cada 30°), 0° em cima e crescendo para +y (esquerda de quem olha). */
function dial(k, text) {
  decal(
    k,
    92,
    92,
    (ctx) => {
      ctx.strokeStyle = '#f1f5f9';
      ctx.fillStyle = '#f1f5f9';
      for (let a = 0; a < 360; a += 10) {
        const major = a % 90 === 0,
          r0 = major ? 25.5 : 28.2,
          r1 = 31;
        const sx = -Math.sin(a * RAD),
          sy = -Math.cos(a * RAD);
        ctx.lineWidth = major ? 1 : 0.55;
        ctx.beginPath();
        ctx.moveTo(sx * r0, sy * r0);
        ctx.lineTo(sx * r1, sy * r1);
        ctx.stroke();
        if (a % 30 === 0) {
          ctx.font = '600 4.6px system-ui, sans-serif';
          ctx.fillText(String(a), sx * 38.5, sy * 38.5);
        }
      }
      if (text) {
        ctx.font = '700 9px system-ui, sans-serif';
        ctx.fillStyle = '#172338';
        ctx.fillText(text, 0, 41);
      }
    },
    { at: [-4.4, 0, AXIS] },
  );
}

/** Montagem rotatória: poste, anel fixo graduado e um grupo central que gira com o eixo (graus a partir de z para +y). */
function rotary(k, axis, text) {
  stand(k, AXIS - 27);
  k.torus(31, 3.5, palette.dark, { axis: 'x', at: [0, 0, AXIS], look: 'metal' });
  dial(k, text);
  const disc = k.group([0, 0, AXIS]);
  disc.rotation.x = -axis * RAD;
  // Marca do eixo no aro externo, que gira junto com o disco.
  k.box(4, 3, 7, palette.orange, { at: [-0.5, 0, 28.5], to: disc });
  return disc;
}

/* ---------- Anteparo ---------- */

const IW = 240,
  IH = 180,
  SW = 120,
  SH = 90;
const STEPS = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20];

function drawGrid(ctx, magnify) {
  const mmPx = (IW / SW) * magnify;
  const step = STEPS.find((s) => s * mmPx >= 14) || 20;
  ctx.save();
  ctx.lineWidth = 1;
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const halfW = SW / magnify / 2,
    halfH = SH / magnify / 2;
  for (let m = -Math.floor(halfW / step) * step; m <= halfW + 1e-9; m += step) {
    const x = IW / 2 + m * mmPx;
    ctx.strokeStyle = Math.abs(m) < 1e-9 ? '#00000088' : '#00000033';
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, IH);
    ctx.stroke();
  }
  for (let m = -Math.floor(halfH / step) * step; m <= halfH + 1e-9; m += step) {
    const y = IH / 2 - m * mmPx;
    ctx.strokeStyle = Math.abs(m) < 1e-9 ? '#00000088' : '#00000033';
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(IW, y);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffffd0';
  ctx.fillRect(2, IH - 14, 66, 12);
  ctx.fillStyle = '#172338';
  ctx.textAlign = 'left';
  ctx.fillText('grade ' + num(step, 2) + ' mm', 5, IH - 12);
  ctx.restore();
}

const anteparo = {
  id: 'opt-anteparo',
  name: 'Anteparo',
  words: 'tela projeção franjas padrão difração interferência alvo',
  icon: 'M4 5h16v11H4zM12 16v4M8 20h8M8 9h.01M12 9h.01M16 9h.01',
  params: [
    { key: 'ampliacao', label: 'Ampliação da imagem', unit: '×', min: 1, max: 50, step: 1, value: 1 },
    { key: 'grade', label: 'Grade em mm', value: false },
  ],
  readings(v, light) {
    const hits = hitsOf(light, 'tela');
    if (!hits.length) return [['Estado', 'Sem luz']];
    const P = sum(hits, (h) => h.power);
    const cu = sum(hits, (h) => h.power * h.local[0]) / (P || 1),
      cv = sum(hits, (h) => h.power * h.local[1]) / (P || 1);
    const rows = [
      ['Ponto médio (→, ↑)', '(' + num(-cu, 3) + '; ' + num(cv, 3) + ') mm'],
      ['Potência recebida', mW(P)],
      ['Manchas', String(hits.length)],
    ];
    const slit = hits.find((h) => h.pattern?.length);
    if (slit) {
      const p = slit.pattern.at(-1),
        L = slit.distance || 0,
        lambda = slit.wavelength;
      if (p.shape === 'circle' && p.width > 0 && L > 0) {
        rows.push(['1º mínimo de Airy (1,22λL/D)', mm((1.22 * lambda * L) / (p.width * 1000))]);
      } else {
        if (p.count >= 2 && p.spacing > 0 && L > 0) {
          rows.push(['Espaçamento das franjas', mm((lambda * L) / (p.spacing * 1000)) + ' (λL/d)']);
        }
        if (p.width > 0 && L > 0) rows.push(['Largura do máximo central', mm((2 * lambda * L) / (p.width * 1000))]);
      }
    } else if (hits.length > 1) {
      const [a, b] = spread(hits);
      if (b - a < 1) rows.push(['Interferência', hits.length + ' feixes coerentes']);
    }
    return rows.slice(0, 5);
  },
  model:
    'Franjas da dupla fenda: Δy = λL/d; máximo central da fenda simples: 2λL/a (Fraunhofer, L ≫ d, a). A imagem é a soma das manchas e dos padrões calculados; a ampliação só aumenta a visualização.',
  size: 80,
  optics() {
    return [{ id: 'tela', type: 'screen', at: [0, 0, AXIS], normal: [1, 0, 0], size: [SW, SH] }];
  },
  build(k, v) {
    const board = k.box(3, SW + 6, SH + 6, palette.light, { at: [1.5, 0, AXIS], look: 'matte', round: 1 });
    k.box(3.2, SW + 3, SH + 3, palette.white, { at: [1.4, 0, AXIS], round: 0.5 });
    stand(k, AXIS - SH / 2 - 2, { x: 6, depth: 24, width: 70 });
    k.box(4, 30, 6, palette.dark, { at: [5, 0, AXIS - SH / 2 - 3], look: 'metal' });
    void board;
    const img = document.createElement('canvas');
    img.width = IW;
    img.height = IH;
    const ictx = img.getContext('2d');
    let signature = '';
    const paint = (ctx, hits) => {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (hits.length) {
        const data = screenImage(hits, { w: IW, h: IH, width: SW, height: SH, magnify: v.ampliacao });
        ictx.putImageData(new ImageData(new Uint8ClampedArray(data), IW, IH), 0, 0);
        // Vista de quem olha para +x: u positivo fica à esquerda.
        ctx.translate(IW, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(img, 0, 0);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      } else {
        ctx.fillStyle = '#f2f5f9';
        ctx.fillRect(0, 0, IW, IH);
      }
      if (v.grade) drawGrid(ctx, v.ampliacao);
      ctx.restore();
    };
    const face = k.panel(SW, SH, (ctx) => paint(ctx, []), { density: 2, at: [0, 0, AXIS] });
    face.geometry.rotateZ(-Math.PI / 2);
    face.position.x = -0.05;
    k.onLight((light) => {
      const hits = hitsOf(light, 'tela');
      const o0 = hits[0]?.opl || 0;
      const sig = JSON.stringify([
        v.ampliacao,
        v.grade,
        hits.map((h) => [
          Math.round(h.local[0] * 100),
          Math.round(h.local[1] * 100),
          Math.round(h.power * 1e4),
          Math.round(h.wavelength),
          Math.round(((h.opl || 0) - o0) * 1e9),
          h.pattern ?? 0,
          h.dir.map((d) => Math.round(d * 1e6)),
          Math.round((h.distance || 0) * 10),
        ]),
      ]);
      if (sig === signature) return;
      signature = sig;
      face.redraw((ctx) => paint(ctx, hits));
    });
  },
};

/* ---------- Medidor de potência ---------- */

const medidor = {
  id: 'opt-medidor',
  name: 'Medidor de potência',
  words: 'detector sensor fotodiodo potência mw intensidade wattímetro',
  icon: 'M3 17h18M5 17a7 7 0 0 1 14 0M12 17l4-6M6 20h12',
  params: [{ key: 'ref', label: 'Potência de referência I₀', unit: 'mW', min: 0.01, max: 100, step: 0.01, value: 1 }],
  readings(v, light) {
    const hits = hitsOf(light, 'sensor');
    if (!hits.length) return [['Estado', 'Sem luz']];
    const P = coherentPower(hits),
      [a, b] = spread(hits);
    return [
      ['Potência', mW(P)],
      [
        'Comprimento de onda',
        b - a < 1 ? nm(wavelengthOf(hits)) : 'luz branca (' + num(a, 3) + '–' + num(b, 3) + ' nm)',
      ],
      ['Intensidade relativa I/I₀', num(P / v.ref, 3)],
    ];
  },
  model:
    'A leitura é a soma das potências que chegam ao sensor (mW). I/I₀ é a razão com a potência de referência escolhida; a figura não depende do diâmetro do sensor.',
  size: 80,
  optics() {
    return [{ id: 'sensor', type: 'meter', at: [0, 0, AXIS], normal: [1, 0, 0], radius: 11 }];
  },
  build(k) {
    k.box(70, 56, 6, palette.dark, { at: [30, 0, 3], look: 'metal' });
    k.cylinder(4, AXIS - 12, palette.steel, { at: [7, 0, 5 + (AXIS - 12) / 2], look: 'metal' });
    k.cylinder(14, 10, palette.dark, { axis: 'x', at: [5, 0, AXIS], look: 'metal' });
    k.cylinder(11, 1.2, '#0f172a', { axis: 'x', at: [-0.6, 0, AXIS], look: 'matte' });
    k.torus(12, 1.2, palette.steel, { axis: 'x', at: [-1.3, 0, AXIS], look: 'metal' });
    k.tube(
      [
        [10, 0, AXIS],
        [24, 0, AXIS + 2],
        [34, 0, AXIS - 6],
        [36, 0, 40],
      ],
      1.1,
      palette.black,
      { smooth: true },
    );
    k.box(34, 46, 34, palette.steel, { at: [48, 0, 23], look: 'metal', round: 2 });
    const screen = k.panel(
      30,
      13,
      (ctx, w, h) => {
        ctx.fillStyle = '#0b1d14';
        ctx.fillRect(0, 0, w, h);
      },
      { density: 10, at: [48, -23.2, 26], background: '#0b1d14' },
    );
    const topScreen = k.panel(
      30,
      18,
      (ctx, w, h) => {
        ctx.fillStyle = '#0b1d14';
        ctx.fillRect(0, 0, w, h);
      },
      { density: 10, flat: true, at: [48, 0, 40.2], background: '#0b1d14' },
    );
    let last;
    const drawReadout = (text) => (ctx, w, h) => {
      ctx.fillStyle = '#0b1d14';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#7cf0a8';
      ctx.font = `700 ${h * 0.46}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, h / 2 + h * 0.03);
    };
    const show = (text) => {
      if (text === last) return;
      last = text;
      const paint = drawReadout(text);
      screen.redraw(paint);
      topScreen.redraw(paint);
    };
    show('0 mW');
    k.onLight((light) => show(mW(coherentPower(hitsOf(light, 'sensor')))));
    k.cylinder(2.4, 2, palette.red, { axis: 'y', at: [60, -23.5, 14], look: 'glow' });
  },
};

/* ---------- Fenda ---------- */

const PLATE_W = 60,
  PLATE_H = 50;
const slitCount = (v) => (v.tipo === 'dupla' ? 2 : v.tipo === 'multipla' ? v.fendas : 1);
const slitShape = (v) => (v.tipo === 'circular' ? 'circle' : v.tipo === 'fio' ? 'wire' : 'slit');

const fenda = {
  id: 'opt-fenda',
  name: 'Fenda',
  words: 'fenda simples dupla young múltipla difração interferência fraunhofer circular airy orifício fio babinet',
  icon: 'M4 3h4v7H4zM4 14h4v7H4zM10 3h4v18h-4zM16 3h4v7h-4zM16 14h4v7h-4z',
  params: [
    {
      key: 'tipo',
      label: 'Tipo',
      value: 'dupla',
      options: [
        ['simples', 'Fenda simples'],
        ['dupla', 'Fenda dupla'],
        ['multipla', 'Várias fendas'],
        ['circular', 'Abertura circular (Airy)'],
        ['fio', 'Fio fino (Babinet)'],
      ],
    },
    { key: 'largura', label: 'Largura / diâmetro (a ou D)', unit: 'µm', min: 10, max: 500, step: 5, value: 80 },
    {
      key: 'distancia',
      label: 'Distância entre fendas d',
      unit: 'µm',
      min: 50,
      max: 1000,
      step: 10,
      value: 250,
      when: (v) => v.tipo === 'dupla' || v.tipo === 'multipla',
    },
    {
      key: 'fendas',
      label: 'Número de fendas',
      min: 3,
      max: 10,
      step: 1,
      value: 5,
      when: (v) => v.tipo === 'multipla',
    },
  ],
  readings(v, light) {
    const hits = hitsOf(light, 'fenda');
    const lambda = hits.length ? wavelengthOf(hits) : LAMBDA0,
      L = lambda * 1e-6; // mm
    const a = v.largura * 1e-3,
      d = v.distancia * 1e-3,
      N = slitCount(v),
      shape = slitShape(v);
    const ang = (s) => (s < 1 ? grau(Math.asin(s) / RAD) : '—');
    const rows = [['Comprimento de onda', nm(lambda) + (hits.length ? '' : ' (padrão)')]];
    if (shape === 'circle') {
      rows.push(['1º mínimo de Airy (sen θ = 1,22λ/D)', ang((1.22 * L) / a)]);
      rows.push(['Diâmetro angular do disco de Airy', ang((2.44 * L) / a)]);
    } else {
      rows.push(['1º mínimo da difração (sen θ = λ/a)', ang(L / a)]);
      if (N >= 2) {
        rows.push(['1º máximo de interferência (sen θ = λ/d)', ang(L / d)]);
        rows.push(['Franjas no máximo central', '≈ ' + num((2 * d) / a, 3)]);
        if (N > 2) rows.push(['Máximos secundários entre os principais', String(N - 2)]);
      } else rows.push(['Largura angular do máximo central', grau(2 * (Math.asin(Math.min(1, L / a)) / RAD))]);
    }
    return rows.slice(0, 5);
  },
  model: (v) =>
    v.tipo === 'circular'
      ? 'Difração em abertura circular (Airy): I(θ) ∝ [2J₁(x)/x]², primeiro mínimo em sen θ = 1,22 λ/D. Orifício exagerado na figura.'
      : v.tipo === 'fio'
        ? 'Princípio de Babinet: um fio fino de espessura a produz o mesmo padrão de difração de uma fenda simples (mínimos em a sen θ = mλ), fora do feixe direto.'
        : 'Fraunhofer: mínimos da fenda a sen θ = mλ; máximos da interferência d sen θ = mλ' +
          (slitCount(v) > 2 ? ' (N fendas: N−2 máximos secundários entre os principais).' : '.') +
          ' Na figura, fendas e espaçamentos estão exagerados, fora de escala.',
  size: 80,
  optics(v) {
    const N = slitCount(v);
    return [
      {
        id: 'fenda',
        type: 'slit',
        at: [0, 0, AXIS],
        normal: [1, 0, 0],
        size: [PLATE_W - 4, PLATE_H - 4],
        count: N,
        width: v.largura,
        spacing: v.distancia,
        shape: slitShape(v),
        main: true,
      },
    ];
  },
  build(k, v) {
    const N = slitCount(v),
      shape = slitShape(v);
    stand(k, AXIS - PLATE_H / 2 + 1);
    if (shape === 'circle') {
      k.box(2.4, PLATE_W, PLATE_H, palette.black, { at: [1.2, 0, AXIS], round: 0.3 });
      const hole = clamp(1.5 + v.largura / 60, 1.8, 10);
      k.cylinder(hole, 2.7, '#dbeafe', { axis: 'x', at: [1.2, 0, AXIS], look: 'glass', opacity: 0.35 });
      k.torus(hole, 0.5, palette.steel, { axis: 'x', at: [0, 0, AXIS], look: 'metal' });
    } else if (shape === 'wire') {
      const f = 5;
      k.box(2.4, f, PLATE_H, palette.black, { at: [1.2, -PLATE_W / 2 + f / 2, AXIS], round: 0.3 });
      k.box(2.4, f, PLATE_H, palette.black, { at: [1.2, PLATE_W / 2 - f / 2, AXIS], round: 0.3 });
      k.cylinder(clamp(0.4 + v.largura / 250, 0.4, 2.2), PLATE_H, palette.brass, {
        at: [1.2, 0, AXIS],
        look: 'metal',
      });
    } else {
      const pitch = clamp(v.distancia / 50, 3, (PLATE_W - 8) / N);
      const open = Math.min(pitch * 0.6, 1 + v.largura / 100);
      const centers = Array.from({ length: N }, (_, i) => (i - (N - 1) / 2) * pitch);
      const edges = [-PLATE_W / 2];
      centers.forEach((c) => edges.push(c - open / 2, c + open / 2));
      edges.push(PLATE_W / 2);
      for (let i = 0; i < edges.length; i += 2) {
        const len = edges[i + 1] - edges[i];
        if (len > 0.01)
          k.box(2.4, len, PLATE_H, palette.black, { at: [1.2, (edges[i] + edges[i + 1]) / 2, AXIS], round: 0.3 });
      }
    }
    k.box(3, PLATE_W + 4, 2.5, palette.steel, { at: [1.2, 0, AXIS + PLATE_H / 2 + 0.6], look: 'metal', round: 0.4 });
    k.box(3, PLATE_W + 4, 2.5, palette.steel, { at: [1.2, 0, AXIS - PLATE_H / 2 - 0.6], look: 'metal', round: 0.4 });
    const legenda =
      shape === 'circle'
        ? 'abertura circular · Airy'
        : shape === 'wire'
          ? 'fio fino · Babinet'
          : N === 1
            ? 'fenda simples'
            : N + ' fendas · fora de escala';
    decal(
      k,
      60,
      8,
      (ctx) => {
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '600 4px system-ui, sans-serif';
        ctx.fillText(legenda, 0, 0);
      },
      { at: [-0.2, 0, AXIS - PLATE_H / 2 + 4] },
    );
  },
};

/* ---------- Rede de difração ---------- */

const rede = {
  id: 'opt-rede',
  name: 'Espectro na rede',
  words: 'grade difração espectro linhas por mm dispersão ordens',
  icon: 'M5 3v18M9 3v18M13 3v18M17 3v18M21 3v18M2 12h20',
  params: [{ key: 'linhas', label: 'Linhas por milímetro', unit: 'mm⁻¹', min: 50, max: 1000, step: 10, value: 300 }],
  readings(v, light) {
    const hits = hitsOf(light, 'rede');
    const [a, b] = spread(hits),
      white = b - a >= 1;
    const d = 1000 / v.linhas; // µm
    const theta = (m, lambda) => {
      const s = (m * lambda * 1e-3) / d;
      return s < 1 ? Math.asin(s) / RAD : NaN;
    };
    const f = (m) =>
      white
        ? num(theta(m, a), 3) + '° a ' + (Number.isNaN(theta(m, b)) ? '—' : num(theta(m, b), 3) + '°')
        : Number.isNaN(theta(m, a))
          ? '—'
          : grau(theta(m, a));
    return [
      ['Passo d', num(d, 3) + ' µm'],
      [white ? 'λ (espectro)' : 'Comprimento de onda', white ? num(a, 3) + '–' + nm(b) : nm(hits.length ? a : LAMBDA0)],
      ['Ordem 1 (d sen θ = λ)', f(1)],
      ['Ordem 2', f(2)],
    ];
  },
  model:
    'd sen θₘ = mλ com d = 1/(linhas por mm). O feixe branco abre em espectro; violeta desvia menos que vermelho. Na figura as linhas estão exageradas.',
  size: 80,
  optics(v) {
    return [
      {
        id: 'rede',
        type: 'grating',
        at: [0, 0, AXIS],
        normal: [1, 0, 0],
        radius: 16,
        lines: v.linhas,
        orders: 2,
        main: true,
      },
    ];
  },
  build(k, v) {
    stand(k, AXIS - 27);
    const frame = palette.wood;
    k.box(2.4, 54, 8, frame, { at: [1.2, 0, AXIS + 23], round: 0.4 });
    k.box(2.4, 54, 8, frame, { at: [1.2, 0, AXIS - 23], round: 0.4 });
    k.box(2.4, 8, 38, frame, { at: [1.2, 23, AXIS], round: 0.4 });
    k.box(2.4, 8, 38, frame, { at: [1.2, -23, AXIS], round: 0.4 });
    k.box(0.8, 38, 38, palette.glass, { at: [1.2, 0, AXIS], look: 'glass', opacity: 0.35 });
    decal(
      k,
      38,
      38,
      (ctx) => {
        const grad = ctx.createLinearGradient(-19, 0, 19, 0);
        ['#7f3fbf', '#3659d6', '#1d9a68', '#f0b429', '#e0433f'].forEach((c, i) => grad.addColorStop(i / 4, c));
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = grad;
        ctx.fillRect(-16, -16, 32, 32);
        ctx.globalAlpha = 0.5;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 0.18;
        const n = clamp(Math.round(v.linhas / 25), 4, 40);
        for (let i = 0; i < n; i++) {
          const x = -16 + (32 * (i + 0.5)) / n;
          ctx.beginPath();
          ctx.moveTo(x, -16);
          ctx.lineTo(x, 16);
          ctx.stroke();
        }
      },
      { at: [-0.2, 0, AXIS] },
    );
    decal(
      k,
      44,
      7,
      (ctx) => {
        ctx.fillStyle = '#172338';
        ctx.font = '700 4.4px system-ui, sans-serif';
        ctx.fillText(v.linhas + ' linhas/mm', 0, 0);
      },
      { at: [-0.2, 0, AXIS + 23] },
    );
  },
};

/* ---------- Polarizador ---------- */

const polarizador = {
  id: 'opt-polarizador',
  name: 'Polarizador',
  words: 'polaroide malus analisador polarização eixo de transmissão filtro polarizador',
  icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 5v14M8 8v8M16 8v8',
  params: [{ key: 'eixo', label: 'Eixo de transmissão', unit: '°', min: 0, max: 180, step: 1, value: 0 }],
  readings(v, light) {
    const rows = [['Eixo de transmissão', grau(v.eixo)]];
    const hits = hitsOf(light, 'polarizador');
    if (!hits.length) return rows;
    const P = sum(hits, (h) => h.power);
    const h = hits[0];
    if (h.pol && h.pol.degree > 0.5) {
      const dth = h.pol.angle - v.eixo;
      const T = Math.cos(dth * RAD) ** 2;
      rows.push(
        ['Polarização incidente', grau(h.pol.angle)],
        ['I/I₀ = cos²(Δθ)', num(T, 3)],
        ['Potência que sai', mW(P * T)],
      );
    } else rows.push(['Luz não polarizada', 'I/I₀ = 0,5'], ['Potência que sai', mW(P / 2)]);
    return rows;
  },
  model:
    'Lei de Malus: I = I₀ cos²(θ − θ_eixo) para luz linearmente polarizada; luz natural perde metade da potência. Polarizador ideal, sem perdas por reflexão.',
  size: 80,
  optics(v) {
    return [
      {
        id: 'polarizador',
        type: 'polarizer',
        at: [0, 0, AXIS],
        normal: [1, 0, 0],
        radius: 25,
        axis: v.eixo,
        main: true,
      },
    ];
  },
  build(k, v) {
    const disc = rotary(k, v.eixo, '');
    k.cylinder(26, 1.6, '#4b5468', { axis: 'x', look: 'glass', opacity: 0.6, to: disc });
    k.box(2, 1.4, 48, '#f8fafc', { at: [-1, 0, 0], to: disc, look: 'glow' });
    k.cone(2.2, 5, '#f8fafc', { at: [-1, 0, 24], to: disc, look: 'glow' }).rotation.set(0, 0, 0);
    for (const s of [-1, 1]) k.box(2, 0.6, 12, '#f8fafc', { at: [-1, s * 8, 0], to: disc, look: 'glow' });
  },
};

/* ---------- Lâmina de onda ---------- */

const WAVE = { quarto: 0.25, meia: 0.5 };
const lamina = {
  id: 'opt-lamina',
  name: 'Lâmina de onda',
  words: 'retardador λ/4 λ/2 meia onda quarto de onda birrefringente circular polarização',
  icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM7 15c2-8 3-8 5 0s3 8 5 0',
  params: [
    {
      key: 'tipo',
      label: 'Tipo',
      value: 'quarto',
      options: [
        ['quarto', 'Quarto de onda (λ/4)'],
        ['meia', 'Meia onda (λ/2)'],
      ],
    },
    { key: 'eixo', label: 'Eixo rápido', unit: '°', min: 0, max: 180, step: 1, value: 45 },
  ],
  readings(v, light) {
    const rows = [
      ['Retardo', v.tipo === 'quarto' ? 'λ/4 (90°)' : 'λ/2 (180°)'],
      ['Eixo rápido', grau(v.eixo)],
    ];
    const h = hitsOf(light, 'lamina')[0];
    if (!h?.pol || h.pol.degree < 0.5) return rows;
    const delta = h.pol.angle - v.eixo;
    if (v.tipo === 'meia') {
      let out = (2 * v.eixo - h.pol.angle) % 180;
      if (out < 0) out += 180;
      rows.push(['Entra linear a', grau(h.pol.angle)], ['Sai linear a (2θ_eixo − θ)', grau(out)]);
    } else {
      const s = Math.sin(2 * delta * RAD);
      const chi = Math.asin(clamp(s, -1, 1)) / 2 / RAD;
      rows.push(
        ['Entra linear a', grau(h.pol.angle)],
        [
          'Saída',
          Math.abs(s) > 0.998
            ? 'circular ' + (s > 0 ? 'à esquerda' : 'à direita')
            : Math.abs(s) < 0.002
              ? 'linear (inalterada)'
              : 'elíptica (χ = ' + grau(Math.abs(chi)) + ')',
        ],
      );
    }
    return rows.slice(0, 5);
  },
  model:
    'Lâmina de retardo: defasagem de 90° (λ/4) ou 180° (λ/2) entre os eixos rápido e lento. λ/2 espelha a polarização em torno do eixo; λ/4 a 45° do campo produz luz circular. Cálculo com matrizes de Jones.',
  size: 80,
  optics(v) {
    return [
      {
        id: 'lamina',
        type: 'waveplate',
        at: [0, 0, AXIS],
        normal: [1, 0, 0],
        radius: 25,
        axis: v.eixo,
        retardance: WAVE[v.tipo],
        main: true,
      },
    ];
  },
  build(k, v) {
    const disc = rotary(k, v.eixo, v.tipo === 'quarto' ? 'λ/4' : 'λ/2');
    k.cylinder(26, 2, '#d9a441', { axis: 'x', look: 'glass', opacity: 0.5, to: disc });
    k.box(2, 1.4, 48, '#fef3c7', { at: [-1.2, 0, 0], to: disc, look: 'glow' });
    k.box(2, 48, 1.0, '#7dd3fc', { at: [-1.2, 0, 0], to: disc, look: 'glow' });
  },
};

/* ---------- Filtro ---------- */

const BANDS = { vermelho: [600, 700], verde: [500, 570], azul: [430, 500] };
const TINT = { vermelho: palette.red, verde: palette.green, azul: palette.blue, neutro: '#6b7280' };

const filtro = {
  id: 'opt-filtro',
  name: 'Filtro de cor',
  words: 'filtro colorido passa-banda neutro nd densidade atenuador vermelho verde azul',
  icon: 'M3 4h18l-7 8v7l-4 2v-9z',
  params: [
    {
      key: 'cor',
      label: 'Cor',
      value: 'vermelho',
      options: [
        ['vermelho', 'Vermelho (600–700 nm)'],
        ['verde', 'Verde (500–570 nm)'],
        ['azul', 'Azul (430–500 nm)'],
        ['neutro', 'Neutro (cinza)'],
      ],
    },
    { key: 'transmissao', label: 'Transmissão na banda', min: 0.05, max: 1, step: 0.05, value: 0.8 },
  ],
  readings(v, light) {
    const band = BANDS[v.cor];
    const rows = [
      ['Banda passante', band ? band[0] + '–' + band[1] + ' nm' : 'todo o visível'],
      ['Transmissão', num(v.transmissao * 100, 3) + ' %'],
    ];
    if (!band) rows.push(['Densidade óptica', num(-Math.log10(v.transmissao), 3)]);
    const hits = hitsOf(light, 'filtro');
    if (hits.length) {
      const inBand = (h) => !band || (h.wavelength >= band[0] && h.wavelength <= band[1]);
      rows.push(['Potência entrando', mW(sum(hits, (h) => h.power))]);
      rows.push(['Potência saindo', mW(sum(hits, (h) => (inBand(h) ? h.power * v.transmissao : 0)))]);
    }
    return rows.slice(0, 5);
  },
  model:
    'Passa-banda ideal: transmite a fração T dentro da banda e bloqueia fora dela; o filtro neutro atenua todos os comprimentos de onda por igual (DO = −log₁₀ T).',
  size: 80,
  optics(v) {
    const el = {
      id: 'filtro',
      type: 'filter',
      at: [0, 0, AXIS],
      normal: [1, 0, 0],
      radius: 24,
      transmit: v.transmissao,
      main: true,
    };
    if (BANDS[v.cor]) el.band = BANDS[v.cor];
    return [el];
  },
  build(k, v) {
    stand(k, AXIS - 28);
    k.torus(27, 3, palette.dark, { axis: 'x', at: [0, 0, AXIS], look: 'metal' });
    const dense = v.cor === 'neutro' ? 0.35 + 0.5 * (1 - v.transmissao) : 0.55;
    k.cylinder(26, 2.4, TINT[v.cor], { axis: 'x', at: [0, 0, AXIS], look: 'glass', opacity: dense });
    decal(
      k,
      30,
      7,
      (ctx) => {
        ctx.fillStyle = '#f1f5f9';
        ctx.font = '700 4.5px system-ui, sans-serif';
        ctx.fillText(v.cor === 'neutro' ? 'ND ' + num(-Math.log10(v.transmissao), 2) : v.cor.toUpperCase(), 0, 0);
      },
      { at: [-3.4, 0, AXIS - 30] },
    );
  },
};

/* ---------- Íris ---------- */

const iris = {
  id: 'opt-iris',
  name: 'Diafragma íris',
  words: 'abertura íris diafragma pupila lâminas orifício circular',
  icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8l4 2v4l-4 2-4-2v-4z',
  params: [{ key: 'abertura', label: 'Abertura (diâmetro)', unit: 'mm', min: 1, max: 50, step: 0.5, value: 12 }],
  readings(v, light) {
    const rows = [
      ['Diâmetro da abertura', mm(v.abertura)],
      ['Área livre', num((Math.PI * (v.abertura / 2) ** 2) / 100, 3) + ' cm²'],
    ];
    const hits = hitsOf(light, 'iris');
    if (hits.length) rows.push(['Potência incidente', mW(sum(hits, (h) => h.power))]);
    return rows;
  },
  model:
    'Bloqueia tudo entre o raio da abertura e o raio externo (25 mm); dentro da abertura a luz passa sem alteração.',
  size: 80,
  optics(v) {
    return [
      {
        id: 'iris',
        type: 'aperture',
        at: [0, 0, AXIS],
        normal: [1, 0, 0],
        radius: v.abertura / 2,
        outer: 25,
        main: true,
      },
    ];
  },
  build(k, v) {
    stand(k, AXIS - 30);
    k.torus(29, 3.5, palette.steel, { axis: 'x', at: [0, 0, AXIS], look: 'metal' });
    k.box(3, 4, 12, palette.dark, { at: [0, 0, AXIS - 33], look: 'metal' });
    k.box(2.5, 3, 12, palette.orange, { at: [0, -26, AXIS - 21], round: 0.6 }).rotation.x = 0.7;
    const r = v.abertura / 2;
    decal(
      k,
      60,
      60,
      (ctx) => {
        const n = 7;
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        for (let i = 0; i <= n; i++) {
          const a = (i / n) * Math.PI * 2 - Math.PI / 2;
          ctx[i ? 'lineTo' : 'moveTo'](r * Math.cos(a), r * Math.sin(a));
        }
        ctx.closePath();
        ctx.fillStyle = '#1e293b';
        ctx.fill('evenodd');
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 0.35;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 - Math.PI / 2,
            b = a + 1.1;
          ctx.beginPath();
          ctx.moveTo(r * Math.cos(a), r * Math.sin(a));
          ctx.lineTo(26 * Math.cos(b), 26 * Math.sin(b));
          ctx.stroke();
        }
      },
      { at: [-0.3, 0, AXIS] },
    );
  },
};

/* ---------- Espelho com micrômetro (braço móvel do Michelson) ---------- */

const espelhoMicro = {
  id: 'opt-espelho-micro',
  name: 'Espelho com micrômetro',
  words: 'michelson espelho móvel micrômetro deslocamento interferômetro braço',
  icon: 'M6 4l12 16M4 20h6M14 3h6M17 3v5',
  params: [
    { key: 'deslocamento', label: 'Recuo do espelho', unit: 'nm', min: 0, max: 2000, step: 0.25, value: 0 },
    { key: 'giro', label: 'Giro da peça', unit: '°', min: -180, max: 180, step: 1, value: 0 },
    { key: 'inclinacao', label: 'Desalinhamento fino', unit: '°', min: -0.5, max: 0.5, step: 0.01, value: 0 },
  ],
  readings(v) {
    const lam = LAMBDA0;
    return [
      ['Recuo', num(v.deslocamento, 4) + ' nm'],
      ['Diferença de caminho 2d', num(2 * v.deslocamento, 4) + ' nm'],
      ['Ordem de interferência 2d/λ (633 nm)', num((2 * v.deslocamento) / lam, 3)],
      ['Centro', Math.abs((((2 * v.deslocamento) / lam) % 1) - 0.5) < 0.25 ? 'tende ao escuro' : 'tende ao claro'],
    ];
  },
  model:
    'Recuar o espelho de d aumenta o caminho de ida e volta em 2d: centro claro se 2d = mλ, escuro se 2d = (m + ½)λ; λ/4 de recuo troca claro por escuro. O recuo é imperceptível na figura.',
  size: 80,
  optics(v) {
    const g = v.giro * RAD,
      d = v.deslocamento * 1e-6; // nm → mm, para trás da face
    const t = v.inclinacao * RAD,
      a = g + t;
    return [
      {
        id: 'espelho',
        type: 'mirror',
        main: true,
        at: [d * Math.cos(g), -d * Math.sin(g), AXIS],
        normal: [-Math.cos(a), Math.sin(a), 0],
        R: 0,
        reflect: 0.98,
        radius: 12.5,
      },
    ];
  },
  build(k, v) {
    // Base e poste centrados em x = 0 (eixo de giro da face do espelho), com colar conectando ao suporte traseiro.
    stand(k, AXIS - 15, { depth: 44, width: 32 });
    const head = k.group([0, 0, 0]);
    head.rotation.z = -v.giro * RAD;
    // Bloco de união (colar do poste → carcaça do espelho), sem vãos flutuando.
    k.box(16, 14, 10, palette.dark, { at: [4, 0, AXIS - 16], look: 'metal', round: 1.2, to: head });
    // Carcaça cilíndrica do suporte + espelho polido encaixado na frente.
    k.cylinder(16, 9, palette.dark, { axis: 'x', at: [7.5, 0, AXIS], look: 'metal', to: head });
    k.cylinder(12.5, 5, '#e8eef6', { axis: 'x', at: [2.5, 0, AXIS], look: 'metal', to: head });
    k.cylinder(12.1, 0.3, '#f8fafc', { axis: 'x', at: [-0.1, 0, AXIS], look: 'mirror', to: head });
    // Corpo integrado do micrômetro: bucha fixa + fuso graduado + tambor serrilhado de latão que gira com o recuo.
    k.cylinder(6.5, 10, palette.steel, { axis: 'x', at: [16, 0, AXIS], look: 'metal', to: head });
    k.cylinder(3.4, 10, '#cbd5e1', { axis: 'x', at: [24, 0, AXIS], look: 'metal', to: head });
    const knob = k.group([32, 0, AXIS], head);
    knob.rotation.x = (v.deslocamento / 500) * Math.PI * 2;
    k.cylinder(6.8, 12, palette.brass, { axis: 'x', at: [0, 0, 0], look: 'knurl', to: knob });
    k.cylinder(4.5, 3, palette.dark, { axis: 'x', at: [7, 0, 0], look: 'knurl', to: knob });
    // Marca indicadora no tambor para mostrar a rotação do micrômetro na transição.
    k.box(10, 1.4, 1.4, '#172338', { at: [0, 0, 6.6], to: knob });
  },
};

/* ---------- Cenas ---------- */

const view = (turn, zoom) => ({ turn, tilt: 62, zoom });
const bancada = (part) => part('opt-mesa', { locked: true });
const LASER = { ligado: true, raios: 1 };

const cenaMalus = {
  id: 'opt-cena-malus',
  name: 'Transmissão e ângulo',
  hint: 'Potência transmitida por ângulo',
  build({ part, step }) {
    bancada(part);
    part('opt-laser', {
      x: -220,
      y: 0,
      lift: 0,
      params: { ...LASER, lambda: '633', potencia: 5, polarizado: true, angulo: 0 },
    });
    const pol = part('opt-polarizador', { x: -50, y: 0, lift: 0, params: { eixo: 0 } });
    const meter = part('opt-medidor', { x: 70, y: 0, lift: 0, params: { ref: 5 } });
    const overview = { turn: 0, tilt: 62, zoom: 135 };
    const camMedidor = { turn: -35, tilt: 58, zoom: 330, pan: [-0.05, 0] };
    const camPolarizador = { turn: -28, tilt: 58, zoom: 285, pan: [-0.12, 0.02] };
    step('1. Montagem: polarização', overview, [[pol, { eixo: 0 }]], {
      badge: 'P₀ = 5 mW',
      note: 'A luz atravessa o polarizador e chega ao medidor. Vamos acompanhar a potência no visor.',
    });
    step('2. Antes: eixos paralelos', camMedidor, [[pol, { eixo: 0 }]], {
      badge: '0° · 5 mW',
      focus: [meter],
      note: 'No visor do medidor, os eixos paralelos deixam passar os 5 mW do laser.',
    });
    step('3. Gire o analisador', camPolarizador, [[pol, { eixo: 60 }]], {
      badge: '1,25 mW · cos² 60° = 0,25',
      focus: [pol],
      note: 'Gire o eixo do polarizador até 60°: a componente transmitida cai para um quarto.',
    });
    step('4. Depois: potência transmitida', camMedidor, [[pol, { eixo: 60 }]], {
      badge: '5 → 1,25 mW',
      focus: [meter],
      note: 'Na mesma vista do visor, a leitura cai de 5 mW para 1,25 mW.',
    });
    step('5. Cruze os eixos', camPolarizador, [[pol, { eixo: 90 }]], {
      badge: '60° → 90°',
      focus: [pol],
      note: 'Gire o analisador até 90°: os eixos ficam perpendiculares e quase toda a luz é bloqueada.',
    });
    step('6. Depois: eixos cruzados', camMedidor, [[pol, { eixo: 90 }]], {
      badge: '90° · sem luz no sensor',
      focus: [meter],
      note: 'No mesmo medidor, não chega luz suficiente para formar uma leitura quando os eixos ficam cruzados.',
    });
  },
};

const cenaYoung = {
  id: 'opt-cena-young',
  name: 'Franjas de Young',
  hint: 'Espaçamento entre franjas',
  build({ part, step }) {
    bancada(part);
    const laser = part('opt-laser', {
      x: -320,
      y: 0,
      lift: 0,
      params: { ...LASER, lambda: '633', potencia: 2, polarizado: false },
    });
    const slit = part('opt-fenda', { x: -120, y: 0, lift: 0, params: { tipo: 'dupla', largura: 80, distancia: 250 } });
    const screen = part('opt-anteparo', { x: 280, y: 0, lift: 0, params: { ampliacao: 28, grade: true } });
    const overview = { turn: -50, tilt: 62, zoom: 125 };
    const camAnteparo = { turn: -90, tilt: 82, zoom: 210, pan: [0.12, 0.02] };
    const camLaser = { turn: -35, tilt: 62, zoom: 190, pan: [0.68, -0.2] };
    step(
      '1. Montagem: dupla fenda',
      overview,
      [
        [laser, { lambda: '633' }],
        [slit, { distancia: 250 }],
        [screen, { ampliacao: 28 }],
      ],
      { badge: 'd = 250 µm · λ = 633 nm', note: 'A luz vermelha atravessa as duas fendas e forma franjas no anteparo.' },
    );
    step(
      '2. Antes: franjas vermelhas',
      camAnteparo,
      [
        [laser, { lambda: '633' }],
        [slit, { distancia: 250 }],
        [screen, { ampliacao: 28 }],
      ],
      {
        badge: 'Δy = 1,01 mm',
        focus: [screen],
        note: 'Na grade do anteparo, a distância entre franjas vermelhas é 1,01 mm.',
      },
    );
    step(
      '3. Troque o comprimento de onda',
      camLaser,
      [
        [laser, { lambda: '532' }],
        [slit, { distancia: 250 }],
        [screen, { ampliacao: 28 }],
      ],
      { badge: 'λ: 633 → 532 nm', focus: [laser], note: 'Mude apenas o laser: a luz passa de vermelha (633 nm) para verde (532 nm).' },
    );
    step(
      '4. Depois: franjas verdes',
      camAnteparo,
      [
        [laser, { lambda: '532' }],
        [slit, { distancia: 250 }],
        [screen, { ampliacao: 28 }],
      ],
      {
        badge: 'Δy = 0,851 mm',
        focus: [screen],
        note: 'Na mesma grade, o espaçamento agora é 0,851 mm: as franjas verdes ficam mais próximas.',
      },
    );
  },
};

const cenaRede = {
  id: 'opt-cena-rede',
  name: 'Rede de difração',
  hint: 'Separação das cores na rede',
  build({ part, step }) {
    bancada(part);
    part('opt-luz-branca', { x: -320, y: 0, lift: 0, params: { ligado: true, raios: 1, largura: 2 } });
    const grating = part('opt-rede', { x: -80, y: 0, lift: 0, params: { linhas: 300 } });
    const screen = part('opt-anteparo', { x: 170, y: 0, lift: -30, size: 120, params: { ampliacao: 2, grade: true } });
    const camAnteparo = { turn: -64, tilt: 68, zoom: 280, pan: [-0.23, 0.24] };
    const camRede = { turn: -50, tilt: 58, zoom: 285, pan: [-0.08, 0.02] };
    step(
      '1. Montagem: luz e rede',
      view(-50, 125),
      [
        [grating, { linhas: 100 }],
        [screen, { ampliacao: 2 }],
      ],
      {
        badge: '100 linhas/mm',
        note: 'A luz branca incide na rede; observe no anteparo a faixa central e as ordens coloridas.',
      },
    );
    step(
      '2. Antes: espectro na tela',
      camAnteparo,
      [
        [grating, { linhas: 100 }],
        [screen, { ampliacao: 2 }],
      ],
      {
        badge: 'd = 10 µm · ordem 1: 2,35°–3,73°',
        focus: [screen],
        note: 'Na tela, cada ordem abre do violeta ao vermelho; a rede tem passo de 10 µm.',
      },
    );
    step(
      '3. Aumente as linhas por milímetro',
      camRede,
      [
        [grating, { linhas: 150 }],
        [screen, { ampliacao: 2 }],
      ],
      {
        badge: '100 → 150 linhas/mm',
        note: 'Aumente a densidade da rede de 100 para 150 linhas/mm; as cores desviam mais.',
      },
    );
    step(
      '4. Depois: espectro na tela',
      camAnteparo,
      [
        [grating, { linhas: 150 }],
        [screen, { ampliacao: 2 }],
      ],
      {
        badge: 'd = 6,67 µm · ordem 1: 3,53°–5,6°',
        focus: [screen],
        note: 'Na mesma tela, a primeira ordem abre mais: seus extremos passam de 2,35°–3,73° para 3,53°–5,60°.',
      },
    );
  },
};

const cenaMichelson = {
  id: 'opt-cena-michelson',
  name: 'Interferômetro Michelson',
  hint: 'Recuo do espelho muda a fase',
  build({ part, pin, step }) {
    bancada(part);
    part('opt-laser', { x: -300, y: 0, lift: 0, params: { ...LASER, lambda: '633', potencia: 5, polarizado: false } });
    part('opt-divisor', { x: 0, y: 0, lift: 0, params: { razao: 0.5 } });
    part('opt-espelho-micro', { x: 130, y: 0, lift: 0, name: 'Espelho fixo' });
    const mobile = part('opt-espelho-micro', {
      x: 0,
      y: 130,
      lift: 0,
      name: 'Espelho móvel',
      params: { giro: -90, inclinacao: 0.04 },
    });
    const screen = part('opt-anteparo', { x: 0, y: -150, lift: 0, turn: 90, params: { ampliacao: 28, grade: true } });
    const overview = { turn: 150, tilt: 62, zoom: 110 };
    const camAnteparo = { turn: 160, tilt: 65, zoom: 250, pan: [0, 0.05] };
    const camEspelho = { turn: 68, tilt: 58, zoom: 245, pan: [0.02, 0.05] };
    pin('Espelho móvel', mobile, [0, 0, 84], [-50, -30], '#ee7d2b', [0, 2]);
    step('1. Montagem: dois braços', overview, [[mobile, { deslocamento: 0 }], [screen, { ampliacao: 28 }]], {
      badge: 'λ = 633 nm',
      note: 'O divisor envia luz pelos dois braços e os reúne; acompanhe o padrão no anteparo.',
    });
    step(
      '2. Antes: faixa clara no centro',
      camAnteparo,
      [
        [mobile, { deslocamento: 0 }],
        [screen, { ampliacao: 28 }],
      ],
      {
        badge: 'Recuo = 0 nm',
        phase: 'in',
        focus: [screen],
        note: 'No centro da grade do anteparo, as ondas chegam em fase e formam uma faixa clara.',
      },
    );
    step('3. Recuo do espelho móvel', camEspelho, [[mobile, { deslocamento: 158.25 }]], {
      badge: 'Δd = 158,25 nm → ΔOPL = 316,5 nm',
      focus: [mobile],
      note: 'Recuar o espelho 158,25 nm aumenta o caminho de ida e volta em 316,5 nm (λ/2).',
    });
    step(
      '4. Depois: faixa escura no centro',
      camAnteparo,
      [
        [mobile, { deslocamento: 158.25 }],
        [screen, { ampliacao: 28 }],
      ],
      {
        badge: 'ΔOPL ≈ λ/2',
        phase: 'out',
        focus: [screen],
        note: 'Na mesma posição da grade, o centro passou de claro a escuro após o recuo de λ/2 no caminho óptico.',
      },
    );
  },
};

export default {
  groups: [
    { name: 'Detectores', parts: [anteparo, medidor] },
    { name: 'Ondas e difração', parts: [fenda, rede, iris, espelhoMicro] },
    { name: 'Polarização e filtros', parts: [polarizador, lamina, filtro] },
  ],
  scenes: [cenaMalus, cenaYoung, cenaRede, cenaMichelson],
};
