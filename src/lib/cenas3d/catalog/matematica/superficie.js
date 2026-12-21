import { num, palette } from '../kit.js';
import { avisar, criarEscala, eixos, gradiente, lembrar, malha, mix, tentar } from './desenho.js';
import { compilar } from './expressao.js';

const LADOS = 56;
const PASSO = 1e-4;
const LADO = 160;
const ALTURA = 110;

const calcular = lembrar((chave) =>
  tentar(() => {
    const { formula, dominio } = JSON.parse(chave);
    const compilada = compilar(formula, ['x', 'y']);
    const f = (x, y) => compilada({ x, y });
    const alturas = Array.from({ length: LADOS + 1 }, (_, i) =>
      Array.from({ length: LADOS + 1 }, (_, j) => {
        const z = f(mix(-dominio, dominio, i / LADOS), mix(-dominio, dominio, j / LADOS));
        return Number.isFinite(z) && Math.abs(z) < 1e7 ? z : null;
      }),
    );
    const finitas = alturas.flat().filter((z) => z !== null);
    if (!finitas.length) throw Error('A função não tem valor neste domínio.');
    const [min, max] = [Math.min(...finitas), Math.max(...finitas)];
    return {
      f,
      alturas,
      limiteZ: max - min > 1e-9 ? [min, max] : [min - 1, max + 1],
      furos: finitas.length < (LADOS + 1) ** 2,
    };
  }),
);
const resolver = ({ formula, dominio }) => calcular(JSON.stringify({ formula, dominio }));
const noDominio = (valor, { dominio }) => Math.max(-dominio, Math.min(dominio, valor));

/** Valor e derivadas parciais no ponto escolhido. */
function analisar({ f }, v) {
  const [x, y] = [noDominio(v.x0, v), noDominio(v.y0, v)];
  return {
    x,
    y,
    z: f(x, y),
    fx: (f(x + PASSO, y) - f(x - PASSO, y)) / (2 * PASSO),
    fy: (f(x, y + PASSO) - f(x, y - PASSO)) / (2 * PASSO),
  };
}
const limpar = (n) => (Math.abs(n) < 1e-7 ? 0 : n);

