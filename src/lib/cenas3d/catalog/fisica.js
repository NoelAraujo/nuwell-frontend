import { num, palette } from './kit.js';
import movimento from './movimento.js';

const g = 9.8,
  R = 8.314,
  rad = Math.PI / 180;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const mix = (a, b, f) => a + (b - a) * f;
const pick = (entries) => entries.map(([id, text]) => [id, text]);

/** Movimento que recomeça: espera, corre por `run` segundos e para. `tau` é o tempo de movimento. */
function replay(t, run, wait = 0.6, stop = 0.9) {
  const now = (t % (wait + run + stop)) - wait;
  return { tau: clamp(now, 0, run), moving: now >= 0 && now <= run };
}
/** Verdadeiro no máximo 12 vezes por segundo. Serve para redesenhar gráficos. */
function pace() {
  let last = null;
  return (t) => {
    const n = Math.floor(t * 12);
    return n !== last && ((last = n), true);
  };
}
/** Sorteio repetível, para a peça nascer sempre igual. */
function dice(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}
/** Seta com a letra da grandeza na ponta, ou na origem com `tail`. place(origem, [dx, dz]) */
function named(k, text, color, { tail, ...opts } = {}) {
  const arrow = k.arrow([0, 0, 0], [0, 0, 1], color, opts),
    tag = k.label(text, [0, 0, 0], { size: 12, color });
  return {
    place([x, y, z], [dx, dz]) {
      const size = Math.hypot(dx, dz) || 1;
      arrow.place([x, y, z], [x + dx, y, z + dz]);
      tag.visible = arrow.visible;
      if (tail) tag.position.set(x - (dx / size) * 9, y, z - (dz / size) * 9);
      else tag.position.set(x + dx + (dx / size) * 9, y, z + dz + (dz / size) * 9);
    },
  };
}
/** Coluna com base em `at` que cresce para cima. fill(altura) */
function column(k, at, r, color, opts = {}) {
  const geometry = opts.square
    ? new k.T.BoxGeometry(r * 2, r * 2, 1)
    : new k.T.CylinderGeometry(r, r, 1, 40).rotateX(Math.PI / 2);
  const node = k.mesh(geometry.translate(0, 0, 0.5), color, { ...opts, at });
  node.fill = (height) => (node.scale.z = Math.max(0.01, height));
  return node;
}
/** Cor entre azul frio e vermelho quente, com f de 0 a 1. */
function heat(k, f) {
  const cold = new k.T.Color(palette.water),
    mid = new k.T.Color('#8f5fcf'),
    hot = new k.T.Color(palette.red);
  f = clamp(f, 0, 1);
  return f < 0.5 ? cold.lerp(mid, f * 2) : mid.lerp(hot, f * 2 - 1);
}

// ---------- Forças ----------

const vetor = {
  id: 'fis-vetor',
  name: 'Vetor de força',
  words: 'seta intensidade direção componentes decomposição',
  icon: 'M4 20L19 5M10 5h9v9M4 20h6',
  color: palette.blue,
  params: [
    { key: 'nome', label: 'Rótulo', value: 'F', max: 12 },
    { key: 'F', label: 'Intensidade', unit: 'N', min: 5, max: 100, step: 1, value: 80 },
    { key: 'ang', label: 'Ângulo', unit: '°', min: -180, max: 180, step: 1, value: 35 },
    { key: 'comp', label: 'Mostrar componentes', value: true },
  ],
  readings: ({ F, ang }) => [
    ['Componente horizontal', num(F * Math.cos(ang * rad)) + ' N'],
    ['Componente vertical', num(F * Math.sin(ang * rad)) + ' N'],
  ],
  model: 'Fₕ = F cos θ e Fᵥ = F sen θ. O comprimento da seta é proporcional à intensidade.',
  build(k, { nome, F, ang, comp }, o) {
    const size = F * 1.3,
      dx = size * Math.cos(ang * rad),
      dz = size * Math.sin(ang * rad);
    // Apontada para baixo, a seta sobe inteira para não furar o piso.
    const z = 4 + Math.max(0, -dz),
      tip = [dx, 0, z + dz];
    k.sphere(3.6, palette.dark, { at: [0, 0, z] });
    k.arrow([0, 0, z], tip, o.color, { r: 2.4 });
    k.line(
      [
        [0, 0, z],
        [Math.sign(dx || 1) * 44, 0, z],
      ],
      palette.steel,
      { dashed: true },
    );
    const ray = Math.min(26, size * 0.45),
      to = ang * rad,
      from = dx < 0 ? Math.sign(to || 1) * Math.PI : 0;
    if (Math.abs(to - from) > 0.05)
      k.tube(
        Array.from({ length: 12 }, (_, i) => {
          const a = mix(from, to, i / 11);
          return [ray * Math.cos(a), 0, z + ray * Math.sin(a)];
        }),
        0.7,
        palette.steel,
      );
    if (comp) {
      k.arrow([0, 0, z], [dx, 0, z], o.color, { r: 1.3, opacity: 0.5 });
      k.arrow([0, 0, z], [0, 0, z + dz], o.color, { r: 1.3, opacity: 0.5 });
      k.line([[dx, 0, z], tip, [0, 0, z + dz]], palette.steel, { dashed: true });
    }
    if (nome)
      k.label(nome, [tip[0] + (dx < 0 ? -11 : 11), 0, tip[2] + (dz < 0 ? -4 : 9)], { size: 13, color: o.color });
  },
};

const slope = ({ ang, muE, muC }) => {
  const a = ang * rad,
    kinetic = Math.min(muC, muE),
    slides = Math.tan(a) > muE + 1e-9;
  return {
    a,
    slides,
    acc: slides ? g * (Math.sin(a) - kinetic * Math.cos(a)) : 0,
    // Atrito em fração do peso: cinético se desliza, estático se não.
    rub: slides ? kinetic * Math.cos(a) : Math.sin(a),
  };
};
const plano = {
  id: 'fis-plano-inclinado',
  name: 'Plano inclinado',
  words: 'rampa bloco atrito estático cinético normal peso diagrama de forças',
  icon: 'M3 20h18L3 7zM8 7l5 3.6 2.5-3.4-5-3.7z',
  still: 0.9,
  params: [
    { key: 'ang', label: 'Inclinação', unit: '°', min: 5, max: 60, step: 1, value: 30 },
    { key: 'm', label: 'Massa', unit: 'kg', min: 0.5, max: 10, step: 0.5, value: 4 },
    { key: 'muE', label: 'Atrito estático (μe)', min: 0, max: 1, step: 0.05, value: 0.4 },
    { key: 'muC', label: 'Atrito cinético (μc)', min: 0, max: 1, step: 0.05, value: 0.25 },
    { key: 'vetores', label: 'Mostrar forças', value: true },
  ],
  readings: (v) => {
    const { a, slides, acc, rub } = slope(v);
    return [
      ['Situação', slides ? 'Desliza' : 'Fica em repouso'],
      ['Aceleração', num(acc) + ' m/s²'],
      ['Força normal', num(v.m * g * Math.cos(a)) + ' N'],
      ['Força de atrito', num(v.m * g * rub) + ' N'],
      ['Desliza a partir de', num(Math.atan(v.muE) / rad) + '°'],
    ];
  },
  model:
    'Desliza se tg θ > μe, com a = g(sen θ − μc cos θ); parado, o atrito vale P sen θ. Se μc for maior que μe, usa-se μe.',
  build(k, v) {
    const { a, slides, acc, rub } = slope(v);
    const S = 150,
      foot = 26,
      depth = 40,
      base = S * Math.cos(a),
      x0 = -base / 2,
      top = foot + S * Math.sin(a);
    k.prism(
      [
        [x0, 0],
        [-x0, 0],
        [-x0, foot],
        [x0, top],
      ],
      depth,
      '#cbd5e3',
      { plane: 'xz' },
    );
    const ramp = k.group([x0, 0, top]);
    ramp.rotation.y = a;
    k.box(S, depth, 2, v.muE > 0.02 ? palette.wood : palette.glass, { to: ramp, at: [S / 2, 0, 1], round: 0.5 });
    k.box(4, depth, 12, palette.dark, { to: ramp, at: [S - 2, 0, 7] });
    const w = 25 * Math.cbrt(v.m / 4),
      h = w * 0.8;
    const block = k.group([24, 0, 2], ramp);
    k.box(w, w, h, palette.teal, { to: block, at: [0, 0, h / 2] });
    // Referência do ângulo, rente à face da frente.
    const front = -depth / 2 - 0.8;
    k.line(
      [
        [-x0, front, foot],
        [-x0 - Math.min(base, 60), front, foot],
      ],
      palette.dark,
      { dashed: true },
    );
    k.tube(
      Array.from({ length: 10 }, (_, i) => {
        const b = Math.PI - (a * i) / 9;
        return [-x0 + 40 * Math.cos(b), front, foot + 40 * Math.sin(b)];
      }),
      0.7,
      palette.dark,
    );
    k.label(num(v.ang) + '°', [-x0 - 54 * Math.cos(a / 2), front - 2, foot + 54 * Math.sin(a / 2) - 2], { size: 11 });
    const y = -depth / 2 - 5,
      unit = 40;
    const P = named(k, 'P', palette.green),
      N = named(k, 'N', palette.blue),
      F = named(k, 'Fₐ', palette.orange),
      A = named(k, 'a', palette.red, { r: 1.2 });
    const parts = k.line(
      [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ],
      palette.green,
      { dashed: true },
    );
    parts.visible = v.vetores;
    const run = slides ? Math.sqrt(2 / acc) : 1;
    return (t) => {
      const { tau, moving } = slides ? replay(t, run) : { tau: 0, moving: true };
      // 100 unidades da rampa valem 1 m.
      const s = 24 + Math.min(100, 50 * acc * tau * tau);
      block.position.x = s;
      const c = h / 2 + 2,
        at = [x0 + s * Math.cos(a) + c * Math.sin(a), y, top - s * Math.sin(a) + c * Math.cos(a)];
      const on = v.vetores ? unit : 0,
        live = slides || moving ? on : 0;
      P.place(at, [0, -on]);
      N.place(at, [on * Math.cos(a) * Math.sin(a), on * Math.cos(a) ** 2]);
      F.place(at, [-live * rub * Math.cos(a), live * rub * Math.sin(a)]);
      const lift = c + 8,
        up = [at[0] + lift * Math.sin(a) + 8 * Math.cos(a), y, at[2] + lift * Math.cos(a) - 8 * Math.sin(a)];
      A.place(up, [(live * acc * Math.cos(a)) / g, (-live * acc * Math.sin(a)) / g]);
      const down = unit * Math.sin(a);
      parts.place([at, [at[0] + down * Math.cos(a), y, at[2] - down * Math.sin(a)], [at[0], y, at[2] - unit]]);
    };
  },
};

const atwood = {
  id: 'fis-atwood',
  name: 'Máquina de Atwood',
  words: 'polia roldana corda tração massas',
  icon: 'M12 8m-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0M7 8v5M17 8v9M5 13h4v4H5zM15 17h4v4h-4zM12 8V2',
  still: 1.1,
  params: [
    { key: 'm1', label: 'Massa 1', unit: 'kg', min: 0.5, max: 5, step: 0.1, value: 2 },
    { key: 'm2', label: 'Massa 2', unit: 'kg', min: 0.5, max: 5, step: 0.1, value: 3 },
    { key: 'vetores', label: 'Mostrar forças', value: true },
  ],
  readings: ({ m1, m2 }) => [
    ['Aceleração', num((g * Math.abs(m2 - m1)) / (m1 + m2)) + ' m/s²'],
    ['Tração na corda', num((2 * m1 * m2 * g) / (m1 + m2)) + ' N'],
    ['Quem desce', Math.abs(m1 - m2) < 1e-6 ? 'Ninguém: equilíbrio' : m1 > m2 ? 'Massa 1' : 'Massa 2'],
  ],
  model: 'a = g(m₂ − m₁)/(m₁ + m₂) e T = 2m₁m₂g/(m₁ + m₂). Corda e polia ideais, sem massa nem atrito.',
  build(k, { m1, m2, vetores }) {
    const z = 172,
      r = 26;
    k.box(120, 64, 5, palette.dark, { at: [0, 8, 2.5] });
    k.rod([0, 26, 5], [0, 26, z + 14], 3, palette.steel, { look: 'metal' });
    k.rod([0, 29, z], [0, -7, z], 2.2, palette.steel, { look: 'metal' });
    const wheel = k.group([0, 0, z]);
    for (const y of [-3.6, 3.6]) k.torus(r, 1.8, palette.brass, { to: wheel, at: [0, y, 0], axis: 'y', look: 'metal' });
    k.cylinder(r - 1.2, 5, palette.light, { to: wheel, axis: 'y', open: true });
    k.cylinder(6, 9, palette.brass, { to: wheel, axis: 'y', look: 'metal' });
    for (let i = 0; i < 5; i++) {
      const b = (i / 5) * Math.PI * 2;
      k.rod([0, 0, 0], [r * Math.cos(b), 0, r * Math.sin(b)], 1.7, palette.brass, { to: wheel, look: 'metal' });
    }
    k.tube(
      Array.from({ length: 13 }, (_, i) => [
        -r * Math.cos((i / 12) * Math.PI),
        0,
        z + r * Math.sin((i / 12) * Math.PI),
      ]),
      0.8,
      palette.black,
    );
    const side = (m, x, color, text) => {
      const height = 7 + 5 * m,
        body = k.group([x, 0, 0]);
      k.cylinder(14, height, color, { to: body, at: [0, 0, -8 - height / 2], look: 'metal' });
      k.torus(3, 0.9, palette.steel, { to: body, at: [0, 0, -5], axis: 'y', look: 'metal' });
      k.label(text, [0, -15, -8 - height / 2], { to: body, size: 13 });
      const rope = k.rod([x, 0, z], [x, 0, 1], 0.8, palette.black),
        pull = k.arrow([0, 0, 0], [0, 0, 1], palette.blue),
        weight = k.arrow([0, 0, 0], [0, 0, 1], palette.green);
      return (at, tension) => {
        body.position.z = at;
        rope.place([x, 0, z], [x, 0, at - 2]);
        // Forças na escala da maior massa, presas à frente de cada corpo.
        const unit = vetores ? 34 / (Math.max(m1, m2) * g) : 0,
          mid = [x, -18, at - 8 - height / 2];
        weight.place([x, -18, mid[2] - 7], [x, -18, mid[2] - 7 - m * g * unit]);
        pull.place([x, -5, at], [x, -5, at + tension * unit]);
      };
    };
    const left = side(m1, -r, palette.teal, 'm₁'),
      right = side(m2, r, palette.orange, 'm₂');
    const acc = (g * (m2 - m1)) / (m1 + m2),
      still = Math.abs(acc) < 1e-4,
      d = 0.6,
      run = still ? 1 : Math.sqrt((2 * d) / Math.abs(acc)),
      tension = (2 * m1 * m2 * g) / (m1 + m2);
    return (t) => {
      const { tau, moving } = still ? { tau: 0, moving: true } : replay(t, run);
      const s = still ? 0 : Math.sign(acc) * (-22 + 44 * clamp((0.5 * Math.abs(acc) * tau * tau) / d, 0, 1));
      left(100 + s, moving ? tension : 0);
      right(100 - s, moving ? tension : 0);
      wheel.rotation.y = s / r;
    };
  },
};

