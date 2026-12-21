import { num } from '../kit.js';
import { leituraTikz } from '../../tikz.js';
import { lembrar, tentar } from './desenho.js';
import { compilar } from './expressao.js';

// De onde vem o movimento: fórmulas de t ou uma curva desenhada em TikZ. Os dois devolvem posição, velocidade e
// aceleração em qualquer instante, e o resto da peça não sabe a origem.

const AMOSTRAS = 180;
const COORDENADAS = ['x', 'y', 'z'];
/** Mudança de direção entre dois segmentos vizinhos, cerca de 30°, que já é um canto e não uma curva. */
const CANTO_VIVO = 0.52;
const RETA = 4;
const norma = (p) => Math.hypot(...p);
const menos = (a, b) => a.map((v, i) => v - b[i]);

function deFormulas({ x, y, z, t0, t1 }) {
  const formulas = [x, y, z].map((texto, i) => {
    const { valor, erro } = tentar(() => compilar(texto, ['t']));
    if (erro) throw Error(`${COORDENADAS[i]}(t): ${erro}`);
    return valor;
  });
  const em = (t) => formulas.map((f) => f({ t }));
  const passo = (t1 - t0) * 1e-3;
  return {
    em,
    velocidade: (t) => menos(em(t + passo), em(t - passo)).map((v) => v / (2 * passo)),
    aceleracao(t) {
      const [a, m, b] = [em(t - passo), em(t), em(t + passo)];
      return m.map((v, i) => (a[i] - 2 * v + b[i]) / passo ** 2);
    },
  };
}
/**
 * Curvatura (vetor que aponta para o centro da curva) em cada vértice: quanto a direção muda por unidade de caminho.
 * Exata em arcos e nula em retas. Fica zero também onde não há curvatura definida: num canto vivo e no encontro de uma
 * reta com uma curva, reconhecido pelo segmento bem mais longo que o vizinho (as amostras de uma curva são parecidas).
 */
function curvaturas(caminho, arco) {
  const direcoes = caminho.slice(1).map((p, i) => menos(p, caminho[i]).map((v) => v / (arco[i + 1] - arco[i] || 1)));
  const internas = direcoes.slice(1).map((d, i) => {
    const mudanca = menos(d, direcoes[i]);
    const [antes, depois] = [arco[i + 1] - arco[i], arco[i + 2] - arco[i + 1]];
    const indefinida = norma(mudanca) > CANTO_VIVO || Math.max(antes, depois) > RETA * Math.min(antes, depois);
    return mudanca.map((v) => (indefinida ? 0 : (2 * v) / (antes + depois)));
  });
  return [internas[0] ?? [0, 0, 0], ...internas, internas.at(-1) ?? [0, 0, 0]];
}

/** Um desenho não tem tempo: a curva é percorrida com rapidez constante, do começo ao fim do traço. */
function deTikz({ tikz, curva, emPe, t0, t1 }) {
  const { curvas, pontos } = leituraTikz(tikz).desenho;
  if (!curvas.length) throw Error('O TikZ não tem nenhuma curva para seguir.');
  const plano = [...curvas.flatMap((c) => c.pontos), ...pontos.map((p) => p.ponto)].every((p) => p[2] === 0);
  const lugar = ([x, y, z]) => (plano && emPe ? [x, 0, y] : [x, y, z]);
  const linhas = curvas.map((c) => ({ ...c, pontos: c.pontos.map(lugar) }));
  const escolhida = Math.min(Math.round(curva), linhas.length) - 1;
  const caminho = linhas[escolhida].pontos;
  const arco = [0];
  for (let i = 1; i < caminho.length; i++) arco.push(arco[i - 1] + norma(menos(caminho[i], caminho[i - 1])));
  const total = arco.at(-1);
  if (!(total > 0)) throw Error('A curva escolhida não tem comprimento.');

  /** Valor no instante t de algo conhecido em cada vértice da curva. */
  const interpolar = (valores) => (t) => {
    const s = Math.max(0, Math.min(1, (t - t0) / (t1 - t0))) * total;
    let [a, b] = [0, arco.length - 1];
    while (b - a > 1) {
      const meio = (a + b) >> 1;
      if (arco[meio] > s) b = meio;
      else a = meio;
    }
    const f = (s - arco[a]) / (arco[b] - arco[a] || 1);
    return valores[a].map((v, i) => v + (valores[b][i] - v) * f);
  };
  const em = interpolar(caminho);
  const rapidez = total / (t1 - t0);
  // O traço chega em segmentos curtos: o passo abrange vários deles, e nas pontas olha só para dentro.
  const passo = (t1 - t0) * 0.02;
  const dentro = (t) => Math.max(t0 + passo, Math.min(t1 - passo, t));
  return {
    em,
    velocidade(t) {
      const direcao = menos(em(dentro(t) + passo), em(dentro(t) - passo));
      const tamanho = norma(direcao);
      return direcao.map((v) => (tamanho ? (v / tamanho) * rapidez : 0));
    },
    aceleracao: interpolar(curvaturas(caminho, arco).map((k) => k.map((v) => v * rapidez ** 2))),
    comprimento: total,
    curva: `Comprimento da curva ${escolhida + 1} de ${linhas.length}`,
    outras: linhas.filter((_, i) => i !== escolhida),
    marcas: pontos.map((p) => ({ ...p, ponto: lugar(p.ponto) })),
  };
}

const calcular = lembrar((chave) =>
  tentar(() => {
    const v = JSON.parse(chave);
    const movimento = v.tikz === undefined ? deFormulas(v) : deTikz(v);
    const tempos = Array.from({ length: AMOSTRAS + 1 }, (_, i) => v.t0 + ((v.t1 - v.t0) * i) / AMOSTRAS);
    const pontos = tempos.map(movimento.em);
    const ruim = pontos.findIndex((p) => !p.every((c) => Number.isFinite(c) && Math.abs(c) < 1e7));
    if (ruim >= 0) throw Error(`Sem valor finito em t = ${num(tempos[ruim])} s.`);
    const maior = (f) => Math.max(...tempos.map((t) => norma(f(t))).filter(Number.isFinite), 1e-9);
    return {
      comprimento: pontos.slice(1).reduce((s, p, i) => s + norma(menos(p, pontos[i])), 0),
      outras: [],
      marcas: [],
      ...movimento,
      tempos,
      pontos,
      maior: { velocidade: maior(movimento.velocidade), aceleracao: maior(movimento.aceleracao) },
    };
  }),
);

/** `{ valor }` com o movimento pronto ou `{ erro }` com o que falta corrigir. */
function resolver({ origem, x, y, z, tikz, curva, emPe, t0, t1 }) {
  if (!(t1 > t0)) return { erro: 'O fim deve ser depois do início.' };
  if (origem !== 'tikz') return calcular(JSON.stringify({ x, y, z, t0, t1 }));
  const leitura = leituraTikz(tikz);
  if (!leitura) return { erro: 'Lendo o TikZ…' };
  return leitura.erro ? leitura : calcular(JSON.stringify({ tikz, curva, emPe, t0, t1 }));
}

export { norma, resolver };
