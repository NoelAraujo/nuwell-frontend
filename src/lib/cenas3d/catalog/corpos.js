import { palette } from './kit.js';
import { T } from '../three.js';

/**
 * Corpos do bloco `movimento` em 3D. Cada um nasce virado para +X, com o centro na origem do grupo.
 * `apoio`: do centro ao chão. `rolar(s)`: gira rodas, bola e patas conforme a distância percorrida.
 */
const PNEU = '#20242c';

/** Bola de futebol exata: a face atingida pela direção num icosaedro truncado diz se o ponto é gomo preto. */
let couro = null;
function texturaDaBola() {
  if (couro) return couro;
  const f = (1 + Math.sqrt(5)) / 2;
  const pontas = [];
  for (const a of [-1, 1]) for (const b of [-f, f]) pontas.push([0, a, b], [a, b, 0], [b, 0, a]);
  const unidade = (v) => v.map((c) => c / Math.hypot(...v));
  const pentagonos = pontas.map(unidade);
  const hexagonos = [];
  for (let i = 0; i < 12; i++)
    for (let j = i + 1; j < 12; j++)
      for (let l = j + 1; l < 12; l++) {
        const perto = (a, b) => Math.hypot(...pontas[a].map((c, n) => c - pontas[b][n])) < 2.01;
        if (perto(i, j) && perto(j, l) && perto(i, l))
          hexagonos.push(unidade(pontas[i].map((c, n) => c + pontas[j][n] + pontas[l][n])));
      }
  const faces = [...pentagonos.map((n) => [n, 0.9393, true]), ...hexagonos.map((n) => [n, 0.915, false])];
  const [W, H] = [512, 256];
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(W, H);
  for (let y = 0, i = 0; y < H; y++) {
    const lat = (Math.PI * (y + 0.5)) / H;
    for (let x = 0; x < W; x++, i += 4) {
      const lon = (2 * Math.PI * (x + 0.5)) / W;
      const d = [Math.sin(lat) * Math.cos(lon), Math.cos(lat), Math.sin(lat) * Math.sin(lon)];
      let [maior, segundo, preto] = [-1, -1, false];
      for (const [n, h, p] of faces) {
        const v = (d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) / h;
        if (v > maior) [segundo, maior, preto] = [maior, v, p];
        else if (v > segundo) segundo = v;
      }
      const tom = preto ? 38 : maior - segundo < 0.012 ? 150 : 246;
      img.data.set([tom, tom, tom + (preto ? 8 : 2), 255], i);
    }
  }
  ctx.putImageData(img, 0, 0);
  couro = new T.CanvasTexture(canvas);
  couro.colorSpace = T.SRGBColorSpace;
  couro.anisotropy = 4;
  // Compartilhada por todas as bolas: quem libera a peça não pode levá-la junto.
  couro.dispose = () => {};
  return couro;
}

const lustroso = (no, roughness = 0.28) => {
  no.material.roughness = roughness;
  no.material.bumpMap = null;
  no.material.envMapIntensity = 0.7;
  return no;
};