const alavanca = {
  id: 'fis-alavanca',
  name: 'Alavanca',
  words: 'torque momento gangorra balança equilíbrio braço',
  icon: 'M2 13l20-4M12 11l-4 9h8zM3 7h5v5M17 4h4v4h-4z',
  params: [
    { key: 'm1', label: 'Massa à esquerda', unit: 'kg', min: 1, max: 10, step: 0.5, value: 6 },
    { key: 'd1', label: 'Braço esquerdo', unit: 'm', min: 0.2, max: 1, step: 0.05, value: 0.4 },
    { key: 'm2', label: 'Massa à direita', unit: 'kg', min: 1, max: 10, step: 0.5, value: 3 },
    { key: 'd2', label: 'Braço direito', unit: 'm', min: 0.2, max: 1, step: 0.05, value: 0.8 },
    { key: 'vetores', label: 'Mostrar pesos', value: true },
  ],
  readings: ({ m1, d1, m2, d2 }) => {
    const net = m2 * d2 - m1 * d1;
    return [
      ['Torque à esquerda', num(m1 * g * d1) + ' N·m'],
      ['Torque à direita', num(m2 * g * d2) + ' N·m'],
      ['Situação', Math.abs(net) < 1e-6 ? 'Equilíbrio' : 'Desce à ' + (net > 0 ? 'direita' : 'esquerda')],
      ['Massa à direita que equilibra', num((m1 * d1) / d2) + ' kg'],
    ];
  },
  model: 'Equilíbrio quando m₁d₁ = m₂d₂. Fora dele, a barra gira até o batente; o peso da barra foi desprezado.',
  build(k, { m1, d1, m2, d2, vetores }) {
    const pivot = 44,
      limit = 12 * rad,
      scale = 84;
    // Perto do equilíbrio a inclinação cresce aos poucos, só para a transição não dar um salto.
    const net = m2 * d2 - m1 * d1,
      tilt = limit * clamp(net / (0.05 * (m1 * d1 + m2 * d2)), -1, 1);
    k.box(200, 46, 4, palette.dark, { at: [0, 0, 2] });
    k.prism(
      [
        [-17, 4],
        [17, 4],
        [3, pivot - 2],
        [-3, pivot - 2],
      ],
      26,
      palette.steel,
      { plane: 'xz' },
    );
    for (const s of [-1, 1]) {
      const height = pivot - 84 * Math.sin(limit) - 3 - 4;
      k.cylinder(5, height, palette.steel, { at: [s * 84, 0, 4 + height / 2 - 1], look: 'metal' });
      k.cylinder(6.5, 3, palette.black, { at: [s * 84, 0, 4 + height - 2] });
    }
    const bar = k.group([0, 0, pivot]);
    bar.rotation.y = tilt;
    k.box(188, 20, 5, palette.wood, { to: bar, at: [0, 0, 0.5] });
    k.cylinder(3, 30, palette.black, { to: bar, axis: 'y' });
    for (let i = -5; i <= 5; i++)
      if (i) k.box(1, 20.6, 5.4, palette.dark, { to: bar, at: [i * 0.2 * scale, 0, 0.5], round: 0.2 });
    for (const [m, x, color] of [
      [m1, -d1 * scale, palette.teal],
      [m2, d2 * scale, palette.orange],
    ]) {
      const side = 11.5 * Math.cbrt(m);
      k.box(side, side, side, color, { to: bar, at: [x, 0, 3 + side / 2], look: 'metal' });
      const z = 3 + side / 2,
        at = [x * Math.cos(tilt) + z * Math.sin(tilt), -17, pivot - x * Math.sin(tilt) + z * Math.cos(tilt)];
      if (vetores) k.arrow(at, [at[0], -17, at[2] - 3.6 * m], palette.green);
      k.label(num(m) + ' kg', [at[0], 0, at[2] + side / 2 + 15], { size: 13 });
    }
  },
};

// ---------- Movimento e energia ----------

const impact = ({ m1, m2, v1, v2, tipo, e }) => {
  const back = { elastica: 1, parcial: e, inelastica: 0 }[tipo] ?? 1,
    hits = v1 > v2 + 1e-9,
    total = m1 * v1 + m2 * v2,
    rel = hits ? back * (v1 - v2) : 0;
  return {
    hits,
    total,
    u1: hits ? (total - m2 * rel) / (m1 + m2) : v1,
    u2: hits ? (total + m1 * rel) / (m1 + m2) : v2,
  };
};
const colisao = {
  id: 'fis-colisao',
  name: 'Colisão de carrinhos',
  words: 'momento linear quantidade de movimento choque elástica inelástica trilho',
  icon: 'M2 10h7v6H2zM15 8h7v8h-7zM4 19h.1M7 19h.1M17 19h.1M20 19h.1M12 9v6M1 21h22',
  still: 0.9,
  params: [
    { key: 'm1', label: 'Massa 1', unit: 'kg', min: 0.5, max: 5, step: 0.5, value: 2 },
    { key: 'v1', label: 'Velocidade 1', unit: 'm/s', min: -2, max: 2, step: 0.1, value: 1.5 },
    { key: 'm2', label: 'Massa 2', unit: 'kg', min: 0.5, max: 5, step: 0.5, value: 1 },
    { key: 'v2', label: 'Velocidade 2', unit: 'm/s', min: -2, max: 2, step: 0.1, value: -0.5 },
    {
      key: 'tipo',
      label: 'Colisão',
      options: [
        ['elastica', 'Elástica'],
        ['parcial', 'Parcialmente elástica'],
        ['inelastica', 'Perfeitamente inelástica'],
      ],
      value: 'elastica',
    },
    {
      key: 'e',
      label: 'Coeficiente de restituição',
      min: 0,
      max: 1,
      step: 0.05,
      value: 0.5,
      when: (v) => v.tipo === 'parcial',
    },
  ],
  readings: (v) => {
    const { hits, total, u1, u2 } = impact(v),
      // O arredondamento evita mostrar valores diferentes para a mesma energia.
      energy = (a, b) => num(Number(((v.m1 * a * a + v.m2 * b * b) / 2).toFixed(9))) + ' J';
    return [
      ['Velocidade final 1', hits ? num(u1) + ' m/s' : 'Não colidem'],
      ['Velocidade final 2', hits ? num(u2) + ' m/s' : 'Não colidem'],
      ['Momento total', num(total) + ' kg·m/s'],
      ['Energia cinética antes', energy(v.v1, v.v2)],
      ['Energia cinética depois', energy(u1, u2)],
    ];
  },
  model: 'm₁v₁ + m₂v₂ se conserva e v₂′ − v₁′ = e(v₁ − v₂). Trilho sem atrito; carrinhos fora de escala.',
  build(k, v) {
    const { m1, m2, v1, v2 } = v,
      { hits, u1, u2 } = impact(v);
    const half = 25, // da metade do carrinho à ponta do para-choque
      scale = 40,
      reach = 88,
      deck = 12;
    k.box(256, 26, 5, palette.light, { at: [0, 0, deck - 2.5], look: 'metal' });
    for (const x of [-96, 96]) k.box(14, 40, deck - 5, palette.dark, { at: [x, 0, (deck - 5) / 2] });
    for (const x of [-126, 126]) k.box(4, 30, 16, palette.dark, { at: [x, 0, deck + 4] });
    for (let x = -100; x <= 100; x += 20)
      k.box(0.8, 0.8, x % 100 ? 2.5 : 4, palette.dark, { at: [x, -13.4, deck - 2.5] });
    const sticky = hits && v.tipo === 'inelastica';
    const cart = (m, color, dir) => {
      const body = k.group();
      const load = 5 + 5 * m;
      k.box(40, 24, 8, color, { to: body, at: [0, 0, deck + 11] });
      k.box(26, 18, load, palette.steel, { to: body, at: [0, 0, deck + 15 + load / 2], look: 'metal' });
      for (const x of [-12, 12])
        for (const y of [-9, 9]) k.cylinder(5, 4, palette.black, { to: body, at: [x, y, deck + 5], axis: 'y' });
      if (sticky) k.box(5, 16, 7, palette.purple, { to: body, at: [dir * 22.5, 0, deck + 11] });
      else {
        k.rod([dir * 20, 0, deck + 11], [dir * 23, 0, deck + 11], 1.6, palette.dark, { to: body });
        k.cylinder(6, 2, palette.dark, { to: body, at: [dir * 24, 0, deck + 11], axis: 'x' });
      }
      const top = deck + 15 + load + 8,
        arrow = k.arrow([0, 0, 0], [0, 0, 1], palette.green, { r: 2 }),
        tag = k.label('0', [0, 0, 0], { size: 12, color: palette.green });
      return (x, speed) => {
        body.position.x = x;
        arrow.place([x, 0, top], [x + speed * 24, 0, top]);
        tag.write(num(speed, 2) + ' m/s');
        tag.position.set(x, 0, top + 14);
      };
    };
    const a = cart(m1, palette.teal, 1),
      b = cart(m2, palette.orange, -1);
    const center = k.cone(4, 9, palette.yellow, { look: 'glow' });
    center.rotation.x = Math.PI;
    const fast = (p, q) => scale * Math.max(Math.abs(p), Math.abs(q), 0.05);
    const tc = hits ? Math.min(2.4, (reach - 4) / fast(v1, v2)) : 0,
      run = tc + Math.min(3, (reach - (hits ? 0 : 20)) / fast(u1, u2)),
      gap = hits ? 0 : 20;
    return (t) => {
      const { tau } = replay(t, run, 0.5, 0.7),
        after = tau >= tc,
        s = (tau - tc) * scale;
      const p = after ? u1 : v1,
        q = after ? u2 : v2;
      const x1 = -half - gap + p * s,
        x2 = half + gap + q * s;
      a(x1, p);
      b(x2, q);
      center.position.set((m1 * x1 + m2 * x2) / (m1 + m2), -18, deck + 6);
    };
  },
};