export default {
  id: 'mat-superficie',
  name: 'Superfície z = f(x, y)',
  words: 'função duas variáveis cálculo gradiente derivada parcial plano tangente sela máximo mínimo corte',
  icon: 'M2 15Q7 5 12 12T22 9M2 20Q7 10 12 17T22 14M2 15v5M22 9v5M12 12v5',
  params: [
    { key: 'formula', label: 'f(x, y)', value: 'x^2 - y^2', max: 160 },
    { key: 'dominio', label: 'Domínio: x e y até ±', min: 0.5, max: 12, step: 0.5, value: 2 },
    {
      key: 'mostrar',
      label: 'Mostrar no ponto',
      value: 'tangente',
      options: [
        ['nada', 'Só a superfície'],
        ['tangente', 'Plano tangente e gradiente'],
        ['corteX', 'Corte com y constante'],
        ['corteY', 'Corte com x constante'],
      ],
    },
    { key: 'x0', label: 'Ponto: x', min: -12, max: 12, step: 0.1, value: 1, when: (v) => v.mostrar !== 'nada' },
    { key: 'y0', label: 'Ponto: y', min: -12, max: 12, step: 0.1, value: 0, when: (v) => v.mostrar !== 'nada' },
    { key: 'grade', label: 'Linhas da malha', value: true },
  ],
  readings(v) {
    const { valor, erro } = resolver(v);
    if (erro) return [['Fórmula', erro]];
    const faixa = ['Valores de f no domínio', valor.limiteZ.map((z) => num(z)).join(' a ')];
    if (v.mostrar === 'nada') return [faixa];
    const { x, y, z, fx, fy } = analisar(valor, v);
    return [
      [`f(${num(x)}; ${num(y)})`, num(limpar(z))],
      ['∂f/∂x', num(limpar(fx))],
      ['∂f/∂y', num(limpar(fy))],
      ['|∇f|', num(limpar(Math.hypot(fx, fy)))],
      faixa,
    ];
  },
  model: (v) =>
    'As cores vão do menor ao maior valor de f. O eixo z tem escala própria quando f varia muito mais que x e y.' +
    (v.mostrar === 'tangente'
      ? ' A seta sobe pelo plano tangente na direção de ∇f = (∂f/∂x, ∂f/∂y), aquela em que f mais cresce.'
      : ''),
  build(k, v) {
    const { valor, erro } = resolver(v);
    if (erro) return avisar(k, erro);
    const { alturas, limiteZ, f } = valor;
    const D = v.dominio;
    const escala = criarEscala([[-D, D], [-D, D], limiteZ], {
      caixa: [LADO, LADO, Math.min(ALTURA, ((limiteZ[1] - limiteZ[0]) * LADO) / (2 * D))],
    });
    const { ponto } = escala;
    const coordenada = (i) => mix(-D, D, i / LADOS);
    const noVertice = (i, j) => alturas[i][j] !== null && ponto([coordenada(i), coordenada(j), alturas[i][j]]);
    const cor = gradiente(k);
    const altura = (z) => (z - limiteZ[0]) / (limiteZ[1] - limiteZ[0]);
    eixos(k, escala, ['x', 'y', 'f']);
    malha(
      k,
      LADOS + 1,
      LADOS + 1,
      (i, j) => noVertice(i, j) || null,
      (i, j) => cor(altura(alturas[i][j])),
    );
    if (v.grade) {
      const linhas = [];
      for (let i = 0; i <= LADOS; i += 4)
        for (let j = 0; j < LADOS; j++)
          for (const [a, b] of [
            [noVertice(i, j), noVertice(i, j + 1)],
            [noVertice(j, i), noVertice(j + 1, i)],
          ])
            if (a && b) linhas.push(a, b);
      k.line(linhas, palette.black, { pairs: true, opacity: 0.35 });
    }
    if (v.mostrar === 'nada') return;

    const { x, y, z, fx, fy } = analisar(valor, v);
    if (![z, fx, fy].every(Number.isFinite)) return;
    const P = ponto([x, y, z]);
    k.sphere(4.5, palette.red, { at: P });
    k.line([P, [P[0], P[1], 0.5]], palette.red, { dashed: true });
    if (v.mostrar === 'tangente') {
      // Perto do chão o plano encolhe, para não atravessá-lo.
      const queda = Math.abs(fx) + Math.abs(fy);
      const alcance = Math.max(D * 0.05, Math.min(D * 0.42, (z - limiteZ[0]) / (queda || 1e-9)));
      const noPlano = (dx, dy) => ponto([x + dx, y + dy, z + dx * fx + dy * fy]);
      const pintura = new k.T.Color(palette.orange);
      const canto = (i, j) => noPlano((i * 2 - 1) * alcance, (j * 2 - 1) * alcance);
      malha(k, 2, 2, canto, () => pintura, { opacity: 0.62, castShadow: false });
      const modulo = Math.hypot(fx, fy);
      if (modulo > 1e-6) {
        const fim = noPlano((fx / modulo) * D * 0.42, (fy / modulo) * D * 0.42);
        k.arrow([P[0], P[1], P[2] + 2], [fim[0], fim[1], fim[2] + 2], palette.red);
        k.label('∇f', [fim[0], fim[1], fim[2] + 16], { size: 13, color: palette.red });
      }
      return;
    }
    const emX = v.mostrar === 'corteX';
    const curva = Array.from({ length: LADOS + 1 }, (_, i) => {
      const s = coordenada(i);
      return emX ? [s, y, f(s, y)] : [x, s, f(x, s)];
    }).filter((p) => Number.isFinite(p[2]));
    if (curva.length > 1) k.tube(curva.map(ponto), 1.8, palette.red, { look: 'glow' });
    const topo = escala.lados[2] + 8;
    const parede = emX ? [escala.lados[0], 0.8, topo] : [0.8, escala.lados[1], topo];
    k.box(...parede, palette.red, {
      at: emX ? [0, P[1], topo / 2] : [P[0], 0, topo / 2],
      opacity: 0.16,
      castShadow: false,
      round: 0.1,
    });
  },
};
