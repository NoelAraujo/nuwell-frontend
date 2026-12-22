import { num } from '../kit.js';
import { SEGMENTOS, aparencia, corpo, divisoes, parametrosComuns } from './comuns.js';

const { PI, hypot, sin, cos, sqrt } = Math;
const tamanho = (key, label, value, min = 4, max = 200) => ({ key, label, unit: 'cm', min, max, step: 1, value });
const MEDIDAS =
  'Medidas em centímetros, uma unidade do campo por centímetro. Ao mudar o tamanho geral da peça, os números dos campos não acompanham.';
const SEM_ORGANICO = (v) => !(v.organico > 0);
const eixoZ = (geometria) => geometria.rotateX(PI / 2);

/** Leituras só valem para o sólido exato: com o contorno orgânico ligado, nenhuma é mostrada. */
const exato = (leituras) => (v) => (v.organico > 0 ? [] : leituras(v));
const cm = (valor, expoente) => `${num(valor)} cm${expoente === 2 ? '²' : expoente === 3 ? '³' : ''}`;

/** Volume e área lateral de um tronco de cone de raios `a` (base) e `b` (topo). */
const tronco = (a, b, h) => ({
  volume: (PI * h * (a * a + a * b + b * b)) / 3,
  lateral: PI * (a + b) * hypot(h, a - b),
});

function cilindroOco(k, v, cor) {
  const { raioBase, raioTopo, altura, parede } = v;
  const interno = (r) => Math.max(0.5, r - parede);
  const [ib, it] = [interno(raioBase), interno(raioTopo)];
  const n = SEGMENTOS * 2;
  const casca = (rt, rb) => eixoZ(new k.T.CylinderGeometry(rt, rb, altura, n, 1, true)).translate(0, 0, altura / 2);
  const anel = (ri, ro, z) => new k.T.RingGeometry(ri, ro, n).translate(0, 0, z);
  const visual = { ...aparencia(v), double: true };
  for (const g of [casca(raioTopo, raioBase), casca(it, ib), anel(ib, raioBase, 0), anel(it, raioTopo, altura)])
    k.mesh(g, cor, visual);
}

const cubo = {
  id: 'for-cubo',
  name: 'Cubo e bloco',
  words: 'cubo bloco caixa paralelepípedo retângulo prisma dado',
  icon: 'M12 3l8 4v10l-8 4-8-4V7zM12 12l8-5M12 12L4 7M12 12v9',
  color: '#6960e8',
  size: 80,
  params: [
    tamanho('largura', 'Largura', 60),
    tamanho('profundidade', 'Profundidade', 60),
    tamanho('altura', 'Altura', 60),
    ...parametrosComuns(),
  ],
  readings: exato(({ largura: l, profundidade: p, altura: a }) => [
    ['Volume', cm(l * p * a, 3)],
    ['Área da superfície', cm(2 * (l * p + l * a + p * a), 2)],
    ['Diagonal', cm(hypot(l, p, a), 1)],
  ]),
  model: `Volume = largura × profundidade × altura. ${MEDIDAS}`,
  build(k, v, o) {
    const g = new k.T.BoxGeometry(v.largura, v.profundidade, v.altura, ...divisoes(v, [1, 1, 1], [12, 12, 12]));
    return corpo(k, g, o.color, v);
  },
};

const esfera = {
  id: 'for-esfera',
  name: 'Esfera',
  words: 'esfera bola globo planeta sólido de revolução',
  icon: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12c0 2 4 3 9 3s9-1 9-3',
  color: '#10aa91',
  size: 80,
  params: [tamanho('raio', 'Raio', 30, 13, 100), ...parametrosComuns()],
  readings: exato(({ raio: r }) => [
    ['Volume', cm((4 / 3) * PI * r ** 3, 3)],
    ['Área da superfície', cm(4 * PI * r * r, 2)],
  ]),
  model: `Volume = 4πr³/3 e área = 4πr². ${MEDIDAS}`,
  build(k, v, o) {
    const [u, w] = divisoes(v, [48, 32], [72, 48]);
    return corpo(k, new k.T.SphereGeometry(v.raio, u, w), o.color, v);
  },
};