/** Tabela [t, x, y, z, nx, nz, N/P, fração cinética] do looping, em unidades da peça. */
function loopPath(n, metres) {
  const r = 38,
    h = n * r,
    z0 = 12,
    xc = 18,
    L = 130,
    list = [];
  const track = (x, y, z, nx, nz, bend) =>
    list.push({ x, y, z: z0 + z, nx, nz, fall: h - z, push: nz + 2 * bend * (h - z) });
  for (let i = 0; i <= 60; i++) {
    const s = i / 60,
      dz = (-2 * h * (1 - s)) / L,
      size = Math.hypot(1, dz);
    track(xc - L * (1 - s), -8, h * (1 - s) ** 2, -dz / size, 1 / size, (2 * h) / L ** 2 / size ** 3);
  }
  const leave = n >= 2.5 ? Math.PI * 2 : n > 1 ? Math.acos((2 / 3) * (1 - n)) : Math.acos(1 - n);
  for (let i = 0; i <= 140; i++) {
    const b = (leave * i) / 140;
    track(xc + r * Math.sin(b), -8 + (8 * b) / Math.PI, r * (1 - Math.cos(b)), -Math.sin(b), Math.cos(b), 1 / r);
  }
  if (n >= 2.5) for (let i = 1; i <= 20; i++) track(xc + (90 * i) / 20, 8, 0, 0, 1, 0);
  const gu = (g * r) / metres;
  let t = 0;
  list.forEach((p, i) => {
    const q = list[i - 1],
      speed = (o) => Math.sqrt(Math.max(0, 2 * gu * o.fall));
    const ds = q ? Math.hypot(p.x - q.x, p.z - q.z) : 0;
    // Trecho com aceleração constante: vale até partindo do repouso.
    if (ds > 1e-9) t += (2 * ds) / (speed(p) + speed(q));
    p.t = t;
  });
  if (n > 1 && n < 2.5) {
    // Sem contato, segue uma parábola até reencontrar o trilho.
    const p = list.at(-1),
      speed = Math.sqrt(2 * gu * p.fall),
      vx = speed * Math.cos(leave),
      vz = speed * Math.sin(leave);
    for (let s = 0.004; s < 3; s += 0.004) {
      const x = p.x + vx * s,
        z = p.z + vz * s - (gu * s * s) / 2;
      if (Math.hypot(x - xc, z - z0 - r) > r + 0.02) break;
      list.push({ ...p, x, z, fall: h - (z - z0), push: 0, t: p.t + s });
    }
  }
  return { list, r, h, z0, xc, L };
}
const looping = {
  id: 'fis-looping',
  name: 'Looping',
  words: 'energia cinética potencial conservação montanha-russa rampa centrípeta',
  icon: 'M2 4c2 10 5 16 12 16h8M14 20a6 6 0 1 1 1 0',
  still: 0.9,
  params: [
    { key: 'n', label: 'Altura da largada', unit: 'raios', min: 0.5, max: 4, step: 0.1, value: 3 },
    { key: 'r', label: 'Raio do looping', unit: 'm', min: 0.2, max: 2, step: 0.1, value: 0.5 },
    { key: 'energia', label: 'Mostrar energias', value: true },
    { key: 'vetores', label: 'Mostrar forças', value: true },
  ],
  readings: ({ n, r }) => [
    ['Altura da largada', num(n * r) + ' m'],
    ['Altura mínima', num(2.5 * r) + ' m'],
    ['Velocidade embaixo', num(Math.sqrt(2 * g * n * r)) + ' m/s'],
    ['Velocidade no topo', n >= 2.5 ? num(Math.sqrt(2 * g * (n - 2) * r)) + ' m/s' : 'Não chega ao topo'],
    ['Resultado', n >= 2.5 ? 'Completa a volta' : n > 1 ? 'Perde o contato' : 'Volta pela rampa'],
  ],
  model: 'mgh = mv²/2 + mgz. Completa a volta se h ≥ 2,5 R. O corpo desliza sem atrito nem rotação.',
  build(k, { n, r: metres, energia, vetores }) {
    const { list, r, h, z0, xc, L } = loopPath(n, metres);
    k.box(252, 84, 4, palette.dark, { at: [0, 8, 2] });
    // Os trilhos passam 4,5 abaixo do centro da esfera, que se apoia entre os dois.
    const way = [];
    for (let i = 0; i <= 24; i++) {
      const s = i / 24,
        dz = (-2 * h * (1 - s)) / L,
        size = Math.hypot(1, dz);
      way.push([xc - L * (1 - s), -8, z0 + h * (1 - s) ** 2, -dz / size, 1 / size]);
    }
    for (let i = 1; i < 48; i++) {
      const b = (i / 48) * Math.PI * 2;
      way.push([xc + r * Math.sin(b), -8 + (8 * b) / Math.PI, z0 + r * (1 - Math.cos(b)), -Math.sin(b), Math.cos(b)]);
    }
    for (let i = 0; i <= 8; i++) way.push([xc + (i / 8) * 100, 8, z0, 0, 1]);
    const rail = (dy) => way.map(([x, y, z, nx, nz]) => [x - 4.5 * nx, y + dy, z - 4.5 * nz]);
    const near = rail(-4),
      far = rail(4);
    for (const points of [near, far]) k.tube(points, 1.1, palette.yellow, { look: 'metal', sides: 8 });
    for (let i = 0; i < way.length; i += 2) k.rod(near[i], far[i], 0.8, palette.steel, { sides: 8 });
    for (const i of [0, 4, 8, 13]) {
      const [x, , z] = near[i];
      if (z > 10) k.rod([x, -8, 4], [x, -8, z - 0.5], 1.6, palette.steel, { look: 'metal' });
    }
    k.rod([xc, 24, 4], [xc, 24, z0 + 2 * r + 4.5], 1.8, palette.steel, { look: 'metal' });
    k.rod([xc, 25, z0 + 2 * r + 4.5], [xc, 4, z0 + 2 * r + 4.5], 1.4, palette.steel, { look: 'metal' });
    const ball = k.sphere(5, palette.orange, { look: 'metal' });
    const weight = k.arrow([0, 0, 0], [0, 0, 1], palette.green, { r: 1.3 }),
      normal = k.arrow([0, 0, 0], [0, 0, 1], palette.blue, { r: 1.3 });
    let bars = null;
    if (energia) {
      bars = [
        ['Ec', palette.green, 88],
        ['Ep', palette.orange, 110],
      ].map(([text, color, x]) => {
        k.box(14, 14, 82, palette.glass, { at: [x, 38, 45], look: 'glass' });
        k.label(text, [x, 38, 99], { size: 14, color });
        return column(k, [x, 38, 5], 5, color, { square: true });
      });
    }
    const end = list.at(-1).t,
      rocks = n <= 1;
    return (t) => {
      let tau;
      if (rocks) {
        tau = t % (2 * end);
        tau = tau > end ? 2 * end - tau : tau;
      } else tau = replay(t, end, 0.7, 0.8).tau;
      let i = 1;
      while (i < list.length - 1 && list[i].t < tau) i++;
      const a = list[i - 1],
        b = list[i],
        f = b.t > a.t ? clamp((tau - a.t) / (b.t - a.t), 0, 1) : 1;
      const at = (key) => mix(a[key], b[key], f);
      const x = at('x'),
        y = at('y'),
        z = at('z');
      ball.position.set(x, y, z);
      const on = vetores ? 10 : 0,
        push = on * at('push');
      weight.place([x, y - 6, z], [x, y - 6, z - on]);
      normal.place([x, y - 6, z], [x + push * at('nx'), y - 6, z + push * at('nz')]);
      if (bars) {
        const part = clamp(at('fall') / h, 0, 1);
        bars[0].fill(80 * part);
        bars[1].fill(80 * (1 - part));
      }
    };
  },
};

const flight = ({ v0, ang, h0 }) => {
  const vx = v0 * Math.cos(ang * rad),
    vz = v0 * Math.sin(ang * rad),
    time = (vz + Math.sqrt(vz * vz + 2 * g * h0)) / g;
  return { vx, vz, time, range: vx * time, peak: h0 + (vz * vz) / (2 * g) };
};
const projetil = {
  id: 'fis-lancamento',
  name: 'Lançamento oblíquo',
  words: 'projétil canhão parábola alcance altura máxima cinemática',
  icon: 'M2 20h20M4 20C6 4 16 4 20 16M3 17l4-3M20 16m-1.5 0a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0',
  still: 0.9,
  params: [
    { key: 'v0', label: 'Velocidade inicial', unit: 'm/s', min: 8, max: 20, step: 0.5, value: 16 },
    { key: 'ang', label: 'Ângulo', unit: '°', min: 5, max: 85, step: 1, value: 50 },
    { key: 'h0', label: 'Altura de lançamento', unit: 'm', min: 0, max: 10, step: 0.5, value: 0 },
    { key: 'vetores', label: 'Mostrar velocidade', value: true },
  ],
  readings: (v) => {
    const { vx, time, range, peak } = flight(v);
    return [
      ['Alcance', num(range) + ' m'],
      ['Altura máxima', num(peak) + ' m'],
      ['Tempo de voo', num(time) + ' s'],
      ['Velocidade no topo', num(vx) + ' m/s'],
    ];
  },
  model: 'x = v₀ cos θ · t e z = h₀ + v₀ sen θ · t − gt²/2. Sem resistência do ar; a origem é o eixo do canhão.',
  build(k, v) {
    const { vx, vz, time, range, peak } = flight(v);
    const S = 5, // unidades por metro
      x0 = -80,
      low = 9,
      z0 = low + v.h0 * S,
      a = v.ang * rad;
    const spot = (t) => [x0 + S * vx * t, 0, z0 + S * (vz * t - (g * t * t) / 2)];
    const length = Math.max(60, range * S + 12);
    k.box(length, 44, low - 4, '#8fbf8a', { at: [x0 + 16 + length / 2 - 12, 0, (low - 4) / 2], round: 1 });
    for (let m = 5; m * S < length - 2; m += 5)
      k.box(0.8, m % 10 ? 10 : 20, 0.6, palette.white, { at: [x0 + m * S, m % 10 ? -17 : -12, low - 3.8], round: 0.1 });
    if (v.h0 > 0) k.box(30, 34, v.h0 * S, palette.light, { at: [x0 - 11, 0, (v.h0 * S) / 2] });
    for (const y of [-9, 9]) {
      k.cylinder(9, 3, palette.wood, { at: [x0, y, z0], axis: 'y' });
      k.torus(8, 1.3, palette.dark, { at: [x0, y * 1.12, z0], axis: 'y' });
    }
    k.rod([x0, -12, z0], [x0, 12, z0], 1.8, palette.dark);
    k.rod([x0, 0, z0 - 2], [x0 - 22, 0, z0 - 7.5], 2.4, palette.wood);
    const gun = k.group([x0, 0, z0]);
    gun.rotation.y = Math.PI / 2 - a;
    k.lathe(
      [
        [0, -9],
        [4, -8.5],
        [6.4, -6],
        [6, 2],
        [4.8, 17],
        [5.6, 17.5],
        [5.6, 20],
        [3.4, 20],
        [3.4, 10],
      ],
      palette.dark,
      {
        to: gun,
        look: 'metal',
      },
    );
    // Posições a intervalos iguais de tempo: o avanço horizontal é constante.
    const beat = time / Math.max(6, Math.round(time / 0.2)),
      marks = [];
    for (let t = beat; t < time + 1e-6; t += beat) marks.push(spot(t));
    k.dots(marks, 1.3, palette.steel);
    k.line(
      Array.from({ length: 60 }, (_, i) => spot((time * i) / 59)),
      palette.steel,
    );
    const end = x0 + range * S;
    k.torus(6, 1, palette.red, { at: [end, 0, low - 3.4] });
    k.label(num(range) + ' m', [end, 0, low + 24], { size: 13 });
    if (peak * S > 25) {
      const top = spot(vz / g);
      k.line([top, [top[0], 0, low - 3]], palette.steel, { dashed: true });
      k.label(num(peak) + ' m', [top[0], 0, top[2] + 15], { size: 13 });
    }
    const ball = k.sphere(3.6, palette.orange, { look: 'metal' }),
      speed = k.arrow([0, 0, 0], [0, 0, 1], palette.green),
      across = k.arrow([0, 0, 0], [0, 0, 1], palette.green, { r: 0.9, opacity: 0.55 }),
      up = k.arrow([0, 0, 0], [0, 0, 1], palette.green, { r: 0.9, opacity: 0.55 });
    return (t) => {
      const { tau } = replay(t, time, 0.6, 1),
        at = spot(tau),
        s = v.vetores && tau < time ? 2 : 0,
        w = vz - g * tau;
      ball.position.set(...at);
      speed.place(at, [at[0] + s * vx, 0, at[2] + s * w]);
      across.place(at, [at[0] + s * vx, 0, at[2]]);
      up.place(at, [at[0], 0, at[2] + s * w]);
    };
  },
};

// ---------- Oscilações e ondas ----------