const MODELOS = {
  esfera(k, to, cor) {
    lustroso(k.sphere(10, cor, { to }));
    return { apoio: 10 };
  },
  bola(k, to) {
    const bola = lustroso(k.sphere(10, '#ffffff', { to }), 0.42);
    bola.material.map = texturaDaBola();
    return { apoio: 10, rolar: (s) => (bola.rotation.y = s / 10) };
  },
  carrinho(k, to, cor) {
    lustroso(k.box(42, 19, 8, cor, { to, at: [0, 0, -0.5], round: 3 }));
    k.box(23, 16.5, 8, palette.black, { to, at: [-2, 0, 6.2], round: 2.6 }).material.roughness = 0.18;
    lustroso(k.box(18, 15.5, 1.8, cor, { to, at: [-2.4, 0, 10.4], round: 0.9 }));
    for (const x of [-9, 0, 6.8]) k.box(1.3, 16.9, 7, cor, { to, at: [x, 0, 6.2], round: 0.4 });
    k.box(43, 17, 2, '#39424f', { to, at: [0, 0, -4], round: 0.8 });
    for (const y of [-6.2, 6.2]) {
      k.box(1, 3.6, 2.2, '#fff3c4', { to, at: [20.8, y, 0.6], look: 'glow', round: 0.4 });
      k.box(1, 3.6, 1.8, '#e5484d', { to, at: [-20.8, y, 0.6], look: 'glow', round: 0.4 });
    }
    const rodas = [];
    for (const x of [-12.5, 12.5])
      for (const y of [-9, 9]) {
        const roda = k.group([x, y, -4.5], to);
        k.cylinder(5.5, 4, PNEU, { to: roda, axis: 'y' });
        const fora = Math.sign(y) * 2.1;
        k.cylinder(3.4, 0.7, '#d5dbe3', { to: roda, axis: 'y', at: [0, fora, 0], look: 'metal' });
        for (const a of [0, Math.PI / 2]) {
          const raio = k.box(6, 0.5, 1, '#7b8595', { to: roda, at: [0, fora + Math.sign(y) * 0.4, 0], round: 0.2 });
          raio.rotation.y = a;
        }
        rodas.push(roda);
      }
    return { apoio: 10, rolar: (s) => rodas.forEach((r) => (r.rotation.y = s / 5.5)) };
  },
  caixa(k, to, cor) {
    const moldura = '#' + new T.Color(cor).lerp(new T.Color('#0b1220'), 0.38).getHexString();
    k.box(21, 21, 21, cor, { to, round: 1.2 });
    for (const [a, b] of [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ]) {
      k.box(22.4, 2.6, 2.6, moldura, { to, at: [0, a * 9.9, b * 9.9], round: 0.6, opacity: 1 });
      k.box(2.6, 22.4, 2.6, moldura, { to, at: [a * 9.9, 0, b * 9.9], round: 0.6 });
      k.box(2.6, 2.6, 22.4, moldura, { to, at: [a * 9.9, b * 9.9, 0], round: 0.6 });
    }
    return { apoio: 11.2 };
  },
  foguete(k, to, cor, { impulso }) {
    const corpo = k.group(undefined, to);
    corpo.rotation.y = Math.PI / 2;
    lustroso(
      k.lathe(
        [
          [0, -17],
          [4.4, -17],
          [5.6, -12],
          [6, -2],
          [5.6, 7],
          [4.4, 13],
        ],
        '#aeb9c8',
        { to: corpo },
      ),
    );
    lustroso(
      k.lathe(
        [
          [4.45, 12.8],
          [3.1, 17],
          [1.5, 20.5],
          [0, 22.5],
        ],
        cor,
        { to: corpo },
      ),
    );
    k.torus(5.75, 0.55, cor, { to: corpo, at: [0, 0, -8] });
    k.cylinder(3.2, 3, '#4a5563', { to: corpo, at: [0, 0, -18], top: 2.4, look: 'metal' });
    for (let i = 0; i < 4; i++) {
      const eixo = k.group(undefined, corpo);
      eixo.rotation.z = (i * Math.PI) / 2 + Math.PI / 4;
      k.prism(
        [
          [4.6, -8],
          [11.5, -16],
          [11.5, -20.5],
          [4.2, -16.5],
        ],
        1.1,
        cor,
        { to: eixo, plane: 'xz' },
      );
    }
    k.sphere(2.4, '#8ed0f2', { to, at: [5, -4.6, 0], look: 'metal' });
    if (!impulso) return { apoio: 12 };
    const chama = k.cone(3, 14, '#f2762e', { to, at: [-26, 0, 0], axis: 'x', look: 'glow', opacity: 0.85 });
    chama.rotation.z = Math.PI;
    const miolo = k.cone(1.7, 8, '#ffe08a', { to, at: [-23, 0, 0], axis: 'x', look: 'glow' });
    miolo.rotation.z = Math.PI;
    return { apoio: 12, rolar: (s) => (chama.scale.x = 1 + 0.12 * Math.sin(s * 0.9) + 0.08 * Math.sin(s * 2.3)) };
  },
  satelite(k, to, cor) {
    k.box(13, 13, 13, '#e3b341', { to, look: 'metal', round: 1.2 });
    lustroso(k.box(13.6, 5, 13.6, cor, { to, round: 0.8 }));
    for (const y of [-1, 1]) {
      k.rod([0, y * 6, 0], [0, y * 11, 0], 0.8, palette.steel, { to, look: 'metal' });
      k.box(12, 24, 0.9, '#24457f', { to, at: [0, y * 23, 0], round: 0.3 }).material.roughness = 0.3;
      for (let i = 0; i < 4; i++) k.box(12.2, 0.4, 1.1, '#9fb2cf', { to, at: [0, y * (14 + i * 6), 0], round: 0.1 });
      k.box(0.4, 24, 1.1, '#9fb2cf', { to, at: [0, y * 23, 0], round: 0.1 });
    }
    k.rod([6, 0, 0], [10, 0, 0], 0.7, palette.steel, { to, look: 'metal' });
    const prato = k.lathe(
      [
        [0, 0],
        [3, 0.8],
        [5.4, 2.8],
      ],
      '#e8ecf1',
      { to, at: [9, 0, 0] },
    );
    prato.rotation.y = Math.PI / 2;
    return { apoio: 12 };
  },
  disco(k, to, cor) {
    lustroso(
      k.lathe(
        [
          [0, -2.5],
          [12, -2.5],
          [13, -1.5],
          [13, 1.5],
          [12, 2.5],
          [0, 2.5],
        ],
        cor,
        { to },
      ),
    );
    k.torus(8.5, 0.5, '#ffffff', { to, at: [0, 0, 2.4] });
    return { apoio: 2.6 };
  },
  barata(k, to) {
    const casca = lustroso(k.sphere(1, '#8a4b1f', { to, at: [-3, 0, 0] }), 0.3);
    casca.scale.set(15, 8, 5);
    k.rod([-17, 0, 1.6], [9, 0, 4.4], 0.35, '#5b2f12', { to });
    lustroso(k.sphere(1, '#6f3a17', { to, at: [9, 0, 0.6] })).scale.set(5, 7, 4);
    lustroso(k.sphere(3.8, '#5b2f12', { to, at: [14.5, 0, -0.2] }));
    const patas = [];
    for (const lado of [-1, 1]) {
      k.sphere(0.8, '#ffffff', { to, at: [17, lado * 2, 1.2] });
      k.tube(
        [
          [16, lado * 1.6, 1.6],
          [23, lado * 5, 6],
          [31, lado * 9, 5],
        ],
        0.32,
        '#6f3a17',
        { to },
      );
      [-10, -2, 6].forEach((x, i) => {
        const pata = k.group([x, lado * 5, -1], to);
        k.tube(
          [
            [0, 0, 0],
            [(i - 1) * 3, lado * 6, 1.5],
            [(i - 1) * 6, lado * 11, -5.6],
          ],
          0.6,
          '#6f3a17',
          { to: pata },
        );
        patas.push([pata, (i + (lado > 0 ? 0 : 1)) * Math.PI]);
      });
    }
    return { apoio: 6.8, rolar: (s) => patas.forEach(([p, fase]) => (p.rotation.z = 0.28 * Math.sin(s / 3 + fase))) };
  },
};

export const NOMES_DOS_CORPOS = [
  ['esfera', 'Esfera'],
  ['bola', 'Bola'],
  ['carrinho', 'Carrinho'],
  ['barata', 'Barata'],
  ['foguete', 'Foguete'],
  ['caixa', 'Caixa'],
  ['satelite', 'Satélite'],
  ['disco', 'Disco'],
];

export function criarCorpo(k, tipo, cor, { impulso = false, fantasma = 0 } = {}) {
  const no = k.group();
  const { apoio, rolar = () => {} } = MODELOS[tipo](k, no, cor, { impulso });
  if (fantasma)
    no.traverse((parte) => {
      if (!parte.isMesh) return;
      parte.castShadow = false;
      Object.assign(parte.material, { transparent: true, opacity: fantasma, depthWrite: false });
    });
  return { no, apoio, rolar };
}