const cilindro = {
  id: 'for-cilindro',
  name: 'Cilindro e tubo',
  words: 'cilindro tubo cano lata tronco de cone oco',
  icon: 'M5 6c0-2 3-3 7-3s7 1 7 3-3 3-7 3-7-1-7-3zM5 6v12c0 2 3 3 7 3s7-1 7-3V6',
  color: '#078aca',
  size: 80,
  params: [
    tamanho('raioBase', 'Raio da base', 30, 4, 100),
    tamanho('raioTopo', 'Raio do topo', 30, 0, 100),
    tamanho('altura', 'Altura', 70),
    { key: 'oco', label: 'Tubo oco', value: false, when: SEM_ORGANICO },
    { ...tamanho('parede', 'Espessura da parede', 6, 1, 60), when: (v) => v.oco && SEM_ORGANICO(v) },
    ...parametrosComuns(),
  ],
  readings: exato(({ raioBase: a, raioTopo: b, altura: h, oco, parede }) => {
    const fora = tronco(a, b, h);
    if (!oco)
      return [
        ['Volume', cm(fora.volume, 3)],
        ['Área da superfície', cm(fora.lateral + PI * (a * a + b * b), 2)],
      ];
    const dentro = tronco(Math.max(0.5, a - parede), Math.max(0.5, b - parede), h);
    return [
      ['Volume do material', cm(fora.volume - dentro.volume, 3)],
      ['Capacidade interna', cm(dentro.volume, 3)],
    ];
  }),
  model: `Tronco de cone: V = πh(R² + Rr + r²)/3. No tubo oco, o furo é um tronco com raios menores pela espessura da parede (mínimo 0,5 cm). ${MEDIDAS}`,
  build(k, v, o) {
    if (v.oco && SEM_ORGANICO(v)) return cilindroOco(k, v, o.color);
    const [u, w] = divisoes(v, [SEGMENTOS * 2, 1], [64, 24]);
    return corpo(k, eixoZ(new k.T.CylinderGeometry(v.raioTopo, v.raioBase, v.altura, u, w)), o.color, v);
  },
};

const cone = {
  id: 'for-cone',
  name: 'Cone',
  words: 'cone funil casquinha sorvete',
  icon: 'M12 3L5 18c0 2 3 3 7 3s7-1 7-3zM5 18c0 2 3 3 7 3s7-1 7-3',
  color: '#ff8251',
  size: 80,
  params: [tamanho('raio', 'Raio da base', 30, 4, 100), tamanho('altura', 'Altura', 70), ...parametrosComuns()],
  readings: exato(({ raio: r, altura: h }) => [
    ['Volume', cm((PI * r * r * h) / 3, 3)],
    ['Geratriz', cm(hypot(r, h), 1)],
    ['Área da superfície', cm(PI * r * (r + hypot(r, h)), 2)],
  ]),
  model: `Volume = πr²h/3 e área = πr(r + g), com geratriz g = √(r² + h²). ${MEDIDAS}`,
  build(k, v, o) {
    const [u, w] = divisoes(v, [SEGMENTOS * 2, 1], [64, 24]);
    return corpo(k, eixoZ(new k.T.ConeGeometry(v.raio, v.altura, u, w)), o.color, v);
  },
};