/** Frequência angular e nome q do pêndulo real, pela média aritmético-geométrica. */
function swing(L, amp) {
  const half = (amp * rad) / 2;
  let a = 1,
    b = Math.cos(half);
  for (let i = 0; i < 5; i++) [a, b] = [(a + b) / 2, Math.sqrt(a * b)];
  const m = Math.sin(half) ** 2 / 16;
  return { w: Math.sqrt(g / L) * a, q: m + 8 * m * m + 84 * m ** 3 };
}
const pendulo = {
  id: 'fis-pendulo',
  name: 'Pêndulo simples',
  words: 'oscilação período mhs gravidade',
  icon: 'M4 3h16M12 3L18 16M18 16m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
  params: [
    { key: 'L', label: 'Comprimento', unit: 'm', min: 0.3, max: 2, step: 0.05, value: 1 },
    { key: 'amp', label: 'Amplitude', unit: '°', min: 2, max: 40, step: 1, value: 20 },
    { key: 'vetores', label: 'Mostrar forças', value: true },
  ],
  readings: ({ L, amp }) => [
    ['Período', num((2 * Math.PI) / swing(L, amp).w) + ' s'],
    ['Período para pequenos ângulos', num(2 * Math.PI * Math.sqrt(L / g)) + ' s'],
    ['Frequência', num(swing(L, amp).w / (2 * Math.PI)) + ' Hz'],
  ],
  model: 'T ≈ 2π√(L/g) para pequenos ângulos, com g = 9,8 m/s². O primeiro período já inclui o efeito da amplitude.',
  build(k, { L, amp, vetores }) {
    // A base fica atrás do plano de oscilação, para o vetor peso não a atravessar.
    const top = 160,
      length = 65 * L;
    k.box(90, 44, 5, palette.dark, { at: [0, 34, 2.5] });
    k.rod([0, 34, 5], [0, 34, top + 6], 2.4, palette.steel, { look: 'metal' });
    k.rod([0, 38, top], [0, -5, top], 2.4, palette.steel, { look: 'metal' });
    k.sphere(4, palette.dark, { at: [0, 34, top] });
    k.cylinder(4, 4, palette.dark, { at: [0, 0, top], axis: 'y' });
    const a0 = amp * rad,
      arc = (n, r) =>
        Array.from({ length: n }, (_, i) => {
          const a = mix(-a0, a0, i / (n - 1));
          return [r * Math.sin(a), 0, top - r * Math.cos(a)];
        });
    k.line(arc(40, length), palette.steel, { dashed: true });
    k.line(
      [
        [0, 0, top],
        [0, 0, top - length],
      ],
      palette.steel,
      { dashed: true },
    );
    const wire = k.rod([0, 0, top], [0, 0, top - length], 0.6, palette.black),
      bob = k.sphere(9, palette.orange, { look: 'metal' });
    const weight = k.arrow([0, 0, 0], [0, 0, 1], palette.green),
      tension = k.arrow([0, 0, 0], [0, 0, 1], palette.blue);
    const { w, q } = swing(L, amp);
    return (t) => {
      // Série de Fourier da solução exata. Três termos bastam até 40°.
      const a = [1, 3, 5].reduce(
        (sum, n, i) => sum + ((-1) ** i * 8 * q ** (n / 2) * Math.cos(n * w * t)) / (n * (1 + q ** n)),
        0,
      );
      const at = [length * Math.sin(a), 0, top - length * Math.cos(a)];
      wire.place([0, 0, top], at);
      bob.position.set(...at);
      // Força por unidade de massa, na mesma escala para os dois vetores. A energia dá v²/L.
      const pull = g * (3 * Math.cos(a) - 2 * Math.cos(a0)) * 3.4;
      weight.place(at, vetores ? [at[0], 0, at[2] - g * 3.4] : at);
      tension.place(at, vetores ? [at[0] - pull * Math.sin(a), 0, at[2] + pull * Math.cos(a)] : at);
    };
  },
};

/** Solução exata de m x″ + b x′ + k x = 0, solto do repouso em A. Devolve [x, v]. */
function damped({ m, k, b, A }) {
  const w0 = Math.sqrt(k / m),
    c = b / (2 * m),
    d = w0 * w0 - c * c;
  if (Math.abs(d) < 1e-6 * w0 * w0)
    return (t) => [A * (1 + w0 * t) * Math.exp(-w0 * t), -A * w0 * w0 * t * Math.exp(-w0 * t)];
  if (d > 0) {
    const w = Math.sqrt(d);
    return (t) => {
      const e = A * Math.exp(-c * t);
      return [e * (Math.cos(w * t) + (c / w) * Math.sin(w * t)), (-e * w0 * w0 * Math.sin(w * t)) / w];
    };
  }
  const fast = c + Math.sqrt(-d),
    slow = (w0 * w0) / fast;
  return (t) => {
    const p = Math.exp(-slow * t),
      q = Math.exp(-fast * t);
    return [(A * (fast * p - slow * q)) / (fast - slow), (-A * fast * slow * (p - q)) / (fast - slow)];
  };
}
const massaMola = {
  id: 'fis-massa-mola',
  name: 'Massa-mola',
  words: 'oscilador mhs hooke elástica amortecimento amortecedor x(t)',
  icon: 'M3 4v16M3 12h2l1.5-4 2.5 8 2.5-8 2.5 8 1.500-4h1M16 8h6v8h-6zM2 20h20',
  still: 0.25,
  params: [
    { key: 'm', label: 'Massa', unit: 'kg', min: 0.2, max: 5, step: 0.1, value: 1 },
    { key: 'k', label: 'Constante elástica', unit: 'N/m', min: 5, max: 100, step: 1, value: 20 },
    { key: 'b', label: 'Amortecimento', unit: 'kg/s', min: 0, max: 20, step: 0.1, value: 0.6 },
    { key: 'A', label: 'Deslocamento inicial', unit: 'm', min: 0.05, max: 0.3, step: 0.01, value: 0.25 },
    { key: 'grafico', label: 'Mostrar gráfico', value: true },
    { key: 'vetores', label: 'Mostrar vetores', value: true },
  ],
  readings: ({ m, k, b, A }) => {
    const w0 = Math.sqrt(k / m),
      c = b / (2 * m),
      d = w0 * w0 - c * c,
      edge = Math.abs(d) < 1e-6 * w0 * w0;
    const kind = !b ? 'Sem amortecimento' : edge ? 'Crítico' : d > 0 ? 'Subamortecido' : 'Superamortecido';
    return [
      ['Regime', kind],
      ['Período', d > 0 && !edge ? num((2 * Math.PI) / Math.sqrt(d)) + ' s' : 'Não oscila'],
      ['Amortecimento crítico', num(2 * Math.sqrt(k * m)) + ' kg/s'],
      ['Energia inicial', num((k * A * A) / 2) + ' J'],
    ];
  },
  model: 'm·a = −kx − bv, solto do repouso. Mesa sem atrito; o amortecimento vem só do cilindro.',
  build(k, v) {
    const solve = damped(v),
      scale = 120,
      zero = 20,
      floor = 6,
      w = 30,
      mid = floor + 17;
    k.box(190, 56, floor, palette.light, { at: [0, 0, floor / 2] });
    k.box(8, 56, 48, palette.dark, { at: [-91, 0, 24] });
    for (let i = -3; i <= 3; i++)
      k.box(0.9, i ? 6 : 12, 0.6, i ? palette.steel : palette.dark, {
        at: [zero + i * 12, i ? -24 : -21, floor + 0.2],
        round: 0.1,
      });
    const spring = k.spring([-87, -6, mid], [zero - w / 2, -6, mid], { turns: 11, r: 7.5, wire: 1.2 });
    const block = k.group([zero, 0, floor]);
    k.box(w, 34, 26, palette.teal, { to: block, at: [0, 0, 17] });
    for (const x of [-9, 9])
      for (const y of [-12, 12]) k.cylinder(4, 4, palette.black, { to: block, at: [x, y, 4], axis: 'y' });
    let piston = null;
    if (v.b > 0) {
      k.cylinder(5.5, 34, palette.purple, { at: [-70, 10, mid], axis: 'x', look: 'metal' });
      piston = k.rod([-60, 10, mid], [zero - w / 2, 10, mid], 1.6, palette.dark);
    }
    const T0 = 2 * Math.PI * Math.sqrt(v.m / v.k),
      span = Math.min(12, 5 * T0),
      // Sem amortecimento, repete em um número inteiro de períodos e a volta não aparece.
      loop = v.b > 0 ? span : Math.max(1, Math.floor(span / T0 + 1e-6)) * T0;
    let chart = null;
    if (v.grafico) {
      const points = Array.from({ length: 221 }, (_, i) => [(span * i) / 220, solve((span * i) / 220)[0]]);
      chart = k.chart(
        168,
        100,
        {
          x: [0, Number(span.toPrecision(2))],
          y: [-0.3, 0.3],
          xlabel: 't (s)',
          ylabel: 'x (m)',
          series: [{ points, color: palette.teal }],
        },
        { at: [4, 25, 106], density: 4 },
      );
      for (const x of [-60, 68]) k.rod([x, 26.5, floor], [x, 26.5, 56], 1.6, palette.dark);
    }
    const speed = k.arrow([0, 0, 0], [0, 0, 1], palette.green),
      force = k.arrow([0, 0, 0], [0, 0, 1], palette.blue),
      due = pace();
    const top = Math.max(0.1, v.A * Math.sqrt(v.k / v.m));
    return (t) => {
      const tau = t % loop,
        [x, u] = solve(tau),
        at = zero + x * scale;
      block.position.x = at;
      spring.place([-87, -6, mid], [at - w / 2, -6, mid]);
      piston?.place([-60, 10, mid], [at - w / 2, 10, mid]);
      const on = v.vetores ? 34 : 0;
      speed.place([at, 0, floor + 38], [at + (on * u) / top, 0, floor + 38]);
      force.place([at, -19, mid], [at - (on * x) / v.A, -19, mid]);
      if (chart && due(t)) chart.plot({ marks: [{ at: [tau, x], color: palette.orange }] });
    };
  },
};

/** Espiras iguais enfiadas em um eixo horizontal, em uma só malha. */
function coils(k, count, radius, wire, color, z) {
  const node = new k.T.InstancedMesh(
    new k.T.TorusGeometry(radius, wire, 8, 36).rotateY(Math.PI / 2),
    k.material(color, { look: 'metal' }),
    count,
  );
  const matrix = new k.T.Matrix4();
  node.place = (list) => {
    list.forEach((x, i) => node.setMatrixAt(i, matrix.makeTranslation(x, 0, z)));
    node.instanceMatrix.needsUpdate = true;
  };
  node.frustumCulled = false;
  k.root.add(node);
  return node;
}
const waveSize = ({ tipo, A, lambda }) => (tipo === 'longitudinal' ? Math.min(A, 0.12 * lambda) : A);
const onda = {
  id: 'fis-onda',
  name: 'Onda progressiva',
  words: 'transversal longitudinal corda mola slinky comprimento de onda frequência',
  icon: 'M2 12c2-8 5-8 7 0s5 8 7 0 4-7 6-2M2 21h14M2 19v4M16 19v4',
  still: 0.4,
  params: [
    {
      key: 'tipo',
      label: 'Tipo',
      options: [
        ['transversal', 'Transversal, em corda'],
        ['longitudinal', 'Longitudinal, em mola'],
      ],
      value: 'transversal',
    },
    { key: 'A', label: 'Amplitude', unit: 'm', min: 0.02, max: 0.25, step: 0.01, value: 0.18 },
    { key: 'lambda', label: 'Comprimento de onda', unit: 'm', min: 0.4, max: 2, step: 0.05, value: 0.9 },
    { key: 'f', label: 'Frequência', unit: 'Hz', min: 0.1, max: 2, step: 0.05, value: 0.5 },
  ],
  readings: (v) => [
    ['Velocidade de propagação', num(v.lambda * v.f) + ' m/s'],
    ['Período', num(1 / v.f) + ' s'],
    ['Amplitude usada', num(waveSize(v)) + ' m'],
    ['Velocidade máxima do ponto', num(2 * Math.PI * v.f * waveSize(v)) + ' m/s'],
  ],
  model: ({ tipo }) =>
    's = A sen(2π(ft − x/λ)) e v = λf. ' +
    (tipo === 'longitudinal'
      ? 'A amplitude fica limitada a 0,12 λ para as espiras não se tocarem.'
      : 'A ponta direita absorve a onda, sem reflexão.'),
  build(k, v) {
    const { tipo, lambda, f } = v,
      S = 100,
      along = tipo === 'longitudinal',
      A = waveSize(v) * S,
      z = 48;
    const shift = (x, t) => A * Math.sin(2 * Math.PI * (f * t - (x + 100) / (lambda * S)));
    k.box(250, 44, 5, palette.dark, { at: [0, 0, 2.5] });
    k.box(16, 26, along ? 30 : 12, palette.steel, { at: [-114, 0, along ? z : 11], look: 'metal' });
    const probe = 0;
    let draw, dot;
    if (along) {
      k.box(10, 16, z - 15, palette.steel, { at: [-114, 0, (z - 5) / 2] });
      k.box(6, 34, z + 18, palette.steel, { at: [113, 0, (z + 18) / 2 + 4], look: 'metal' });
      k.rod([-106, 0, z], [110, 0, z], 1.6, palette.light, { look: 'metal' });
      const base = Array.from({ length: 67 }, (_, i) => -99 + i * 3);
      const wires = coils(k, base.length, 14, 0.9, palette.water, z);
      const driver = k.cylinder(15, 2.5, palette.dark, { axis: 'x', at: [-103, 0, z] });
      dot = k.torus(15, 2.2, palette.orange, { axis: 'x', look: 'glow', at: [0, 0, z] });
      k.line(
        [
          [-A, -16, z + 22],
          [A, -16, z + 22],
        ],
        palette.orange,
      );
      const pointer = k.cone(2.4, 6, palette.orange, { look: 'glow' });
      pointer.rotation.x = Math.PI;
      draw = (t) => {
        wires.place(base.map((x) => x + shift(x, t)));
        driver.position.x = -103 + shift(-100, t);
        dot.position.x = probe + shift(probe, t);
        pointer.position.set(dot.position.x, -16, z + 25);
      };
    } else {
      for (const x of [-100, 100]) k.rod([x, 8, 5], [x, 8, 82], 1.6, palette.steel, { look: 'metal' });
      const base = Array.from({ length: 61 }, (_, i) => -100 + (i * 200) / 60),
        at = (t) => base.map((x) => [x, 0, z + shift(x, t)]);
      const rope = k.tube(at(0), 1.8, palette.water, { sides: 8 });
      const ends = [-100, 100].map((x) => k.box(6, 14, 6, palette.dark, { at: [x, 4, z] }));
      const crank = k.rod([-106, 8, 14], [-100, 8, z], 1.2, palette.dark);
      dot = k.sphere(4.4, palette.orange, { look: 'glow', at: [0, 0, z] });
      k.line(
        [
          [probe, 0, z - A],
          [probe, 0, z + A],
        ],
        palette.orange,
      );
      draw = (t) => {
        rope.place(at(t));
        ends.forEach((node, i) => (node.position.z = z + shift(base[i * 60], t)));
        crank.place([-114, 4, 16], [-100, 4, z + shift(-100, t)]);
        dot.position.z = z + shift(probe, t);
      };
    }
    k.arrow([62, 0, 92], [96, 0, 92], palette.green, { r: 1.8 });
    k.label('v', [79, 0, 105], { size: 14, color: palette.green });
    // Régua com um comprimento de onda.
    const a = -100,
      b = a + lambda * S;
    k.rod([a, -20, 9], [b, -20, 9], 0.9, palette.yellow);
    for (const x of [a, b]) k.rod([x, -20, 5], [x, -20, 13], 0.9, palette.yellow);
    k.label('λ', [(a + b) / 2, -20, 9], { size: 13 });
    return draw;
  },
};

