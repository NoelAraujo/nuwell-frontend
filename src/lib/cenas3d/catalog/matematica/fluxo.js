import { palette } from '../kit.js';

const { cos, max, min, PI, sin, sqrt } = Math;
const VOLTA = PI * 2;
const ESPUMA = '#eaf8ff';

/** Sorteio fixo: cada partícula refaz sempre o mesmo caminho, e a peça nasce igual em toda etapa. */
const sorteio = (i, canal) => {
  const v = sin(i * 121.345 + canal * 37.7 + 2) * 12841.67;
  return v - Math.floor(v);
};

/** Muitas cópias de uma geometria, cada uma com lugar, tamanho e giro próprios. */
function copias(k, geometria, quantidade, cor, opcoes) {
  const { InstancedMesh, Object3D } = k.T;
  const no = new InstancedMesh(geometria, k.material(cor, opcoes), quantidade);
  no.frustumCulled = false;
  k.root.add(no);
  const ajuste = new Object3D();
  return {
    por(i, [x, y, z], escala = 1, girar) {
      ajuste.position.set(x, y, z);
      ajuste.rotation.set(0, 0, 0);
      girar?.(ajuste);
      ajuste.scale.setScalar(max(1e-4, escala));
      ajuste.updateMatrix();
      no.setMatrixAt(i, ajuste.matrix);
    },
    pronto: () => (no.instanceMatrix.needsUpdate = true),
  };
}
const bolinhas = (k, quantidade, cor, opcoes) =>
  copias(k, new k.T.SphereGeometry(1, 10, 7), quantidade, cor, { look: 'glow', ...opcoes });

/**
 * Cada efeito recebe o kit e o fluxo { a, b, r, cor, n(base) } e devolve a função que o desenha no instante t.
 * `a` e `b` são os extremos já no sentido escolhido; `r`, a meia largura.
 */