const piramide = {
  id: 'for-piramide',
  name: 'Pirâmide',
  words: 'pirâmide tetraedro faces lados base poligonal',
  icon: 'M12 3L3 19l9 2 9-2zM12 3v18M3 19l9-4 9 4',
  color: '#f0b429',
  size: 80,
  params: [
    { key: 'lados', label: 'Lados da base', min: 3, max: 12, step: 1, value: 4 },
    tamanho('raio', 'Raio da base (centro ao vértice)', 36, 4, 100),
    tamanho('altura', 'Altura', 70),
    ...parametrosComuns(),
  ],
  readings: exato(({ lados: n, raio: r, altura: h }) => {
    const base = (n / 2) * r * r * sin((2 * PI) / n);
    const aresta = 2 * r * sin(PI / n);
    const apotema = r * cos(PI / n);
    return [
      ['Faces', `${n + 1}`],
      ['Volume', cm((base * h) / 3, 3)],
      ['Área da superfície', cm(base + (n * aresta * hypot(h, apotema)) / 2, 2)],
    ];
  }),
  model: `Pirâmide regular: V = (área da base × h)/3, com base de n lados inscrita num círculo de raio R. ${MEDIDAS}`,
  build(k, v, o) {
    const g = eixoZ(new k.T.ConeGeometry(v.raio, v.altura, v.lados, divisoes(v, 1, 12), false)).rotateZ(PI / v.lados);
    return corpo(k, g, o.color, v, { plano: true });
  },
};

const cristal = {
  id: 'for-cristal',
  name: 'Cristal',
  words: 'cristal prisma hexagonal diamante gema quartzo ponta',
  icon: 'M12 2l5 5v10l-5 5-5-5V7zM7 7h10M7 17h10M12 2v20',
  color: '#a98af0',
  size: 80,
  params: [
    tamanho('raio', 'Raio do corpo', 22, 4, 100),
    tamanho('altura', 'Altura total', 110, 10, 300),
    { key: 'pontas', label: 'Tamanho das pontas', unit: '%', min: 5, max: 45, step: 1, value: 25 },
    ...parametrosComuns(),
  ],
  readings: exato(({ raio: r, altura: h, pontas }) => {
    const ponta = (h * pontas) / 100;
    const hexagono = 1.5 * sqrt(3) * r * r;
    return [['Volume', cm(hexagono * (h - ponta * 2) + (2 * hexagono * ponta) / 3, 3)]];
  }),
  model: `Prisma hexagonal com duas pontas em pirâmide: V = A·(h − 2p) + 2·A·p/3, sendo A = 3√3·r²/2 a área do hexágono e p a altura de cada ponta. ${MEDIDAS}`,
  build(k, v, o) {
    const ponta = (v.altura * v.pontas) / 100;
    const perfil = [
      [0, 0],
      [v.raio, ponta],
      [v.raio, v.altura - ponta],
      [0, v.altura],
    ];
    const g = eixoZ(
      new k.T.LatheGeometry(
        perfil.map(([r, z]) => new k.T.Vector2(r, z)),
        6,
      ),
    );
    return corpo(k, g, o.color, v, { plano: true, duplo: true });
  },
};

const toro = {
  id: 'for-toro',
  name: 'Toro',
  words: 'toro anel rosca donut pneu argola',
  icon: 'M12 5c5 0 9 3 9 7s-4 7-9 7-9-3-9-7 4-7 9-7zM8 12c1 1 2 1.5 4 1.5s3-.5 4-1.5',
  color: '#d64a8b',
  size: 80,
  params: [
    tamanho('raioMaior', 'Raio do anel', 34, 8, 100),
    tamanho('raioTubo', 'Raio do tubo', 10, 2, 40),
    ...parametrosComuns(),
  ],
  readings: exato(({ raioMaior: R, raioTubo: r }) => [
    ['Volume', cm(2 * PI * PI * R * r * r, 3)],
    ['Área da superfície', cm(4 * PI * PI * R * r, 2)],
  ]),
  model: `V = 2π²Rr² e área = 4π²Rr, com R do centro do anel ao centro do tubo. ${MEDIDAS}`,
  build(k, v, o) {
    const [tubo, anel] = divisoes(v, [20, 64], [32, 128]);
    return corpo(k, new k.T.TorusGeometry(v.raioMaior, v.raioTubo, tubo, anel), o.color, v);
  },
};

