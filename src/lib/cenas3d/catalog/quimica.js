import { num, palette } from './kit.js';

const DEG = Math.PI / 180;
const { sin, cos, sqrt, PI, min, max, abs, hypot } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
const sup = (text) => String(text).replace(/[-+\d]/g, (c) => ({ '-': '⁻', '+': '⁺' })[c] || '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]);
/** Sorteio repetível: a peça é remontada a cada quadro das transições e não pode tremer. */
function sorteio(seed = 7) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const mistura = (k, a, b, t) => '#' + new k.T.Color(a).lerp(new k.T.Color(b), t).getHexString();

// ───────────── Auxiliares de desenho ─────────────

/** Vidro com borda escura de qualquer ângulo: o vidro comum some no fundo claro. */
function vidro(node, centro = 0.1, borda = 0.8) {
  node.renderOrder = 3;
  node.material.onBeforeCompile = (shader) => {
    shader.uniforms.vidro = { value: [centro, borda] };
    shader.fragmentShader = 'uniform float vidro[2];\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `diffuseColor.a = mix(vidro[0], vidro[1], pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.2));
      #include <opaque_fragment>`,
    );
  };
  return node;
}
const COR_VIDRO = '#5f9dbd';
/** Recipiente aberto de parede dupla. Devolve o perfil interno, usado para o líquido. */
function vaso(k, perfil, { parede = 1.3, to, sides = 48 } = {}) {
  const dentro = perfil.map(([r, z]) => [max(0, r - parede), max(z, perfil[0][1] + parede)]);
  vidro(k.lathe([...perfil, ...dentro.slice().reverse()], COR_VIDRO, { look: 'glass', to, sides }));
  const [r, z] = perfil.at(-1);
  k.torus(r - parede / 2, parede * 0.75, '#86b4cb', { at: [0, 0, z], to, opacity: 0.9 }).renderOrder = 4;
  return dentro;
}
/** Volume do perfil até a altura z, somando troncos de cone. */
function volumeAte(perfil, z) {
  let v = 0;
  for (let i = 1; i < perfil.length; i++) {
    const [r0, z0] = perfil[i - 1],
      [r1, z1] = perfil[i];
    if (z <= z0) break;
    if (z1 <= z0) continue;
    const top = min(z, z1),
      r = r0 + ((r1 - r0) * (top - z0)) / (z1 - z0);
    v += (PI / 3) * (top - z0) * (r0 * r0 + r0 * r + r * r);
  }
  return v;
}
function alturaDe(perfil, volume) {
  let a = perfil[0][1],
    b = perfil.at(-1)[1];
  for (let i = 0; i < 40; i++) {
    const m = (a + b) / 2;
    if (volumeAte(perfil, m) < volume) a = m;
    else b = m;
  }
  return (a + b) / 2;
}
const raioEm = (perfil, z) => {
  for (let i = 1; i < perfil.length; i++) {
    const [r0, z0] = perfil[i - 1],
      [r1, z1] = perfil[i];
    if (z <= z1 && z1 > z0) return r0 + ((r1 - r0) * max(0, z - z0)) / (z1 - z0);
  }
  return perfil.at(-1)[0];
};
/** Líquido entre as alturas z0 e z1 do perfil interno. Grava profundidade para o vidro ser desenhado por cima. */
function liquido(k, perfil, z0, z1, color, { opacity = 0.62, to, sides = 48 } = {}) {
  if (z1 - z0 < 0.25) return;
  const raio = (z) => max(0, raioEm(perfil, z) - 0.35);
  const pontos = [
    [0, z0],
    [raio(z0), z0],
    ...perfil.filter(([, z]) => z > z0 + 0.05 && z < z1 - 0.05).map(([r, z]) => [max(0, r - 0.35), z]),
    [raio(z1), z1],
  ];
  const corpo = k.lathe(pontos, color, { opacity, to, sides, double: false });
  const topo = k.cylinder(raio(z1), 0.3, mistura(k, color, '#ffffff', 0.35), {
    at: [0, 0, z1],
    opacity: min(1, opacity + 0.2),
    to,
  });
  for (const [node, order] of [
    [corpo, 1],
    [topo, 2],
  ]) {
    node.material.depthWrite = true;
    node.renderOrder = order;
  }
}
/** Graduação impressa na frente do vidro. marcas: [[z, texto ou null]]; a faixa vai de (r0, z0) a (r1, z1). */
function escala(k, [r0, z0], [r1, z1], marcas, { arco = 1.1, letra = 7, to } = {}) {
  const { T } = k,
    d = 6,
    w = Math.round(((r0 + r1) / 2) * arco * d),
    h = Math.round((z1 - z0) * d);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = ctx.strokeStyle = '#1f4a66';
  ctx.font = `600 ${letra * d}px system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  for (const [z, texto] of marcas) {
    const y = (1 - (z - z0) / (z1 - z0)) * h;
    ctx.lineWidth = (texto ? 0.9 : 0.6) * d;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w * (texto ? 0.42 : 0.26), y);
    ctx.stroke();
    if (texto) ctx.fillText(texto, w * 0.47, y, w * 0.53);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const geometry = new T.CylinderGeometry(r1 + 0.3, r0 + 0.3, z1 - z0, 24, 1, true, -arco / 2, arco).rotateX(PI / 2);
  const node = k.mesh(geometry, '#ffffff', { look: 'flat', opacity: 0.99, at: [0, 0, (z0 + z1) / 2], to });
  node.material.map = map;
  node.renderOrder = 5;
  return node;
}
/** Muitas cópias de uma geometria em uma só malha. */
function copias(k, geometry, color, matrizes, opts = {}) {
  const node = new k.T.InstancedMesh(geometry, k.material(color, opts), matrizes.length);
  matrizes.forEach((m, i) => node.setMatrixAt(i, m));
  (opts.to || k.root).add(node);
  return node;
}
/** Hastes entre pares de pontos. */
function hastes(k, pares, r, color, opts = {}) {
  const { T, vec } = k,
    cima = vec(0, 0, 1);
  const geometry = new T.CylinderGeometry(r, r, 1, 10, 1, true).rotateX(PI / 2);
  const matrizes = pares.map(([a, b]) => {
    const p = vec(...a),
      q = vec(...b),
      dir = q.clone().sub(p),
      L = dir.length();
    return new T.Matrix4().compose(
      p.add(q).multiplyScalar(0.5),
      new T.Quaternion().setFromUnitVectors(cima, dir.divideScalar(L)),
      vec(1, 1, L),
    );
  });
  return copias(k, geometry, color, matrizes, opts);
}
/** Base com haste vertical, atrás da vidraria. */
function suporte(k, x, y, altura, largura = 70, fundo = 54) {
  k.box(largura, fundo, 4, palette.dark, { at: [x, y - fundo / 2 + 12, 2] });
  k.rod([x, y, 4], [x, y, altura], 1.9, palette.steel, { look: 'metal' });
}
function garra(k, x, y, z, ate, raio) {
  k.box(7, 7, 7, palette.dark, { at: [x, y, z] });
  k.rod([x, y, z], [ate[0], ate[1] + raio, z], 1.2, palette.steel, { look: 'metal' });
  k.torus(raio, 1.3, palette.steel, { at: [ate[0], ate[1], z], look: 'metal' });
}
/** Arco de esfera para balões: do raio r0, embaixo, ao raio r1, em cima. */
function bojo(R, cz, r0, r1, n = 22) {
  const a0 = Math.asin(min(1, r0 / R)),
    a1 = PI - Math.asin(r1 / R);
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [R * sin(a), cz - R * cos(a)];
  });
}

// ───────────── Elementos ─────────────

const ELEMENTOS =
  `H Hidrogênio 1|He Hélio 4|Li Lítio 7|Be Berílio 9|B Boro 11|C Carbono 12|N Nitrogênio 14|O Oxigênio 16|F Flúor 19
Ne Neônio 20|Na Sódio 23|Mg Magnésio 24|Al Alumínio 27|Si Silício 28|P Fósforo 31|S Enxofre 32|Cl Cloro 35|Ar Argônio 40
K Potássio 39|Ca Cálcio 40|Sc Escândio 45|Ti Titânio 48|V Vanádio 51|Cr Crômio 52|Mn Manganês 55|Fe Ferro 56|Co Cobalto 59
Ni Níquel 58|Cu Cobre 63|Zn Zinco 64|Ga Gálio 69|Ge Germânio 74|As Arsênio 75|Se Selênio 80|Br Bromo 79|Kr Criptônio 84`
    .split(/[|\n]/)
    .map((item) => item.trim().split(' '));
// Cor CPK, raio de van der Waals e covalente (Å), massa molar (g/mol).
const ATOMOS = {
  H: ['#eef2f7', 1.1, 0.31, 1.008],
  B: ['#f0a08c', 1.92, 0.84, 10.81],
  Be: ['#b7d63c', 1.53, 0.96, 9.012],
  C: ['#3f4856', 1.7, 0.76, 12.011],
  N: ['#3b5fe0', 1.55, 0.71, 14.007],
  O: ['#e0332f', 1.52, 0.66, 15.999],
  F: ['#8ed04a', 1.47, 0.57, 18.998],
  P: ['#f08a24', 1.8, 1.07, 30.974],
  S: ['#f2c230', 1.8, 1.05, 32.06],
  Cl: ['#2fae4e', 1.75, 1.02, 35.45],
  Br: ['#9a3324', 1.85, 1.2, 79.904],
  Xe: ['#1f97b0', 2.16, 1.4, 131.29],
};

// Ordem de energia (diagrama de Pauling): [n, l].
const SUBNIVEIS = [
  [1, 0],
  [2, 0],
  [2, 1],
  [3, 0],
  [3, 1],
  [4, 0],
  [3, 2],
  [4, 1],
  [5, 0],
  [4, 2],
];
/** Elétrons de cada subnível, na ordem de energia, com as exceções Cr e Cu e a carga do íon. */
function distribuicao(Z, carga = 0) {
  const niveis = SUBNIVEIS.map(([n, l]) => ({ n, l, cabe: 2 * (2 * l + 1), e: 0 }));
  let resta = Z;
  for (const s of niveis) resta -= s.e = min(resta, s.cabe);
  if (Z === 24 || Z === 29) {
    niveis[5].e = 1;
    niveis[6].e = Z === 24 ? 5 : 10;
  }
  for (let i = 0; i < -carga; i++) niveis.find((s) => s.e < s.cabe).e++;
  // O cátion perde primeiro os elétrons da camada mais externa: 4s antes de 3d.
  for (let i = 0; i < min(carga, Z); i++)
    niveis.filter((s) => s.e).reduce((a, b) => (b.n > a.n || (b.n === a.n && b.l > a.l) ? b : a)).e--;
  return niveis.filter((s) => s.e);
}
const textoCarga = (q) => (q ? sup((abs(q) > 1 ? abs(q) : '') + (q > 0 ? '+' : '-')) : '');

const atomo = {
  id: 'qui-atomo',
  name: 'Átomo e íon',
  words: 'bohr camadas eletrônicas distribuição eletrônica pauling elétrons valência tabela periódica núcleo',
  icon: 'M12 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M5 5.6h.01M19 18.4h.01',
  size: 100,
  params: [
    { key: 'Z', label: 'Número atômico', min: 1, max: 36, step: 1, value: 11 },
    { key: 'carga', label: 'Carga do íon', min: -3, max: 3, step: 1, value: 0 },
    {
      key: 'cor',
      label: 'Destacar',
      options: [
        ['ultima', 'Última camada'],
        ['sub', 'Subníveis s, p, d'],
      ],
      value: 'ultima',
    },
  ],
  readings({ Z, carga }) {
    const [simbolo, nome, A] = ELEMENTOS[Z - 1],
      q = min(carga, Z),
      niveis = distribuicao(Z, q),
      n = max(0, ...niveis.map((s) => s.n));
    const grupo =
      Z === 1 ? 1 : Z === 2 ? 18 : Z > 18 ? Z - 18 : ((p) => (p <= 2 ? p : p + 10))(Z > 10 ? Z - 10 : Z - 2);
    return [
      ['Elemento', `${nome}, ${simbolo}${textoCarga(q)}`],
      ['Distribuição', niveis.map((s) => s.n + 'spd'[s.l] + sup(s.e)).join(' ') || 'sem elétrons'],
      ['Última camada', niveis.filter((s) => s.n === n).reduce((a, s) => a + s.e, 0) + ' e⁻'],
      ['Prótons e nêutrons', `${Z} e ${A - Z}`],
      ['Grupo e período', `${grupo} e ${max(...distribuicao(Z).map((s) => s.n))}`],
    ];
  },
  model: 'Modelo de camadas de Bohr, com o isótopo mais abundante. Núcleo, elétrons e distâncias fora de escala.',
  build(k, { Z, carga, cor }) {
    const [simbolo, , A] = ELEMENTOS[Z - 1],
      q = min(carga, Z),
      niveis = distribuicao(Z, q),
      camadas = max(0, ...niveis.map((s) => s.n)),
      raio = (n) => 19 + 13.5 * n,
      fora = raio(max(1, camadas));
    // Inclinado para trás, de frente para a vista padrão.
    const g = k.group([0, 0, fora + 6]);
    g.rotation.x = -0.3;
    const r = min(5, 13 / Math.cbrt(+A / 0.74)),
      rede = [];
    for (let i = -5; i <= 5; i++)
      for (let j = -5; j <= 5; j++)
        for (let m = -5; m <= 5; m++) if ((i + j + m) % 2 === 0) rede.push([i, j, m].map((c) => c * r * sqrt(2)));
    const centro = +A > 1 ? [0.3 * r, 0.2 * r, 0.4 * r] : [0, 0, 0],
      dist = (p) => hypot(...p.map((c, i) => c - centro[i]));
    const nucleo = rede
      .sort((a, b) => dist(a) - dist(b))
      .slice(0, +A)
      .map((p) => p.map((c, i) => c - centro[i]));
    const proton = (i) => Math.floor(((i + 1) * Z) / A) > Math.floor((i * Z) / A);
    k.dots(
      nucleo.filter((_, i) => proton(i)),
      r,
      palette.red,
      { to: g },
    );
    if (A > Z)
      k.dots(
        nucleo.filter((_, i) => !proton(i)),
        r,
        '#9aa8ba',
        { to: g },
      );
    const giros = [];
    for (let n = 1; n <= camadas; n++) {
      const ultima = n === camadas,
        sub = niveis.filter((s) => s.n === n),
        total = sub.reduce((a, s) => a + s.e, 0),
        anel = k.group(undefined, g);
      k.torus(raio(n), 0.55, ultima ? '#6d7f99' : '#b3bfd0', { axis: 'y', to: anel });
      let i = 0;
      for (const { l, e } of sub) {
        const pontos = Array.from({ length: e }, () => {
          const a = PI / 2 + (2 * PI * i++) / total;
          return [raio(n) * cos(a), 0, raio(n) * sin(a)];
        });
        const tinta =
          cor === 'sub' ? [palette.blue, palette.orange, palette.green][l] : ultima ? palette.orange : palette.blue;
        k.dots(pontos, 3.3, tinta, { to: anel });
      }
      giros.push(anel);
    }
    k.label(simbolo + textoCarga(q), [0, 0, 2 * fora + 20], { size: 17 });
    return (t) => giros.forEach((anel, i) => (anel.rotation.y = (t * 0.9) / (i + 1)));
  },
};

// ───────────── Orbitais ─────────────

// Parte angular, normalizada para máximo 1. Argumentos: x, y, z de um vetor unitário.
const ANGULAR = {
  s: () => 1,
  px: (x) => x,
  py: (x, y) => y,
  pz: (x, y, z) => z,
  dz2: (x, y, z) => (3 * z * z - 1) / 2,
  dx2: (x, y) => x * x - y * y,
  dxy: (x, y) => 2 * x * y,
  dxz: (x, y, z) => 2 * x * z,
  dyz: (x, y, z) => 2 * y * z,
};
const tetra = [0, 1, 2, 3].map((i) =>
  i ? [(sqrt(8) / 3) * cos((i * 120 - 30) * DEG), (sqrt(8) / 3) * sin((i * 120 - 30) * DEG), -1 / 3] : [0, 0, 1],
);
const trio = [90, 210, 330].map((a) => [cos(a * DEG), 0, sin(a * DEG)]);
// Direções dos híbridos, orbitais p que sobram e coeficiente de ψ = 1 + c·cos γ.
const HIBRIDOS = {
  sp: {
    dirs: [
      [1, 0, 0],
      [-1, 0, 0],
    ],
    puros: ['py', 'pz'],
    c: sqrt(3),
    ang: '180°',
    forma: 'linear',
    ex: 'BeCl₂, C₂H₂',
  },
  sp2: { dirs: trio, puros: ['py'], c: sqrt(6), ang: '120°', forma: 'trigonal plana', ex: 'BF₃, C₂H₄' },
  sp3: { dirs: tetra, puros: [], c: 3, ang: '109,5°', forma: 'tetraédrica', ex: 'CH₄, NH₃, H₂O' },
};
const orbital = {
  id: 'qui-orbital',
  name: 'Orbitais',
  words: 'orbital atômico s p d hibridização híbrido sp sp2 sp3 função de onda quântica fase lóbulo nó',
  icon: 'M12 12C7 9 8 2.500 12 2.500S17 9 12 12C7 15 8 21.500 12 21.500S17 15 12 12M3 12h3M18 12h3',
  size: 95,
  params: [
    {
      key: 'tipo',
      label: 'Orbital',
      options: [
        ['s', 's'],
        ['px', 'pₓ'],
        ['py', 'p_y'],
        ['pz', 'p_z'],
        ['dz2', 'd_z²'],
        ['dx2', 'd_x²−y²'],
        ['dxy', 'd_xy'],
        ['dxz', 'd_xz'],
        ['dyz', 'd_yz'],
        ['sp', 'Híbridos sp'],
        ['sp2', 'Híbridos sp²'],
        ['sp3', 'Híbridos sp³'],
      ],
      value: 'dx2',
    },
    {
      key: 'puros',
      label: 'Mostrar orbitais p puros',
      value: true,
      when: ({ tipo }) => tipo === 'sp' || tipo === 'sp2',
    },
    { key: 'eixos', label: 'Mostrar eixos', value: true },
  ],
  readings({ tipo }) {
    const h = HIBRIDOS[tipo];
    if (h)
      return [
        ['Orbitais híbridos', String(h.dirs.length)],
        ['Orbitais p puros', String(3 - (h.dirs.length - 1))],
        ['Ângulo', h.ang],
        ['Geometria', h.forma],
        ['Exemplos', h.ex],
      ];
    const l = 'spd'.indexOf(tipo[0]);
    return [
      ['Número quântico ℓ', String(l)],
      ['Nós angulares', String(l)],
      ['Menor camada', 'n = ' + (l + 1)],
      ['Orbitais no subnível', String(2 * l + 1)],
      ['Elétrons por orbital', 'até 2'],
    ];
  },
  model: ({ tipo }) =>
    HIBRIDOS[tipo]
      ? 'Combinação linear de s e p da mesma camada. Lóbulos afinados para leitura; azul e laranja são fases opostas de ψ.'
      : 'Raio proporcional a |Y(θ, φ)|², a parte angular da probabilidade. Azul e laranja são fases opostas de ψ. A parte radial não aparece.',
  build(k, { tipo, puros, eixos }) {
    const cz = 78,
      R = tipo === 's' ? 46 : 70,
      h = HIBRIDOS[tipo],
      g = k.group([0, 0, cz]);
    const lobulos = (f, escala, cores, opts = {}) => {
      const dir = (u, v) => {
        const a = u * 2 * PI,
          b = v * PI;
        return [sin(b) * cos(a), sin(b) * sin(a), cos(b)];
      };
      return k.surface(
        (u, v) => {
          const d = dir(u, v),
            r = escala * abs(f(...d)) ** (opts.potencia ?? 2);
          return d.map((c) => c * r);
        },
        null,
        { nu: 64, nv: 64, to: g, colors: (u, v) => (f(...dir(u, v)) >= 0 ? cores[0] : cores[1]), ...opts },
      );
    };
    const fases = [palette.blue, palette.orange];
    if (h) {
      h.dirs.forEach((d) => {
        const psi = (x, y, z) => (1 + h.c * z) / (1 + h.c);
        // Lóbulo grande afinado; o pequeno, de fase oposta, fica atrás do núcleo.
        const node = lobulos((x, y, z) => psi(x, y, z) ** (z > -1 / h.c ? 3 : 1), R, fases, { nv: 48, nu: 40 });
        node.quaternion.setFromUnitVectors(k.vec(0, 0, 1), k.vec(...d));
      });
      if (puros)
        for (const p of h.puros)
          lobulos((...d) => abs(ANGULAR[p](...d)) ** 1.6 * Math.sign(ANGULAR[p](...d)), 56, ['#9db0f2', '#f6c39a'], {
            opacity: 0.6,
          });
    } else lobulos(ANGULAR[tipo], R, fases);
    if (eixos)
      [
        ['x', [1, 0, 0]],
        ['y', [0, 1, 0]],
        ['z', [0, 0, 1]],
      ].forEach(([nome, d]) => {
        const p = (s) => d.map((c) => c * s);
        k.rod(p(-76), p(76), 0.45, '#8090a8', { to: g });
        k.cone(2, 6, '#8090a8', { axis: nome, at: p(78), to: g });
        k.label(nome, p(88), { to: g, size: 10, plate: false, color: '#5b6a82' });
      });
  },
};

// ───────────── Estados da matéria ─────────────

// Fusão e ebulição a 1 atm, em °C, e cor das partículas.
const SUBSTANCIAS = {
  agua: ['Água', 0, 100, '#3b9bd9'],
  etanol: ['Etanol', -114.1, 78.4, '#6f52d9'],
  mercurio: ['Mercúrio', -38.8, 356.7, '#8ea2bb'],
  nitrogenio: ['Nitrogênio', -210, -195.8, '#3659d6'],
  enxofre: ['Enxofre', 115.2, 444.6, '#e8b21f'],
};
const faseDe = ({ subst, T }) => (T < SUBSTANCIAS[subst][1] ? 0 : T < SUBSTANCIAS[subst][2] ? 1 : 2);
const estados = {
  id: 'qui-estados',
  name: 'Estados da matéria',
  words: 'sólido líquido gás partículas temperatura fusão ebulição agitação térmica mudança de fase',
  icon: 'M4 3v18h16V3M8 17h.01M12 17h.01M16 17h.01M10 13.500h.01M14 13.500h.01M8 8h.01M15 6h.01',
  params: [
    {
      key: 'subst',
      label: 'Substância',
      options: Object.entries(SUBSTANCIAS).map(([id, [nome]]) => [id, nome]),
      value: 'agua',
    },
    { key: 'T', label: 'Temperatura', unit: '°C', min: -220, max: 500, step: 1, value: 25 },
  ],
  readings({ subst, T }) {
    const [, fusao, ebulicao] = SUBSTANCIAS[subst];
    return [
      ['Estado a 1 atm', ['Sólido', 'Líquido', 'Gasoso'][faseDe({ subst, T })]],
      ['Temperatura', num(T + 273.15, 4) + ' K'],
      ['Fusão', num(fusao, 4) + ' °C'],
      ['Ebulição', num(ebulicao, 4) + ' °C'],
      ['Energia cinética média', num(1.5 * 1.380649e-23 * (T + 273.15)) + ' J'],
    ];
  },
  model:
    'Esferas rígidas genéricas a 1 atm. Energia cinética média de translação: Ec = 3/2·k·T. Tamanho e distância das partículas fora de escala.',
  build(k, { subst, T }) {
    const fase = faseDe({ subst, T }),
      cor = SUBSTANCIAS[subst][3],
      W = 42,
      H = 112,
      r = 6,
      N = 100;
    k.box(2 * W + 8, 2 * W + 8, 4, palette.dark, { at: [0, 0, 2] });
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ])
      k.rod([x * W, y * W, 4], [x * W, y * W, H], 0.9, '#7fa9c0');
    for (const z of [H]) {
      const c = [
        [-W, -W, z],
        [W, -W, z],
        [W, W, z],
        [-W, W, z],
      ];
      c.forEach((p, i) => k.rod(p, c[(i + 1) % 4], 0.9, '#7fa9c0'));
    }
    const caixa = k.box(2 * W, 2 * W, H - 4, COR_VIDRO, { at: [0, 0, 4 + (H - 4) / 2], opacity: 0.09, round: 0.5 });
    caixa.renderOrder = 3;
    const sorte = sorteio(),
      base = 4 + r,
      rapidez = sqrt((T + 273.15) / 298);
    if (fase === 0) {
      const rede = Array.from({ length: N }, (_, i) => [
        ((i % 5) - 2) * 12.4,
        ((Math.floor(i / 5) % 5) - 2) * 12.4,
        base + 1 + Math.floor(i / 25) * 12.4,
      ]);
      const ritmo = rede.map(() => [1, 2, 3].map(() => [11 + 8 * sorte(), 7 * sorte()]));
      const esferas = k.dots(rede, r, cor);
      const A = 0.75 * rapidez;
      return (t) =>
        esferas.place(rede.map((p, i) => p.map((c, j) => c + A * sin(ritmo[i][j][0] * t + ritmo[i][j][1]))));
    }
    const topo = H - r,
      lado = W - r,
      p = [],
      v = [];
    for (let i = 0; i < N; i++) {
      p.push([(2 * sorte() - 1) * lado, (2 * sorte() - 1) * lado, base + sorte() * (fase === 1 ? 50 : topo - base)]);
      v.push([0, 0, 0].map(() => (sorte() + sorte() + sorte() - 1.5) * 2));
    }
    // Esferas macias. Líquido: gravidade, atrito e empurrões térmicos. Gás: voo livre e choques.
    const passo = (dt) => {
      for (let i = 0; i < N; i++)
        for (let j = i + 1; j < N; j++) {
          const dx = p[j][0] - p[i][0],
            dy = p[j][1] - p[i][1],
            dz = p[j][2] - p[i][2],
            d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= 4 * r * r || d2 < 1e-6) continue;
          const d = sqrt(d2),
            n = [dx / d, dy / d, dz / d],
            entra = (2 * r - d) / 2,
            rel = n[0] * (v[j][0] - v[i][0]) + n[1] * (v[j][1] - v[i][1]) + n[2] * (v[j][2] - v[i][2]);
          for (let c = 0; c < 3; c++) {
            p[i][c] -= n[c] * entra;
            p[j][c] += n[c] * entra;
            // Choque elástico entre massas iguais: troca a componente normal.
            if (rel < 0) {
              v[i][c] += n[c] * rel;
              v[j][c] -= n[c] * rel;
            }
          }
        }
      for (let i = 0; i < N; i++)
        for (let c = 0; c < 3; c++) {
          if (fase === 1) {
            v[i][c] = v[i][c] * (1 - 1.6 * dt) + (sorte() - 0.5) * 34 * rapidez * sqrt(dt);
            if (c === 2) v[i][c] -= 190 * dt;
          }
          p[i][c] += v[i][c] * dt * (fase === 2 ? 75 * rapidez : 1);
          const a = c === 2 ? base : -lado,
            b = c === 2 ? topo : lado;
          if (p[i][c] < a || p[i][c] > b) {
            p[i][c] = clamp(p[i][c], a, b);
            v[i][c] *= fase === 2 ? -1 : -0.3;
          }
        }
    };
    for (let i = 0; i < (fase === 1 ? 110 : 12); i++) passo(0.02);
    const esferas = k.dots(p, r, cor);
    return (t, dt) => {
      if (dt) for (let i = 0; i < 2; i++) passo(dt / 2);
      esferas.place(p);
    };
  },
};

// ───────────── Moléculas ─────────────

/** Três ligações em pirâmide, com ângulo `a` entre elas, abertas para baixo. */
function piramide(a) {
  const s = sqrt((1 - cos(a * DEG)) / 1.5);
  return [-30, 90, 210].map((az) => [s * cos(az * DEG), s * sin(az * DEG), -sqrt(max(0, 1 - s * s))]);
}
const angular = (a) => [1, -1].map((s) => [s * sin((a / 2) * DEG), 0, -cos((a / 2) * DEG)]);
const equador = (...az) => az.map((a) => [cos(a * DEG), sin(a * DEG), 0]);
const EIXO = [
  [0, 0, 1],
  [0, 0, -1],
];
const CRUZ = equador(0, 90, 180, 270);
const inclina = (dir, graus) => [cos(dir * DEG) * sin(graus * DEG), 0, cos(graus * DEG)];

/** Constrói a molécula por distâncias, ângulos e diedros.
 *  Linha: [elemento, ligado a, distância, b, ângulo, c, diedro, ordem]. Índices a partir de 0. */
function cadeia(linhas) {
  const at = [],
    lig = [];
  const sub = (a, b) => a.map((c, i) => c - b[i]),
    dot = (a, b) => a.reduce((s, c, i) => s + c * b[i], 0),
    unit = (a) => a.map((c) => c / hypot(...a));
  for (const [el, i, d, j, ang, m, diedro = 0, ordem = 1] of linhas) {
    if (i == null) at.push([el, 0, 0, 0]);
    else if (j == null) at.push([el, d, 0, 0]);
    else {
      const p = at[i].slice(1),
        w = unit(sub(at[j].slice(1), p)),
        ref = m == null ? [0, 0, 1] : sub(at[m].slice(1), p),
        e = unit(ref.map((c, q) => c - dot(ref, w) * w[q])),
        n = [w[1] * e[2] - w[2] * e[1], w[2] * e[0] - w[0] * e[2], w[0] * e[1] - w[1] * e[0]];
      const [c, s, cd, sd] = [cos(ang * DEG), sin(ang * DEG), cos(diedro * DEG), sin(diedro * DEG)];
      at.push([el, ...p.map((x, q) => x + d * (c * w[q] + s * (cd * e[q] + sd * n[q])))]);
    }
    if (i != null) lig.push([i, at.length - 1, ordem]);
  }
  return { at, lig };
}
/** Átomo central com ligantes nas direções dadas. d pode ser uma lista. */
const centro = (A, X, d, dirs, ordem = 1) => ({
  at: [[A, 0, 0, 0], ...dirs.map((v, i) => [X, ...v.map((c) => c * (d[i] ?? d))])],
  lig: dirs.map((_, i) => [0, i + 1, ordem]),
});
/** Átomos em linha: [[elemento, x], ...] e ordens das ligações vizinhas. */
const linha = (atomos, ordens) => ({
  at: atomos.map(([el, x]) => [el, x, 0, 0]),
  lig: ordens.map((ordem, i) => [i, i + 1, ordem]),
});
function benzeno() {
  const at = [],
    lig = [];
  for (let i = 0; i < 6; i++) {
    const a = (90 + 60 * i) * DEG;
    at.push(['C', 1.395 * cos(a), 0, 1.395 * sin(a)]);
    lig.push([i, (i + 1) % 6, i % 2 ? 1 : 2]);
  }
  for (let i = 0; i < 6; i++) {
    const [, x, , z] = at[i],
      f = (1.395 + 1.084) / 1.395;
    at.push(['H', x * f, 0, z * f]);
    lig.push([i, i + 6, 1]);
  }
  return { at, lig };
}
/** β-D-glicopiranose: anel em cadeira ⁴C₁ com todos os grupos grandes em equatorial. */
function glicose(k) {
  const b = 1.5,
    at = [],
    lig = [];
  // Visto de cima, o anel corre C1…C5, O no sentido horário, com C1, C3 e C5 para baixo.
  for (let i = 0; i < 6; i++) {
    const a = (-30 - 60 * i) * DEG;
    at.push([i < 5 ? 'C' : 'O', 0.9428 * b * cos(a), 0.9428 * b * sin(a), ((i % 2 ? 1 : -1) * b) / 6]);
    lig.push([i, (i + 1) % 6, 1]);
  }
  const V = (i) => k.vec(...at[i].slice(1));
  const por = (el, i, dir, d) => {
    at.push([el, ...V(i).addScaledVector(dir, d).toArray()]);
    lig.push([i, at.length - 1, 1]);
    return at.length - 1;
  };
  for (let i = 0; i < 5; i++) {
    const u = V((i + 5) % 6)
        .sub(V(i))
        .normalize(),
      v = V((i + 1) % 6)
        .sub(V(i))
        .normalize(),
      m = u.clone().add(v).normalize().negate(),
      n = u.cross(v).normalize();
    const [axial, equatorial] = [1, -1]
      .map((s) =>
        m
          .clone()
          .multiplyScalar(cos(54.75 * DEG))
          .addScaledVector(n, s * sin(54.75 * DEG)),
      )
      .sort((p, q) => abs(q.z) - abs(p.z));
    por('H', i, axial, 1.1);
    const j = por(i < 4 ? 'O' : 'C', i, equatorial, i < 4 ? 1.42 : 1.52);
    // Substituintes seguintes, em ângulo tetraédrico e girados em torno da ligação.
    const ref = axial.clone().addScaledVector(equatorial, -axial.dot(equatorial)).normalize(),
      lado = equatorial.clone().cross(ref);
    const gira = (g) =>
      equatorial
        .clone()
        .multiplyScalar(1 / 3)
        .addScaledVector(ref, (sqrt(8) / 3) * cos(g * DEG))
        .addScaledVector(lado, (sqrt(8) / 3) * sin(g * DEG));
    if (i < 4) por('H', j, gira(60), 0.96);
    else {
      por('H', j, gira(60), 1.09);
      por('H', j, gira(180), 1.09);
      const o = por('O', j, gira(-60), 1.42);
      por('H', o, equatorial, 0.96);
    }
  }
  // Inclina o anel para a cadeira aparecer na vista padrão, que olha de frente e de cima.
  const giro = new k.T.Matrix4().makeRotationX(-50 * DEG);
  for (const a of at) a.splice(1, 3, ...k.vec(a[1], a[2], a[3]).applyMatrix4(giro).toArray());
  return { at, lig };
}
const metila = (i, j, m, giro = 0) => [0, 120, 240].map((a) => ['H', i, 1.09, j, 110, m, a + giro]);
// Nome, fórmula, geometria, ligação principal, momento dipolar (D, valor de tabela) e construção.
const MOLECULAS = {
  h2: [
    'Hidrogênio',
    'H₂',
    'linear',
    'H–H 0,74 Å',
    0,
    () =>
      linha(
        [
          ['H', -0.37],
          ['H', 0.37],
        ],
        [1],
      ),
  ],
  o2: [
    'Oxigênio',
    'O₂',
    'linear',
    'O=O 1,21 Å',
    0,
    () =>
      linha(
        [
          ['O', -0.604],
          ['O', 0.604],
        ],
        [2],
      ),
  ],
  n2: [
    'Nitrogênio',
    'N₂',
    'linear',
    'N≡N 1,10 Å',
    0,
    () =>
      linha(
        [
          ['N', -0.549],
          ['N', 0.549],
        ],
        [3],
      ),
  ],
  cl2: [
    'Cloro',
    'Cl₂',
    'linear',
    'Cl–Cl 1,99 Å',
    0,
    () =>
      linha(
        [
          ['Cl', -0.994],
          ['Cl', 0.994],
        ],
        [1],
      ),
  ],
  hcl: [
    'Cloreto de hidrogênio',
    'HCl',
    'linear',
    'H–Cl 1,27 Å',
    1.11,
    () =>
      linha(
        [
          ['H', -1.275],
          ['Cl', 0],
        ],
        [1],
      ),
  ],
  agua: ['Água', 'H₂O', 'angular, 104,5°', 'O–H 0,96 Å', 1.85, () => centro('O', 'H', 0.958, angular(104.5))],
  co2: [
    'Dióxido de carbono',
    'CO₂',
    'linear, 180°',
    'C=O 1,16 Å',
    0,
    () =>
      linha(
        [
          ['O', -1.16],
          ['C', 0],
          ['O', 1.16],
        ],
        [2, 2],
      ),
  ],
  so2: [
    'Dióxido de enxofre',
    'SO₂',
    'angular, 119,3°',
    'S=O 1,43 Å',
    1.63,
    () => centro('S', 'O', 1.432, angular(119.3), 2),
  ],
  hcn: [
    'Cianeto de hidrogênio',
    'HCN',
    'linear, 180°',
    'C≡N 1,16 Å',
    2.98,
    () =>
      linha(
        [
          ['H', -1.065],
          ['C', 0],
          ['N', 1.156],
        ],
        [1, 3],
      ),
  ],
  nh3: [
    'Amônia',
    'NH₃',
    'pirâmide trigonal, 106,7°',
    'N–H 1,01 Å',
    1.47,
    () => centro('N', 'H', 1.012, piramide(106.7)),
  ],
  pcl3: [
    'Tricloreto de fósforo',
    'PCl₃',
    'pirâmide trigonal, 100,3°',
    'P–Cl 2,04 Å',
    0.97,
    () => centro('P', 'Cl', 2.04, piramide(100.3)),
  ],
  bf3: ['Trifluoreto de boro', 'BF₃', 'trigonal plana, 120°', 'B–F 1,31 Å', 0, () => centro('B', 'F', 1.307, trio)],
  ch4: ['Metano', 'CH₄', 'tetraédrica, 109,5°', 'C–H 1,09 Å', 0, () => centro('C', 'H', 1.087, tetra)],
  pcl5: [
    'Pentacloreto de fósforo',
    'PCl₅',
    'bipirâmide trigonal',
    'P–Cl 2,02 e 2,14 Å',
    0,
    () => centro('P', 'Cl', [2.14, 2.14, 2.02, 2.02, 2.02], [...EIXO, ...equador(-30, 90, 210)]),
  ],
  sf6: [
    'Hexafluoreto de enxofre',
    'SF₆',
    'octaédrica, 90°',
    'S–F 1,56 Å',
    0,
    () => centro('S', 'F', 1.561, [...EIXO, ...CRUZ]),
  ],
  etano: [
    'Etano',
    'C₂H₆',
    'tetraédrica nos C',
    'C–C 1,54 Å',
    0,
    () => cadeia([['C'], ['C', 0, 1.535], ...metila(0, 1), ...metila(1, 0, 2, 60)]),
  ],
  etileno: [
    'Etileno (eteno)',
    'C₂H₄',
    'trigonal plana nos C',
    'C=C 1,34 Å',
    0,
    () =>
      cadeia([
        ['C'],
        ['C', 0, 1.339, null, 0, null, 0, 2],
        ['H', 0, 1.086, 1, 121.2],
        ['H', 0, 1.086, 1, 121.2, 2, 180],
        ['H', 1, 1.086, 0, 121.2, 2, 0],
        ['H', 1, 1.086, 0, 121.2, 2, 180],
      ]),
  ],
  acetileno: [
    'Acetileno (etino)',
    'C₂H₂',
    'linear, 180°',
    'C≡C 1,20 Å',
    0,
    () =>
      linha(
        [
          ['H', -1.665],
          ['C', -0.602],
          ['C', 0.602],
          ['H', 1.665],
        ],
        [1, 3, 1],
      ),
  ],
  metanol: [
    'Metanol',
    'CH₃OH',
    'tetraédrica no C',
    'C–O 1,43 Å',
    1.7,
    () => cadeia([['C'], ['O', 0, 1.427], ['H', 1, 0.956, 0, 108.9], ...metila(0, 1, 2, 60)]),
  ],
  etanol: [
    'Etanol',
    'C₂H₅OH',
    'tetraédrica nos C',
    'C–O 1,43 Å',
    1.69,
    () =>
      cadeia([
        ['C'],
        ['C', 0, 1.512],
        ['O', 1, 1.431, 0, 107.8],
        ['H', 2, 0.971, 1, 105.4, 0, 180],
        ['H', 1, 1.1, 0, 110.5, 2, 120],
        ['H', 1, 1.1, 0, 110.5, 2, -120],
        ...metila(0, 1, 2, 60),
      ]),
  ],
  acetico: [
    'Ácido acético',
    'CH₃COOH',
    'trigonal plana na carboxila',
    'C=O 1,21 Å',
    1.7,
    () =>
      cadeia([
        ['C'],
        ['C', 0, 1.517],
        ['O', 1, 1.212, 0, 126.6, null, 0, 2],
        ['O', 1, 1.361, 0, 110.6, 2, 180],
        ['H', 3, 0.971, 1, 105.9, 2, 0],
        ...metila(0, 1, 2),
      ]),
  ],
  acetona: [
    'Acetona',
    'C₃H₆O',
    'trigonal plana no C=O',
    'C=O 1,21 Å',
    2.88,
    () =>
      cadeia([
        ['C'],
        ['O', 0, 1.213, null, 0, null, 0, 2],
        ['C', 0, 1.52, 1, 121.9],
        ['C', 0, 1.52, 1, 121.9, 2, 180],
        ...metila(2, 0, 1),
        ...metila(3, 0, 1),
      ]),
  ],
  benzeno: ['Benzeno', 'C₆H₆', 'hexagonal plana, 120°', 'C–C 1,40 Å, todas iguais', 0, benzeno],
  glicose: ['Glicose', 'C₆H₁₂O₆', 'anel em cadeira', 'C–O 1,42 Å', null, glicose],
};
const massaDe = (formula) => {
  const texto = formula.replace(/[₀-₉]/g, (c) => c.charCodeAt(0) - 8320);
  return [...texto.matchAll(/([A-Z][a-z]?)(\d*)/g)].reduce((m, [, el, n]) => m + ATOMOS[el][3] * (n || 1), 0);
};
const molecula = {
  id: 'qui-molecula',
  name: 'Molécula',
  words:
    'modelo molecular bola bastão espaço preenchido ligação covalente dupla tripla cpk água co2 amônia metano etano eteno etino etanol benzeno glicose acetona ' +
    'ácido acético oxigênio nitrogênio orgânica polaridade',
  icon: 'M12 11m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M4.500 18.500m-2.500 0a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0 -5 0M19.500 18.500m-2.500 0a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0 -5 0M9 13.700l-2.700 3M15 13.700l2.700 3',
  params: [
    {
      key: 'mol',
      label: 'Molécula',
      options: Object.entries(MOLECULAS).map(([id, [nome, formula]]) => [id, `${nome} · ${formula}`]),
      value: 'agua',
    },
    {
      key: 'modelo',
      label: 'Modelo',
      options: [
        ['bastao', 'Bola e bastão'],
        ['cheio', 'Espaço preenchido'],
        ['palito', 'Palitos'],
      ],
      value: 'bastao',
    },
    { key: 'nomes', label: 'Mostrar símbolos', value: false },
    { key: 'fixa', label: 'Mesma escala entre moléculas', value: false },
    { key: 'girar', label: 'Girar', value: false },
  ],
  readings({ mol }) {
    const [, formula, geometria, ligacao, dipolo] = MOLECULAS[mol];
    return [
      ['Fórmula', formula],
      ['Massa molar', num(massaDe(formula), 4) + ' g/mol'],
      ['Geometria', geometria],
      ['Ligação', ligacao],
      ['Polaridade', dipolo === 0 ? 'apolar' : dipolo ? `polar, μ = ${num(dipolo)} D` : 'polar'],
    ];
  },
  model: ({ mol, modelo, fixa }) =>
    (modelo === 'cheio'
      ? 'Esferas com o raio de van der Waals. '
      : 'Distâncias e ângulos em proporção; esferas reduzidas. ') +
    (mol === 'benzeno'
      ? 'A alternância de duplas é uma das formas de ressonância.'
      : mol === 'glicose'
        ? 'β-D-glicose com anel idealizado.'
        : fixa
          ? 'Mesma ampliação para todas as moléculas.'
          : 'A ampliação muda de uma molécula para outra.'),
  build(k, { mol, modelo, nomes, girar, fixa }) {
    const { at, lig } = MOLECULAS[mol][5](k),
      cheio = modelo === 'cheio',
      palito = modelo === 'palito';
    const raio = (el) => (palito ? 0.16 : cheio ? 1 : 0.26) * (palito ? 1 : ATOMOS[el][1]);
    const faixa = [1, 2, 3].map((c) => [
      min(...at.map((a) => a[c] - raio(a[0]))),
      max(...at.map((a) => a[c] + raio(a[0]))),
    ]);
    const s = fixa
        ? cheio
          ? 22
          : 32
        : min(cheio ? 34 : 52, (at.length > 12 ? 150 : 125) / max(...faixa.map(([a, b]) => b - a))),
      meio = faixa.map(([a, b]) => (a + b) / 2);
    const g = k.group([0, 0, ((faixa[2][1] - faixa[2][0]) * s) / 2]),
      pos = at.map(([, ...p]) => k.vec(...p.map((c, i) => (c - meio[i]) * s)));
    at.forEach(([el], i) => {
      k.sphere(raio(el) * s, ATOMOS[el][0], { at: pos[i].toArray(), to: g });
      if (nomes)
        k.label(el, pos[i].toArray(), {
          to: g,
          size: clamp(0.6 * s, 7, 12),
          plate: false,
          color: 'H F S Be B'.split(' ').includes(el) ? '#172338' : '#ffffff',
        });
    });
    if (!cheio)
      for (const [i, j, ordem] of lig) {
        const a = pos[i],
          b = pos[j],
          dir = b.clone().sub(a).normalize();
        // Ligações múltiplas ficam lado a lado no plano da molécula, definido por um vizinho.
        const vizinho = lig
          .filter(([p, q]) => (p === i || q === i || p === j || q === j) && !(p === i && q === j))
          .map(([p, q]) => pos[p === i || p === j ? q : p].clone().sub(a))
          .map((v) => v.addScaledVector(dir, -v.dot(dir)))
          .find((v) => v.length() > 1);
        const lado = (vizinho || k.vec(0, 0, 1)).normalize(),
          r = (palito ? 0.16 : ordem > 1 ? 0.065 : 0.1) * s * (palito && ordem > 1 ? 0.45 : 1),
          passo = (palito ? 0.2 : 0.2) * s;
        const pm = a.clone().lerp(b, 0.5);
        for (let n = 0; n < ordem; n++) {
          const d = lado.clone().multiplyScalar((n - (ordem - 1) / 2) * passo),
            [p, m, q] = [a, pm, b].map((v) => v.clone().add(d));
          if (palito) {
            k.rod(p, m, r, ATOMOS[at[i][0]][0], { to: g });
            k.rod(m, q, r, ATOMOS[at[j][0]][0], { to: g });
          } else k.rod(p, q, r, '#97a4b5', { to: g });
        }
      }
    if (girar) return (t) => (g.rotation.z = t * 0.6);
  },
};

// Geometria, arranjo dos pares, átomos, direções das ligações, pares isolados, ângulos e arcos [i, j, texto].
const DE_LADO = [102 / 2, -102 / 2].map((a) => equador(180 + a)[0]);
const VSEPR = {
  ax2: ['Linear', 'AX₂', 'linear', 'Be Cl', 'BeCl₂', equador(0, 180), [], '180°', [[0, 1, '180°']]],
  ax3: ['Trigonal plana', 'AX₃', 'trigonal plano', 'B F', 'BF₃', trio, [], '120°', [[0, 2, '120°']]],
  ax2e: [
    'Angular (1 par)',
    'AX₂E',
    'trigonal plano',
    'S O',
    'SO₂',
    angular(119.3),
    [[0, 0, 1]],
    '119,3°',
    [[0, 1, '119°']],
  ],
  ax4: ['Tetraédrica', 'AX₄', 'tetraédrico', 'C H', 'CH₄', tetra, [], '109,5°', [[0, 3, '109,5°']]],
  ax3e: [
    'Pirâmide trigonal',
    'AX₃E',
    'tetraédrico',
    'N H',
    'NH₃',
    piramide(106.7),
    [[0, 0, 1]],
    '106,7°',
    [[0, 2, '106,7°']],
  ],
  ax2e2: [
    'Angular (2 pares)',
    'AX₂E₂',
    'tetraédrico',
    'O H',
    'H₂O',
    angular(104.5),
    [1, -1].map((s) => [0, s * sin(57 * DEG), cos(57 * DEG)]),
    '104,5°',
    [[0, 1, '104,5°']],
  ],
  ax5: [
    'Bipirâmide trigonal',
    'AX₅',
    'bipirâmide trigonal',
    'P Cl',
    'PCl₅',
    [...EIXO, ...equador(-30, 90, 210)],
    [],
    '90° e 120°',
    [
      [0, 2, '90°'],
      [2, 4, '120°'],
    ],
  ],
  ax4e: [
    'Gangorra',
    'AX₄E',
    'bipirâmide trigonal',
    'S F',
    'SF₄',
    [inclina(180, 3.5), inclina(180, 176.5), ...DE_LADO],
    [[1, 0, 0]],
    '87° e 102°',
    [
      [0, 3, '87°'],
      [2, 3, '102°'],
    ],
  ],
  ax3e2: [
    'Forma de T',
    'AX₃E₂',
    'bipirâmide trigonal',
    'Cl F',
    'ClF₃',
    [inclina(0, 2.5), inclina(0, 177.5), [1, 0, 0]],
    equador(120, 240),
    '87,5°',
    [[0, 2, '87,5°']],
  ],
  ax2e3: ['Linear (3 pares)', 'AX₂E₃', 'bipirâmide trigonal', 'Xe F', 'XeF₂', EIXO, equador(-30, 90, 210), '180°', []],
  ax6: ['Octaédrica', 'AX₆', 'octaédrico', 'S F', 'SF₆', [...EIXO, ...CRUZ], [], '90°', [[0, 2, '90°']]],
  ax5e: [
    'Pirâmide quadrada',
    'AX₅E',
    'octaédrico',
    'Br F',
    'BrF₅',
    [
      [0, 0, 1],
      ...[0, 90, 180, 270].map((a) => [
        cos(a * DEG) * sin(84.8 * DEG),
        sin(a * DEG) * sin(84.8 * DEG),
        cos(84.8 * DEG),
      ]),
    ],
    [[0, 0, -1]],
    '84,8°',
    [[0, 1, '84,8°']],
  ],
  ax4e2: ['Quadrada plana', 'AX₄E₂', 'octaédrico', 'Xe F', 'XeF₄', CRUZ, EIXO, '90°', [[0, 3, '90°']]],
};
const vsepr = {
  id: 'qui-vsepr',
  name: 'Geometria molecular',
  words:
    'vsepr rpecv repulsão pares eletrônicos isolados ângulo de ligação tetraédrica piramidal angular linear trigonal octaédrica',
  icon: 'M12 3v8M12 11l-8 6M12 11l8 6M12 11l1 9M12 3h.01M4 17h.01M20 17h.01M13 20h.01',
  params: [
    {
      key: 'forma',
      label: 'Geometria',
      options: Object.entries(VSEPR).map(([id, v]) => [id, `${v[0]} · ${v[4]}`]),
      value: 'ax3e',
    },
    { key: 'pares', label: 'Mostrar pares isolados', value: true, when: ({ forma }) => VSEPR[forma][6].length > 0 },
    { key: 'angulo', label: 'Mostrar ângulos', value: true },
  ],
  readings({ forma }) {
    const [nome, tipo, arranjo, , exemplo, lig, pares, angulos] = VSEPR[forma];
    return [
      ['Exemplo e tipo', `${exemplo}, ${tipo}`],
      ['Geometria', nome.replace(/ \(.*/, '')],
      ['Arranjo dos pares', arranjo],
      ['Pares', `${lig.length} ligantes e ${pares.length} ${pares.length === 1 ? 'isolado' : 'isolados'}`],
      ['Ângulos', angulos],
    ];
  },
  model:
    'Repulsão dos pares da camada de valência. Pares isolados repelem mais e fecham os ângulos, aqui experimentais. Ligações múltiplas contam como uma; comprimentos iguais por clareza.',
  build(k, { forma, pares, angulo }) {
    const [, , , elementos, , lig, livres, , arcos] = VSEPR[forma],
      [A, X] = elementos.split(' '),
      L = 54,
      raio = (el) => 7 + 6.5 * ATOMOS[el][2];
    const alcance = (dirs, d, r) => dirs.map((v) => -v[2] * d + r);
    const g = k.group([0, 0, max(raio(A), ...alcance(lig, L, raio(X)), ...(pares ? alcance(livres, 45, 4) : [0]))]);
    const em = (v, d) => v.map((c) => c * d);
    k.sphere(raio(A), ATOMOS[A][0], { to: g });
    for (const v of lig) {
      k.rod([0, 0, 0], em(v, L), 2.8, '#97a4b5', { to: g });
      k.sphere(raio(X), ATOMOS[X][0], { at: em(v, L), to: g });
    }
    if (pares)
      for (const v of livres) {
        const nuvem = k.group(undefined, g);
        nuvem.quaternion.setFromUnitVectors(k.vec(0, 0, 1), k.vec(...v));
        const perfil = Array.from({ length: 25 }, (_, i) => [
          15 * sin((PI * i) / 24) ** 0.8 * (0.35 + (0.65 * i) / 24),
          8 + (38 * i) / 24,
        ]);
        k.lathe(perfil, palette.purple, { opacity: 0.38, to: nuvem, double: false }).renderOrder = 2;
        for (const x of [-4.4, 4.4]) k.sphere(2.5, '#3d2a94', { at: [x, 0, 33], to: nuvem });
      }
    if (angulo)
      for (const [i, j, texto] of arcos) {
        const a = k.vec(...lig[i]),
          b = k.vec(...lig[j]),
          oposto = a.dot(b) < -0.999;
        const ponto = (t) => {
          // Ligações opostas não definem um plano: o arco passa por cima.
          if (oposto) return [cos(PI * t), 0, sin(PI * t)];
          const w = a.angleTo(b);
          return a
            .clone()
            .multiplyScalar(sin((1 - t) * w) / sin(w))
            .addScaledVector(b, sin(t * w) / sin(w))
            .toArray();
        };
        const R = raio(A) + 10;
        k.tube(
          Array.from({ length: 13 }, (_, n) => em(ponto(n / 12), R)),
          0.9,
          palette.pink,
          { to: g, look: 'flat' },
        );
        k.label(texto, em(ponto(0.5), R + 13), { to: g, size: 11, color: '#a12c66' });
      }
  },
};

// ───────────── Sólidos ─────────────

const P = [[0, 0, 0]],
  I = [...P, [0.5, 0.5, 0.5]],
  F = [...P, [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5]];
const desloca = (base, d) => base.map((p) => p.map((c, i) => (c + d[i]) % 1));
// Nome, exemplo, aresta (pm), coordenação, massa da fórmula, fórmulas por célula e íons [símbolo, posições, raio/aresta, cor].
const CELULAS = {
  cs: ['Cúbica simples', 'Polônio', 336, '6', 209, 1, [['Po', P, 0.5, palette.blue]]],
  ccc: ['Cúbica de corpo centrado (CCC)', 'Ferro α', 286.6, '8', 55.845, 2, [['Fe', I, sqrt(3) / 4, palette.orange]]],
  cfc: ['Cúbica de faces centradas (CFC)', 'Cobre', 361.5, '12', 63.546, 4, [['Cu', F, sqrt(2) / 4, palette.copper]]],
  nacl: [
    'Cloreto de sódio',
    'NaCl',
    564,
    '6 : 6',
    58.44,
    4,
    [
      ['Cl⁻', F, 0.32, '#4cb865'],
      ['Na⁺', desloca(F, [0.5, 0, 0]), 0.18, palette.purple],
    ],
  ],
  cscl: [
    'Cloreto de césio',
    'CsCl',
    412.3,
    '8 : 8',
    168.36,
    1,
    [
      ['Cl⁻', P, 0.44, '#4cb865'],
      ['Cs⁺', [[0.5, 0.5, 0.5]], 0.425, palette.purple],
    ],
  ],
  zns: [
    'Blenda de zinco',
    'ZnS',
    540.9,
    '4 : 4',
    97.44,
    4,
    [
      ['S²⁻', F, 0.3265, '#f2c230'],
      ['Zn²⁺', desloca(F, [0.25, 0.25, 0.25]), 0.1065, palette.steel],
    ],
  ],
  caf2: [
    'Fluorita',
    'CaF₂',
    546.3,
    '8 : 4',
    78.07,
    4,
    [
      ['Ca²⁺', F, 0.2, palette.teal],
      ['F⁻', [...desloca(F, [0.25, 0.25, 0.25]), ...desloca(F, [0.75, 0.75, 0.75])], 0.233, '#8ed04a'],
    ],
  ],
};
/** Esfera cortada por planos que passam pelo centro. lado[i]: 1 guarda a metade positiva, -1 a negativa. */
function esferaCortada({ T }, r, lado, fino) {
  const geometry = fino ? new T.SphereGeometry(r, 32, 16) : new T.SphereGeometry(r, 20, 10),
    p = geometry.attributes.position,
    n = geometry.attributes.normal;
  // Achatar os pontos de fora sobre o plano cria a tampa. A malha da esfera já tem uma linha em cada plano.
  for (let i = 0; i < p.count; i++)
    lado.forEach((s, c) => {
      if (!s || p.getComponent(i, c) * s > -1e-4 * r) return;
      p.setComponent(i, c, 0);
      n.setXYZ(i, ...[0, 1, 2].map((m) => (m === c ? -s : 0)));
    });
  return geometry;
}
const celula = {
  id: 'qui-celula',
  name: 'Célula unitária',
  words:
    'cristal retículo cúbica simples ccc cfc nacl cscl blenda fluorita empacotamento rede iônico metálico bravais sólido',
  icon: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8M12 12h.01',
  params: [
    {
      key: 'rede',
      label: 'Estrutura',
      options: Object.entries(CELULAS).map(([id, [nome]]) => [id, nome]),
      value: 'cfc',
    },
    {
      key: 'modo',
      label: 'Esferas',
      options: [
        ['corte', 'Cortadas na célula'],
        ['cheio', 'Inteiras, em contato'],
        ['bola', 'Reduzidas, com ligações'],
      ],
      value: 'corte',
    },
    { key: 'n', label: 'Repetições por eixo', min: 1, max: 3, step: 1, value: 1 },
  ],
  readings({ rede }) {
    const [, exemplo, a, coord, M, z, ions] = CELULAS[rede];
    const ocupado = ions.reduce((s, [, pos, r]) => s + pos.length * (4 / 3) * PI * r ** 3, 0);
    return [
      ['Exemplo e aresta', `${exemplo}, ${num(a, 4)} pm`],
      ['Na célula', ions.map(([nome, pos]) => `${pos.length} ${nome}`).join(' e ')],
      ['Coordenação', coord],
      ['Empacotamento', num(100 * ocupado, 3) + ' %'],
      ['Densidade', num((z * M) / (6.02214e23 * (a * 1e-10) ** 3)) + ' g/cm³'],
    ];
  },
  model:
    'Empacotamento = volume das esferas na célula / a³. Densidade = Z·M/(Nₐ·a³). Esferas rígidas; nos iônicos, raios de Shannon ajustados para se tocarem.',
  build(k, { rede, modo, n }) {
    const ions = CELULAS[rede][6],
      lado = 74 + 18 * n,
      a = lado / n,
      folga =
        modo === 'cheio'
          ? max(...ions.filter(([, pos]) => pos.includes(P[0])).map((i) => i[2])) * a
          : modo === 'bola'
            ? 8
            : 0;
    const g = k.group([0, 0, folga + lado / 2 + 1]),
      mundo = (p) => p.map((c) => (c - n / 2) * a);
    const todos = ions.map(([, pos]) => {
      const lista = [];
      for (const p of pos)
        for (let x = 0; x <= n; x++)
          for (let y = 0; y <= n; y++)
            for (let z = 0; z <= n; z++) {
              const q = [p[0] + x, p[1] + y, p[2] + z];
              if (q.every((c) => c <= n + 1e-6)) lista.push(q);
            }
      return lista;
    });
    ions.forEach(([, , r, cor], i) => {
      if (modo !== 'corte') {
        const R = modo === 'bola' ? max(r * a * 0.42, 0.085 * a) : r * a;
        copias(
          k,
          new k.T.SphereGeometry(R, n > 1 ? 20 : 36, n > 1 ? 12 : 24),
          cor,
          todos[i].map((p) => new k.T.Matrix4().makeTranslation(...mundo(p))),
          { to: g },
        );
        return;
      }
      const tipos = new Map();
      for (const p of todos[i]) {
        const chave = p.map((c) => (c < 1e-6 ? 1 : c > n - 1e-6 ? -1 : 0)).join();
        tipos.set(chave, [...(tipos.get(chave) || []), new k.T.Matrix4().makeTranslation(...mundo(p))]);
      }
      for (const [chave, lista] of tipos)
        copias(k, esferaCortada(k, r * a, chave.split(',').map(Number), n === 1), cor, lista, { to: g });
    });
    if (modo === 'bola') {
      const [A, B] = todos.length > 1 ? todos : [todos[0], todos[0]],
        pares = [];
      let menor = Infinity;
      for (const p of A)
        for (const q of B) if (p !== q) menor = min(menor, hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
      A.forEach((p, i) =>
        B.forEach((q, j) => {
          if ((A !== B || j > i) && hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < menor * 1.02)
            pares.push([mundo(p), mundo(q)]);
        }),
      );
      hastes(k, pares, rede === 'cfc' ? 0.8 : 1.5, '#a9b5c6', { to: g });
    }
    const moldura = (o, L, r, cor) => {
      const pares = [];
      for (const [u, v] of [
        [0, 0],
        [0, L],
        [L, 0],
        [L, L],
      ])
        for (let c = 0; c < 3; c++) {
          const ponto = (w) => o.map((b, i) => b + (i === c ? w : i === (c + 1) % 3 ? u : v));
          pares.push([ponto(0), ponto(L)]);
        }
      hastes(k, pares, r, cor, { to: g });
    };
    moldura([-lado / 2, -lado / 2, -lado / 2], lado, 0.8, palette.dark);
    // Uma célula em destaque dentro da repetição.
    if (n > 1) moldura([lado / 2 - a, -lado / 2, lado / 2 - a], a, 1.5, palette.red);
  },
};

/** Rede hexagonal do grafeno em um retângulo L × H centrado na origem; pontos a 1,42 Å. */
function colmeia(nx, ny, dy = 0) {
  const lista = [];
  for (let i = -nx; i <= nx; i++)
    for (let j = -ny; j <= ny; j++)
      for (const [x, y] of [
        [0, 0],
        [1.23, 0.71],
        [1.23, 2.13],
        [0, 2.84],
      ])
        lista.push([x + 2.46 * i, y + 4.26 * j - 1.42 + dy]);
  return lista;
}
const FULERENO = (() => {
  const f = (1 + sqrt(5)) / 2,
    pontos = [];
  for (const base of [
    [0, 1, 3 * f],
    [1, 2 + f, 2 * f],
    [f, 2, 2 * f + 1],
  ])
    for (let s = 0; s < 8; s++) {
      const p = base.map((c, i) => c * (s & (1 << i) ? -1 : 1));
      if (!base[0] && s & 1) continue;
      for (let r = 0; r < 3; r++) pontos.push([0, 1, 2].map((i) => (p[(i + r) % 3] * 1.43) / 2));
    }
  return pontos;
})();
const CARBONOS = {
  diamante: ['Diamante', 'sp³', '1,54 Å', '109,5°', 'isolante, muito duro'],
  grafite: ['Grafite', 'sp²', '1,42 Å', '120°', 'condutor, lubrificante'],
  grafeno: ['Grafeno', 'sp²', '1,42 Å', '120°', 'condutor, 1 átomo de espessura'],
  nanotubo: ['Nanotubo', 'sp²', '1,42 Å', '≈ 120°', 'condutor ou semicondutor'],
  c60: ['Fulereno C₆₀', 'sp² curvado', '1,40 e 1,45 Å', '108° e 120°', 'semicondutor molecular'],
};
const carbono = {
  id: 'qui-carbono',
  name: 'Alótropos do carbono',
  words: 'diamante grafite grafeno nanotubo fulereno c60 alotropia carbono',
  icon: 'M12 3l5 3v5l-5 3-5-3V6zM7 11l-4 2.500V18l4 3M17 11l4 2.500V18l-4 3M12 14v5',
  params: [
    {
      key: 'forma',
      label: 'Forma',
      options: Object.entries(CARBONOS).map(([id, [nome]]) => [id, nome]),
      value: 'grafite',
    },
    { key: 'camadas', label: 'Camadas', min: 2, max: 4, step: 1, value: 3, when: ({ forma }) => forma === 'grafite' },
  ],
  readings: ({ forma }) =>
    ['Forma', 'Hibridização', 'Ligação C–C', 'Ângulo', 'Propriedade'].map((nome, i) => [nome, CARBONOS[forma][i]]),
  model: ({ forma }) =>
    ({
      diamante: 'Cada carbono liga-se a quatro vizinhos em tetraedro. Bloco de 2×2×2 células de 3,57 Å.',
      grafite: 'Camadas a 3,35 Å, em sequência ABA, unidas por forças de dispersão.',
      grafeno: 'Uma única camada do grafite. Distâncias em proporção.',
      nanotubo: 'Folha de grafeno enrolada, do tipo zigue-zague (10,0).',
      c60: 'Doze pentágonos e vinte hexágonos, desenhados com distância média de 1,43 Å.',
    })[forma],
  build(k, { forma, camadas }) {
    let atomos,
      s,
      cores = ['#3f4856'];
    if (forma === 'c60') {
      atomos = FULERENO;
      s = 16;
    } else if (forma === 'nanotubo') {
      const R = 24.6 / (2 * PI);
      atomos = colmeia(5, 2)
        .filter(([x]) => x > -12.4 && x < 12.1)
        .map(([x, z]) => [R * cos(x / R), R * sin(x / R), z]);
      s = 8;
    } else if (forma === 'diamante') {
      atomos = [];
      for (const p of [...F, ...desloca(F, [0.25, 0.25, 0.25])])
        for (let x = 0; x < 3; x++)
          for (let y = 0; y < 3; y++)
            for (let z = 0; z < 3; z++) {
              const q = [p[0] + x, p[1] + y, p[2] + z];
              if (q.every((c) => c <= 2)) atomos.push(q.map((c) => (c - 1) * 3.567));
            }
      s = 15;
    } else {
      const n = forma === 'grafite' ? camadas : 1;
      atomos = [];
      for (let c = 0; c < n; c++)
        atomos.push(
          ...colmeia(4, 3, c % 2 ? 1.42 : 0)
            .filter(([x, y]) => abs(x) < 7.5 && abs(x) * 0.5 + abs(y) * 0.866 < 6.6)
            .map(([x, y]) => [x, y, c * 3.35]),
        );
      s = 9;
      cores = ['#3f4856', '#5c6b82'];
    }
    const pares = [];
    const vizinhos = atomos.map(() => []);
    atomos.forEach((p, i) => {
      for (let j = i + 1; j < atomos.length; j++)
        if (hypot(p[0] - atomos[j][0], p[1] - atomos[j][1], p[2] - atomos[j][2]) < 1.6) {
          vizinhos[i].push(j);
          vizinhos[j].push(i);
        }
    });
    // Pontas soltas do recorte: tira os átomos com menos de duas ligações.
    const vivo = atomos.map(() => true);
    for (let mudou = true; mudou;) {
      mudou = false;
      atomos.forEach((_, i) => {
        if (vivo[i] && vizinhos[i].filter((j) => vivo[j]).length < 2) {
          vivo[i] = false;
          mudou = true;
        }
      });
    }
    const r = (forma === 'diamante' ? 0.36 : 0.34) * s,
      z0 = min(...atomos.filter((_, i) => vivo[i]).map((p) => p[2])),
      em = (p) => [p[0] * s, p[1] * s, (p[2] - z0) * s + r];
    atomos.forEach((p, i) =>
      vizinhos[i].forEach((j) => j > i && vivo[i] && vivo[j] && pares.push([em(p), em(atomos[j])])),
    );
    hastes(k, pares, 0.13 * s, '#93a1b5');
    cores.forEach((cor, c) => {
      const lista = atomos.filter((p, i) => vivo[i] && Math.round(p[2] / 3.35) % 2 === c % 2);
      const meus = cores.length > 1 ? lista : atomos.filter((_, i) => vivo[i]);
      if (meus.length) k.dots(meus.map(em), r, cor);
    });
    if (forma === 'grafite') {
      // Alguns átomos A ficam alinhados com os das camadas vizinhas.
      const liga = [];
      for (const [x, y] of [
        [0, 0],
        [-4.92, 0],
        [4.92, 0],
      ])
        for (let z = 0.9; z < (camadas - 1) * 3.35 - 0.6; z += 0.5)
          if (z % 3.35 > 0.6 && z % 3.35 < 2.8) liga.push([em([x, y, z]), em([x, y, z + 0.25])]);
      hastes(k, liga, 0.45, palette.teal);
    }
  },
};

// ───────────── Vidraria ─────────────

const PERFIS = {
  bequer: [
    [0, 0],
    [32, 0],
    [35, 1.2],
    [36, 4],
    [36, 88],
    [37, 91],
    [39, 93],
  ],
  erlen: [
    [0, 0],
    [37, 0],
    [40.5, 1.4],
    [41.5, 4],
    [40.5, 8],
    [15.5, 84],
    [14, 90],
    [14, 108],
    [15, 111],
    [17, 112],
  ],
  proveta: [
    [0, 0],
    [10.5, 0],
    [12.5, 1],
    [13, 3],
    [13, 148],
    [15, 152],
  ],
  tubo: [...bojo(6, 6, 0, 6, 8), [6, 68], [7, 70]],
};
const MINIMO = 1.3;
const campoVolume = (value) => ({ key: 'vol', label: 'Nível', unit: '%', min: 0, max: 100, step: 1, value });
const campoCapacidade = (lista, value) => ({
  key: 'cap',
  label: 'Capacidade',
  options: lista.map((c) => [c, `${num(+c, 4)} mL`]),
  value,
});
/** Marcas igualmente espaçadas em volume; `cheio` é a altura do volume nominal. */
function marcas(dentro, cheio, cap, passo, texto) {
  const total = volumeAte(dentro, cheio),
    lista = [];
  for (let v = passo; v <= cap + 1e-9; v += passo)
    lista.push([alturaDe(dentro, (total * v) / cap), Math.round(v / passo) % texto ? null : String(Math.round(v))]);
  return lista;
}
const bequer = {
  id: 'qui-bequer',
  name: 'Béquer',
  words: 'becker copo vidraria laboratório solução volume',
  icon: 'M4 3h15l-1 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6zM6 12h12M6 16h3',
  color: palette.water,
  params: [campoCapacidade(['50', '100', '250', '600', '1000'], '250'), campoVolume(60)],
  readings: ({ cap, vol }) => [
    ['Volume', num((+cap * vol) / 100) + ' mL'],
    ['Tolerância típica', `± 5 %, ou ${num(+cap * 0.05)} mL`],
  ],
  model:
    'Graduação apenas aproximada: serve para preparar e transferir, não para medir. O tamanho cresce com a raiz cúbica da capacidade.',
  build(k, { cap, vol }, o) {
    const g = k.group();
    // Crescimento amortecido: de 50 a 1000 mL a peça real muda 2,7 vezes de tamanho.
    g.scale.setScalar(Math.cbrt(+cap / 250) ** 0.7);
    const dentro = vaso(k, PERFIS.bequer, { to: g });
    bico(g, 84);
    const cheio = 80,
      z = alturaDe(dentro, (volumeAte(dentro, cheio) * vol) / 100);
    liquido(k, dentro, MINIMO, z, o.color, { to: g });
    const lista = marcas(dentro, cheio, +cap, +cap / 10, 2).filter(([h]) => h < 74);
    escala(k, [36, 4], [36, 88], lista, { to: g, arco: 0.85 });
  },
};
/** Puxa a borda para formar o bico de verter, do lado -X. */
function bico(g, z0) {
  for (const node of g.children) {
    const p = node.geometry?.attributes.position;
    if (!p) continue;
    const dz = node.position.z;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        t = clamp((p.getZ(i) + dz - z0) / 9),
        w = max(0, 1 - abs(Math.atan2(y, -x)) / 0.34);
      if (t * w > 0) {
        const f = 1 + 0.17 * t * t * w * w * (3 - 2 * w);
        p.setXY(i, x * f, y * (1 - 0.1 * t * w));
      }
    }
  }
}
const erlenmeyer = {
  id: 'qui-erlenmeyer',
  name: 'Erlenmeyer',
  words: 'frasco cônico vidraria laboratório agitação titulação',
  icon: 'M9 3h6M10 3v6L4 19a1.500 1.500 0 0 0 1.500 2h13a1.500 1.500 0 0 0 1.500-2L14 9V3M6.500 15h11',
  color: palette.pink,
  params: [
    campoCapacidade(['50', '125', '250', '500', '1000'], '250'),
    campoVolume(50),
    { key: 'rolha', label: 'Com rolha', value: false },
  ],
  readings: ({ cap, vol }) => [
    ['Volume', num((+cap * vol) / 100) + ' mL'],
    ['Tolerância típica', `± 5 %, ou ${num(+cap * 0.05)} mL`],
  ],
  model: 'O gargalo estreito permite agitar sem derramar. As marcas se afastam para cima porque o frasco estreita.',
  build(k, { cap, vol, rolha }, o) {
    const g = k.group();
    g.scale.setScalar(Math.cbrt(+cap / 250) ** 0.7);
    const dentro = vaso(k, PERFIS.erlen, { to: g }),
      cheio = 74;
    liquido(k, dentro, MINIMO, alturaDe(dentro, (volumeAte(dentro, cheio) * vol) / 100), o.color, { to: g });
    const lista = marcas(dentro, cheio, +cap, +cap / 10, 2).filter(([z]) => z > 12 && z < 66);
    escala(k, [40.5, 8], [15.5, 84], lista, { to: g, arco: 1 });
    if (rolha) k.cylinder(11.8, 18, '#b98a5b', { top: 14.5, at: [0, 0, 112], to: g });
  },
};
// Tolerâncias de classe A, em mL, por capacidade.
const MEDIDAS = {
  balao: [
    'Balão volumétrico',
    { 25: 0.03, 50: 0.05, 100: 0.08 },
    'Contém um único volume exato, no traço do gargalo. Usado para preparar soluções.',
  ],
  proveta: [
    'Proveta',
    { 25: 0.17, 50: 0.25, 100: 0.5 },
    'Cilindro graduado para medidas de precisão moderada. Leia na base do menisco.',
  ],
  pipeta: [
    'Pipeta volumétrica',
    { 25: 0.03, 50: 0.05, 100: 0.08 },
    'Transfere um único volume exato, do traço até a ponta. Nunca aspire com a boca.',
  ],
};
const medida = {
  id: 'qui-medida',
  name: 'Vidraria de medida',
  words: 'balão volumétrico proveta pipeta volumétrica graduada menisco precisão volume vidraria',
  icon: 'M10 2h4M11 2v9a6 6 0 1 0 2 0V2M10 7h4M7 18h10',
  color: '#2f86d6',
  params: [
    {
      key: 'tipo',
      label: 'Instrumento',
      options: Object.entries(MEDIDAS).map(([id, [nome]]) => [id, nome]),
      value: 'balao',
    },
    campoCapacidade(['25', '50', '100'], '100'),
    campoVolume(100),
  ],
  readings: ({ tipo, cap, vol }) => [
    ['Volume', num((+cap * vol) / 100) + ' mL'],
    ['Tolerância, classe A', `± ${num(MEDIDAS[tipo][1][cap])} mL`],
    ['Erro relativo no total', `± ${num((100 * MEDIDAS[tipo][1][cap]) / cap, 2)} %`],
  ],
  model: ({ tipo }) => MEDIDAS[tipo][2] + ' Proporções aproximadas.',
  build(k, { tipo, cap, vol }, o) {
    const s = (+cap / 100) ** 0.2;
    if (tipo === 'pipeta') {
      suporte(k, 0, 20, 178);
      const g = k.group([0, 0, 14]);
      g.scale.setScalar(s);
      const perfil = [
        [0.9, 0],
        [1.2, 8],
        [3, 16],
        [3, 46],
        ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => [3 + 8 * sin((PI * i) / 8) ** 0.6, 50 + 5 * i]),
        [3, 94],
        [3, 158],
      ];
      const dentro = perfil.map(([r, z]) => [max(0.4, r - 0.7), z]);
      vidro(k.lathe([...perfil, ...dentro.slice().reverse()], COR_VIDRO, { look: 'glass', to: g, sides: 32 }), 0.2);
      const traco = 112;
      liquido(k, dentro, 0.3, alturaDe(dentro, (volumeAte(dentro, traco) * vol) / 100), o.color, {
        to: g,
        opacity: 0.8,
      });
      k.torus(3.1, 0.35, '#1f4a66', { at: [0, 0, traco], to: g });
      k.label(cap + ' mL', [0, -12, 70], { to: g, size: 8, plate: false, color: '#1f4a66' });
      garra(k, 0, 20, 14 + 132 * s, [0, 0], 3.8 * s);
      garra(k, 0, 20, 14 + 32 * s, [0, 0], 3.8 * s);
      return;
    }
    const g = k.group();
    g.scale.setScalar(s);
    if (tipo === 'proveta') {
      k.cylinder(27, 4, '#5f86a0', { sides: 6, at: [0, 0, 2], to: g });
      k.cylinder(15, 3, '#86a9be', { at: [0, 0, 5.2], to: g });
      const corpo = k.group([0, 0, 6.5], g),
        dentro = vaso(k, PERFIS.proveta, { to: corpo }),
        cheio = 136;
      bico(corpo, 144);
      liquido(k, dentro, MINIMO, alturaDe(dentro, (volumeAte(dentro, cheio) * vol) / 100), o.color, { to: corpo });
      escala(k, [13, 3], [13, 144], marcas(dentro, cheio, +cap, +cap / 50, 5), { to: corpo, arco: 1.7, letra: 6 });
      return;
    }
    const perfil = [[0, 0], ...bojo(37, 34, 15, 8), [6.5, 76], [6.2, 82], [6.2, 148], [8, 150]],
      dentro = vaso(k, perfil, { to: g }),
      traco = 118;
    liquido(k, dentro, MINIMO, alturaDe(dentro, (volumeAte(dentro, traco) * vol) / 100), o.color, { to: g });
    k.torus(6.4, 0.45, '#1f4a66', { at: [0, 0, traco], to: g });
    k.label(cap + ' mL', [0, -37, 36], { to: g, size: 11, plate: false, color: '#1f4a66' });
    k.cylinder(5.2, 12, '#3f6fb5', { top: 6.2, at: [0, 0, 152], to: g });
    k.cylinder(8.5, 5, '#3f6fb5', { at: [0, 0, 160], to: g });
  },
};

// Nome, densidade (g/cm³) e cor da fase orgânica.
const SOLVENTES = {
  dcm: ['Diclorometano', 1.33, '#e79a2b'],
  clorof: ['Clorofórmio', 1.48, '#8d5bd1'],
  eter: ['Éter etílico', 0.713, '#e8c23a'],
  hexano: ['Hexano', 0.655, '#e8c23a'],
  acetato: ['Acetato de etila', 0.902, '#d9793a'],
};
const funil = {
  id: 'qui-funil',
  name: 'Funil de separação',
  words: 'decantação extração líquido-líquido fases imiscíveis densidade pera vidraria torneira',
  icon: 'M10 2h4M11 2v2C7 6 7 12 11 17v5M13 2v2c4 2 4 8 0 13v5M8.500 10h7M9 18.500h6',
  color: '#3b9bd9',
  size: 85,
  params: [
    {
      key: 'solv',
      label: 'Fase orgânica',
      options: Object.entries(SOLVENTES).map(([id, v]) => [id, v[0]]),
      value: 'eter',
    },
    { key: 'frac', label: 'Volume orgânico', unit: '%', min: 10, max: 90, step: 1, value: 45 },
    { key: 'saida', label: 'Fase inferior escoada', unit: '%', min: 0, max: 100, step: 1, value: 0 },
  ],
  readings({ solv, frac, saida }) {
    const [nome, d] = SOLVENTES[solv],
      embaixo = d > 1;
    return [
      ['Fase superior', embaixo ? 'Água, 1,00 g/cm³' : `${nome}, ${num(d)} g/cm³`],
      ['Fase inferior', embaixo ? `${nome}, ${num(d)} g/cm³` : 'Água, 1,00 g/cm³'],
      ['Escoado', num(((embaixo ? frac : 100 - frac) * 1.5 * saida) / 100) + ' mL'],
    ];
  },
  model:
    'Líquidos imiscíveis: a fase mais densa fica embaixo. Total de 150 mL a 20 °C; cores ilustrativas e solubilidade mútua desprezada.',
  build(k, { solv, frac, saida }, o) {
    const [, d, cor] = SOLVENTES[solv],
      embaixo = d > 1 ? frac : 100 - frac;
    suporte(k, 0, 46, 196, 84, 92);
    const g = k.group([0, 0, 82]);
    const perfil = [
        [2.6, 0],
        [2.8, 10],
        [6, 18],
        [12, 27],
        [20, 41],
        [26.5, 55],
        [28, 64],
        [26.5, 73],
        [20, 82],
        [11, 88],
        [8, 92],
        [8, 102],
        [10, 104],
      ],
      dentro = vaso(k, perfil, { to: g, parede: 1.1 });
    dentro.splice(0, 1, [1.5, 0.2]);
    const total = volumeAte(dentro, 72),
      baixo = (total * embaixo * (1 - saida / 100)) / 100,
      cima = (total * (100 - embaixo)) / 100;
    const z1 = alturaDe(dentro, baixo),
      z2 = alturaDe(dentro, baixo + cima),
      [corBaixo, corCima] = d > 1 ? [cor, o.color] : [o.color, cor];
    liquido(k, dentro, 0.3, z1, corBaixo, { to: g, opacity: 0.72 });
    liquido(k, dentro, max(0.3, z1 + 0.2), z2, corCima, { to: g, opacity: 0.72 });
    // Torneira e haste de saída.
    const aberta = saida > 0 && saida < 100;
    k.cylinder(4.6, 11, '#dfe9f0', { axis: 'x', at: [0, 0, -5], to: g });
    const chave = k.group([8, 0, -5], g);
    k.cylinder(3, 6, palette.red, { axis: 'x', to: chave });
    k.box(2.5, 4.5, 17, palette.red, { at: [4, 0, 0], to: chave });
    if (!aberta) chave.rotation.x = PI / 2;
    vidro(k.cylinder(2.4, 22, COR_VIDRO, { open: true, look: 'glass', at: [0, 0, -19], to: g }), 0.3);
    k.cylinder(6, 10, '#3f6fb5', { top: 7.4, at: [0, 0, 105], to: g });
    k.cylinder(9, 4, '#3f6fb5', { at: [0, 0, 111], to: g });
    // O anel apoia o bojo por baixo, onde o raio do vidro é um pouco menor.
    garra(k, 0, 46, 82 + 43, [0, 0], 22.3);
    const copo = k.group([0, 0, 4.2]);
    copo.scale.setScalar(0.56);
    const fundo = vaso(k, PERFIS.bequer, { to: copo }),
      recolhido = (total * embaixo * saida) / 100 / 0.56 ** 3,
      nivel = alturaDe(fundo, recolhido);
    bico(copo, 84);
    liquido(k, fundo, MINIMO, nivel, corBaixo, { to: copo, opacity: 0.72 });
    if (aberta) {
      const fio = k.cylinder(0.9, 1, corBaixo, {}),
        alto = 52,
        pe = 4.2 + nivel * 0.56;
      fio.scale.z = alto - pe;
      fio.position.z = (alto + pe) / 2;
      return (t) => (fio.scale.x = fio.scale.y = 1 + 0.15 * sin(t * 23));
    }
  },
};

// Cor da chama e comprimento de onda dominante.
const SAIS = {
  na: ['Sódio', '#ffb300', '589 nm'],
  li: ['Lítio', '#e0143c', '671 nm'],
  k: ['Potássio', '#b07ad8', '766 nm'],
  ca: ['Cálcio', '#f0562a', '622 nm'],
  sr: ['Estrôncio', '#e8202a', '≈ 605 a 680 nm'],
  ba: ['Bário', '#8fd13a', '≈ 524 nm'],
  cu: ['Cobre', '#15b88a', '≈ 500 a 550 nm'],
};
const bunsen = {
  id: 'qui-bunsen',
  name: 'Bico de Bunsen',
  words: 'chama fogo aquecimento tripé tela amianto teste de chama combustão sódio lítio cobre emissão',
  icon: 'M12 2c3 3.500 3.500 5 3.500 6.500a3.500 3.500 0 0 1-7 0C8.500 7 9 5.500 12 2M10 13h4v6h-4zM6 21h12M10 16H4',
  params: [
    {
      key: 'uso',
      label: 'Montagem',
      options: [
        ['bico', 'Só o bico'],
        ['tripe', 'Aquecer com tripé'],
        ['teste', 'Teste de chama'],
      ],
      value: 'bico',
    },
    { key: 'ar', label: 'Entrada de ar', unit: '%', min: 0, max: 100, step: 5, value: 100 },
    {
      key: 'sal',
      label: 'Cátion',
      options: Object.entries(SAIS).map(([id, v]) => [id, v[0]]),
      value: 'cu',
      when: ({ uso }) => uso === 'teste',
    },
  ],
  readings({ uso, ar, sal }) {
    return [
      ['Chama', ar > 65 ? 'azul, oxidante' : ar > 25 ? 'azulada, intermediária' : 'amarela, redutora e com fuligem'],
      ['Combustão', ar > 65 ? 'completa' : 'incompleta'],
      ...(uso === 'teste'
        ? [
            ['Cátion', SAIS[sal][0]],
            ['Emissão principal', SAIS[sal][2]],
          ]
        : []),
    ];
  },
  model: ({ uso }) =>
    uso === 'teste'
      ? 'Elétrons excitados pelo calor voltam e emitem luz: E = h·c/λ. Use a chama azul para não mascarar a cor.'
      : 'Completa: CH₄ + 2 O₂ → CO₂ + 2 H₂O. Com pouco ar, sobra carbono incandescente e a chama fica amarela.',
  build(k, { uso, ar, sal }) {
    const a = ar / 100;
    k.cylinder(24, 5, '#54657e', { top: 22, at: [0, 0, 2.5], look: 'metal' });
    k.cylinder(10, 9, '#54657e', { top: 6.5, at: [0, 0, 9.5], look: 'metal' });
    k.cylinder(5.2, 62, palette.brass, { at: [0, 0, 43], look: 'metal' });
    k.cylinder(7.4, 12, '#b98c30', { at: [0, 0, 24], look: 'metal' });
    k.cylinder(6.2, 3, '#b98c30', { at: [0, 0, 74], look: 'metal' });
    // Janela de ar: o anel gira e descobre o furo.
    if (a > 0.02) k.cylinder(2.7 * sqrt(a), 1.2, palette.black, { axis: 'y', at: [0, -7.1, 24] });
    k.rod([8, 0, 11], [26, 0, 11], 2.4, palette.brass, { look: 'metal' });
    k.tube(
      [
        [24, 0, 11],
        [36, 0, 11],
        [48, 4, 5],
        [58, 16, 3.6],
        [70, 22, 3.6],
      ],
      3.4,
      '#d9822b',
    );
    const curto = uso === 'tripe' ? 0.78 : 1,
      alt = (66 - 12 * a) * curto,
      sujo = uso === 'teste' ? SAIS[sal][1] : null;
    const perfil = (R, H) =>
      Array.from({ length: 19 }, (_, i) => {
        const u = i / 18;
        return [R * (0.62 + 1.6 * u) * (1 - u) ** 0.75 * (u < 1 ? 1 : 0), H * u];
      });
    const chama = k.group([0, 0, 75.5]),
      fora = mistura(k, '#ffab1f', '#3d7bf2', clamp(a * 1.5 - 0.2)),
      dentro = mistura(k, '#ff7a1a', '#53d6ff', clamp(a * 1.5 - 0.2));
    const camadas = [
      k.lathe(perfil(11 - 1.5 * a, alt), fora, { look: 'flat', opacity: 0.55, to: chama, double: false }),
      k.lathe(perfil(6.6, alt * (0.62 - 0.12 * a)), dentro, { look: 'flat', opacity: 0.85, to: chama, double: false }),
    ];
    if (sujo) {
      const cor = k.group([0, 0, alt * 0.34], chama);
      camadas.push(k.lathe(perfil(12.5, alt * 0.95), sujo, { look: 'flat', opacity: 0.72, to: cor, double: false }));
      camadas[2].renderOrder = 8;
      k.rod([9, 0, 75.5 + alt * 0.42], [66, 0, 75.5 + alt * 0.42 + 10], 0.6, '#7b8798', { look: 'metal' });
      k.rod([60, 0, 75.5 + alt * 0.42 + 8.9], [92, 0, 75.5 + alt * 0.42 + 14.5], 2.6, '#3f6fb5');
      k.torus(3, 0.6, '#7b8798', { axis: 'y', at: [6, 0, 75.5 + alt * 0.42], look: 'metal' });
    }
    camadas[0].renderOrder = 6;
    camadas[1].renderOrder = 7;
    let bolhas;
    if (uso === 'tripe') {
      const z = 128;
      k.torus(36, 1.8, '#39465c', { at: [0, 0, z], look: 'metal' });
      for (const az of [30, 150, 270]) {
        const [x, y] = [cos(az * DEG), sin(az * DEG)];
        k.rod([36 * x, 36 * y, z], [46 * x, 46 * y, 1.5], 1.7, '#39465c', { look: 'metal' });
      }
      k.box(82, 82, 1.2, '#b9c2cd', { at: [0, 0, z + 2.4], look: 'metal' });
      k.cylinder(25, 0.8, '#f1f1ec', { at: [0, 0, z + 3.3] });
      const g = k.group([0, 0, z + 3.8]);
      g.scale.setScalar(0.7);
      const interno = vaso(k, PERFIS.bequer, { to: g });
      bico(g, 84);
      const sorte = sorteio(5);
      const semente = Array.from({ length: 22 }, () => [sorte() * 26, sorte() * 7, sorte(), 0.7 + sorte()]);
      bolhas = k.dots(
        semente.map(() => [0, 0, 0]),
        1.5,
        '#ffffff',
        { to: g },
      );
      bolhas.anima = (t) =>
        bolhas.place(semente.map(([r, b, f, v]) => [r * cos(b), r * sin(b), 3 + 50 * ((f + t * v * 0.7) % 1)]));
      liquido(k, interno, MINIMO, 56, palette.water, { to: g, opacity: 0.5 });
    }
    return (t) => {
      const treme = (0.05 + 0.07 * (1 - a)) * sin(t * 11) + 0.03 * sin(t * 27 + 1);
      camadas.forEach((c, i) => c.scale.set(1 - treme * 0.4, 1 - treme * 0.4, 1 + treme * (i === 1 ? 0.6 : 1)));
      bolhas?.anima(t);
    };
  },
};

// Nome, cor da solução, temperatura de ebulição inicial, o que fica e o que sai.
const MISTURAS = {
  cuso4: ['Água + sulfato de cobre', '#1c7fe0', 100, 'sulfato de cobre', 'água'],
  nacl: ['Água + sal', '#9fcbe6', 100, 'cloreto de sódio', 'água'],
  acetona: ['Acetona + água', '#b9d9c8', 56, 'água', 'acetona'],
};
const destilacao = {
  id: 'qui-destilacao',
  name: 'Destilação simples',
  words: 'condensador liebig balão de fundo redondo separação mistura evaporação condensação termômetro laboratório',
  icon: 'M6 3v7a5 5 0 1 0 3 0V3M9 6l9 6M11 10.500l6 4M18 12v2M16 21h5l-1.500-5h-2z',
  size: 85,
  params: [
    { key: 'mist', label: 'Mistura', options: Object.entries(MISTURAS).map(([id, v]) => [id, v[0]]), value: 'cuso4' },
    { key: 'frac', label: 'Já destilado', unit: '%', min: 0, max: 80, step: 1, value: 30 },
  ],
  readings({ mist, frac }) {
    const [, , T, fica, sai] = MISTURAS[mist];
    return [
      ['Temperatura do vapor', `${mist === 'acetona' ? '≈ ' : ''}${T} °C no início`],
      ['Destilado', `${num(frac * 1.2)} mL de ${sai}`],
      ['Fica no balão', fica],
      ['Água do condensador', 'entra por baixo'],
    ];
  },
  model:
    'Parte de 120 mL a 1 atm. O vapor do mais volátil condensa no tubo resfriado. Com sal, a solução ferve um pouco acima de 100 °C; com acetona, a temperatura sobe ao longo do processo.',
  build(k, { mist, frac }) {
    const [, cor, T] = MISTURAS[mist],
      bx = -78;
    // Manta de aquecimento.
    k.lathe(
      [
        [0, 4],
        [34, 4],
        [38, 8],
        [38, 32],
        [35, 35],
        [25, 35],
        [23, 31],
        [0, 24],
      ],
      '#42526b',
      { at: [bx, 0, 0] },
    );
    k.cylinder(3.4, 2.4, palette.orange, { axis: 'y', at: [bx, -38, 18], look: 'glow' });
    // Balão de fundo redondo e cabeça de destilação.
    const R = 29,
      cz = 50,
      g = k.group([bx, 0, cz - R]);
    const perfil = [[0, 0], ...bojo(R, R, 0, 7.5).slice(1), [7.5, 70]],
      dentro = vaso(k, perfil, { to: g, parede: 1.1 });
    const cheio = volumeAte(dentro, 35),
      resta = 1 - frac / 100,
      nivel = alturaDe(dentro, cheio * resta);
    // Só o solvente sai: a cor do soluto se concentra.
    liquido(k, dentro, 1.2, nivel, mist === 'cuso4' ? mistura(k, '#4aa3ee', '#0a4fb0', frac / 80) : cor, {
      to: g,
      opacity: 0.72,
    });
    const zArm = 108,
      incl = 19 * DEG,
      dir = [cos(incl), 0, -sin(incl)],
      ponto = (s) => [bx + dir[0] * s, 0, zArm + dir[2] * s];
    k.cylinder(8.8, 8, '#a9c9da', { at: [bx, 0, 91], open: true, opacity: 0.75 }).renderOrder = 4;
    vidro(k.cylinder(6.6, 38, COR_VIDRO, { look: 'glass', open: true, at: [bx, 0, 107] }), 0.14);
    k.cylinder(6.6, 8, '#5b6b84', { at: [bx, 0, 128] });
    k.cylinder(1.5, 70, '#f4f8fb', { at: [bx, 0, 140] });
    k.sphere(2.3, palette.red, { at: [bx, 0, 105] });
    k.cylinder(0.7, 12 + T * 0.4, palette.red, { at: [bx, -1.2, 108 + (12 + T * 0.4) / 2] });
    // Condensador de Liebig: tubo interno com vapor e camisa com água.
    const fim = 158;
    const tubo = k.rod(ponto(6), ponto(fim), 4, COR_VIDRO, { look: 'glass' });
    vidro(tubo, 0.16);
    const eixo = k.group(ponto(36));
    eixo.quaternion.setFromUnitVectors(k.vec(0, 0, 1), k.vec(...dir));
    const L = 100,
      camisa = [
        [4.2, 0],
        [9, 4],
        [9.5, 7],
        [9.5, L - 7],
        [9, L - 4],
        [4.2, L],
      ];
    const agua = k.lathe(
      camisa.map(([r, z]) => [r - 0.5, z]),
      palette.water,
      { opacity: 0.35, to: eixo, double: false },
    );
    agua.renderOrder = 4;
    const casca = vidro(k.lathe(camisa, COR_VIDRO, { look: 'glass', to: eixo }), 0.08);
    casca.renderOrder = 5;
    const entra = ponto(126),
      sai = ponto(46);
    k.tube(
      [
        [entra[0], 0, entra[2] - 8],
        [entra[0], 0, entra[2] - 17],
        [entra[0] - 6, 14, 24],
        [entra[0] - 16, 34, 4],
        [entra[0] - 18, 62, 3],
      ],
      2.2,
      palette.blue,
    );
    k.tube(
      [
        [sai[0], 0, sai[2] + 8],
        [sai[0], 2, sai[2] + 18],
        [sai[0] + 8, 24, sai[2] + 18],
        [sai[0] + 8, 42, 40],
        [sai[0] + 6, 62, 3],
      ],
      2.2,
      '#e58b7b',
    );
    // Suporte do condensador.
    const meio = ponto(90);
    suporte(k, meio[0], 34, 108, 60, 44);
    garra(k, meio[0], 34, meio[2], [meio[0], 0], 10.6);
    // Alonga e frasco coletor.
    const ponta = ponto(fim),
      ex = ponta[0] + 9;
    vidro(
      k.tube([ponto(fim - 4), ponta, [ex - 1, 0, ponta[2] - 6], [ex, 0, ponta[2] - 18]], 4.2, COR_VIDRO, {
        look: 'glass',
      }),
      0.2,
    );
    const copo = k.group([ex, 0, 0]);
    copo.scale.setScalar(0.4);
    const interno = vaso(k, PERFIS.erlen, { to: copo }),
      recebido = alturaDe(interno, (cheio * frac) / 100 / 0.4 ** 3);
    liquido(k, interno, MINIMO, recebido, '#a5d4ee', { to: copo });
    const sorte = sorteio(11),
      vapor = Array.from({ length: 16 }, (_, i) => [i / 16, sorte() * 7]),
      ferve = Array.from({ length: 12 }, () => [sorte() * 15, sorte() * 7, sorte()]);
    const nuvem = k.dots(
        vapor.map(() => [0, 0, 0]),
        1.3,
        '#f2f8fc',
      ),
      bolhas = k.dots(
        ferve.map(() => [0, 0, 0]),
        1.3,
        '#ffffff',
        { to: g },
      ),
      gota = k.sphere(1.7, '#4da3d8');
    const alto = ponta[2] - 18,
      baixo = recebido * 0.4;
    return (t) => {
      // Sobe pelo gargalo, dobra no braço lateral e some onde o condensador esfria.
      nuvem.place(
        vapor.map(([f, b]) => {
          const s = ((f + t * 0.12) % 1) * 115,
            d = 2.3 * sin(b + t);
          if (s < 45) return [bx + d, 2 * cos(b + t), zArm - 45 + s];
          const p = ponto(s - 45);
          return [p[0], d, p[2] + 1.5 * cos(b)];
        }),
      );
      bolhas.place(ferve.map(([r, b, f]) => [r * cos(b), r * sin(b), 6 + (nivel - 8) * ((f + t * 0.8) % 1)]));
      const u = (t * 0.9 + 0.2) % 1;
      gota.position.set(ex, 0, alto - (alto - baixo) * u * u);
    };
  },
};

// ───────────── Ácidos e bases ─────────────

// Cor por pH: entre os pontos a cor é interpolada. `vira` é o pH em que a mudança é percebida na titulação com base.
const INCOLOR = '#dcebf5';
const INDICADORES = {
  fenol: {
    nome: 'Fenolftaleína',
    faixa: [8.2, 10],
    vira: 8.6,
    cores: [
      [8.2, INCOLOR],
      [8.7, '#f3a9cf'],
      [10, '#df1f86'],
    ],
    texto: 'incolor para rosa',
  },
  brom: {
    nome: 'Azul de bromotimol',
    faixa: [6, 7.6],
    vira: 7,
    cores: [
      [6, '#f2c91f'],
      [6.8, '#5cb548'],
      [7.6, '#1f5fd0'],
    ],
    texto: 'amarelo para azul',
  },
  metila: {
    nome: 'Alaranjado de metila',
    faixa: [3.1, 4.4],
    vira: 4.4,
    cores: [
      [3.1, '#e0352b'],
      [3.7, '#f08a24'],
      [4.4, '#f5c518'],
    ],
    texto: 'vermelho para amarelo',
  },
};
const OUTROS = {
  universal: {
    nome: 'Indicador universal',
    faixa: [0, 14],
    texto: 'vermelho a violeta',
    cores: [
      [0, '#c5161d'],
      [2, '#e8402a'],
      [4, '#f5902a'],
      [5.5, '#f6c928'],
      [7, '#4fae4a'],
      [8.5, '#1fa08c'],
      [10, '#2b6fd0'],
      [12, '#4a3fc0'],
      [14, '#5b2391'],
    ],
  },
  ...INDICADORES,
  tornassol: {
    nome: 'Tornassol',
    faixa: [4.5, 8.3],
    cores: [
      [4.5, '#dc3545'],
      [6.5, '#9350b5'],
      [8.3, '#2f55cf'],
    ],
    texto: 'vermelho para azul',
  },
  repolho: {
    nome: 'Extrato de repolho roxo',
    faixa: [2, 13],
    texto: 'vermelho a amarelo',
    cores: [
      [1, '#d8203c'],
      [3, '#e05590'],
      [5, '#b565b5'],
      [7, '#6a55c0'],
      [8.5, '#3577c8'],
      [10, '#1f9a96'],
      [12, '#4fa83c'],
      [13.5, '#e0cf2a'],
    ],
  },
};
function corDe(k, { cores }, pH) {
  const i = cores.findIndex(([x]) => x >= pH);
  if (i < 0) return cores.at(-1)[1];
  if (!i) return cores[0][1];
  const [[a, A], [b, B]] = [cores[i - 1], cores[i]];
  return mistura(k, A, B, (pH - a) / (b - a));
}
const COTIDIANO = [
  [0.8, 'ácido de bateria'],
  [1.5, 'suco gástrico'],
  [2.3, 'suco de limão'],
  [2.9, 'vinagre'],
  [4.2, 'suco de tomate'],
  [5, 'café'],
  [5.6, 'chuva natural'],
  [6.6, 'leite'],
  [7, 'água pura'],
  [7.4, 'sangue'],
  [8.1, 'água do mar'],
  [8.4, 'bicarbonato de sódio'],
  [10.5, 'leite de magnésia'],
  [11.5, 'amoníaco'],
  [12.5, 'água sanitária'],
  [13.8, 'soda cáustica'],
];
const num1 = (x) => x.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const escalaPh = {
  id: 'qui-ph',
  name: 'Escala de pH',
  words: 'ácido base neutro indicador universal fenolftaleína tornassol repolho roxo tubo de ensaio estante',
  icon: 'M5 4v13a2 2 0 1 0 4 0V4M10 4v13a2 2 0 1 0 4 0V4M15 4v13a2 2 0 1 0 4 0V4M5 11h4M10 11h4M15 11h4',
  size: 100,
  params: [
    {
      key: 'ind',
      label: 'Indicador',
      options: Object.entries(OUTROS).map(([id, v]) => [id, v.nome]),
      value: 'universal',
    },
    { key: 'pH', label: 'pH', min: 0, max: 14, step: 0.1, value: 3 },
  ],
  readings({ ind, pH }) {
    const perto = COTIDIANO.reduce((a, b) => (abs(b[0] - pH) < abs(a[0] - pH) ? b : a));
    return [
      ['Caráter', pH < 6.95 ? 'ácido' : pH > 7.05 ? 'básico' : 'neutro'],
      ['[H⁺]', num(10 ** -pH) + ' mol/L'],
      ['[OH⁻]', num(10 ** (pH - 14)) + ' mol/L'],
      ['Parecido com', perto[1]],
      [
        'Viragem',
        ind === 'universal'
          ? 'contínua, de 0 a 14'
          : `${OUTROS[ind].texto}, pH ${num1(OUTROS[ind].faixa[0])} a ${num1(OUTROS[ind].faixa[1])}`,
      ],
    ];
  },
  model: 'pH = −log[H⁺] e pH + pOH = 14 a 25 °C, com atividades iguais às concentrações. Cores aproximadas.',
  build(k, { ind, pH }) {
    const passo = 15,
      X = (v) => (v - 7) * passo;
    k.box(236, 30, 16, '#e7edf4', { at: [0, 0, 8] });
    k.panel(
      228,
      11,
      (ctx, w, h) => {
        ctx.fillStyle = '#e7edf4';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#24344b';
        ctx.font = `700 ${h * 0.82}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let i = 0; i <= 14; i++) ctx.fillText(i, w / 2 + (X(i) / 228) * w, h * 0.55);
      },
      { at: [0, -15.3, 8] },
    );
    for (const x of [-115, 115]) k.box(6, 24, 46, '#e7edf4', { at: [x, 0, 36] });
    k.box(236, 24, 4, '#d4dde8', { at: [0, 0, 58] });
    const escolhido = Math.round(pH);
    for (let i = 0; i <= 14; i++) {
      const g = k.group([X(i), 0, i === escolhido ? 20 : 12]);
      const dentro = vaso(k, PERFIS.tubo, { to: g, parede: 0.8, sides: 22 });
      liquido(k, dentro, 0.9, 38, corDe(k, OUTROS[ind], i), { to: g, sides: 22, opacity: 0.88 });
    }
    const cor = corDe(k, OUTROS[ind], pH);
    k.cone(6.5, 13, cor, { at: [X(pH), 0, 104] }).rotation.x = PI;
    k.label('pH ' + num1(pH), [X(pH), 0, 122], { size: 15 });
  },
};

