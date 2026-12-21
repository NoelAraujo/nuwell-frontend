import { num, palette } from '../kit.js';
import { malha, mix } from './desenho.js';

const LADO = 200;
const N = 64;
const ALTITUDE_MAXIMA = 100;
/** Um quadrado de 1 km de lado desenhado com `LADO` unidades. */
const UNIDADES_POR_METRO = LADO / 1000;
const HIPSOMETRIA = ['#5f9e58', '#8cbd66', '#c6d57c', '#ecdc9a', '#dcb27a', '#b9825a', '#96694f', '#f4f1ec'];
const AGUA = ['#7cc7ea', '#1d6fae'];
const CAMADAS = [
  ['Solo', '#8a6242', 9],
  ['Aquífero', '#4aa3d8', 16],
  ['Rocha', '#7c8496', Infinity],
];
const FUNDO = 46;

const degrau = (a, b, v) => {
  const f = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return f * f * (3 - 2 * f);
};
const monte = (x, y, cx, cy, r) => Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (r * r));
const rio = (y) => 0.26 * Math.sin(3 * y) + 0.08 * Math.sin(7 * y + 1);

/** Altitude de 0 a 1, com x e y de −1 a 1. */
const FORMAS = {
  montanhas: (x, y) =>
    0.06 +
    0.88 * monte(x, y, -0.35, 0.2, 0.42) +
    0.62 * monte(x, y, 0.45, -0.2, 0.36) +
    0.2 * monte(x, y, 0.2, 0.75, 0.3) +
    0.025 * Math.sin(9 * x + 2 * y) * Math.sin(8 * y),
  vale(x, y) {
    const d = Math.abs(x - rio(y));
    return (
      0.14 +
      0.7 * (1 - Math.exp(-((d / 0.6) ** 2))) * (0.88 + 0.12 * Math.sin(4 * y + 2 * x)) -
      0.1 * Math.exp(-((d / 0.09) ** 2))
    );
  },
  canion(x, y) {
    const encosta = Math.max(0, Math.min(1, (Math.abs(x - rio(y)) - 0.08) / 0.5)) * 4;
    const patamar = Math.floor(encosta);
    return 0.05 + 0.2 * (patamar + degrau(0.62, 1, encosta - patamar)) + 0.05 * degrau(0.6, 1, Math.abs(x));
  },
  dunas(x, y) {
    const fase = 2.1 * x + 0.32 * Math.sin(2.4 * y) + 0.12 * Math.sin(5 * y + 1);
    const u = fase - Math.floor(fase);
    return 0.12 + (0.46 + 0.1 * Math.sin(3 * y)) * (u < 0.72 ? degrau(0, 0.72, u) : 1 - degrau(0.72, 1, u));
  },
  lago(x, y) {
    const angulo = Math.atan2(y, x);
    const r = Math.hypot(x, y) * (1 + 0.09 * Math.sin(3 * angulo + 1) + 0.05 * Math.cos(5 * angulo));
    return 0.06 + 0.78 * degrau(0.18, 1.15, r);
  },
};

const em = (i) => (i / N) * 2 - 1;
const relevos = Object.fromEntries(
  Object.entries(FORMAS).map(([nome, f]) => {
    let alturas;
    return [
      nome,
      () =>
        (alturas ??= Array.from({ length: N + 1 }, (_, i) =>
          Array.from({ length: N + 1 }, (_, j) => ALTITUDE_MAXIMA * Math.max(0, Math.min(1, f(em(i), em(j))))),
        )),
    ];
  }),
);

/** Segmentos da curva de altitude `nivel`, pelo método dos quadrados divididos em triângulos. */
function curvaDeNivel(alturas, nivel, lugar) {
  const segmentos = [];
  const cruzar = ([i, j], [p, q]) => {
    const [a, b] = [alturas[i][j], alturas[p][q]];
    if (a < nivel === b < nivel) return null;
    const f = (nivel - a) / (b - a);
    return lugar(mix(i, p, f), mix(j, q, f), nivel);
  };
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++)
      for (const [a, b, c] of [
        [
          [i, j],
          [i + 1, j],
          [i, j + 1],
        ],
        [
          [i + 1, j],
          [i + 1, j + 1],
          [i, j + 1],
        ],
      ]) {
        const pontas = [cruzar(a, b), cruzar(b, c), cruzar(c, a)].filter(Boolean);
        if (pontas.length === 2) segmentos.push(...pontas);
      }
  return segmentos;
}

