import { anguloRampa, marcasRedondas, raioMetros, RAMPA, simular } from '../../blocos/movimento/fisica.ts';
import { criarCorpo, NOMES_DOS_CORPOS } from './corpos.js';
import { num, palette } from './kit.js';
import { criarVetor } from './vetor.js';

/** Os movimentos do bloco `movimento`, com a mesma simulação do desenho 2D. */
const V = 50;
const A = 38;
const PESO = 46;
/** Entre dois vetores paralelos: as pílulas não se tocam. */
const AFASTAR = 17;
const PAUSA = 1.1;
const AMOSTRAS = 120;
const COR = { a: '#d9483b', v: '#17833f', comp: '#0284c7', n: '#d97706' };
const PISO = '#8f99a8';
const TINTA = '#33415a';
const hex = (cor, reserva) => (/^#[0-9a-f]{6}$/i.test(cor) ? cor : reserva);
const nas =
  (...cenas) =>
  (v) =>
    cenas.includes(v.cena);

/** 1 quando os vetores estão na mesma reta, 0 quando já se distinguem; sem degrau entre um e outro. */
function colineares(a, b) {
  const m = Math.hypot(...a) * Math.hypot(...b);
  if (m < 1e-9) return 1;
  const u = Math.min(1, Math.abs(a[0] * b[1] - a[1] * b[0]) / m / 0.5);
  return 1 - u * u * (3 - 2 * u);
}

/** Tubo que se desenha aos poucos. `.ate(fração do comprimento)` */
function rastro(k, pontos, cor) {
  const tubo = k.tube(pontos, 0.95, cor, { look: 'glow', castShadow: false });
  tubo.material.emissiveIntensity = 0.35;
  const total = tubo.geometry.index.count;
  const porAnel = tubo.geometry.parameters.radialSegments * 6;
  tubo.ate = (f) =>
    tubo.geometry.setDrawRange(0, Math.floor((total / porAnel) * Math.max(0, Math.min(1, f))) * porAnel);
  return tubo;
}

/** Base com régua em metros pintada na borda da frente. */
function piso(k, { de, ate, fundo = 62, marcas, X, rotulos }) {
  const largura = ate - de;
  const meio = (de + ate) / 2;
  k.box(largura, fundo, 5, PISO, { at: [meio, 0, -2.5], round: 1.8 });
  if (!marcas) return;
  const faixa = 15;
  const pintura = k.panel(
    largura - 6,
    faixa,
    (ctx, W, H) => {
      const px = W / (largura - 6);
      ctx.fillStyle = ctx.strokeStyle = TINTA;
      ctx.lineWidth = 0.7 * px;
      ctx.beginPath();
      ctx.moveTo(0, 0.5 * px);
      ctx.lineTo(W, 0.5 * px);
      ctx.font = `600 ${8 * px}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const m of marcas) {
        const x = (X(m) - de - 3) * px;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 4 * px);
        if (rotulos) ctx.fillText(num(m) + (m === marcas.at(-1) ? ' m' : ''), x, H - 5 * px);
      }
      ctx.stroke();
    },
    {
      flat: true,
      lit: true,
      metalness: 0,
      roughness: 0.62,
      background: PISO,
      density: 5,
      at: [meio, -fundo / 2 + faixa / 2 + 2, 0.15],
    },
  );
  pintura.castShadow = false;
}

/** Geometria de cada cena: para onde vai cada ponto da simulação e o que existe em volta. */
const CENARIOS = {
  reta(k, v, sim, amostras, corpo) {
    const xs = amostras.map((e) => e.x);
    const min = Math.min(0, ...xs);
    const vao = Math.max(Math.max(0, ...xs) - min, 0.5);
    const X = (x) => -135 + ((x - min) / vao) * 250;
    if (v.grade) piso(k, { de: -165, ate: 165, marcas: marcasRedondas(min, min + vao, 6), X, rotulos: v.rotulos });
    const z = corpo.apoio;
    return { ponto: (e) => [X(e.x), 4, z], escala: 250 / vao, marca: (p) => [p[0], p[1], 0.4] };
  },
  obliquo(k, v, sim, amostras, corpo) {
    const alcance = sim.em(sim.T).x;
    const altura = sim.em(sim.T / 2).y;
    const S = Math.min(250 / alcance, 150 / altura);
    const x0 = (-alcance * S) / 2;
    const X = (x) => x0 + x * S;
    const z = corpo.apoio;
    if (v.grade) {
      piso(k, {
        de: x0 - 34,
        ate: x0 + alcance * S + 40,
        marcas: marcasRedondas(0, alcance, 5),
        X,
        rotulos: v.rotulos,
      });
      const topo = [X(alcance / 2), 4, z + altura * S];
      k.line([topo, [topo[0], 4, 0]], palette.steel, { dashed: true });
      if (v.rotulos) {
        // Ao lado da linha e por baixo dos vetores, que passam por aqui durante o voo.
        k.label(`H = ${num(altura)} m`, [topo[0] + 27, 4, (topo[2] + z) / 2 - 4], { size: 9.5 }).renderOrder = 18;
        k.label(`A = ${num(alcance)} m`, [topo[0], -31, -14], { size: 9.5 });
      }
      const arco = Array.from({ length: 16 }, (_, i) => {
        const q = (v.ang * Math.PI * i) / 15 / 180;
        return [x0 + 26 * Math.cos(q), 4, z + 26 * Math.sin(q)];
      });
      k.line(arco, TINTA);
      if (v.rotulos) {
        const meio = (v.ang * Math.PI) / 360;
        const onde = [x0 + 39 * Math.cos(meio), 4, z + 39 * Math.sin(meio)];
        k.label(`${num(v.ang)}°`, onde, { size: 9.5, plate: false, color: TINTA }).renderOrder = 18;
      }
    }
    return { ponto: (e) => [X(e.x), 4, z + e.y * S], escala: S, plano: 'xz' };
  },
  circular(k, v, sim, amostras, corpo) {
    const S = 88 / raioMetros({ raio: v.raio });
    const z = corpo.apoio + 1;
    k.lathe(
      [
        [0, -5],
        [122, -5],
        [125, -3.5],
        [125, -1],
        [123, 0],
        [0, 0],
      ],
      PISO,
      { castShadow: false },
    );
    if (v.grade) {
      for (const r of [44, 88]) k.torus(r, 0.35, '#a9b5c6', { at: [0, 0, 0.2], castShadow: false });
      for (let i = 0; i < 12; i++) {
        const q = (i * Math.PI) / 6;
        k.line(
          [
            [108 * Math.cos(q), 108 * Math.sin(q), 0.4],
            [117 * Math.cos(q), 117 * Math.sin(q), 0.4],
          ],
          TINTA,
        );
      }
    }
    k.cylinder(3.4, z + 5, palette.steel, { at: [0, 0, (z + 5) / 2], look: 'metal' });
    k.sphere(4.2, palette.dark, { at: [0, 0, z + 5] });
    const fio = k.rod([0, 0, z], [88, 0, z], 0.7, TINTA);
    const letra = v.rotulos ? k.label('R', [0, 0, 0], { size: 10, plate: false, color: TINTA }) : null;
    return {
      ponto: (e) => [e.x * S, e.y * S, z],
      escala: S,
      plano: 'xy',
      seguir(e, p) {
        fio.place([0, 0, z], p);
        letra?.position.set(p[0] * 0.3 + 11 * Math.sin(e.theta), p[1] * 0.3 - 11 * Math.cos(e.theta), z + 3);
      },
    };
  },
  pendulo(k, v) {
    const L = 118;
    const S = L / raioMetros({ raio: v.raio });
    const topo = 168;
    k.box(150, 56, 7, palette.dark, { at: [0, 22, 3.5], round: 2.5 });
    k.rod([0, 38, 7], [0, 38, topo + 8], 3, palette.steel, { look: 'metal' });
    k.rod([0, 42, topo], [0, -4, topo], 2.6, palette.steel, { look: 'metal' });
    k.sphere(4.6, palette.dark, { at: [0, 38, topo] });
    k.cylinder(4.4, 5, palette.dark, { at: [0, 0, topo], axis: 'y' });
    if (v.grade)
      k.line(
        [
          [0, 0, topo],
          [0, 0, topo - L - 16],
        ],
        palette.steel,
        { dashed: true },
      );
    const fio = k.rod([0, 0, topo], [0, 0, topo - L], 0.7, TINTA);
    const letra = v.rotulos ? k.label('θ', [0, 0, 0], { size: 11, plate: false, color: TINTA }) : null;
    const N = 14;
    const arco = v.grade ? k.line(Array(N).fill([0, 0, 0]), TINTA) : null;
    return {
      ponto: (e) => [e.x * S, 0, topo + e.y * S],
      escala: S,
      plano: 'xz',
      seguir(e, p) {
        fio.place([0, 0, topo], p);
        arco?.place(
          Array.from({ length: N }, (_, i) => {
            const q = (e.theta * i) / (N - 1);
            return [34 * Math.sin(q), 0, topo - 34 * Math.cos(q)];
          }),
        );
        if (!letra) return;
        letra.visible = Math.abs(e.theta) > 0.12;
        letra.position.set(43 * Math.sin(e.theta / 2), 0, topo - 43 * Math.cos(e.theta / 2));
      },
    };
  },
  rampa(k, v, sim, amostras, corpo) {
    const q = anguloRampa({ angulo: v.ang });
    const S = Math.min(230 / (RAMPA * Math.cos(q)), 150 / (RAMPA * Math.sin(q)));
    const base = RAMPA * Math.cos(q) * S;
    const alto = RAMPA * Math.sin(q) * S;
    const x0 = -base / 2;
    const fundo = 34;
    piso(k, { de: x0 - 26, ate: -x0 + 46, fundo: 58 });
    k.prism(
      [
        [x0, 0],
        [-x0, 0],
        [x0, alto],
      ],
      fundo,
      '#76859b',
      { plane: 'xz' },
    );
    const face = k.box(RAMPA * S, fundo, 1.4, '#a3adbb', { at: [0, 0, alto / 2], round: 0.4 });
    face.rotation.y = q;
    if (v.grade) {
      const frente = -fundo / 2 - 0.6;
      k.line(
        Array.from({ length: 14 }, (_, i) => {
          const b = Math.PI - (q * i) / 13;
          return [-x0 + 38 * Math.cos(b), frente, 38 * Math.sin(b)];
        }),
        TINTA,
      );
      if (v.rotulos)
        k.label(`θ = ${num((q * 180) / Math.PI)}°`, [-x0 - 62 * Math.cos(q / 2), frente - 1, 62 * Math.sin(q / 2)], {
          size: 9.5,
        });
    }
    const folga = corpo.apoio + 0.8;
    return {
      ponto: (e) => [x0 + e.x * S + Math.sin(q) * folga, 0, e.y * S + Math.cos(q) * folga],
      escala: S,
      plano: 'xz',
      inclinacao: q,
    };
  },
};
const cenarioDe = {
  mru: 'reta',
  mruv: 'reta',
  obliquo: 'obliquo',
  circular: 'circular',
  pendulo: 'pendulo',
  'plano-inclinado': 'rampa',
};
const dadosDe = (v) => ({ cena: v.cena, v0: v.v0, aceleracao: v.acel, angulo: v.ang, raio: v.raio, gravidade: v.grav });

export default {
  id: 'fis-movimento',
  name: 'Movimento com vetores',
  words:
    'mru mruv lançamento oblíquo circular pêndulo plano inclinado cinemática velocidade aceleração carrinho bola foguete satélite',
  icon: 'M3 18h18M5 18a2.500 2.500 0 1 0 5 0M12 11h8M17 8l3 3-3 3',
  color: '#2f69d2',
  still: 1.6,
  params: [
    {
      key: 'cena',
      label: 'Movimento',
      value: 'obliquo',
      options: [
        ['mru', 'MRU'],
        ['mruv', 'MRUV'],
        ['obliquo', 'Lançamento oblíquo'],
        ['circular', 'Circular'],
        ['pendulo', 'Pêndulo'],
        ['plano-inclinado', 'Plano inclinado'],
      ],
    },
    { key: 'corpo', label: 'Objeto', value: 'esfera', options: NOMES_DOS_CORPOS },
    {
      key: 'v0',
      label: 'Velocidade inicial',
      unit: 'm/s',
      min: 0,
      max: 100,
      step: 0.5,
      value: 18,
      when: (v) => v.cena !== 'pendulo',
    },
    { key: 'acel', label: 'Aceleração', unit: 'm/s²', min: -40, max: 40, step: 0.5, value: 3, when: nas('mruv') },
    {
      key: 'ang',
      label: 'Ângulo',
      unit: '°',
      min: 5,
      max: 85,
      step: 1,
      value: 42,
      when: nas('obliquo', 'pendulo', 'plano-inclinado'),
    },
    {
      key: 'raio',
      label: 'Raio ou comprimento',
      unit: 'cm',
      min: 60,
      max: 200,
      step: 5,
      value: 145,
      when: nas('circular', 'pendulo'),
    },
    {
      key: 'grav',
      label: 'Gravidade',
      unit: 'm/s²',
      min: 1,
      max: 25,
      step: 0.1,
      value: 9.8,
      when: nas('obliquo', 'pendulo', 'plano-inclinado'),
    },
    { key: 'animar', label: 'Tocar sem parar', value: true },
    {
      key: 'andamento',
      label: 'Instante mostrado',
      unit: '% do percurso',
      min: 0,
      max: 100,
      step: 0.5,
      value: 30,
      when: (v) => !v.animar,
    },
    { key: 'vetores', label: 'Mostrar vetores', value: true },
    { key: 'componentes', label: 'Mostrar componentes', value: false, when: nas('obliquo', 'plano-inclinado') },
    { key: 'trajetoria', label: 'Mostrar trajetória', value: true },
    { key: 'fantasmas', label: 'Deixar o objeto em cada instante', value: false },
    { key: 'marcas', label: 'Instantes marcados', min: 2, max: 12, step: 1, value: 7 },
    { key: 'grade', label: 'Mostrar eixos e régua', value: true },
    { key: 'rotulos', label: 'Mostrar rótulos', value: true },
    { key: 'corV', label: 'Cor da velocidade', value: COR.v, max: 7 },
    { key: 'corA', label: 'Cor da aceleração e do peso', value: COR.a, max: 7 },
  ],
  readings(v) {
    const sim = simular(dadosDe(v));
    const fim = sim.em(sim.T);
    if (v.cena === 'obliquo')
      return [
        ['Alcance', `${num(fim.x)} m`],
        ['Altura máxima', `${num(sim.em(sim.T / 2).y)} m`],
        ['Tempo de voo', `${num(sim.T)} s`],
      ];
    if (sim.ciclico) return [['Período', `${num(sim.T)} s`]];
    return [
      ['Duração', `${num(sim.T)} s`],
      ['Velocidade final', `${num(Math.hypot(fim.vx, fim.vy))} m/s`],
    ];
  },
  model: 'Sem atrito nem resistência do ar. O corpo não está em escala; os vetores de mesma cor estão entre si.',
  build(k, v, o) {
    const cor = o?.color ?? '#2f69d2';
    const sim = simular(dadosDe(v));
    const amostras = Array.from({ length: AMOSTRAS + 1 }, (_, i) => sim.em((sim.T * i) / AMOSTRAS));
    const corpo = criarCorpo(k, v.corpo, cor, { impulso: v.cena === 'mruv' && v.acel > 0 });
    const cenario = CENARIOS[cenarioDe[v.cena]](k, v, sim, amostras, corpo);
    const { ponto, escala, plano, inclinacao: q = 0 } = cenario;
    const reto = v.cena === 'mru' || v.cena === 'mruv';
    const deitado = plano === 'xy';
    const noPlano = (x, y) => (deitado ? [x, y, 0] : [x, 0, y]);

    function orientar(no, e) {
      if (deitado) no.rotation.z = e.theta + Math.PI / 2;
      else if (q) no.rotation.y = q;
      else if (v.cena === 'pendulo') no.rotation.y = -e.theta;
      else if (!reto && (v.corpo === 'foguete' || v.corpo === 'satelite')) no.rotation.y = -Math.atan2(e.vy, e.vx);
    }

    // Trajetória
    const pontos = amostras.map(ponto);
    const acumulado = [0];
    for (let i = 1; i < pontos.length; i++)
      acumulado.push(acumulado[i - 1] + Math.hypot(...pontos[i].map((c, n) => c - pontos[i - 1][n])));
    const total = acumulado.at(-1);
    let feito = null;
    const instantes = [];
    if (v.trajetoria) {
      if (!reto && total > 1) {
        k.line(pontos, palette.steel, { dashed: true });
        feito = rastro(k, pontos, cor);
      }
      // Na volta do pêndulo as marcas cairiam sobre as da ida.
      const ate = v.cena === 'pendulo' ? sim.T / 2 : sim.T;
      const n = Math.max(1, Math.round(v.marcas) - 1);
      for (let i = 0; i <= n - (deitado ? 1 : 0); i++) {
        const e = sim.em((ate * i) / n);
        const p = ponto(e);
        let no;
        if (v.fantasmas) {
          const copia = criarCorpo(k, v.corpo, cor, { fantasma: 0.16 + (0.2 * i) / n });
          copia.rolar(e.s * escala);
          orientar(copia.no, e);
          no = copia.no;
        } else no = reto ? k.cylinder(3.4, 0.7, cor, { castShadow: false }) : k.sphere(2, cor, { castShadow: false });
        no.position.set(...(reto && !v.fantasmas ? cenario.marca(p) : p));
        instantes.push({ t: e.t, p, no });
      }
    }

    // Vetores: escala fixa durante todo o movimento, para o tamanho significar o módulo.
    const ev = V / Math.max(1e-6, ...amostras.map((e) => Math.hypot(e.vx, e.vy)));
    const ea = A / Math.max(1e-6, ...amostras.map((e) => Math.hypot(e.ax, e.ay)));
    const corV = hex(v.corV, COR.v);
    const corA = hex(v.corA, COR.a);
    const novo = (letra, tom, opcoes) => criarVetor(k, letra, tom, { rotulo: v.rotulos, ...opcoes });
    const setas = {};
    let paralelogramo = null;
    if (v.vetores) {
      setas.v = novo('v', corV);
      if (v.cena === 'plano-inclinado') {
        setas.p = novo('P', corA);
        setas.n = novo('N', COR.n);
      } else if (v.cena !== 'mru')
        setas.a = novo(v.cena === 'obliquo' ? 'g' : 'a', corA, { indice: deitado ? 'c' : '' });
      if (v.componentes && (q || v.cena === 'obliquo')) {
        const letra = q ? 'P' : 'v';
        setas.x = novo(letra, COR.comp, { indice: 'x', componente: true });
        setas.y = novo(letra, COR.comp, { indice: 'y', componente: true });
        paralelogramo = k.line(
          [
            [0, 0, 0],
            [0, 0, 0],
            [0, 0, 0],
          ],
          COR.comp,
          { dashed: true, opacity: 0.7 },
        );
      }
    }
    const soma = (p, d) => p.map((c, i) => c + d[i]);

    function vetores(e, p) {
      if (!setas.v) return;
      const vv = [e.vx * ev, e.vy * ev];
      const aa = [e.ax * ea, e.ay * ea];
      if (reto) {
        const z = corpo.apoio * 2 + 8;
        setas.v.place([p[0], p[1], z], noPlano(...vv));
        setas.a?.place([p[0], p[1], z + AFASTAR], noPlano(...aa));
        return;
      }
      if (deitado) {
        const z = [0, 0, corpo.apoio * 0.6];
        setas.v.place(soma(p, z), noPlano(...vv));
        setas.a.place(soma(p, z), noPlano(...aa));
        return;
      }
      const o = p;
      if (q) {
        const [sen, cos] = [Math.sin(q), Math.cos(q)];
        const px = [PESO * sen * cos, 0, -PESO * sen * sen];
        const py = [-PESO * cos * sen, 0, -PESO * cos * cos];
        setas.p.place(o, [0, 0, -PESO]);
        setas.n.place(o, [PESO * cos * sen, 0, PESO * cos * cos]);
        setas.v.place(soma(o, [sen * AFASTAR, 0, cos * AFASTAR]), noPlano(...vv));
        setas.x?.place(o, px);
        setas.y?.place(o, py, [-Math.max(0, 15 - 55 * sen), 0, 0]);
        paralelogramo?.place([soma(o, px), soma(o, [0, 0, -PESO]), soma(o, py)]);
        return;
      }
      if (v.cena === 'pendulo') {
        const junto = colineares(vv, aa) * AFASTAR;
        setas.a.place(o, noPlano(...aa));
        setas.v.place(soma(o, [junto * Math.sin(e.theta), 0, -junto * Math.cos(e.theta)]), noPlano(...vv));
        return;
      }
      const junto = setas.x ? colineares(vv, [1, 0]) : 0;
      setas.a.place(soma(o, [setas.x ? -AFASTAR : 0, 0, 0]), noPlano(...aa));
      setas.v.place(soma(o, [0, 0, junto * AFASTAR]), noPlano(...vv));
      // Na descida a letra de v cruza a altura da de vx, que desliza para a frente e abre passagem.
      const perto = Math.max(0, 1 - Math.abs(junto * AFASTAR + vv[1]) / 24);
      setas.x?.place(o, [vv[0], 0, 0], [22 * perto * (2 - perto), 0, 0]);
      setas.y?.place(o, [0, 0, vv[1]]);
      if (paralelogramo) {
        paralelogramo.visible = junto < 0.8;
        paralelogramo.place([soma(o, [vv[0], 0, 0]), soma(o, noPlano(...vv)), soma(o, [0, 0, vv[1]])]);
      }
    }

    function mostrar(t) {
      const e = sim.em(t);
      const p = ponto(e);
      corpo.no.position.set(...p);
      orientar(corpo.no, e);
      if (v.cena !== 'pendulo') corpo.rolar(e.s * escala);
      cenario.seguir?.(e, p);
      const i = Math.min(AMOSTRAS, (t / sim.T) * AMOSTRAS);
      const i0 = Math.floor(i);
      feito?.ate((acumulado[i0] + ((acumulado[i0 + 1] ?? total) - acumulado[i0]) * (i - i0)) / total);
      for (const m of instantes)
        m.no.visible = m.t <= t + sim.T * 1e-4 && !(v.fantasmas && Math.hypot(...m.p.map((c, n) => c - p[n])) < 5);
      vetores(e, p);
    }

    mostrar((sim.T * v.andamento) / 100);
    if (!v.animar) return;
    // Mesma regra do 2D: tempo real quando dá para acompanhar.
    const dura = Math.max(2.8, Math.min(7, sim.T));
    return (s) => mostrar((sim.ciclico ? (s % dura) / dura : Math.min(1, (s % (dura + PAUSA)) / dura)) * sim.T);
  },
};