const KW = 1e-14;
// Constantes a 25 °C. O HCl entra como ácido muito forte na mesma equação.
const ACIDOS = {
  hcl: ['HCl', 'forte', [-7], 1],
  acetico: ['CH₃COOH', 'fraco, pKa 4,76', [4.76], 1],
  formico: ['HCOOH', 'fraco, pKa 3,75', [3.75], 1],
  fosforico: ['H₃PO₄', 'poliprótico, pKa 2,15, 7,20 e 12,35', [2.15, 7.2, 12.35], 2],
};
const VA = 25;
/** Volume de base (mL) que leva a solução ao pH dado, pelo balanço de cargas. */
function volumeBase(pKas, Ca, Cb, pH) {
  const h = 10 ** -pH,
    D = h - KW / h;
  let termo = 1,
    soma = 1,
    carga = 0;
  pKas.forEach((pKa, i) => {
    termo *= 10 ** -pKa / h;
    soma += termo;
    carga += (i + 1) * termo;
  });
  return Cb + D <= 0 ? Infinity : (VA * ((carga / soma) * Ca - D)) / (Cb + D);
}
function phEm(pKas, Ca, Cb, V) {
  let a = 0,
    b = 14;
  for (let i = 0; i < 46; i++) {
    const m = (a + b) / 2;
    if (volumeBase(pKas, Ca, Cb, m) < V) a = m;
    else b = m;
  }
  return (a + b) / 2;
}
const titulacao = {
  id: 'qui-titulacao',
  name: 'Titulação ácido-base',
  words:
    'bureta curva de ph viragem indicador equivalência neutralização erlenmeyer fenolftaleína naoh hcl tampão volumetria',
  icon: 'M8 2v11M11 2v11M8 13l1.500 3L11 13M9.500 17v1M5 22l2.500-4h4L14 22zM14 12c4 0 2-8 7-8',
  size: 85,
  params: [
    {
      key: 'acido',
      label: 'Ácido, 25 mL',
      options: Object.entries(ACIDOS).map(([id, v]) => [id, `${v[0]} (${v[1].split(',')[0]})`]),
      value: 'hcl',
    },
    { key: 'V', label: 'Volume de NaOH', unit: 'mL', min: 0, max: 50, step: 0.1, value: 20 },
    {
      key: 'ind',
      label: 'Indicador',
      options: Object.entries(INDICADORES).map(([id, v]) => [id, v.nome]),
      value: 'fenol',
    },
    { key: 'Ca', label: 'Concentração do ácido', unit: 'mol/L', min: 0.02, max: 0.2, step: 0.01, value: 0.1 },
    { key: 'Cb', label: 'Concentração do NaOH', unit: 'mol/L', min: 0.1, max: 0.2, step: 0.01, value: 0.1 },
  ],
  readings({ acido, V, ind, Ca, Cb }) {
    const [, , pKas, n] = ACIDOS[acido],
      eq = Array.from({ length: n }, (_, i) => ((i + 1) * Ca * VA) / Cb),
      fim = volumeBase(pKas, Ca, Cb, INDICADORES[ind].vira),
      alvo = eq.reduce((a, b) => (abs(b - fim) < abs(a - fim) ? b : a)),
      erro = (100 * (fim - alvo)) / alvo;
    return [
      ['pH', num(phEm(pKas, Ca, Cb, V), 3)],
      ['Equivalência', eq.map((v) => num(v, 3)).join(' e ') + ' mL'],
      ['pH na equivalência', eq.map((v) => num(phEm(pKas, Ca, Cb, v), 3)).join(' e ')],
      ['Viragem percebida', `${num(max(0, fim), 3)} mL`],
      [
        'Erro do indicador',
        abs(erro) < 0.05 ? 'desprezível' : num(erro, 2) + ' %' + (abs(erro) > 2 ? ', inadequado' : ''),
      ],
    ];
  },
  model: ({ acido }) =>
    `Balanço de cargas: [Na⁺] + [H⁺] = [OH⁻] + cargas do ânion. ${ACIDOS[acido][0]} ${ACIDOS[acido][1]}; 25 °C, sem correção de atividade.`,
  build(k, { acido, V, ind, Ca, Cb }) {
    const [, , pKas] = ACIDOS[acido],
      indicador = INDICADORES[ind],
      pH = phEm(pKas, Ca, Cb, V),
      x = -72;
    suporte(k, x, 34, 222, 84, 78);
    k.box(54, 46, 1.6, '#ffffff', { at: [x, -2, 4.9] });
    const copo = k.group([x, 0, 5.8]),
      s = 0.56;
    copo.scale.setScalar(s);
    const dentro = vaso(k, PERFIS.erlen, { to: copo }),
      cheio = volumeAte(dentro, 78),
      nivel = alturaDe(dentro, (cheio * (VA + V)) / 110);
    liquido(k, dentro, MINIMO, nivel, corDe(k, indicador, pH), { to: copo, opacity: 0.85 });
    // Bureta de 50 mL: zero em cima.
    const z0 = 100,
      z1 = 208,
      b = k.group([x, 0, 0]),
      tubo = [
        [1.2, 76],
        [1.6, 84],
        [5.8, 94],
        [5.8, 218],
      ];
    vidro(k.lathe(tubo, COR_VIDRO, { look: 'glass', to: b, sides: 32 }), 0.16);
    k.torus(5.8, 0.8, '#86b4cb', { at: [0, 0, 218], to: b });
    const topo = z1 - ((z1 - z0) * V) / 50;
    liquido(
      k,
      tubo.map(([r, z]) => [r - 0.6, z]),
      84,
      topo,
      '#7fc4ea',
      { to: b, sides: 32, opacity: 0.8 },
    );
    const lista = Array.from({ length: 51 }, (_, i) => [z1 - ((z1 - z0) * i) / 50, i % 10 ? null : String(i)]);
    escala(k, [5.8, 96], [5.8, 212], lista, { to: b, arco: 2.5, letra: 5.5 });
    const aberta = V > 0 && V < 50;
    k.cylinder(3.4, 9, '#f3f6fa', { axis: 'x', at: [0, 0, 88], to: b });
    const chave = k.group([6, 0, 88], b);
    k.box(2, 3.6, 13, palette.red, { to: chave });
    if (!aberta) chave.rotation.x = PI / 2;
    garra(k, x, 34, 126, [x, 0], 6.8);
    garra(k, x, 34, 186, [x, 0], 6.8);
    // Curva de titulação.
    const curva = [];
    for (let p = 0; p <= 14; p += 0.05) {
      const v = volumeBase(pKas, Ca, Cb, p);
      if (v >= 0 && v <= 50) curva.push([v, p]);
    }
    curva.unshift([0, phEm(pKas, Ca, Cb, 0)]);
    curva.push([50, phEm(pKas, Ca, Cb, 50)]);
    const faixa = indicador.faixa,
      tom = indicador.cores[1][1];
    k.box(150, 4, 116, palette.dark, { at: [58, 14, 84] });
    for (const px of [4, 112]) k.rod([px, 16, 0], [px, 16, 30], 2.4, palette.dark);
    k.chart(
      144,
      110,
      {
        x: [0, 50],
        y: [0, 14],
        xlabel: 'NaOH adicionado (mL)',
        ylabel: 'pH',
        series: [
          ...faixa.map((p) => ({
            points: [
              [0, p],
              [50, p],
            ],
            color: tom,
            dashed: true,
            width: 3,
          })),
          { points: curva, color: palette.blue, width: 5 },
        ],
        marks: [{ at: [V, pH], text: 'pH ' + num1(pH) }],
      },
      { at: [58, 11.6, 84] },
    );
    if (!aberta) return;
    const gota = k.sphere(1.6, '#4da3d8'),
      pe = 5.8 + nivel * s;
    return (t) => {
      const u = (t * 1.4 + 0.45) % 1;
      gota.position.set(x, 0, 75 - (75 - pe) * u * u);
    };
  },
};