const EFEITOS = {
  caminho(k, { a, b, r, cor, n }) {
    const em = (p) => a.map((v, i) => v + (b[i] - v) * p + (i === 2 ? 4 * r * p * (1 - p) : 0));
    k.tube(
      Array.from({ length: 33 }, (_, i) => em(i / 32)),
      1.4,
      cor,
      { look: 'glow' },
    );
    for (const p of [a, b]) k.sphere(4, cor, { at: p });
    const quantas = n(6);
    const pontas = copias(k, new k.T.ConeGeometry(4, 10, 16), quantas, cor, { look: 'glow' });
    const [de, para, cima] = [k.vec(), k.vec(), k.vec(0, 1, 0)];
    return (t) => {
      for (let i = 0; i < quantas; i++) {
        const p = (t * 0.25 + i / quantas) % 1;
        de.set(...em(p - 0.01));
        para.set(...em(p + 0.01));
        pontas.por(i, em(p), min(1, 8 * p, 8 * (1 - p)), (o) =>
          o.quaternion.setFromUnitVectors(cima, para.sub(de).normalize()),
        );
      }
      pontas.pronto();
    };
  },
  agua(k, { a, b, r, cor, n }) {
    const queda = (p) => p * (0.3 + 0.7 * p);
    // A lâmina se inclina de a para b e se abre um pouco ao cair.
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const comprimento = Math.hypot(dx, dy) || 1;
    const lateral = [-dy / comprimento, dx / comprimento];
    const lugar = (p, f, frente = 0) => {
      const largura = r * f * (0.8 + 0.25 * p * p);
      return [
        a[0] + dx * sqrt(p) + lateral[0] * largura + (dx / comprimento) * frente,
        a[1] + dy * sqrt(p) + lateral[1] * largura + (dy / comprimento) * frente,
        a[2] + (b[2] - a[2]) * queda(p),
      ];
    };
    const onda = (p, f, t) => 1.6 * sin(12 * p - 7 * t + f * 5) + 0.8 * sin(26 * p - 11 * t + f * 12);
    const folha = k.surface((u, v) => lugar(v, u * 2 - 1), cor, { nu: 24, nv: 30, opacity: 0.78, castShadow: false });
    const poca = k.cylinder(r * 1.5, 2, cor, { at: [b[0], b[1], b[2] + 1], opacity: 0.7, castShadow: false });
    const aneis = [0, 1, 2].map(() =>
      k.torus(r, 0.7, ESPUMA, { at: [b[0], b[1], b[2] + 2.2], look: 'flat', opacity: 0.7 }),
    );
    const [gotas, respingos] = [n(150), n(110)];
    const espuma = bolinhas(k, gotas + respingos, ESPUMA);
    return (t) => {
      folha.place((u, v) => lugar(v, u * 2 - 1, onda(v, u * 2 - 1, t) * v));
      poca.scale.setScalar(1 + 0.01 * sin(t * 3));
      aneis.forEach((anel, i) => {
        const p = (t * 0.45 + i / 3) % 1;
        anel.scale.set(0.8 + p * 0.7, 0.8 + p * 0.7, 1);
        anel.material.opacity = 0.7 * (1 - p);
      });
      for (let i = 0; i < gotas; i++) {
        const p = (t * (0.6 + 0.5 * sorteio(i, 1)) + sorteio(i, 2)) % 1;
        const f = sorteio(i, 3) * 2 - 1;
        espuma.por(i, lugar(p, f, 2 + onda(p, f, t) * p), 0.5 + 0.9 * sorteio(i, 4));
      }
      for (let i = 0; i < respingos; i++) {
        const p = (t * (0.9 + 0.6 * sorteio(i, 5)) + sorteio(i, 6)) % 1;
        const [angulo, forca] = [VOLTA * sorteio(i, 7), sorteio(i, 8)];
        const longe = r * (0.3 + 1.1 * forca * p);
        const z = b[2] + 2 + 4 * p * (1 - p) * r * 0.7 * forca;
        espuma.por(gotas + i, [b[0] + longe * cos(angulo), b[1] + longe * sin(angulo), z], 1.6 * (1 - p));
      }
      espuma.pronto();
    };
  },
  chuva(k, { a, b, r, cor, n }) {
    const quantas = n(140);
    const pares = Array.from({ length: quantas * 2 }, () => [0, 0, 0]);
    const riscos = k.line(pares, cor, { pairs: true });
    const aneis = Array.from({ length: 10 }, () => k.torus(1, 0.12, cor, { look: 'flat', opacity: 0.8 }));
    const lugar = (i) => {
      const [longe, angulo] = [r * sqrt(sorteio(i, 1)), VOLTA * sorteio(i, 2)];
      return [longe * cos(angulo), longe * sin(angulo)];
    };
    return (t) => {
      for (let i = 0; i < quantas; i++) {
        const p = (t * (0.7 + 0.3 * sorteio(i, 3)) + sorteio(i, 4)) % 1;
        const [x, y] = lugar(i);
        for (const [j, q] of [p, min(1, p + 0.06)].entries())
          pares[2 * i + j] = a.map((v, c) => v + (b[c] - v) * q + [x, y, 0][c]);
      }
      riscos.place(pares);
      aneis.forEach((anel, i) => {
        const p = (t * 0.9 + i / aneis.length) % 1;
        const [x, y] = lugar(i + Math.floor(t * 0.9 + i / aneis.length) * 13);
        anel.position.set(b[0] + x, b[1] + y, b[2] + 1);
        anel.scale.set(1 + 7 * p, 1 + 7 * p, 1);
        anel.material.opacity = 0.8 * (1 - p);
      });
    };
  },
  bolhas: (k, fluxo) =>
    particulas(k, fluxo, 46, { look: 'glass', opacity: 0.55 }, (i, p, t, r) => ({
      x: r * (0.8 * (sorteio(i, 2) * 2 - 1) + 0.16 * sin(i + p * 10)),
      y: r * (0.8 * (sorteio(i, 3) * 2 - 1) + 0.16 * cos(i * 2 + p * 8)),
      escala: (1.6 + 3 * sorteio(i, 4)) * (1 + 0.8 * p) * sqrt(sin(PI * p)),
    })),
  brasas: (k, fluxo) =>
    particulas(k, fluxo, 110, {}, (i, p, t, r) => ({
      x: r * ((sorteio(i, 2) * 2 - 1) * (1 - 0.6 * p) + 0.18 * sin(i + 9 * p + t)),
      y: r * ((sorteio(i, 3) * 2 - 1) * (1 - 0.6 * p) + 0.18 * cos(i + 7 * p + t)),
      escala: (0.8 + 1.6 * sorteio(i, 4)) * sin(PI * p),
    })),
  redemoinho: (k, fluxo) =>
    particulas(k, fluxo, 190, {}, (i, p, t, r) => {
      const angulo = 5 * VOLTA * p + 2 * t;
      const longe = r * (0.15 + Math.abs(2 * p - 1)) * (0.8 + 0.2 * sorteio(i, 2));
      return { x: longe * cos(angulo), y: longe * sin(angulo), escala: 0.8 + 1.4 * sorteio(i, 4) };
    }),
  pontos: (k, fluxo) =>
    particulas(k, fluxo, 80, {}, (i, p, t, r) => ({
      x: r * (sorteio(i, 2) * 2 - 1) * sin(PI * p),
      y: r * (sorteio(i, 3) * 2 - 1) * sin(PI * p),
      escala: (1 + 1.8 * sorteio(i, 4)) * sqrt(sin(PI * p)),
    })),
  orbita(k, { a, b, r, cor, n }) {
    const [quantos, rastro] = [n(6), 24];
    const partes = bolinhas(k, quantos * rastro, cor);
    return (t) => {
      for (let i = 0; i < quantos; i++)
        for (let j = 0; j < rastro; j++) {
          const q = max(0, ((t * (0.16 + 0.12 * sorteio(i, 1)) + sorteio(i, 2)) % 1) - 0.005 * j);
          const [longe, angulo] = [r * sin(PI * q), VOLTA * q * 2 + i * 4 + t];
          const eixo = a.map((v, c) => v + (b[c] - v) * q);
          partes.por(
            i * rastro + j,
            [eixo[0] + longe * cos(angulo), eixo[1] + longe * sin(angulo), eixo[2]],
            3.4 * (1 - j / rastro) * min(1, 12 * q),
          );
        }
      partes.pronto();
    };
  },
  pulso(k, { a, b, r, cor, n }) {
    const quantos = n(5);
    const aneis = Array.from({ length: quantos }, () => k.torus(r, 1.4, cor, { look: 'glow', opacity: 0.9 }));
    return (t) =>
      aneis.forEach((anel, i) => {
        const p = (t * 0.3 + i / quantos) % 1;
        anel.position.set(...a.map((v, c) => v + (b[c] - v) * p));
        anel.scale.set(0.45 + 0.55 * p, 0.45 + 0.55 * p, 1);
        anel.material.opacity = 0.9 * sin(PI * p);
      });
  },
};
function particulas(k, { a, b, r, cor, n }, base, opcoes, desvio) {
  const quantas = n(base);
  const partes = bolinhas(k, quantas, cor, opcoes);
  return (t) => {
    for (let i = 0; i < quantas; i++) {
      const p = (t * (0.18 + 0.28 * sorteio(i, 1)) + sorteio(i, 5)) % 1;
      const { x, y, escala } = desvio(i, p, t, r);
      partes.por(i, [a[0] + (b[0] - a[0]) * p + x, a[1] + (b[1] - a[1]) * p + y, a[2] + (b[2] - a[2]) * p], escala);
    }
    partes.pronto();
  };
}

