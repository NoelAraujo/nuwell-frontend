import { num, palette } from '../kit.js';
import { avisar, criarEscala, eixos, eixosDaOrigem, limitesDe } from './desenho.js';
import { norma, resolver } from './movimento.js';

const SETA_MAXIMA = { velocidade: 62, aceleracao: 48 };
const COR_DA_SETA = { velocidade: palette.green, aceleracao: palette.red };
/** Tom da roda do tema (0 = a cor de destaque), a mesma cor de `destaque1` nas fórmulas. */
const corDoTema = (indice, padrao) =>
  (typeof document !== 'undefined' &&
    getComputedStyle(document.documentElement).getPropertyValue(`--harmonia-wheel-${indice}`).trim()) ||
  padrao;
const PAUSA_S = 0.8;
const EXEMPLO = String.raw`\begin{tikzpicture}
\draw[blue, thick] (0,0,0) .. controls (2,1,4) and (4,3,4) .. (6,4,0);
\end{tikzpicture}`;
const deFormulas = (v) => v.origem !== 'tikz';
const deTikz = (v) => v.origem === 'tikz';
const instante = ({ t0, t1, andamento }) => t0 + ((t1 - t0) * andamento) / 100;

export default {
  id: 'mat-trajetoria',
  name: 'Trajetória',
  words:
    'movimento curva paramétrica hélice posição velocidade aceleração função do tempo cinemática fórmulas tikz latex desenho caminho',
  icon: 'M3 19C6 5 10 5 12 12S18 19 21 5M18 5h3v3',
  params: [
    {
      key: 'origem',
      label: 'De onde vem a curva',
      value: 'formulas',
      options: [
        ['formulas', 'Fórmulas de t'],
        ['tikz', 'Desenho em TikZ'],
      ],
    },
    { key: 'x', label: 'x(t), em metros', value: '10*t', max: 120, when: deFormulas },
    { key: 'y', label: 'y(t), em metros', value: '0', max: 120, when: deFormulas },
    { key: 'z', label: 'z(t), em metros', value: '10*t - 4.9*t^2', max: 120, when: deFormulas },
    { key: 'tikz', label: 'Código TikZ', value: EXEMPLO, max: 4000, lines: 8, linguagem: 'tikz', when: deTikz },
    { key: 'curva', label: 'Curva a seguir, na ordem do código', min: 1, max: 20, step: 1, value: 1, when: deTikz },
    { key: 'emPe', label: 'Desenho sem z fica em pé', value: true, when: deTikz },
    { key: 't0', label: 'Início', unit: 's', min: 0, max: 20, step: 0.1, value: 0 },
    { key: 't1', label: 'Fim', unit: 's', min: 0.1, max: 60, step: 0.1, value: 2 },
    { key: 'andamento', label: 'Instante mostrado', unit: '% do percurso', min: 0, max: 100, step: 0.5, value: 30 },
    { key: 'animar', label: 'Percorrer sem parar', value: false },
    { key: 'velocidade', label: 'Seta da velocidade', value: true },
    { key: 'aceleracao', label: 'Seta da aceleração', value: false },
    { key: 'eixosNaOrigem', label: 'Eixos saindo da origem', value: false },
    { key: 'coresDoTema', label: 'Cores do tema', value: false },
    { key: 'sombras', label: 'Sombras no chão e na parede', value: true },
  ],
  readings(v) {
    const { valor, erro } = resolver(v);
    if (erro) return [[deTikz(v) ? 'TikZ' : 'Fórmula', erro]];
    const t = instante(v);
    const texto = (p) => `(${p.map((c) => num(Math.abs(c) < 1e-9 ? 0 : c)).join('; ')})`;
    return [
      ['Instante', `${num(t)} s`],
      ['Posição', `${texto(valor.em(t))} m`],
      ['Velocidade', `${num(norma(valor.velocidade(t)))} m/s`],
      ['Aceleração', `${num(norma(valor.aceleracao(t)))} m/s²`],
      [valor.curva ?? 'Caminho percorrido no total', `${num(valor.comprimento)} m`],
    ];
  },
  model: (v) =>
    'v = dr/dt e a = d²r/dt². Cada seta tem escala própria: compare setas da mesma cor. ' +
    (deTikz(v)
      ? 'Um desenho não diz a rapidez: aqui ela é constante ao longo da curva, e cada unidade do desenho vale 1 m.'
      : 'Ângulos em radianos; log é o logaritmo natural.'),
  build(k, v) {
    const { valor, erro } = resolver(v);
    if (erro) return avisar(k, erro);
    const mostradas = Object.keys(SETA_MAXIMA).filter((nome) => v[nome]);
    const limites = limitesDe([
      ...valor.pontos,
      ...valor.outras.flatMap((c) => c.pontos),
      ...valor.marcas.map((m) => m.ponto),
      ...(v.eixosNaOrigem ? [[0, 0, 0]] : []),
    ]);
    // Setas que descem no trecho mais baixo levantam o desenho, e o chão junto.
    const semBase = criarEscala(limites);
    const maisBaixo = Math.min(
      0,
      ...mostradas.flatMap((nome) =>
        valor.tempos.map(
          (t, i) => semBase.ponto(valor.pontos[i])[2] + (valor[nome](t)[2] / valor.maior[nome]) * SETA_MAXIMA[nome],
        ),
      ),
    );
    const escala = criarEscala(limites, { base: -maisBaixo });
    (v.eixosNaOrigem ? eixosDaOrigem : eixos)(k, escala);
    const curva = valor.pontos.map(escala.ponto);
    const cores = v.coresDoTema
      ? {
          // Um só destaque: a velocidade. O caminho e a aceleração ficam neutros.
          curva: palette.steel,
          velocidade: corDoTema(0, palette.blue),
          aceleracao: palette.black,
        }
      : { curva: palette.blue, ...COR_DA_SETA };
    k.tube(curva, 1.5, cores.curva, { look: 'glow' });
    for (const outra of valor.outras) k.line(outra.pontos.map(escala.ponto), outra.cor);
    for (const { ponto, texto } of valor.marcas) {
      const [px, py, pz] = escala.ponto(ponto);
      if (texto) k.label(texto.replaceAll('$', ''), [px, py, pz + 8], { size: 12 });
      else k.sphere(2.6, palette.black, { at: [px, py, pz] });
    }
    const parede = escala.lados[1] / 2;
    if (v.sombras) {
      k.line(
        curva.map(([x, y]) => [x, y, escala.base + 0.4]),
        palette.steel,
      );
      k.line(
        curva.map(([x, , z]) => [x, parede, z]),
        palette.steel,
      );
    }
    const corpo = k.sphere(5, palette.orange);
    const guia =
      v.sombras &&
      k.line(
        [0, 1, 2, 3].map(() => [0, 0, 0]),
        palette.steel,
        { pairs: true, dashed: true },
      );
    const setas = mostradas.map((nome) => ({ nome, no: k.arrow([0, 0, 0], [0, 0, 1], cores[nome]) }));

    function mostrar(t) {
      const p = escala.ponto(valor.em(t));
      corpo.position.set(...p);
      guia?.place?.([p, [p[0], p[1], escala.base], p, [p[0], parede, p[2]]]);
      for (const { nome, no } of setas) {
        const vetor = valor[nome](t);
        no.place(
          p,
          vetor.map((c, i) => p[i] + (c / valor.maior[nome]) * SETA_MAXIMA[nome]),
        );
      }
    }
    mostrar(instante(v));
    if (!v.animar) return;
    const duracao = v.t1 - v.t0;
    // Percursos muito curtos ou longos são levados a um tempo que dá para acompanhar.
    const ritmo = duracao / Math.min(12, Math.max(3, duracao));
    return (s) => mostrar(v.t0 + Math.min(duracao, (s % (duracao / ritmo + PAUSA_S)) * ritmo));
  },
};