const estacionaria = {
  id: 'fis-onda-estacionaria',
  name: 'Onda estacionária',
  words: 'harmônico corda melde nó ventre ressonância instrumento',
  icon: 'M2 12c3-7 7-7 10 0 3 7 7 7 10 0M2 12c3 7 7 7 10 0 3-7 7-7 10 0',
  still: 0.1,
  params: [
    { key: 'n', label: 'Harmônico', min: 1, max: 6, step: 1, value: 3 },
    { key: 'L', label: 'Comprimento da corda', unit: 'm', min: 0.6, max: 2, step: 0.05, value: 1.6 },
    { key: 'T', label: 'Tração', unit: 'N', min: 5, max: 100, step: 1, value: 40 },
    { key: 'mu', label: 'Densidade linear', unit: 'g/m', min: 1, max: 20, step: 0.5, value: 5 },
  ],
  readings: ({ n, L, T, mu }) => {
    const v = Math.sqrt(T / (mu / 1000));
    return [
      ['Comprimento de onda', num((2 * L) / n) + ' m'],
      ['Velocidade na corda', num(v) + ' m/s'],
      ['Frequência', num((n * v) / (2 * L)) + ' Hz'],
      ['Massa que traciona', num(T / g) + ' kg'],
    ];
  },
  model: 'fₙ = n v/(2L), com v = √(T/μ). Vibração em câmera lenta e amplitude ampliada.',
  build(k, { n, L, T }) {
    const S = 100,
      half = (L * S) / 2,
      z = 78,
      A = 20,
      N = Math.max(1, n);
    k.box(L * S + 44, 46, 5, palette.dark, { at: [0, 0, 2.5] });
    k.box(24, 26, z - 14, palette.steel, { at: [-half - 8, 0, 5 + (z - 14) / 2], look: 'metal' });
    k.box(20, 18, 14, palette.teal, { at: [-half - 10, 0, z - 2] });
    k.box(8, 5, 2, palette.brass, { at: [-half + 2, 0, z], look: 'metal' });
    const edge = half + 8;
    for (const y of [-7, 7]) k.box(8, 3, z - 5, palette.steel, { at: [edge, y, 5 + (z - 5) / 2 - 2], look: 'metal' });
    k.box(3, 11, z - 8, palette.steel, { at: [half, 0, 5 + (z - 8) / 2], look: 'metal' });
    k.torus(8, 1.6, palette.brass, { at: [edge, 0, z - 8], axis: 'y', look: 'metal' });
    k.cylinder(7, 3, palette.light, { at: [edge, 0, z - 8], axis: 'y' });
    k.rod([edge, -9, z - 8], [edge, 9, z - 8], 1.4, palette.dark);
    const hang = edge + 9;
    k.tube(
      [
        [half, 0, z],
        [edge, 0, z + 1],
        [edge + 6.4, 0, z - 1.6],
        [hang, 0, z - 8],
        [hang, 0, 56],
      ],
      0.9,
      palette.water,
    );
    const weight = 10 + 0.34 * T;
    k.cylinder(6, weight, palette.brass, { at: [hang, 0, 56 - weight / 2], look: 'metal' });
    const x = Array.from({ length: 49 }, (_, i) => -half + (i * 2 * half) / 48),
      shape = x.map((p) => A * Math.sin((N * Math.PI * (p + half)) / (2 * half)));
    for (const s of [-1, 1])
      k.line(
        x.map((p, i) => [p, 0, z + s * shape[i]]),
        palette.steel,
        { dashed: true },
      );
    const wire = k.tube(
      x.map((p) => [p, 0, z]),
      1.2,
      palette.water,
      { sides: 6 },
    );
    const whole = Math.round(N);
    for (let i = 1; i < whole; i++) k.sphere(2.6, palette.red, { at: [-half + (i * 2 * half) / N, 0, z] });
    if (whole > 1) k.label('nó', [-half + (2 * half) / N, 0, z - 15], { size: 12, color: palette.red });
    k.label('ventre', [-half + half / N, 0, z + A + 12], { size: 12 });
    return (t) => {
      const c = Math.cos(2 * Math.PI * 0.4 * N * t);
      wire.place(x.map((p, i) => [p, 0, z + c * shape[i]]));
    };
  },
};

/** Diferenças de caminho (cm) em que as duas ondas se anulam. */
function nodal({ d, lambda, fase }) {
  const shift = fase / 360,
    list = [];
  for (let m = -60; m <= 60; m++) {
    const delta = lambda * (m + 0.5 + shift);
    if (Math.abs(delta) < d - 1e-6) list.push(delta);
  }
  return list;
}
const interferencia = {
  id: 'fis-interferencia',
  name: 'Interferência de ondas',
  words: 'duas fontes cuba de ondas construtiva destrutiva superfície água',
  icon: 'M8 20m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M16 20m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M3 16a6 6 0 0 1 10 0M11 16a6 6 0 0 1 10 0M2 10a9 9 0 0 1 13-1M9 9a9 9 0 0 1 13 1',
  still: 0.3,
  params: [
    { key: 'd', label: 'Distância entre fontes', unit: 'cm', min: 2, max: 24, step: 0.5, value: 12 },
    { key: 'lambda', label: 'Comprimento de onda', unit: 'cm', min: 3, max: 10, step: 0.25, value: 5 },
    { key: 'fase', label: 'Diferença de fase', unit: '°', min: 0, max: 360, step: 5, value: 0 },
    { key: 'linhas', label: 'Mostrar linhas nodais', value: true },
  ],
  readings: (v) => [
    ['Linhas nodais', String(nodal(v).length)],
    [
      'Interferência no eixo',
      Math.abs(Math.cos((v.fase / 2) * rad)) > 0.999
        ? 'Construtiva'
        : Math.abs(Math.cos((v.fase / 2) * rad)) < 0.001
          ? 'Destrutiva'
          : 'Parcial',
    ],
    ['Distância / λ', num(v.d / v.lambda)],
  ],
  model:
    'Anulação quando r₁ − r₂ = (m + ½ + φ/360°) λ. Em câmera lenta, com altura ampliada e sem reflexão nas bordas.',
  build(k, v) {
    const S = 5,
      W = 190,
      D = 140,
      z = 27,
      wave = v.lambda * S,
      c = (v.d * S) / 2,
      y0 = -44,
      phase = v.fase * rad;
    k.box(W + 10, D + 10, 5, palette.dark, { at: [0, 0, 2.5] });
    k.box(W, D, 12, palette.water, { at: [0, 0, 11], round: 0.5 });
    for (const s of [-1, 1]) {
      k.box(W + 8, 4, 19, palette.dark, { at: [0, s * (D / 2 + 2), 9.5] });
      k.box(4, D, 19, palette.dark, { at: [s * (W / 2 + 2), 0, 9.5] });
    }
    const shades = Array.from({ length: 33 }, (_, i) =>
      new k.T.Color('#1b5f97').lerp(new k.T.Color('#d9f1fb'), i / 32).getHex(),
    );
    const height = (x, y, t) => {
      const r1 = Math.hypot(x + c, y - y0),
        r2 = Math.hypot(x - c, y - y0),
        turn = 2 * Math.PI * 0.7 * t;
      return (
        (6.5 * Math.sin((2 * Math.PI * r1) / wave - turn)) / Math.sqrt(1 + r1 / 40) +
        (6.5 * Math.sin((2 * Math.PI * r2) / wave - turn + phase)) / Math.sqrt(1 + r2 / 40)
      );
    };
    const shape = (t) => (a, b) => {
      const x = (a - 0.5) * W,
        y = (b - 0.5) * D;
      return [x, y, z + height(x, y, t)];
    };
    const sea = k.surface(shape(0), '#ffffff', {
      nu: 120,
      nv: 88,
      colors: (a, b, p) => shades[clamp(Math.round(16 + (p[2] - z) * 1.8), 0, 32)],
    });
    for (const x of [-W / 2 - 2, W / 2 + 2]) k.rod([x, y0, 15], [x, y0, 68], 2, palette.steel, { look: 'metal' });
    k.rod([-W / 2 - 2, y0, 66], [W / 2 + 2, y0, 66], 2, palette.steel, { look: 'metal' });
    const heads = [-c, c].map((x) => {
      k.box(9, 10, 13, palette.dark, { at: [x, y0, 66] });
      const head = k.group([x, y0, z]);
      k.rod([0, 0, 0], [0, 0, 34], 1.3, palette.steel, { to: head });
      k.sphere(4, palette.orange, { to: head });
      return head;
    });
    if (v.linhas)
      for (const delta of nodal(v)) {
        // Ramo de hipérbole com focos nas fontes. Vai da linha das fontes até a borda do fundo.
        const a = (delta * S) / 2,
          b = Math.sqrt(Math.max(0, c * c - a * a)),
          list = [];
        for (let i = 0; i <= 40; i++) {
          const y = ((D / 2 - y0) * i) / 40,
            x = b > 1e-6 ? a * Math.sqrt(1 + (y / b) ** 2) : a;
          if (Math.abs(x) <= W / 2) list.push([x, y0 + y, z + 1.5]);
        }
        if (list.length > 2) k.tube(list, 0.8, palette.red, { look: 'glow', sides: 6 });
      }
    return (t) => {
      sea.place(shape(t));
      const turn = 2 * Math.PI * 0.7 * t;
      heads[0].position.z = z + 5 * Math.sin(-turn);
      heads[1].position.z = z + 5 * Math.sin(phase - turn);
    };
  },
};

// ---------- Fluidos ----------

const solids = [
  ['cortica', 'Cortiça', 240, '#cfa06b'],
  ['madeira', 'Madeira', 600, palette.wood],
  ['gelo', 'Gelo', 917, '#e3f4fb'],
  ['aluminio', 'Alumínio', 2700, '#c3ccd8'],
  ['ferro', 'Ferro', 7870, '#5d6b7e'],
  ['ouro', 'Ouro', 19300, palette.yellow],
];
const liquids = [
  ['agua', 'Água', 1000, palette.water, 0.5],
  ['mar', 'Água do mar', 1030, palette.teal, 0.5],
  ['oleo', 'Óleo', 900, palette.yellow, 0.5],
  ['alcool', 'Álcool', 790, '#c9b6f2', 0.5],
  ['mercurio', 'Mercúrio', 13600, '#9aa7b8', 0.88],
];
const bath = ({ corpo, rho, liquido, V }) => {
  const solid = solids.find(([id]) => id === corpo),
    liquid = liquids.find(([id]) => id === liquido) || liquids[0];
  const dense = solid ? solid[2] : rho,
    part = Math.min(1, dense / liquid[2]);
  return {
    liquid,
    dense,
    part,
    sinks: dense > liquid[2],
    color: solid ? solid[3] : palette.orange,
    weight: (dense * V * g) / 1000,
    push: (liquid[2] * part * V * g) / 1000,
  };
};
const empuxo = {
  id: 'fis-empuxo',
  name: 'Empuxo',
  words: 'arquimedes densidade flutuar afundar submerso hidrostática',
  icon: 'M3 4v17h18V4M3 11h5M16 11h5M8 7h8v8H8zM12 21v-4M10.500 18.500L12 17l1.500 1.500',
  params: [
    { key: 'corpo', label: 'Corpo', options: [...pick(solids), ['outro', 'Outra densidade']], value: 'madeira' },
    {
      key: 'rho',
      label: 'Densidade do corpo',
      unit: 'kg/m³',
      min: 100,
      max: 3000,
      step: 10,
      value: 800,
      when: (v) => v.corpo === 'outro',
    },
    { key: 'V', label: 'Volume do corpo', unit: 'L', min: 0.5, max: 5, step: 0.1, value: 2.5 },
    { key: 'liquido', label: 'Líquido', options: pick(liquids), value: 'agua' },
    { key: 'vetores', label: 'Mostrar forças', value: true },
  ],
  readings: (v) => {
    const { part, weight, push, sinks, dense, liquid } = bath(v);
    return [
      ['Situação', sinks ? 'Afunda' : dense === liquid[2] ? 'Equilíbrio indiferente' : 'Flutua'],
      ['Volume submerso', num(part * 100) + '%'],
      ['Peso', num(weight) + ' N'],
      ['Empuxo', num(push) + ' N'],
      ['Peso aparente', num(Math.max(0, weight - push)) + ' N'],
    ];
  },
  model: 'E = ρ V g, com V submerso. Flutuando, a fração submersa é a razão entre as densidades; no fundo, N = P − E.',
  build(k, v) {
    const { liquid, part, sinks, color, weight, push } = bath(v);
    const W = 124,
      D = 84,
      floor = 6,
      side = 30 * Math.cbrt(v.V); // 30 unidades por decímetro
    const level = 64 + (part * side ** 3) / (W * D);
    k.box(W + 8, D + 8, floor, palette.dark, { at: [0, 0, floor / 2] });
    k.box(W, D, level - 0.2, liquid[3], { at: [0, 0, floor + level / 2], opacity: liquid[4], round: 1 });
    const height = 96;
    for (const x of [-1, 1])
      for (const y of [-1, 1])
        k.box(3, 3, height, palette.steel, {
          at: [(x * (W + 3)) / 2, (y * (D + 3)) / 2, floor + height / 2],
          look: 'metal',
        });
    for (const y of [-1, 1])
      k.box(W + 6, 3, 3, palette.steel, { at: [0, (y * (D + 3)) / 2, floor + height], look: 'metal' });
    for (const x of [-1, 1])
      k.box(3, D + 6, 3, palette.steel, { at: [(x * (W + 3)) / 2, 0, floor + height], look: 'metal' });
    const rest = sinks ? floor : floor + level - part * side;
    const body = k.group([0, 0, rest]);
    k.box(side, side, side, color, {
      to: body,
      at: [0, 0, side / 2],
      look: ['aluminio', 'ferro', 'ouro'].includes(v.corpo) ? 'metal' : 'matte',
    });
    if (v.vetores) {
      // Todas as setas na mesma escala, limitada para o peso não furar o fundo.
      const mid = side / 2,
        unit = Math.min(42, rest + mid - 2) / Math.max(weight, push),
        y = -side / 2 - 3;
      const P = named(k, 'P', palette.green),
        E = named(k, 'E', palette.blue);
      P.place([-5, y, rest + mid], [0, -weight * unit]);
      E.place([5, y, rest + (part * side) / 2], [0, push * unit]);
      if (sinks) named(k, 'N', palette.purple).place([side / 2 + 7, y, rest + 1], [0, (weight - push) * unit]);
    }
    if (sinks) return null;
    return (t) => {
      // Balanço discreto de ondulação, sem mudar a posição média de equilíbrio.
      body.rotation.y = 0.02 * Math.sin(1.7 * t);
      body.position.z = rest + 0.7 * Math.sin(2.3 * t);
    };
  },
};