export default {
  id: 'mat-terreno',
  name: 'Terreno',
  words: 'mapa topografia relevo curva de nível montanha vale rio lago dunas cânion geografia aquífero camadas subsolo',
  icon: 'M2 20L9 7l4 7 3-5 6 11zM2 20h20M7 11q2 2 4 0',
  size: 100,
  params: [
    {
      key: 'forma',
      label: 'Relevo',
      value: 'montanhas',
      options: [
        ['montanhas', 'Dois morros'],
        ['vale', 'Vale com rio'],
        ['canion', 'Cânion em degraus'],
        ['dunas', 'Dunas'],
        ['lago', 'Bacia de um lago'],
      ],
    },
    { key: 'exagero', label: 'Exagero vertical (0 é o mapa plano)', unit: '×', min: 0, max: 5, step: 0.1, value: 4 },
    { key: 'agua', label: 'Nível da água', unit: 'm', min: 0, max: 100, step: 1, value: 0 },
    { key: 'curvas', label: 'Curvas de nível', value: true },
    {
      key: 'equidistancia',
      label: 'Distância entre as curvas',
      value: '10',
      options: [
        ['5', '5 m'],
        ['10', '10 m'],
        ['20', '20 m'],
      ],
      when: (v) => v.curvas,
    },
    { key: 'camadas', label: 'Camadas do subsolo', value: false },
  ],
  readings({ forma, agua, curvas, equidistancia }) {
    const alturas = relevos[forma]().flat();
    const alagadas = alturas.filter((h) => h < agua).length / alturas.length;
    return [
      ['Ponto mais alto', `${num(Math.max(...alturas), 2)} m`],
      ['Ponto mais baixo', `${num(Math.min(...alturas), 2)} m`],
      ['Área alagada', `${num(alagadas * 100, 2)} % do terreno`],
      ...(curvas ? [['Entre duas curvas vizinhas', `${equidistancia} m de altura`]] : []),
    ];
  },
  model:
    'Relevo ilustrativo de 1 km por 1 km. A altura é ampliada pelo exagero vertical. Curvas próximas indicam encosta íngreme. As camadas do subsolo não estão em escala.',
  build(k, { forma, exagero, agua, curvas, equidistancia, camadas }) {
    const alturas = relevos[forma]();
    const vertical = UNIDADES_POR_METRO * exagero;
    const chao = camadas ? FUNDO : 5;
    const lugar = (i, j, h) => [em(i) * (LADO / 2), em(j) * (LADO / 2), chao + h * vertical];
    const tons = HIPSOMETRIA.map((c) => new k.T.Color(c));
    const [rasa, funda] = AGUA.map((c) => new k.T.Color(c));
    const cor = (h) => {
      if (h < agua) return rasa.clone().lerp(funda, Math.min(1, (agua - h) / 45));
      const posicao = Math.min(0.9999, h / ALTITUDE_MAXIMA) * (tons.length - 1);
      const i = Math.floor(posicao);
      return tons[i].clone().lerp(tons[i + 1], posicao - i);
    };
    malha(
      k,
      N + 1,
      N + 1,
      (i, j) => lugar(i, j, alturas[i][j]),
      (i, j) => cor(alturas[i][j]),
    );

    // Paredes do bloco: do relevo até a base, em faixas quando mostram o subsolo.
    const lados = [(s) => [s, 0], (s) => [N, s], (s) => [N - s, N], (s) => [0, N - s]];
    const faixas = camadas ? CAMADAS : [['', CAMADAS[0][1], Infinity]];
    for (const lado of lados) {
      let acima = 0;
      for (const [, tom, espessura] of faixas) {
        const [inicio, fim] = [acima, acima + espessura];
        const pintura = new k.T.Color(tom);
        malha(
          k,
          2,
          N + 1,
          (linha, s) => {
            const [i, j] = lado(s);
            const [x, y, topo] = lugar(i, j, alturas[i][j]);
            return [x, y, Math.max(0, topo - (linha ? fim : inicio))];
          },
          () => pintura,
        );
        acima = fim;
      }
    }
    if (agua > 0 && agua * vertical > 0.5) {
      const altura = agua * vertical;
      k.box(LADO - 1, LADO - 1, altura, palette.water, {
        at: [0, 0, chao + altura / 2],
        opacity: 0.42,
        round: 0.1,
        castShadow: false,
      });
    }
    if (curvas) {
      const passo = Number(equidistancia);
      const [finas, mestras] = [[], []];
      for (let nivel = passo; nivel < ALTITUDE_MAXIMA; nivel += passo) {
        const acima = (i, j, h) => {
          const [x, y, z] = lugar(i, j, h);
          return [x, y, z + 0.6];
        };
        (nivel % (passo * 5) ? finas : mestras).push(...curvaDeNivel(alturas, nivel, acima));
      }
      if (finas.length) k.line(finas, '#5b4632', { pairs: true, opacity: 0.6 });
      if (mestras.length) k.line(mestras, '#2f2115', { pairs: true });
    }
    if (camadas) {
      const [, , topo] = lugar(0, 0, alturas[0][0]);
      let acima = 0;
      for (const [nome, , espessura] of CAMADAS) {
        const fim = Math.min(topo, acima + espessura);
        k.label(nome, [-LADO / 2 - 4, -LADO / 2, topo - (acima + fim) / 2], { size: 13 });
        acima = fim;
      }
    }
  },
};