// ───────────── Eletroquímica e energia ─────────────

// Símbolo, carga, potencial padrão de redução (V), cor do metal e da solução do íon.
const METAIS = {
  mg: ['Mg', 2, -2.37, '#c3ccd6', '#d3e6f0'],
  al: ['Al', 3, -1.66, '#cfd6de', '#d3e6f0'],
  zn: ['Zn', 2, -0.76, '#93a4b8', '#d3e6f0'],
  fe: ['Fe', 2, -0.44, '#6f7680', '#b5d8b4'],
  ni: ['Ni', 2, -0.257, '#b3ab97', '#45b97c'],
  sn: ['Sn', 2, -0.14, '#b9c1cb', '#d3e6f0'],
  pb: ['Pb', 2, -0.126, '#59626f', '#d3e6f0'],
  cu: ['Cu', 2, 0.34, '#c86f36', '#2d8fe8'],
  ag: ['Ag', 1, 0.8, '#dde3ea', '#d3e6f0'],
};
const R_F = (8.314462 * 298.15) / 96485.33;
const ion = (m) => METAIS[m][0] + textoCarga(METAIS[m][1]);
const mdc = (a, b) => (b ? mdc(b, a % b) : a);
/** Decide ânodo e cátodo pelos potenciais reais, com a correção de Nernst. */
function celulaDe({ esq, dir, cEsq, cDir }) {
  const E = (m, c) => METAIS[m][2] + (R_F / METAIS[m][1]) * Math.log(c),
    [a, b] = [E(esq, cEsq), E(dir, cDir)],
    esqAnodo = a <= b;
  const [an, cat] = esqAnodo ? [esq, dir] : [dir, esq],
    [na, nc] = [METAIS[an][1], METAIS[cat][1]],
    n = (na * nc) / mdc(na, nc);
  return { esqAnodo, an, cat, n, ca: n / na, cc: n / nc, fem: abs(b - a), padrao: METAIS[cat][2] - METAIS[an][2] };
}
const metais = Object.entries(METAIS).map(([id, v]) => [id, `${v[0]} (${v[2] > 0 ? '+' : '−'}${num(abs(v[2]), 3)} V)`]);
const pilha = {
  id: 'qui-pilha',
  name: 'Pilha de Daniell',
  words:
    'célula galvânica eletroquímica ponte salina ânodo cátodo elétrons zinco cobre nernst oxirredução bateria eletrodo',
  icon: 'M3 12v7a2 2 0 0 0 2 2h3a2 2 0 0 0 2-2v-7M14 12v7a2 2 0 0 0 2 2h3a2 2 0 0 0 2-2v-7M6 17V4h4M18 17V4h-4M12 4m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M8.500 16v-6h7v6',
  size: 85,
  params: [
    { key: 'esq', label: 'Metal à esquerda', options: metais, value: 'zn' },
    { key: 'dir', label: 'Metal à direita', options: metais, value: 'cu' },
    { key: 'cEsq', label: 'Íon à esquerda', unit: 'mol/L', min: 0.01, max: 2, step: 0.01, value: 1 },
    { key: 'cDir', label: 'Íon à direita', unit: 'mol/L', min: 0.01, max: 2, step: 0.01, value: 1 },
    { key: 'ponte', label: 'Com ponte salina', value: true },
  ],
  readings(v) {
    const { an, cat, n, ca, cc, fem, padrao } = celulaDe(v),
      c = (q) => (q > 1 ? q + ' ' : '');
    if (fem < 5e-5)
      return [
        ['Reação', 'nenhuma: os dois lados são iguais'],
        ['Tensão', '0 V'],
      ];
    const reacao =
      an === cat
        ? `${ion(an)} concentrado → ${ion(an)} diluído`
        : `${c(ca)}${METAIS[an][0]} + ${c(cc)}${ion(cat)} → ${c(ca)}${ion(an)} + ${c(cc)}${METAIS[cat][0]}`;
    return [
      ['Reação', reacao],
      ['Ânodo e cátodo', `${METAIS[an][0]} (−) e ${METAIS[cat][0]} (+)`],
      ['E° da pilha', num(padrao) + ' V'],
      ['Tensão (Nernst)', v.ponte ? num(fem, 3) + ' V' : '0 V, circuito aberto'],
      ['ΔG', v.ponte ? num((-n * 96485.33 * fem) / 1000) + ' kJ/mol' : '—'],
    ];
  },
  model:
    'E = E° − (RT/nF)·ln Q, a 25 °C, com atividades iguais às concentrações e queda de tensão interna desprezada. Íons e elétrons fora de escala.',
  build(k, v) {
    const c = celulaDe(v),
      liga = v.ponte && c.fem >= 5e-5,
      X = 56,
      sentido = c.esqAnodo ? 1 : -1;
    k.box(212, 92, 5, palette.dark, { at: [0, 6, 2.5] });
    k.rod([0, 42, 5], [0, 42, 140], 2.4, palette.steel, { look: 'metal' });
    const lados = [
      [-1, v.esq, v.cEsq, c.esqAnodo],
      [1, v.dir, v.cDir, !c.esqAnodo],
    ];
    const sorte = sorteio(3),
      ions = [];
    for (const [s, metal, conc, anodo] of lados) {
      const [simbolo, , , cor, solucao] = METAIS[metal],
        g = k.group([s * X, 0, 5]),
        dentro = vaso(
          k,
          PERFIS.bequer.map(([r, z]) => [r * 1.02, z * 0.8]),
          { to: g },
        );
      // A cor acompanha a concentração do íon.
      const fundo = mistura(k, '#e3eff6', solucao, clamp(0.35 + 0.65 * sqrt(conc)));
      liquido(k, dentro, MINIMO, 54, fundo, { to: g, opacity: 0.5 });
      k.box(17, 4.5, 84, cor, { at: [s * (X + 11), 0, 62], look: 'metal' });
      k.box(7, 8, 7, anodo ? palette.black : palette.red, { at: [s * (X + 11), 0, 105] });
      if (c.fem >= 5e-5)
        k.label(`${simbolo} · ${anodo ? 'ânodo (−)' : 'cátodo (+)'}`, [s * (X + 22), -38, 18], {
          size: 10,
          color: anodo ? '#1d3a8f' : '#a82420',
        });
      // Íons do metal: saem do ânodo e chegam ao cátodo.
      for (let i = 0; i < 7; i++) ions.push({ s, anodo, f: i / 7, y: (sorte() - 0.5) * 24, z: 18 + sorte() * 34 });
    }
    const pontos = k.dots(
      ions.map(() => [0, 0, 0]),
      2.6,
      '#ffffff',
      {
        colors: ions.map(({ s }) => mistura(k, METAIS[s < 0 ? v.esq : v.dir][3], '#f0b429', 0.45)),
      },
    );
    // Fios e voltímetro.
    const fio = (s) => [
      [s * (X + 11), 0, 107],
      [s * (X + 11), 4, 128],
      [s * (X - 2), 18, 150],
      [s * 30, 30, 152],
    ];
    k.tube(fio(-1), 1.5, c.esqAnodo ? palette.black : palette.red);
    k.tube(fio(1), 1.5, c.esqAnodo ? palette.red : palette.black);
    k.box(64, 18, 42, '#f0b429', { at: [0, 34, 152], round: 4 });
    const valor = v.ponte ? c.fem : 0;
    k.panel(
      52,
      24,
      (ctx, w, h) => {
        ctx.fillStyle = '#16301f';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#9ff0b4';
        ctx.font = `700 ${h * 0.6}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const casas = valor < 0.1 ? 3 : 2;
        ctx.fillText(
          valor.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }) + ' V',
          w / 2,
          h * 0.54,
          w * 0.9,
        );
      },
      { at: [0, 24.6, 155] },
    );
    // Ponte salina em U invertido com KNO₃.
    let sais;
    const U = (u) => {
      const alto = 44,
        arco = PI * 20,
        total = 2 * alto + arco + 24;
      let d = u * total;
      if (d < alto) return [-32, 0, 34 + d];
      d -= alto;
      const q = arco / 2;
      if (d < q) return [-12 - 20 * cos(d / 20), 0, 78 + 20 * sin(d / 20)];
      d -= q;
      if (d < 24) return [-12 + d, 0, 98];
      d -= 24;
      if (d < q) return [12 + 20 * sin(d / 20), 0, 78 + 20 * cos(d / 20)];
      return [32, 0, 78 - (d - q)];
    };
    if (v.ponte) {
      const eixo = Array.from({ length: 41 }, (_, i) => U(i / 40));
      vidro(k.tube(eixo, 5.4, '#9a86c9', { look: 'glass', sides: 18 }), 0.3);
      for (const x of [-32, 32]) k.cylinder(5.4, 5, '#f4f1ea', { at: [x, 0, 33] });
      sais = [k.dots(Array(6).fill([0, 0, 0]), 2, palette.purple), k.dots(Array(6).fill([0, 0, 0]), 2, palette.green)];
      k.label('K⁺', [sentido * 46, 0, 112], { size: 9, color: '#4a33a8' });
      k.label('NO₃⁻', [-sentido * 46, 0, 112], { size: 9, color: '#11694a' });
    }
    const trilho = [
      new k.T.CatmullRomCurve3(
        fio(-1).map((p) => k.vec(...p)),
        false,
        'centripetal',
      ),
      new k.T.CatmullRomCurve3(
        fio(1).map((p) => k.vec(...p)),
        false,
        'centripetal',
      ),
    ];
    const N = 6,
      eletrons = k.dots(Array(2 * N).fill([0, 0, 0]), 2.9, '#2f6bff', { look: 'glow' });
    eletrons.visible = liga;
    if (liga)
      for (const s of [-1, 1])
        k.label(s * sentido < 0 ? 'e⁻ ↑' : 'e⁻ ↓', [s * (X + 27), 0, 128], { size: 10, color: '#1d4fd0' });
    return (t) => {
      const fase = liga ? t * 0.16 : 0;
      pontos.place(
        ions.map(({ s, anodo, f, y, z }) => {
          const u = (f + fase) % 1,
            // Do eletrodo para a ponte no ânodo; o contrário no cátodo.
            x = anodo ? u : 1 - u;
          return [s * (X + 1 - 20 * x), y * (0.3 + 0.7 * x), z];
        }),
      );
      if (!liga) return;
      const passeio = (u, i) => {
        const s = i < N ? -1 : 1,
          sobe = s * sentido < 0,
          d = sobe ? u : 1 - u;
        return trilho[i < N ? 0 : 1].getPoint(d).toArray();
      };
      eletrons.place(Array.from({ length: 2 * N }, (_, i) => passeio(((i % N) / N + t * 0.22) % 1, i)));
      for (const [i, rumo] of [sentido, -sentido].entries())
        sais[i].place(
          Array.from({ length: 6 }, (_, j) => {
            const u = (j / 6 + t * 0.07 + i * 0.08) % 1,
              p = U(rumo > 0 ? u : 1 - u);
            return [p[0], i ? 2 : -2, p[2]];
          }),
        );
    };
  },
};

// Cátodo e ânodo: [gás, elétrons por molécula, semirreação, cor da solução no tubo].
const BANHOS = {
  h2so4: [
    'Água com H₂SO₄ diluído',
    ['H₂', 2, '2 H⁺ + 2 e⁻ → H₂', '#9fd0ea'],
    ['O₂', 4, '2 H₂O → O₂ + 4 H⁺ + 4 e⁻', '#9fd0ea'],
    '#9fd0ea',
  ],
  brom: [
    'Na₂SO₄ com azul de bromotimol',
    ['H₂', 2, '2 H₂O + 2 e⁻ → H₂ + 2 OH⁻', '#2c67d6'],
    ['O₂', 4, '2 H₂O → O₂ + 4 H⁺ + 4 e⁻', '#f2c91f'],
    '#5cb548',
  ],
  nacl: [
    'NaCl concentrado',
    ['H₂', 2, '2 H₂O + 2 e⁻ → H₂ + 2 OH⁻', '#9fd0ea'],
    ['Cl₂', 2, '2 Cl⁻ → Cl₂ + 2 e⁻', '#bcd9a8'],
    '#9fd0ea',
  ],
};
const eletrolise = {
  id: 'qui-eletrolise',
  name: 'Eletrólise',
  words: 'voltâmetro de hofmann água hidrogênio oxigênio faraday corrente ânodo cátodo cloro gás eletroquímica',
  icon: 'M5 3v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V3M9 3v10h6V3M5 3h4M15 3h4M7 8h.01M17 6h.01M17 10h.01M4 21h5M15 21h5M17.500 19.500v3',
  size: 80,
  params: [
    { key: 'banho', label: 'Solução', options: Object.entries(BANHOS).map(([id, v]) => [id, v[0]]), value: 'h2so4' },
    { key: 'i', label: 'Corrente', unit: 'A', min: 0, max: 0.25, step: 0.01, value: 0.2 },
    { key: 'min', label: 'Tempo', unit: 'min', min: 0, max: 30, step: 1, value: 20 },
  ],
  readings({ banho, i, min: m }) {
    const [, cat, an] = BANHOS[banho],
      mol = (i * m * 60) / 96485.33,
      mL = (z) => num((mol / z) * 24465) + ' mL';
    return [
      ['Carga', num(i * m * 60) + ' C'],
      [`${cat[0]} no cátodo (−)`, mL(cat[1])],
      [`${an[0]} no ânodo (+)`, mL(an[1])],
      ['Cátodo', cat[2]],
      ['Ânodo', an[2]],
    ];
  },
  model:
    'Faraday: n = i·t/(z·F). Gás ideal seco a 25 °C e 1 atm (24,5 L/mol), rendimento de 100 % e gás dissolvido desprezado.',
  build(k, { banho, i, min: m }) {
    const [, cat, an, neutra] = BANHOS[banho],
      F = 96485.33,
      mL = (z) => ((i * m * 60) / F / z) * 24465,
      X = 40,
      r = 9.5,
      topo = 160,
      porMl = 1.72;
    k.box(150, 70, 5, palette.dark, { at: [0, 8, 2.5] });
    k.rod([0, 34, 5], [0, 34, 178], 2.4, palette.steel, { look: 'metal' });
    k.rod([-X, 34, 122], [X, 34, 122], 1.8, palette.steel, { look: 'metal' });
    for (const x of [-X, X]) {
      k.rod([x, 34, 122], [x, r + 1, 122], 1.6, palette.steel, { look: 'metal' });
      k.torus(r + 1.4, 1.4, palette.steel, { at: [x, 0, 122], look: 'metal' });
    }
    // Reservatório central ligado aos dois tubos.
    const centro = k.group([0, 0, 47]),
      perfil = [[4, 0], [4, 98], ...bojo(22, 121, 5, 12, 14), [12, 144], [13.5, 146]],
      dentro = vaso(k, perfil, { to: centro, parede: 0.9, sides: 36 });
    const inicio = 117,
      v0 = volumeAte(dentro, inicio),
      unidade = PI * (r - 0.9) ** 2 * porMl,
      nivel = alturaDe(dentro, v0 + (mL(cat[1]) + mL(an[1])) * unidade);
    liquido(k, dentro, 0, nivel, neutra, { to: centro, sides: 36, opacity: 0.75 });
    vidro(k.cylinder(4, 2 * X - 2 * r + 4, COR_VIDRO, { axis: 'x', open: true, look: 'glass', at: [0, 0, 50] }), 0.15);
    const cano = k.cylinder(3.2, 2 * X - 2 * r + 2, neutra, { axis: 'x', at: [0, 0, 50], opacity: 0.75 });
    cano.material.depthWrite = true;
    const bolhas = [];
    const sorte = sorteio(9);
    for (const [x, [gas, z, , cor], sinal] of [
      [-X, cat, '−'],
      [X, an, '+'],
    ]) {
      const g = k.group([x, 0, 38]),
        H = topo - 38,
        tubo = [
          [0, 0],
          [7, 0],
          [r, 3],
          [r, H - 5],
          [7, H - 1],
          [2.4, H + 2],
          [2.4, H + 12],
        ],
        oco = tubo.map(([a, b]) => [max(0, a - 0.9), max(b, 0.9)]);
      vidro(k.lathe(tubo, COR_VIDRO, { look: 'glass', to: g, sides: 36 }), 0.12);
      const fim = H - 5,
        altura = fim - mL(z) * porMl;
      liquido(k, oco, 1, altura, cor, { to: g, sides: 36, opacity: 0.62 });
      if (gas === 'Cl₂' && mL(z) > 0.2) {
        const nuvem = k.cylinder(r - 1.2, fim - altura - 0.6, '#cfe08a', {
          at: [0, 0, (fim + altura) / 2],
          opacity: 0.5,
          to: g,
        });
        nuvem.renderOrder = 2;
      }
      const lista = Array.from({ length: 13 }, (_, n) => [
        fim - 5 * n * porMl,
        n && n % 2 === 0 ? String(5 * n) : null,
      ]);
      escala(k, [r, 10], [r, H - 3], lista, { to: g, arco: 1.9, letra: 6 });
      // Torneira.
      k.cylinder(3.4, 10, '#f3f6fa', { axis: 'x', at: [0, 0, H + 6], to: g });
      k.box(2, 3.4, 11, palette.red, { at: [x < 0 ? -6 : 6, 0, H + 6], to: g });
      // Eletrodo de platina e fio até a fonte.
      k.cylinder(6.2, 4, '#4f5c70', { at: [0, 0, -1], to: g });
      k.rod([0, 0, 0], [0, 0, 10], 0.8, '#aab6c4', { look: 'metal', to: g });
      k.box(7.5, 1, 14, '#c9d2dc', { at: [0, 0, 16], look: 'metal', to: g });
      k.tube(
        [
          [x, 0, 36],
          [x, 0, 26],
          [x * 0.85, -12, 17],
          [x * 0.42, -16, 17],
        ],
        1.4,
        sinal === '+' ? palette.red : palette.black,
      );
      k.label(`${gas}  ${sinal}`, [x, 0, topo + 24], { size: 12, color: sinal === '+' ? '#a82420' : '#1d3a8f' });
      if (i > 0 && m < 30)
        for (let n = 0; n < (z === 2 ? 16 : 8); n++)
          bolhas.push([x, (sorte() - 0.5) * 11, (sorte() - 0.5) * 9, sorte(), 38 + altura - 2]);
    }
    k.box(38, 24, 24, '#e7edf4', { at: [0, -16, 17], round: 3 });
    k.panel(
      28,
      12,
      (ctx, w, h) => {
        ctx.fillStyle = '#16301f';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#9ff0b4';
        ctx.font = `700 ${h * 0.66}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(i.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) + ' A', w / 2, h * 0.55, w * 0.9);
      },
      { at: [0, -28.5, 18] },
    );
    if (!bolhas.length) return;
    const sobe = k.dots(
      bolhas.map(() => [0, 0, 0]),
      1.1,
      '#ffffff',
    );
    const ritmo = 0.25 + i * 2;
    return (t) =>
      sobe.place(
        bolhas.map(([x, dx, y, f, alto]) => {
          const u = (f + t * ritmo) % 1;
          return [x + dx * (0.6 + 0.4 * u), y, 56 + max(0, alto - 56) * u];
        }),
      );
  },
};