export default {
  id: 'mat-fluxo',
  name: 'Fluxo',
  words: 'água cachoeira chuva bolhas fumaça calor corrente partículas seta caminho vento energia ciclo',
  icon: 'M3 6h11M10 3l4 3-4 3M3 12h16M15 9l4 3-4 3M3 18h9M8 15l4 3-4 3',
  color: palette.water,
  still: 1.8,
  params: [
    {
      key: 'efeito',
      label: 'O que se move',
      value: 'agua',
      options: [
        ['agua', 'Queda de água'],
        ['caminho', 'Setas em um caminho'],
        ['chuva', 'Chuva'],
        ['bolhas', 'Bolhas'],
        ['brasas', 'Brasas ou calor'],
        ['redemoinho', 'Redemoinho'],
        ['orbita', 'Espiral com rastro'],
        ['pulso', 'Anéis em pulso'],
        ['pontos', 'Partículas'],
      ],
    },
    { key: 'altura', label: 'Altura do início', min: 0, max: 200, step: 5, value: 110 },
    { key: 'alcance', label: 'Distância até o fim', min: 0, max: 250, step: 5, value: 25 },
    { key: 'largura', label: 'Largura', min: 5, max: 180, step: 5, value: 60 },
    { key: 'densidade', label: 'Quantidade', unit: '%', min: 10, max: 200, step: 10, value: 100 },
    { key: 'velocidade', label: 'Velocidade', unit: '%', min: 10, max: 300, step: 10, value: 100 },
    { key: 'inverter', label: 'Inverter o sentido', value: false },
  ],
  model: 'Ilustra o sentido e a intensidade de um fluxo. As partículas não resultam de cálculo.',
  build(k, v, o) {
    const [inicio, fim] = [
      [-v.alcance / 2, 0, v.altura],
      [v.alcance / 2, 0, 0],
    ];
    const [a, b] = v.inverter ? [fim, inicio] : [inicio, fim];
    const desenhar = EFEITOS[v.efeito](k, {
      a,
      b,
      r: v.largura / 2,
      cor: o.color,
      n: (base) => max(1, Math.round((base * v.densidade) / 100)),
    });
    return (t) => desenhar((t * v.velocidade) / 100);
  },
};