const prensa = {
  id: 'fis-prensa',
  name: 'Prensa hidráulica',
  words: 'pascal pressão êmbolo pistão elevador macaco vasos comunicantes',
  icon: 'M3 8v12h18V8M9 8v7h3V8M3 11h6M12 11h9M6 2v6M4.500 6L6 8l1.500-2M16.500 8V2M15 4l1.500-2L18 4',
  params: [
    { key: 'F', label: 'Força aplicada', unit: 'N', min: 10, max: 200, step: 5, value: 100 },
    { key: 'd1', label: 'Diâmetro do êmbolo menor', unit: 'cm', min: 4, max: 10, step: 0.5, value: 8 },
    { key: 'd2', label: 'Diâmetro do êmbolo maior', unit: 'cm', min: 10, max: 30, step: 0.5, value: 24 },
  ],
  readings: ({ F, d1, d2 }) => {
    const ratio = (d2 / d1) ** 2;
    return [
      ['Força no êmbolo maior', num(F * ratio) + ' N'],
      ['Massa sustentada', num((F * ratio) / g) + ' kg'],
      ['Pressão transmitida', num(F / (Math.PI * (d1 / 200) ** 2) / 1000) + ' kPa'],
      ['Descer 10 cm eleva', num(10 / ratio) + ' cm'],
    ];
  },
  model: 'F₁/A₁ = F₂/A₂ e A₁x₁ = A₂x₂. Líquido incompressível, sem atrito nem desnível; setas fora de escala.',
  build(k, { F, d1, d2 }) {
    const r1 = d1 * 1.5,
      r2 = d2 * 1.5,
      ratio = (d1 / d2) ** 2,
      xa = -70,
      xb = 32,
      floor = 8,
      tall = 74;
    k.box(220, 104, 6, palette.dark, { at: [0, 0, 3] });
    const oil = { opacity: 0.8 };
    k.rod([xa + r1 - 1, 0, floor + 8], [xb - r2 + 1, 0, floor + 8], 5.6, palette.orange, oil);
    k.rod([xa + r1 - 1, 0, floor + 8], [xb - r2 + 1, 0, floor + 8], 7, palette.glass, { look: 'glass' });
    const fluid = [
      [xa, r1],
      [xb, r2],
    ].map(([x, r]) => {
      k.cylinder(r + 1.6, 3, palette.steel, { at: [x, 0, floor - 0.5], look: 'metal' });
      k.cylinder(r + 1.2, tall, palette.glass, { at: [x, 0, floor + tall / 2], look: 'glass', open: true });
      k.torus(r + 1.4, 1.2, palette.steel, { at: [x, 0, floor + tall], look: 'metal' });
      return column(k, [x, 0, floor + 1], r - 0.2, palette.orange, oil);
    });
    const small = k.group(),
      large = k.group();
    k.cylinder(r1 - 0.3, 6, palette.steel, { to: small, at: [xa, 0, 3], look: 'metal' });
    k.rod([xa, 0, 6], [xa, 0, 44], 2.4, palette.steel, { to: small, look: 'metal' });
    k.cylinder(11, 4, palette.dark, { to: small, at: [xa, 0, 46] });
    k.cylinder(r2 - 0.3, 6, palette.steel, { to: large, at: [xb, 0, 3], look: 'metal' });
    k.cylinder(r2 * 0.45, 36, palette.steel, { to: large, at: [xb, 0, 24], look: 'metal' });
    k.box(Math.max(44, r2 * 1.5), Math.max(40, r2 * 1.3), 4, palette.dark, { to: large, at: [xb, 0, 44] });
    const side = 13 + 1.6 * Math.cbrt(F / ratio);
    k.box(side, side, side, palette.wood, { to: large, at: [xb, 0, 46 + side / 2] });
    k.box(side + 0.8, side * 0.16, side + 0.8, palette.dark, { to: large, at: [xb, 0, 46 + side / 2], round: 0.5 });
    const push = named(k, 'F₁', palette.green, { r: 2, tail: true }),
      lift = named(k, 'F₂', palette.blue, { r: 3.4 });
    return (t) => {
      const s = 15 * (1 - Math.cos((2 * Math.PI * t) / 6)),
        low = 58 - s,
        high = 26 + s * ratio;
      fluid[0].fill(low);
      fluid[1].fill(high);
      small.position.z = floor + 1 + low;
      large.position.z = floor + 1 + high;
      push.place([xa, 0, floor + low + 81], [0, -31]);
      lift.place([xb + r2 + 12, 0, floor + high], [0, 46]);
    };
  },
};

const venturi = {
  id: 'fis-venturi',
  name: 'Tubo de Venturi',
  words: 'bernoulli pressão velocidade vazão continuidade escoamento manômetro',
  icon: 'M2 13c5 0 6 2 10 2s5-2 10-2M2 21c5 0 6-2 10-2s5 2 10 2M6 13V3M12 15V8M18 13V3',
  params: [
    { key: 'v1', label: 'Velocidade na entrada', unit: 'm/s', min: 0.2, max: 1, step: 0.05, value: 0.7 },
    { key: 'D', label: 'Diâmetro da entrada', unit: 'cm', min: 4, max: 10, step: 0.5, value: 9 },
    { key: 'razao', label: 'Garganta / entrada', min: 0.5, max: 1, step: 0.05, value: 0.55 },
  ],
  readings: ({ v1, D, razao }) => {
    const v2 = v1 / razao ** 2;
    return [
      ['Vazão', num(v1 * Math.PI * (D / 200) ** 2 * 1000) + ' L/s'],
      ['Velocidade na garganta', num(v2) + ' m/s'],
      ['Queda de pressão', num((v2 * v2 - v1 * v1) / 2) + ' kPa'],
      ['Desnível das colunas', num(((v2 * v2 - v1 * v1) / (2 * g)) * 100) + ' cm'],
    ];
  },
  model: 'A₁v₁ = A₂v₂ e p₁ + ρv₁²/2 = p₂ + ρv₂²/2. Água ideal, sem perdas; a pressão na entrada é arbitrária.',
  build(k, { v1, D, razao }) {
    const r1 = D * 2,
      axis = 44,
      full = 94;
    const wide = (x) => {
      const f = clamp((Math.abs(x) - 14) / 34, 0, 1);
      return r1 * mix(razao, 1, (1 - Math.cos(Math.PI * f)) / 2);
    };
    const profile = (extra) =>
      Array.from({ length: 61 }, (_, i) => [wide(-115 + (i * 230) / 60) + extra, -115 + (i * 230) / 60]);
    const pipe = k.group([0, 0, axis]);
    pipe.rotation.y = Math.PI / 2;
    k.lathe(profile(0), palette.water, { to: pipe, opacity: 0.4 });
    k.lathe(profile(1.8), palette.glass, { to: pipe, look: 'glass' });
    for (const x of [-115, 115]) k.torus(r1 + 2, 2.2, palette.steel, { at: [x, 0, axis], axis: 'x', look: 'metal' });
    for (const x of [-88, 88]) {
      k.box(10, 30, axis - r1 - 3, palette.dark, { at: [x, 0, (axis - r1 - 3) / 2] });
      k.box(20, 46, 4, palette.dark, { at: [x, 0, 2] });
    }
    const drop = (((v1 / razao ** 2) ** 2 - v1 * v1) / (2 * g)) * 100; // 1 unidade por centímetro
    for (const [x, h] of [
      [-72, full],
      [0, full - drop],
      [72, full],
    ]) {
      const r = wide(x);
      k.cylinder(4.4, full + 12 - r, palette.glass, {
        at: [x, 0, axis + (full + 12 + r) / 2],
        look: 'glass',
        open: true,
      });
      k.cylinder(3.4, h - r + 2, palette.blue, { at: [x, 0, axis + (h + r) / 2 - 1] });
    }
    k.line(
      [
        [-84, -5, axis + full],
        [84, -5, axis + full],
      ],
      palette.dark,
      { dashed: true },
    );
    if (drop > 8) {
      k.rod([12, 0, axis + full], [12, 0, axis + full - drop], 0.8, palette.purple);
      for (const z of [full, full - drop]) k.rod([8, 0, axis + z], [16, 0, axis + z], 0.8, palette.purple);
      k.label('Δh', [28, 0, axis + full - drop / 2], { size: 13, color: palette.purple });
    }
    // Tempo que o fluido leva até cada ponto: a partícula acelera onde o tubo estreita.
    const steps = 120,
      clock = [0];
    for (let i = 1; i <= steps; i++) {
      const x = -113 + ((i - 0.5) * 226) / steps;
      clock.push(clock[i - 1] + (226 / steps / (100 * v1)) * (wide(x) / r1) ** 2);
    }
    const total = clock[steps],
      roll = dice(7),
      seeds = Array.from({ length: 110 }, (_, i) => [
        (i + roll()) / 110,
        Math.sqrt(roll()) * 0.86,
        roll() * Math.PI * 2,
      ]);
    const spots = (t) =>
      seeds.map(([start, f, turn]) => {
        const at = ((start + t / total) % 1) * total;
        let a = 0,
          b = steps;
        while (b - a > 1) {
          const m = (a + b) >> 1;
          if (clock[m] > at) b = m;
          else a = m;
        }
        const x = -113 + (226 / steps) * (a + (at - clock[a]) / (clock[b] - clock[a])),
          r = wide(x) * f;
        return [x, r * Math.cos(turn), axis + r * Math.sin(turn)];
      });
    const dust = k.dots(spots(0), 1.5, palette.white, { look: 'glow' });
    k.arrow([-72, -r1 - 6, axis], [-72 + 22 * v1, -r1 - 6, axis], palette.green, { r: 2 });
    k.arrow([-11 * (v1 / razao ** 2), -r1 - 6, axis], [11 * (v1 / razao ** 2), -r1 - 6, axis], palette.green, { r: 2 });
    k.label('v₁', [-72 + 11 * v1, 0, axis - 9], { size: 13, color: palette.green });
    k.label('v₂', [0, 0, axis - 9], { size: 13, color: palette.green });
    return (t) => dust.place(spots(t));
  },
};

// ---------- Termodinâmica ----------