const suave = (t) => t * t * (3 - 2 * t);
/** Energia (kJ/mol) ao longo da coordenada de reação, de 0 a 1. */
const perfilEnergia = (u, Ea, dH) =>
  u < 0.5 ? Ea * suave(clamp((u - 0.16) / 0.34)) : dH + (Ea - dH) * suave(clamp((0.84 - u) / 0.34));
/** A barreira nunca fica abaixo do mais alto entre reagentes e produtos. */
const barreiras = ({ Ea, dH, cat }) => {
  const piso = max(0, dH) + 5,
    semCat = max(Ea, piso);
  return [semCat, max(semCat * (1 - cat / 100), piso)];
};
const energia = {
  id: 'qui-energia',
  name: 'Diagrama de energia',
  words:
    'energia de ativação catalisador entalpia exotérmica endotérmica cinética arrhenius complexo ativado estado de transição',
  icon: 'M3 21V3M3 21h18M5 14h3c3 0 3-9 5-9s2 13 5 13h3M8 14c4 0 3-4 5-4',
  size: 90,
  params: [
    { key: 'Ea', label: 'Energia de ativação', unit: 'kJ/mol', min: 20, max: 150, step: 1, value: 100 },
    { key: 'dH', label: 'ΔH da reação', unit: 'kJ/mol', min: -80, max: 80, step: 1, value: -45 },
    { key: 'ver', label: 'Mostrar catalisador', value: true },
    {
      key: 'cat',
      label: 'Redução da barreira',
      unit: '%',
      min: 0,
      max: 70,
      step: 1,
      value: 40,
      when: ({ ver }) => ver,
    },
    { key: 'T', label: 'Temperatura', unit: '°C', min: 0, max: 200, step: 1, value: 25 },
  ],
  readings(v) {
    const [a, b] = barreiras(v),
      { dH } = v;
    return [
      ['Tipo', dH < 0 ? 'exotérmica' : dH > 0 ? 'endotérmica' : 'atérmica'],
      ['Ea direta', num(a) + (v.ver ? ` → ${num(b)}` : '') + ' kJ/mol'],
      ['Ea inversa', num(a - dH) + (v.ver ? ` → ${num(b - dH)}` : '') + ' kJ/mol'],
      ...(v.ver
        ? [['Aumento da velocidade', num(Math.exp(((a - b) * 1000) / (8.314462 * (v.T + 273.15))), 2) + ' vezes']]
        : []),
    ];
  },
  model: (v) =>
    'Arrhenius: k = A·e^(−Ea/RT), com o mesmo A nos dois caminhos. O catalisador baixa a barreira e não muda ΔH.' +
    (v.Ea < v.dH + 5 ? ' Aqui a barreira foi elevada para ficar acima dos produtos.' : ''),
  build(k, v) {
    const { dH, ver } = v,
      [Ea, Ecat] = barreiras(v),
      W = 190,
      zero = 66,
      f = 0.68,
      X = (u) => (u - 0.5) * W,
      Z = (E) => zero + E * f;
    const trilha = (E, y, cor, topo) => {
      const linha = Array.from({ length: 81 }, (_, i) => [X(i / 80), Z(perfilEnergia(i / 80, E, dH))]);
      k.prism([[X(0), 0], ...linha, [X(1), 0]], 20, cor, { plane: 'xz', at: [0, y, 0] });
      k.tube(
        linha.map(([x, z]) => [x, y, z + 0.3]),
        1.7,
        topo,
      );
      const bola = k.sphere(6.5, palette.orange);
      return (t) => {
        const u = t % 1;
        bola.position.set(X(u), y, Z(perfilEnergia(u, E, dH)) + 7.8);
      };
    };
    const rolar = [trilha(Ea, 13, '#b9c6f3', palette.blue)];
    if (ver) rolar.push(trilha(Ecat, -13, '#b2dfcb', palette.green));
    const frente = ver ? -25 : 1.5;
    // Cotas na face da frente.
    const cota = (x, a, b, cor, y) => abs(b - a) * f > 3 && k.arrow([x, y, Z(a)], [x, y, Z(b)], cor, { r: 1.1 });
    const linha = (x0, x1, E, y) =>
      k.line(
        [
          [x0, y, Z(E)],
          [x1, y, Z(E)],
        ],
        '#5b6a82',
        { dashed: true },
      );
    linha(X(0), X(1) + 14, 0, frente);
    cota(X(1) + 8, 0, dH, palette.red, frente);
    k.label(
      `ΔH ${dH > 0 ? '+' : dH < 0 ? '−' : ''}${num(abs(dH))}`,
      [X(1) + 14, frente, Z(dH / 2) + (abs(dH) < 25 ? 18 : 0)],
      { size: 10, color: '#a82420' },
    );
    cota(X(0.5), 0, Ea, palette.blue, 1.5);
    k.label(`Ea ${num(Ea)}`, [X(0.5), 13, Z(Ea) + 26], { size: 11, color: '#1d3a8f' });
    if (ver) {
      cota(X(0.5), 0, Ecat, palette.green, frente);
      k.label(`Ea cat. ${num(Ecat)}`, [X(0.5), frente, Z(0) - 14], { size: 10, color: '#11694a' });
    }
    k.label('Reagentes', [X(0.1), frente, 22], { size: 10 });
    k.label('Produtos', [X(0.9), frente, dH < -55 ? 5 : 22 + min(0, dH) * 0.2], { size: 10 });
    return (t) => rolar.forEach((r, i) => r(t * (i ? 0.26 : 0.16) + (i ? 0.1 : 0.08)));
  },
};