const seta = {
  id: 'for-seta',
  name: 'Seta',
  words: 'seta vetor flecha direção força indicar apontar',
  icon: 'M3 12h16M14 6l6 6-6 6',
  color: '#e0433f',
  size: 80,
  params: [
    tamanho('comprimento', 'Comprimento', 100, 30, 300),
    { key: 'espessura', label: 'Espessura', unit: 'cm', min: 1, max: 12, step: 0.5, value: 3 },
    {
      key: 'pontas',
      label: 'Ponta',
      value: 'fim',
      options: [
        ['fim', 'Só no fim (à direita)'],
        ['inicio', 'Só no começo (à esquerda)'],
        ['ambas', 'Nas duas pontas'],
      ],
    },
    ...parametrosComuns({ organico: false }),
  ],
  readings: ({ comprimento }) => [['Comprimento', cm(comprimento, 1)]],
  model: 'Seta reta no plano horizontal, apontando ao longo do eixo X. Gire a peça para apontar para outro lado.',
  build(k, { comprimento, espessura, pontas, ...resto }, o) {
    const altura = espessura * 2.6;
    const [esquerda, direita] = [
      [-comprimento / 2, 0, altura],
      [comprimento / 2, 0, altura],
    ];
    const opcoes = { ...aparencia(resto), r: espessura };
    if (pontas === 'ambas') {
      const meio = [0, 0, altura];
      k.arrow(meio, esquerda, o.color, opcoes);
      k.arrow(meio, direita, o.color, opcoes);
    } else k.arrow(...(pontas === 'fim' ? [esquerda, direita] : [direita, esquerda]), o.color, opcoes);
  },
};

const PIXELS_MAXIMOS = 2048;
const FONTE = '700 100px system-ui, sans-serif';
const larguraDoTexto = (texto) => {
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = FONTE;
  return ctx.measureText(texto).width / 100;
};

const texto = {
  id: 'for-texto',
  name: 'Texto 3D',
  words: 'texto título letra palavra rótulo placa escrita',
  icon: 'M5 6V4h14v2M12 4v16M9 20h6',
  color: '#263353',
  size: 80,
  params: [
    { key: 'texto', label: 'Texto', value: 'Texto', max: 40 },
    tamanho('altura', 'Altura das letras', 24, 12, 120),
    {
      key: 'posicao',
      label: 'Posição',
      value: 'em-pe',
      options: [
        ['em-pe', 'Em pé, de frente para quem vê'],
        ['deitado', 'Deitado sobre o chão'],
      ],
    },
    { key: 'placa', label: 'Placa branca atrás', value: false },
    { key: 'opacidade', label: 'Opacidade', unit: '%', min: 5, max: 100, step: 1, value: 100 },
  ],
  model:
    'Texto plano, sempre legível pela frente. Não muda de tamanho com a distância: é parte da cena, não um rótulo.',
  build(k, v, o) {
    const { altura, placa, posicao } = v;
    const frase = String(v.texto || ' ');
    const folga = placa ? altura * 0.3 : 0;
    const [w, h] = [Math.max(altura * 2, larguraDoTexto(frase) * altura) + folga * 2, altura + folga * 2];
    const densidade = Math.min(8, PIXELS_MAXIMOS / Math.max(w, h));
    const pintar = (ctx, W, H) => {
      if (placa) {
        ctx.fillStyle = '#fffffff0';
        ctx.beginPath();
        ctx.roundRect(1, 1, W - 2, H - 2, H * 0.18);
        ctx.fill();
      }
      ctx.font = `700 ${altura * densidade}px system-ui, sans-serif`;
      ctx.fillStyle = o.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(frase, W / 2, H / 2 + altura * densidade * 0.04, W - folga * 2 * densidade);
    };
    const flat = posicao === 'deitado';
    const painel = k.panel(w, h, pintar, {
      density: densidade,
      alpha: true,
      flat,
      background: 'rgba(255,255,255,0)',
      at: [0, 0, flat ? 0.4 : h / 2],
    });
    painel.material.opacity = v.opacidade / 100;
    painel.material.transparent = v.opacidade < 100;
    painel.material.alphaTest = v.opacidade < 100 ? 0.05 : 0.5;
  },
};

export default {
  name: 'Formas',
  parts: [cubo, esfera, cilindro, cone, piramide, cristal, toro, seta, texto],
};