const gas = {
  id: 'fis-gas',
  name: 'Gás em um cilindro',
  words: 'pistão moléculas gás ideal pressão volume temperatura pV isoterma clapeyron',
  icon: 'M5 3v18h14V3M5 9h14M12 9V2M9 14h.1M14 13h.1M12 18h.1M16 17h.1M8 18h.1',
  params: [
    { key: 'T', label: 'Temperatura', unit: 'K', min: 200, max: 600, step: 10, value: 300 },
    { key: 'V', label: 'Volume', unit: 'L', min: 10, max: 40, step: 0.5, value: 25 },
    { key: 'n', label: 'Quantidade de gás', unit: 'mol', min: 0.5, max: 2, step: 0.1, value: 1 },
    { key: 'grafico', label: 'Mostrar gráfico pV', value: true },
  ],
  readings: ({ T, V, n }) => [
    ['Pressão', num((n * R * T) / V) + ' kPa'],
    ['Temperatura', num(T - 273.15) + ' °C'],
    ['Energia interna', num((1.5 * n * R * T) / 1000) + ' kJ'],
    ['Energia média por molécula', num(1.5 * 1.381e-23 * T) + ' J'],
  ],
  model:
    'pV = nRT e U = 3nRT/2, para gás ideal monoatômico. A rapidez das moléculas segue √T; a curva tracejada é 1 mol a 300 K.',
  build(k, { T, V, n, grafico }) {
    const x0 = grafico ? -72 : 0,
      r = 34,
      floor = 16,
      tall = 118,
      H = V * 2.5,
      p = (n * R * T) / V;
    const tone = heat(k, (T - 200) / 400);
    k.box(96, 88, 5, palette.dark, { at: [x0, 0, 2.5] });
    k.cylinder(r + 4, 9, '#' + tone.getHexString(), { at: [x0, 0, 9.5], look: 'glow' });
    k.cylinder(r + 3, 2, palette.steel, { at: [x0, 0, 15], look: 'metal' });
    k.cylinder(r, H, '#' + tone.getHexString(), { at: [x0, 0, floor + H / 2], opacity: 0.16 });
    k.cylinder(r + 1.5, tall, palette.glass, { at: [x0, 0, floor + tall / 2], look: 'glass', open: true });
    k.torus(r + 1.5, 1.6, palette.steel, { at: [x0, 0, floor + tall], look: 'metal' });
    k.cylinder(r - 0.4, 7, palette.steel, { at: [x0, 0, floor + H + 3.5], look: 'metal' });
    k.torus(r - 0.8, 0.9, palette.black, { at: [x0, 0, floor + H + 3.5] });
    k.cylinder(3, 36, palette.steel, { at: [x0, 0, floor + H + 25], look: 'metal' });
    k.cylinder(14, 4, palette.dark, { at: [x0, 0, floor + H + 44] });
    // Manômetro de 0 a 1000 kPa, com o ponteiro varrendo 270°.
    const dial = k.group([x0 - r - 22, -6, floor + 22]);
    k.rod([x0 - r + 1, 0, floor + 6], [x0 - r - 22, 0, floor + 6], 2, palette.brass, { look: 'metal' });
    k.rod([x0 - r - 22, 0, floor + 6], [x0 - r - 22, 0, floor + 22], 2, palette.brass, { look: 'metal' });
    k.cylinder(15, 6, palette.dark, { to: dial, at: [0, 3, 0], axis: 'y' });
    k.cylinder(13, 1, palette.white, { to: dial, at: [0, -0.4, 0], axis: 'y' });
    const ray = (f, a, b, y) => {
      const s = (225 - 270 * f) * rad;
      return [
        [a * Math.cos(s), y, a * Math.sin(s)],
        [b * Math.cos(s), y, b * Math.sin(s)],
      ];
    };
    for (let i = 0; i <= 10; i++)
      k.rod(...ray(i / 10, i % 5 ? 10.5 : 9, 12, -1.1), 0.4, palette.dark, { to: dial, sides: 6 });
    k.rod(...ray(clamp(p / 1000, 0, 1), -2, 9.5, -1.8), 0.9, palette.red, { to: dial });
    k.cylinder(2, 2.4, palette.dark, { to: dial, at: [0, -1.4, 0], axis: 'y' });

    const roll = dice(11),
      bell = () => Math.sqrt(-2 * Math.log(roll() + 1e-9)) * Math.cos(2 * Math.PI * roll());
    const size = 2,
      wall = r - size - 1,
      speed = 26 * Math.sqrt(T / 300);
    const balls = Array.from({ length: Math.round(40 * n) }, () => {
      const a = roll() * Math.PI * 2,
        b = Math.sqrt(roll()) * wall;
      return {
        at: [b * Math.cos(a), b * Math.sin(a), size + roll() * (H - 2 * size)],
        v: [bell() * speed, bell() * speed, bell() * speed],
      };
    });
    const spots = () => balls.map(({ at }) => [x0 + at[0], at[1], floor + at[2]]);
    const swarm = k.dots(spots(), size, palette.purple, { look: 'glow' });
    if (grafico) {
      const top = p > 500 ? 1000 : 500,
        iso = (mol, K) => Array.from({ length: 41 }, (_, i) => [8 + i * 0.95, (mol * R * K) / (8 + i * 0.95)]);
      k.chart(
        128,
        104,
        {
          x: [0, 50],
          y: [0, top],
          xlabel: 'V (L)',
          ylabel: 'p (kPa)',
          series: [
            { points: iso(1, 300), color: palette.steel, dashed: true, width: 3 },
            { points: iso(n, T), color: '#' + tone.getHexString() },
          ],
          marks: [{ at: [V, p], text: num(p) + ' kPa', color: palette.dark }],
        },
        { at: [66, 10, 78] },
      );
      for (const x of [22, 110]) k.rod([x, 12, 4], [x, 12, 30], 1.8, palette.dark);
      k.box(108, 26, 4, palette.dark, { at: [66, 12, 2] });
    }
    // As posições partem do mesmo sorteio e avançam com dt: mudar V ou T só comprime ou acelera as moléculas.
    return (t, dt) => {
      for (const { at, v } of balls) {
        for (let i = 0; i < 3; i++) at[i] += v[i] * dt;
        const d = Math.hypot(at[0], at[1]);
        if (d > wall) {
          const nx = at[0] / d,
            ny = at[1] / d,
            out = v[0] * nx + v[1] * ny;
          if (out > 0) {
            v[0] -= 2 * out * nx;
            v[1] -= 2 * out * ny;
          }
          at[0] = nx * wall;
          at[1] = ny * wall;
        }
        if (at[2] < size || at[2] > H - size) {
          v[2] = Math.abs(v[2]) * (at[2] < size ? 1 : -1);
          at[2] = clamp(at[2], size, H - size);
        }
      }
      swarm.place(spots());
    };
  },
};

const carnot = {
  id: 'fis-carnot',
  name: 'Ciclo de Carnot',
  words: 'máquina térmica rendimento isotérmica adiabática entropia segunda lei pV',
  icon: 'M3 3v18h18M6 6c2 4 5 5 9 5M15 11c1 4 2 6 5 7M20 18c-5 0-8-1-11-4M9 14C8 12 7 10 6 6',
  still: 1,
  params: [
    { key: 'Tq', label: 'Fonte quente', unit: 'K', min: 350, max: 700, step: 10, value: 500 },
    { key: 'Tf', label: 'Fonte fria', unit: 'K', min: 250, max: 340, step: 5, value: 300 },
    { key: 'razao', label: 'Expansão isotérmica V₂/V₁', min: 1.3, max: 2.5, step: 0.1, value: 2 },
  ],
  readings: ({ Tq, Tf, razao }) => {
    const heatIn = R * Tq * Math.log(razao);
    return [
      ['Rendimento', num((1 - Tf / Tq) * 100) + '%'],
      ['Calor recebido', num(heatIn) + ' J'],
      ['Calor rejeitado', num((heatIn * Tf) / Tq) + ' J'],
      ['Trabalho por ciclo', num(heatIn * (1 - Tf / Tq)) + ' J'],
    ];
  },
  model:
    'η = 1 − Tf/Tq e W = nR(Tq − Tf) ln(V₂/V₁). 1 mol de gás ideal monoatômico, com V₁ = 10 L e processos reversíveis.',
  build(k, { Tq, Tf, razao }) {
    const grow = (Tq / Tf) ** 1.5,
      v = [10, 10 * razao, 10 * razao * grow, 10 * grow, 10];
    // Em cada etapa o volume avança em progressão geométrica.
    const state = (stage, f) => {
      const V = v[stage] * (v[stage + 1] / v[stage]) ** f,
        T = [Tq, Tq * (v[1] / V) ** (2 / 3), Tf, Tf * (v[3] / V) ** (2 / 3)][stage];
      return [V, (R * T) / V, T];
    };
    const tints = [palette.red, palette.steel, palette.water, palette.steel];
    const legs = tints.map((color, i) => ({
      color,
      width: 5,
      points: Array.from({ length: 25 }, (_, j) => state(i, j / 24).slice(0, 2)),
    }));
    // Contorno fechado: o preenchimento cobre só a área do ciclo, que é o trabalho.
    const area = { points: legs.flatMap((leg) => leg.points), color: palette.yellow, fill: true, width: 1 };
    const x0 = -84,
      r = 30,
      floor = 20,
      tall = 106;
    const round = (x) => Number((x * 1.1).toPrecision(2));
    const chart = k.chart(
      162,
      124,
      {
        x: [0, round(v[2])],
        y: [0, round(state(0, 0)[1])],
        xlabel: 'V (L)',
        ylabel: 'p (kPa)',
        series: [area, ...legs],
      },
      { at: [56, 8, 86], density: 4.5 },
    );
    for (const x of [0, 112]) k.rod([x, 10, 4], [x, 10, 28], 1.8, palette.dark);
    k.box(136, 26, 4, palette.dark, { at: [56, 10, 2] });
    k.box(78, 74, 5, palette.dark, { at: [x0, 0, 2.5] });
    const plate = k.box(68, 64, 14, palette.red, { at: [x0, 0, 12] });
    k.cylinder(r + 1.4, tall, palette.glass, { at: [x0, 0, floor + tall / 2], look: 'glass', open: true });
    k.torus(r + 1.4, 1.5, palette.steel, { at: [x0, 0, floor + tall], look: 'metal' });
    const fill = column(k, [x0, 0, floor], r - 0.2, palette.red, { opacity: 0.5 });
    const piston = k.group([x0, 0, floor]);
    k.cylinder(r - 0.3, 7, palette.steel, { to: piston, at: [0, 0, 3.5], look: 'metal' });
    k.cylinder(2.8, 26, palette.steel, { to: piston, at: [0, 0, 20], look: 'metal' });
    k.cylinder(12, 4, palette.dark, { to: piston, at: [0, 0, 34] });
    const warm = named(k, 'Q', palette.red, { r: 2.2, tail: true }),
      cold = named(k, 'Q', palette.water, { r: 2.2 });
    const names = ['Expansão isotérmica', 'Expansão adiabática', 'Compressão isotérmica', 'Compressão adiabática'];
    const title = k.label(names[0], [x0, 0, 186], { size: 13 });
    const due = pace();
    return (t) => {
      const at = (t / 2.5) % 4,
        stage = Math.floor(at),
        f = at - stage,
        [V, p, T] = state(stage, (1 - Math.cos(Math.PI * f)) / 2);
      const height = (92 * V) / v[2];
      fill.fill(height);
      piston.position.z = floor + height;
      fill.material.color.copy(heat(k, 0.08 + (0.92 * (T - Tf)) / (Tq - Tf)));
      plate.material.color.set([palette.red, '#aeb9c8', palette.water, '#aeb9c8'][stage]);
      title.write(names[stage]);
      warm.place([x0 - 62, 0, 12], [stage === 0 ? 24 : 0, 0]);
      cold.place([x0 - 37, 0, 12], [stage === 2 ? -24 : 0, 0]);
      if (due(t)) chart.plot({ marks: [{ at: [V, p], color: palette.dark }] });
    };
  },
};