// ───────────── Cenas ─────────────

const cenas = [
  {
    id: 'qui-cena-vsepr',
    name: 'Pares isolados fecham ligações',
    hint: 'Geometria molecular e repulsão',
    build({ part, pin, step }) {
      const base = { lift: -50, size: 100 },
        a = part('qui-vsepr', { ...base, x: -175, params: { forma: 'ax4' }, name: 'Metano' }),
        b = part('qui-vsepr', { ...base, x: 0, params: { forma: 'ax3e', pares: false }, name: 'Amônia' }),
        c = part('qui-vsepr', { ...base, x: 175, params: { forma: 'ax2e2', pares: false }, name: 'Água' });
      const geral = { turn: -14, tilt: 74, zoom: 110 };
      pin('CH₄ · 0 pares', a, [0, 0, 27], [-30, -90], '#4053bb', [0]);
      pin('NH₃ · 1 par', b, [0, 0, 29], [0, -90], '#4053bb', [0]);
      pin('H₂O · 2 pares', c, [0, 0, 42], [30, -90], '#4053bb', [0]);
      step('Três moléculas', geral, [], {
        badge: 'CH₄ · NH₃ · H₂O',
        note: 'Compare as três moléculas inteiras: cada átomo central tem quatro regiões eletrônicas.',
      });
      step(
        'Pares isolados visíveis',
        { turn: -14, tilt: 74, zoom: 110 },
        [
          [b, { pares: true }],
          [c, { pares: true }],
        ],
        {
          focus: [a, b, c],
          badge: 'NH₃: 1 par · H₂O: 2 pares',
          note: 'Nos modelos de amônia e água, os pares isolados aparecem ao redor do átomo central.',
        },
      );
      step(
        'Ângulos menores',
        { turn: -20, tilt: 65, zoom: 150, pan: [0, -0.08] },
        [
          [b, { pares: true }],
          [c, { pares: true }],
        ],
        {
          focus: [a, b, c],
          badge: 'AX₄ · AX₃E · AX₂E₂',
          note: 'Observe as formas: tetraédrica, piramidal e angular. O modelo não mede ângulos.',
        },
      );
    },
  },
  {
    id: 'qui-cena-ligacoes',
    name: 'Ordens de ligação no carbono',
    hint: 'Simples, dupla e tripla',
    build({ part, pin, step }) {
      const base = { size: 130 },
        a = part('qui-molecula', { ...base, x: -205, params: { mol: 'etano', fixa: true }, name: 'Etano' }),
        b = part('qui-molecula', { ...base, x: 0, params: { mol: 'etileno', fixa: true }, name: 'Etileno' }),
        c = part('qui-molecula', {
          ...base,
          x: 205,
          params: { mol: 'acetileno', fixa: true },
          name: 'Acetileno',
        });
      const geral = { turn: -18, tilt: 70, zoom: 105 };
      pin('Ligação simples', a, [0, 0, 45], [0, -70], '#4053bb', [0]);
      pin('Ligação dupla', b, [0, 0, 48], [0, -70], '#4053bb', [0]);
      pin('Ligação tripla', c, [0, 0, 14], [0, -80], '#4053bb', [0]);
      step('Bola e bastão', geral, [], {
        focus: [a, b, c],
        badge: '1,54 Å · 1,34 Å · 1,20 Å',
        note: 'Compare átomos e conectividade: C–C mede 1,54 Å, C=C 1,34 Å e C≡C 1,20 Å.',
      });
      step(
        'Ligações em palitos',
        { turn: -18, tilt: 70, zoom: 105 },
        [
          [a, { modelo: 'palito' }],
          [b, { modelo: 'palito' }],
          [c, { modelo: 'palito' }],
        ],
        {
          focus: [a, b, c],
          badge: '1,54 Å · 1,34 Å · 1,20 Å',
          note: 'Acompanhe a ligação entre os dois carbonos: um, dois e três bastões.',
        },
      );
      step(
        'Volume dos átomos',
        { turn: -18, tilt: 70, zoom: 105 },
        [
          [a, { modelo: 'cheio' }],
          [b, { modelo: 'cheio' }],
          [c, { modelo: 'cheio' }],
        ],
        {
          focus: [a, b, c],
          badge: 'Modelo de espaço preenchido',
          note: 'As esferas mostram o volume relativo dos átomos e deixam as ligações menos visíveis.',
        },
      );
    },
  },
  {
    id: 'qui-cena-empacotamento',
    name: 'Átomos ocupam a célula metálica',
    hint: 'Comparar três redes cristalinas',
    build({ part, step }) {
      const base = { lift: -50 },
        a = part('qui-celula', { ...base, x: -165, params: { rede: 'cs' }, name: 'Cúbica simples' }),
        b = part('qui-celula', { ...base, x: 0, params: { rede: 'ccc' }, name: 'CCC' }),
        c = part('qui-celula', { ...base, x: 165, params: { rede: 'cfc' }, name: 'CFC' });
      const geral = { turn: -28, tilt: 68, zoom: 105 };
      const todos = (p) => [a, b, c].map((o) => [o, p]);
      step('Átomos na célula', geral, todos({ modo: 'bola' }), {
        focus: [a, b, c],
        badge: '1 · 2 · 4 átomos/célula',
        note: 'CS tem 1 átomo; CCC, 2; CFC, 4. No modo bola, localize os átomos nos vértices e no interior.',
      });
      step('Frações ocupadas', { turn: -28, tilt: 68, zoom: 105 }, todos({ modo: 'corte' }), {
        focus: [a, b, c],
        badge: '52,4% · 68% · 74%',
        note: 'Compare o volume das esferas dentro das três células; os valores estão no cartão.',
      });
      step('Repetição no cristal', { turn: -28, tilt: 68, zoom: 105 }, todos({ n: 2 }), {
        focus: [a, b, c],
        badge: 'Repetição 2 × 2 × 2',
        note: 'Veja como as células se repetem em todas as direções para formar o cristal.',
      });
    },
  },
  {
    id: 'qui-cena-titulacao',
    name: 'Quando a titulação muda de cor',
    hint: 'Ponto final com fenolftaleína',
    build({ part, pin, step }) {
      const a = part('qui-titulacao', { size: 115, params: { V: 0 } });
      const geral = { turn: -12, tilt: 76, zoom: 100, pan: [0, 0.09] },
        detalhe = { turn: -12, tilt: 76, zoom: 100, pan: [0, 0.09] };
      pin('NaOH', a, [-72, 0, 205], [-70, -30], '#4053bb', [0]);
      pin('HCl + indicador', a, [-72, -10, 24], [-60, 70], '#4053bb', [0]);
      step('Solução e titulante', geral, [], {
        badge: '0 mL · pH 1',
        note: 'Observe o frasco e a escala: a amostra começa ácida, antes da adição de NaOH.',
      });
      step('Antes do ponto final', detalhe, [[a, { V: 24 }]], {
        badge: '24 mL · pH 2,69',
        note: 'No frasco, 24 mL de NaOH ainda deixam a solução ácida e incolor.',
      });
      step('Viragem do indicador', detalhe, [[a, { V: 25.1 }]], {
        badge: '25,1 mL · pH 10,3',
        note: 'Compare com a etapa anterior: 25,1 mL deixam a amostra rosa e básica.',
      });
      step('Base em excesso', detalhe, [[a, { V: 40 }]], {
        badge: '40 mL · pH 12,4',
        note: 'A escala e a amostra mostram o efeito do excesso: 40 mL, pH 12,4 e cor rosa.',
      });
    },
  },
  {
    id: 'qui-cena-daniell',
    name: 'Como a pilha Daniell funciona',
    hint: 'Elétrons e ponte salina',
    build({ part, step }) {
      const a = part('qui-pilha', { size: 125, lift: -125, params: { ponte: false } });
      const geral = { turn: -10, tilt: 74, zoom: 105 },
        detalhe = { turn: -10, tilt: 74, zoom: 105 };
      step('Duas semicélulas', geral, [], {
        badge: 'Ponte ausente · 0 V',
        note: 'Localize os dois eletrodos e as soluções: zinco à esquerda, cobre à direita.',
      });
      step('Ponte salina conecta', detalhe, [[a, { ponte: true }]], {
        badge: 'E = 1,10 V · Zn → Zn²⁺ + 2 e⁻',
        note: 'A ponte agora liga as soluções. A leitura da pilha passa de circuito aberto a 1,10 V.',
      });
      step('Concentração dos íons', detalhe, [[a, { ponte: true, cDir: 0.01 }]], {
        badge: '0,01 mol/L · E = 1,04 V',
        note: 'A solução de cobre fica mais diluída; confira a concentração e a tensão no visor.',
      });
    },
  },
  {
    id: 'qui-cena-estados',
    name: 'Estados físicos da água',
    hint: 'Temperatura altera o estado',
    build({ part, pin, step }) {
      const base = { lift: -60 },
        a = part('qui-estados', { ...base, x: -150, params: { T: -20 }, name: 'Gelo' }),
        b = part('qui-estados', { ...base, x: 0, params: { T: 25 }, name: 'Água líquida' }),
        c = part('qui-estados', { ...base, x: 150, params: { T: 120 }, name: 'Vapor' });
      const geral = { turn: -16, tilt: 74, zoom: 105 },
        detalhe = { turn: -16, tilt: 74, zoom: 150 };
      pin('Sólido', a, [0, 0, 112], [0, -50], '#4053bb', [0]);
      pin('Líquido', b, [0, 0, 112], [0, -50], '#4053bb', [0]);
      pin('Gasoso', c, [0, 0, 112], [0, -50], '#4053bb', [0]);
      step('Três temperaturas', geral, [], {
        badge: 'Sólido · líquido · gasoso',
        note: 'Compare os três recipientes: partículas ordenadas, próximas e bem afastadas.',
      });
      step('Gelo a −20 °C', detalhe, [], {
        focus: [a],
        badge: '−20 °C · sólido',
        note: 'No recipiente à esquerda, as moléculas ficam próximas e ordenadas: é gelo.',
      });
      step('Água a 25 °C', detalhe, [], {
        focus: [b],
        badge: '25 °C · líquido',
        note: 'No recipiente central, as moléculas próximas mudam de posição: é água líquida.',
      });
      step('Vapor a 120 °C', detalhe, [], {
        focus: [c],
        badge: '120 °C · vapor',
        note: 'No recipiente à direita, as moléculas estão afastadas: é vapor de água.',
      });
    },
  },
];

export default {
  id: 'quimica',
  name: 'Química',
  icon: erlenmeyer.icon,
  groups: [
    { name: 'Estrutura da matéria', parts: [atomo, orbital, estados] },
    { name: 'Moléculas e sólidos', parts: [molecula, vsepr, celula, carbono] },
    { name: 'Vidraria', parts: [bequer, erlenmeyer, medida, funil, bunsen, destilacao] },
    { name: 'Soluções e reações', parts: [escalaPh, titulacao, pilha, eletrolise, energia] },
  ],
  scenes: cenas,
};