const metals = [
  ['cobre', 'Cobre', 400, palette.copper],
  ['aluminio', 'Alumínio', 237, '#c3ccd8'],
  ['ferro', 'Ferro', 80, '#5d6b7e'],
  ['vidro', 'Vidro', 1, palette.glass],
  ['madeira', 'Madeira', 0.15, palette.wood],
];
const flow = ({ material, Tq, Tf, L, A }) => {
  const bar = metals.find(([id]) => id === material) || metals[0];
  return { bar, power: (bar[2] * (A / 1e4) * (Tq - Tf)) / L };
};
const conducao = {
  id: 'fis-conducao',
  name: 'Condução de calor',
  words: 'fourier condutividade barra fluxo temperatura termômetro',
  icon: 'M2 8h5v10H2zM17 8h5v10h-5zM7 11h10v4H7zM9 5h6M13 3l2 2-2 2',
  params: [
    { key: 'material', label: 'Material da barra', options: pick(metals), value: 'cobre' },
    { key: 'Tq', label: 'Temperatura à esquerda', unit: '°C', min: 0, max: 200, step: 5, value: 180 },
    { key: 'Tf', label: 'Temperatura à direita', unit: '°C', min: 0, max: 200, step: 5, value: 20 },
    { key: 'L', label: 'Comprimento', unit: 'm', min: 0.1, max: 1, step: 0.05, value: 0.5 },
    { key: 'A', label: 'Área da seção', unit: 'cm²', min: 1, max: 20, step: 0.5, value: 8 },
  ],
  readings: (v) => {
    const { bar, power } = flow(v);
    return [
      ['Fluxo de calor', num(Math.abs(power)) + ' W'],
      ['Sentido', Math.abs(power) < 1e-9 ? 'Equilíbrio térmico' : power > 0 ? 'Para a direita' : 'Para a esquerda'],
      ['Condutividade', num(bar[2]) + ' W/(m·K)'],
      ['Gradiente', num((v.Tf - v.Tq) / v.L) + ' °C/m'],
    ];
  },
  model: 'Φ = kA(T₁ − T₂)/L, em regime estacionário e sem perdas laterais. A rapidez das setas é só indicativa.',
  build(k, v) {
    const { bar, power } = flow(v);
    const half = (70 + 90 * v.L) / 2,
      r = 3.6 * Math.sqrt(v.A),
      z = 36;
    const at = (u) => mix(v.Tq, v.Tf, u),
      tone = (T) => heat(k, T / 200).getHex();
    k.box(2 * half + 112, 70, 5, palette.dark, { at: [0, 0, 2.5] });
    for (const [s, T] of [
      [-1, v.Tq],
      [1, v.Tf],
    ]) {
      const x = s * (half + 24);
      k.box(48, 58, 60, tone(T), { at: [x, 0, 35] });
      k.box(50, 60, 5, palette.steel, { at: [x, 0, 66], look: 'metal' });
      k.label(num(T) + ' °C', [x, -31, 36], { size: 12 });
    }
    // Faixa do material nas pontas e cor da temperatura no trecho livre.
    k.surface(
      (a, b) => [mix(-half, half, a), r * Math.cos(b * 2 * Math.PI), z + r * Math.sin(b * 2 * Math.PI)],
      '#ffffff',
      { nu: 40, nv: 28, colors: (a) => tone(at(a)) },
    );
    for (const s of [-1, 1])
      k.cylinder(r + 1.2, 7, bar[3], {
        at: [s * (half - 3.5), 0, z],
        axis: 'x',
        look: bar[2] > 10 ? 'metal' : 'matte',
      });
    const rise = (T) => 8 + T * 0.24,
      tops = [];
    for (let i = 0; i < 5; i++) {
      const u = (i + 0.5) / 5,
        x = mix(-half, half, u),
        foot = z + r;
      k.cylinder(2.8, 62, palette.glass, { at: [x, 0, foot + 30], look: 'glass' });
      k.sphere(3.6, palette.red, { at: [x, 0, foot + 1] });
      k.cylinder(1.5, rise(at(u)), palette.red, { at: [x, 0, foot + rise(at(u)) / 2] });
      tops.push([x, -4, foot + rise(at(u))]);
    }
    k.line(tops, palette.red, { dashed: true });
    if (Math.abs(power) < 1e-9) return null;
    const dir = Math.sign(power),
      drift = 4 + 10 * Math.abs(power) ** 0.25,
      gap = (2 * half - 24) / 5;
    const marks = Array.from({ length: 5 }, () => {
      const node = k.cone(4, 11, palette.red, { look: 'glow' });
      node.rotation.y = (dir * Math.PI) / 2;
      return node;
    });
    return (t) =>
      marks.forEach((node, i) => {
        const s = (i * gap + drift * t) % (5 * gap);
        node.position.set(dir * (s - 2.5 * gap), -r - 7, z);
      });
  },
};

const scenes = [
  {
    id: 'fis-cena-pendulo',
    name: 'Período do pêndulo',
    hint: 'O comprimento muda o período',
    build({ part, pin, step }) {
      const a = part('fis-pendulo', { x: -90, params: { L: 0.5 } }),
        b = part('fis-pendulo', { x: 90, params: { L: 2 } });
      const detalhe = { turn: -20, tilt: 72, zoom: 125, pan: [0, 0.06] };
      pin('Curto', a, [0, 0, 160], [-45, -45], '#4053bb', [0]);
      pin('Longo', b, [0, 0, 160], [45, -45], '#4053bb', [0]);
      step('Períodos diferentes', detalhe, [], {
        badge: 'T₀,₅ = 1,43 s · T₂ = 2,86 s',
        focus: [a, b],
        note: 'Compare os dois pêndulos e suas leituras: L = 0,5 m dá T = 1,43 s; L = 2 m dá T = 2,86 s.',
      });
      step('Igualar comprimentos', detalhe, [[a, { L: 2 }]], {
        badge: 'T₁ = T₂ = 2,86 s',
        focus: [a, b],
        note: 'Aumentar L de 0,5 m para 2 m dobra T; agora as duas leituras coincidem em 2,86 s.',
      });
      step('Comprimento intermediário', detalhe, [[a, { L: 1 }]], {
        badge: 'T₁ = 2,02 s · T₂ = 2,86 s',
        focus: [a, b],
        note: 'Compare as leituras: o pêndulo ajustado para 1 m marca 2,02 s; o de 2 m segue em 2,86 s.',
      });
    },
  },
  {
    id: 'fis-cena-atrito',
    name: 'Atrito no plano inclinado',
    hint: 'Quando o bloco começa a deslizar',
    build({ part, pin, step }) {
      const a = part('fis-plano-inclinado', { x: -110, params: { ang: 15, muE: 0.5, muC: 0.3 } }),
        b = part('fis-plano-inclinado', { x: 110, params: { ang: 15, muE: 0, muC: 0 } });
      const geral = { turn: -14, tilt: 76, zoom: 130 },
        detalhe = { turn: -14, tilt: 76, zoom: 125 };
      pin('Com atrito', a, [0, 0, 0], [-45, 55], '#4053bb', [0, 1, 2]);
      pin('Sem atrito', b, [0, 0, 0], [45, 55], '#4053bb', [0, 1, 2]);
      step('Atrito e inclinação', { ...geral, zoom: 125 }, [], {
        badge: 'θc = arctan(0,5) = 26,6°',
        focus: [a, b],
        note: 'Compare os blocos nas duas rampas: o rugoso fica parado até passar de θc = 26,6°; o liso desliza.',
      });
      step(
        'Ângulo quase crítico',
        detalhe,
        [
          [a, { ang: 26 }],
          [b, { ang: 26 }],
        ],
        {
          badge: '26° < θc = 26,6°',
          focus: [a, b],
          note: 'Na rampa rugosa, 26° ainda fica abaixo de θc = 26,6° e o bloco permanece parado; o liso desliza.',
        },
      );
      step(
        'Acima do limite',
        detalhe,
        [
          [a, { ang: 40 }],
          [b, { ang: 40 }],
        ],
        {
          badge: '40° > 26,6°',
          focus: [a, b],
          note: 'A 40°, ambos os blocos deslizam: o ângulo passou do limite da rampa rugosa.',
        },
      );
    },
  },
  {
    id: 'fis-cena-colisoes',
    name: 'Colisões',
    hint: 'O que se conserva no choque',
    build({ part, pin, step }) {
      const start = { m1: 2, m2: 2, v1: 1.5, v2: 0 };
      const a = part('fis-colisao', { y: 115, params: { ...start, tipo: 'elastica' } }),
        b = part('fis-colisao', { y: -115, params: { ...start, tipo: 'inelastica' } });
      pin('Elástica', a, [-126, 0, 20], [-60, -30], '#4053bb', [0]);
      pin('Inelástica', b, [-126, 0, 20], [-40, -30], '#4053bb', [0]);
      const detalhe = { turn: -12, tilt: 60, zoom: 130 };
      step('Massas iguais', detalhe, [], {
        badge: 'p = 3 kg·m/s · Ec elástica: 2,25 → 2,25 J · inelástica: 2,25 → 1,13 J',
        focus: [a, b],
        note: 'Compare as velocidades finais nos dois trilhos: 0 e 1,5 m/s no elástico; 0,75 m/s para ambos no inelástico.',
      });
      step(
        'Alvo mais pesado',
        detalhe,
        [
          [a, { m2: 5, m1: 1 }],
          [b, { m2: 5, m1: 1 }],
        ],
        {
          badge: 'p = 1,5 kg·m/s · Ec elástica: 1,13 → 1,13 J · inelástica: 1,13 → 0,188 J',
          focus: [a, b],
          note: 'Com massas de 1 e 5 kg, compare as velocidades finais: −1 e 0,5 m/s no elástico; 0,25 m/s juntos no inelástico.',
        },
      );
      step(
        'Choque de frente',
        detalhe,
        [
          [a, { v2: -1.5 }],
          [b, { v2: -1.5 }],
        ],
        {
          badge: 'p = 0 · Ec elástica: 4,5 → 4,5 J · inelástica: 4,5 → 0 J',
          focus: [a, b],
          note: 'Com velocidades opostas, veja os carrinhos: no elástico, cada um rebate a 1,5 m/s; no inelástico, ambos param.',
        },
      );
    },
  },
  {
    id: 'fis-cena-densidade',
    name: 'Flutua ou afunda?',
    hint: 'Três corpos, três líquidos',
    build({ part, pin, step }) {
      const all = [
        ['cortica', 'Cortiça', -155],
        ['gelo', 'Gelo', 0],
        ['ferro', 'Ferro', 155],
      ].map(([corpo, text, x]) => {
        const o = part('fis-empuxo', { x, params: { corpo, V: 2 } });
        pin(text, o, [0, 0, 102], [0, -56], '#4053bb', [0]);
        return o;
      });
      const pour = (liquido) => all.map((o) => [o, { liquido }]);
      const detalhe = { turn: -10, tilt: 76, zoom: 125, pan: [0, 0] };
      step('Flutuação na água', { ...detalhe, pan: [0, 0] }, [], {
        focus: all,
        badge: 'Água: ρ = 1000 kg/m³',
        note: 'Compare os três corpos na água: cortiça e gelo flutuam; o ferro, mais denso que 1 000 kg/m³, afunda.',
      });
      step('Gelo afunda no óleo', { ...detalhe, pan: [0, 0] }, pour('oleo'), {
        focus: all,
        badge: 'ρgelo = 917 > ρóleo = 900 kg/m³',
        note: 'Observe o gelo no óleo: ρgelo = 917 kg/m³ supera ρóleo = 900 kg/m³, então ele afunda.',
      });
      step('Ferro flutua', { ...detalhe, pan: [0, 0] }, pour('mercurio'), {
        focus: all,
        badge: 'ρHg = 13 600 kg/m³',
        note: 'Observe o ferro no mercúrio: ρferro ≈ 7 870 kg/m³ < ρHg = 13 600 kg/m³, então flutua.',
      });
    },
  },
  {
    id: 'fis-cena-interferencia',
    name: 'Interferência na água',
    hint: 'Água parada nas linhas vermelhas',
    build({ part, pin, step }) {
      const a = part('fis-interferencia', { size: 110 });
      pin('Eixo central', a, [0, 70, 28], [0, -80]);
      const detalhe = { turn: -18, tilt: 52, zoom: 150 };
      step('Fontes em fase', { ...detalhe, pan: [0, 0] }, [], {
        phase: 'in',
        badge: 'Δφ = 0',
        note: 'Na superfície, procure o reforço sobre o eixo entre as fontes e as linhas nodais vermelhas ao redor.',
      });
      step('Oposição de fase', { ...detalhe, pan: [0, 0] }, [[a, { fase: 180 }]], {
        phase: 'out',
        badge: 'Δφ = π',
        note: 'Com Δφ = π, observe o eixo entre as fontes: o reforço da etapa anterior vira cancelamento.',
      });
      step('Encurtar a onda', { ...detalhe, pan: [0, 0] }, [[a, { lambda: 3, fase: 180 }]], {
        phase: 'out',
        badge: 'λ = 3 cm · Δφ = π',
        note: 'Com λ = 3 cm, as linhas nodais vermelhas ficam mais próximas; compare o espaçamento com a etapa anterior.',
      });
    },
  },
  {
    id: 'fis-cena-pressao',
    name: 'Como dobrar a pressão',
    hint: 'Volume, temperatura ou mais gás',
    build({ part, step }) {
      const a = part('fis-gas', { size: 100 }),
        view = { turn: -10, tilt: 78, zoom: 160 };
      const detalhe = { ...view, zoom: 145, pan: [0, 0.06] };
      step('Estado inicial', detalhe, [], {
        badge: 'P₀ = 99,8 kPa',
        note: 'Leia o estado inicial no cilindro e no gráfico: V = 25 L, T = 300 K e P = 99,8 kPa.',
      });
      step('Metade do volume', detalhe, [[a, { V: 12.5 }]], {
        badge: 'P = 200 kPa',
        note: 'A temperatura fica em 300 K; reduzir V de 25 L para 12,5 L eleva P de 99,8 para 200 kPa.',
      });
      step('Restaurar o volume', detalhe, [[a, { V: 25 }]], {
        badge: 'V = 25 L · T = 300 K · P = 99,8 kPa',
        note: 'Mantendo T = 300 K, o volume volta a 25 L e a pressão retorna a 99,8 kPa.',
      });
      step('Dobrar a temperatura', detalhe, [[a, { T: 600 }]], {
        badge: 'V = 25 L · T = 600 K · P = 200 kPa',
        note: 'Com V fixo em 25 L, dobrar T de 300 K para 600 K dobra P de 99,8 para 200 kPa.',
      });
    },
  },
];

export default {
  id: 'fisica',
  name: 'Física',
  icon: 'M4 3h16M12 3L18 16M18 16m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
  groups: [
    { name: 'Forças', parts: [vetor, plano, atwood, alavanca] },
    { name: 'Movimento e energia', parts: [movimento, colisao, looping, projetil] },
    { name: 'Oscilações e ondas', parts: [pendulo, massaMola, onda, estacionaria, interferencia] },
    { name: 'Fluidos', parts: [empuxo, prensa, venturi] },
    { name: 'Termodinâmica', parts: [gas, carnot, conducao] },
  ],
  scenes,
};
