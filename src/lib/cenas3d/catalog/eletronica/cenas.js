// Experimentos clássicos de aula, montados na protoboard (`elx-protoboard`) como o aluno faz. Os componentes
// se encaixam nos furos; fontes, instrumentos e módulos de bancada ficam fora da placa e ligam por jumpers.
// Vermelho no +, preto no terra. Alimentação nas trilhas de cima; instrumentos atrás da placa.
// Os números dos textos foram conferidos com `formas3d.mjs circuito`.
import { boardLayout } from '../../circuits/look.js';

// Cores dos fios em hexadecimal: o formato que a cena salva no site exige.
const VERMELHO = '#d42a25',
  PRETO = '#1b1d22',
  AMARELO = '#eeb215',
  AZUL = '#1f57c9',
  VERDE = '#178a4c';

/** Ligações das peças de bancada (mm a partir do centro). */
const BORNES = {
  fonte: { neg: [-50, -75], pos: [50, -75] },
  'fonte-dupla': { neg: [-50, -75], com: [0, -75], pos: [50, -75] },
  gerador: { neg: [-50, -75], pos: [50, -75] },
  osciloscopio: { ch1: [75, -50], ch2: [125, -50], gnd: [175, -50] },
  multimetro: { com: [0, -50], vma: [50, -50] },
  voltimetro: { pos: [-50, -50], neg: [50, -50] },
  amperimetro: { pos: [-50, -50], neg: [50, -50] },
  'transformador-tomada': { neg: [-50, -50], pos: [50, -50] },
  pilhas: { neg: [-50, 0], pos: [50, 0] },
  entrada: { vcc: [-50, 25], out: [50, 0], gnd: [-50, -25] },
  nivel: { in: [-50, 0], gnd: [50, 0] },
  display7: { d: [-50, -75], c: [-25, -75], b: [0, -75], a: [25, -75], vcc: [-75, 25], gnd: [75, 25] },
  arduino: {
    gnd3: [-37.5, 112.5],
    d13: [-25, 112.5],
    d12: [-12.5, 112.5],
    d11: [0, 112.5],
    d10: [12.5, 112.5],
    d9: [25, 112.5],
    d7: [62.5, 112.5],
    d6: [75, 112.5],
    '5v': [25, -125],
    gnd: [37.5, -125],
    a0: [87.5, -125],
  },
};

/** Peça de bancada com as posições dos seus bornes: `{ peca, pos: [x, y], … }`. */
function bancada(part, tipo, x, y, opts) {
  const peca = part(`elx-${tipo}`, { x, y, ...opts });
  return { peca, ...Object.fromEntries(Object.entries(BORNES[tipo]).map(([n, [dx, dy]]) => [n, [x + dx, y + dy]])) };
}

/**
 * Protoboard no centro da cena. Furos pelo nome: `a`–`j` + coluna (`e12`) ou trilha + coluna (`+T7` é o furo da
 * trilha + de cima na coluna 7; `-B` é a − de baixo).
 */
function protoboard(part, tamanho = 'media') {
  const { holes } = boardLayout(tamanho);
  const furos = new Map(holes.map((h) => [h.name, [h.x, h.y]]));
  const primeira = furos.get('a1')[0];
  const trilhas = { '+T': 106.25, '-T': 93.75, '+B': -93.75, '-B': -106.25 };
  part('elx-protoboard', { params: { tamanho } });
  const furo = (nome) => {
    if (Array.isArray(nome)) return nome;
    const [, trilha, coluna] = nome.match(/^([+-][TB])(\d+)$/) ?? [];
    const at = trilha ? [primeira + (coluna - 1) * 12.5, trilhas[trilha]] : furos.get(nome);
    if (!at || (trilha && !holes.some((h) => h.x === at[0] && h.y === at[1]))) throw Error(`Furo inexistente: ${nome}`);
    return at;
  };
  return {
    furo,
    /** Jumper entre dois furos ou bornes. */
    fio(cor, de, para) {
      const [x, y] = furo(de),
        [x2, y2] = furo(para);
      part('elx-fio', { x, y, color: cor, params: { dx: x2 - x, dy: y2 - y } });
    },
    /** Peça de dois terminais (a 100 mm um do outro): o primeiro (a, +, ânodo) no furo `de`. */
    entre(id, de, para, opts) {
      const [x, y] = furo(de),
        [x2, y2] = furo(para);
      if (Math.hypot(x2 - x, y2 - y) !== 100) throw Error(`${id}: ${de} e ${para} não ficam a 100 mm`);
      const turn = (Math.atan2(y2 - y, x2 - x) * 180) / Math.PI;
      return part(id, { x: (x + x2) / 2, y: (y + y2) / 2, turn, ...opts });
    },
    /** Outras peças: o terminal que fica em `[dx, dy]` (antes do giro) vai para o furo. */
    em(id, nome, [dx, dy], opts) {
      const [x, y] = furo(nome),
        giro = opts?.turn === 180 ? -1 : 1;
      return part(id, { x: x - giro * dx, y: y - giro * dy, ...opts });
    },
  };
}

/** Vista de cima e de frente, com deslocamento opcional (fração da largura e da altura). */
const vista = (zoom, pan, tilt = 40, turn = 0) => ({ turn, tilt, zoom, ...(pan ? { pan } : null) });

const cena = (id, name, hint, build) => ({ id: `elx-cena-${id}`, name, hint, build });

/* ================= Corrente contínua ================= */

const ohm = cena('ohm', 'Lei de Ohm', 'Tensão, resistência e corrente', ({ part, step }) => {
  const p = protoboard(part);
  const f = bancada(part, 'fonte', -325, 275, { params: { tensao: 5 } });
  const amp = bancada(part, 'multimetro', 0, 275, { name: 'Amperímetro (mA)', params: { modo: 'ma' } });
  const volt = bancada(part, 'voltimetro', 300, 275, { params: { escala: '10' } });
  const r = p.entre('elx-resistor', 'd11', 'd19', { params: { R: 1000, potencia: '0.5' } });
  const fonte = f.peca;
  p.fio(VERMELHO, f.pos, '+T3');
  p.fio(PRETO, f.neg, '-T4');
  p.fio(VERMELHO, '+T9', amp.vma);
  p.fio(AMARELO, amp.com, 'a11');
  p.fio(PRETO, 'a19', '-T19');
  p.fio(VERDE, volt.pos, 'b11');
  p.fio(PRETO, volt.neg, 'b19');
  step('5 V sobre 1 kΩ', vista(100), [], {
    note: 'A corrente dá a volta: fonte, amperímetro, resistor e fonte.',
    badge: 'I = U / R ≈ 5 mA',
  });
  step('Dobrar a tensão', vista(100), [[fonte, { tensao: 10 }]], {
    note: 'Mesma resistência, o dobro da tensão: o dobro da corrente.',
    badge: '10 V / 1 kΩ ≈ 10 mA',
  });
  step(
    'Dobrar a resistência',
    vista(100),
    [
      [fonte, { tensao: 10 }],
      [r, { R: 2000 }],
    ],
    {
      note: 'Com 2 kΩ a corrente cai pela metade.',
      badge: '10 V / 2 kΩ ≈ 5 mA',
    },
  );
});

const divisor = cena('divisor', 'Divisor de tensão', 'Dois resistores repartem a tensão', ({ part, pin, step }) => {
  const p = protoboard(part);
  const fonte = bancada(part, 'fonte', -200, 275, { params: { tensao: 9 } });
  const volt = bancada(part, 'voltimetro', 150, 275, { params: { escala: '10' } });
  const r1 = p.entre('elx-resistor', 'd7', 'd15', { name: 'R1', params: { R: 1000 } });
  const r2 = p.entre('elx-resistor', 'c15', 'c23', { name: 'R2', params: { R: 2000 } });
  p.fio(VERMELHO, fonte.pos, '+T4');
  p.fio(PRETO, fonte.neg, '-T5');
  p.fio(VERMELHO, '+T7', 'a7');
  p.fio(PRETO, 'a23', '-T23');
  p.fio(AMARELO, volt.pos, 'a15');
  p.fio(PRETO, volt.neg, 'b23');
  pin('R1', r1, [0, 0, 20], [0, -40], '#4053bb', [0, 1]);
  pin('R2', r2, [0, 0, 20], [0, -40], '#4053bb', [0, 1]);
  step('9 V em dois resistores', vista(105), [], { note: 'R1 e R2 em série; o voltímetro mede só sobre R2.' });
  step('Saída em 6 V', vista(140, [-0.11, 0]), [], {
    note: 'A tensão se divide na proporção das resistências.',
    badge: 'U₂ = 9 · 2/(1+2) = 6 V',
  });
  step('R2 igual a R1', vista(105), [[r2, { R: 1000 }]], {
    note: 'Resistores iguais repartem a tensão ao meio.',
    badge: 'U₂ = 4,5 V',
  });
});

const serieParalelo = cena(
  'serie-paralelo',
  'Série e paralelo',
  'Duas lâmpadas, duas ligações',
  ({ part, pin, step }) => {
    const p = protoboard(part, 'grande');
    const lamp = (de, para, name) => p.entre('elx-lampada', de, para, { name, params: { vn: 6, pn: 3 } });
    // Série, à esquerda
    const pilhas1 = bancada(part, 'pilhas', -325, 200, { name: 'Pilhas 6 V' });
    const total1 = bancada(part, 'amperimetro', -125, 300, { name: 'Total em série', params: { escala: '5' } });
    lamp('d6', 'd14', 'L1 série');
    const s2 = lamp('c14', 'c22', 'L2 série');
    p.fio(VERMELHO, pilhas1.pos, total1.pos);
    p.fio(VERMELHO, total1.neg, 'a6');
    p.fio(PRETO, 'a22', pilhas1.neg);
    // Paralelo, à direita: cada lâmpada vai da trilha + à trilha −
    const pilhas2 = bancada(part, 'pilhas', 75, 200, { name: 'Pilhas 6 V' });
    const total2 = bancada(part, 'amperimetro', 300, 300, { name: 'Total em paralelo', params: { escala: '5' } });
    const p1 = lamp('d35', 'd43', 'L1 paralelo');
    lamp('d47', 'd55', 'L2 paralelo');
    p.fio(VERMELHO, pilhas2.pos, total2.pos);
    p.fio(VERMELHO, total2.neg, '+T39');
    p.fio(PRETO, pilhas2.neg, '-T33');
    p.fio(VERMELHO, '+T35', 'a35');
    p.fio(VERMELHO, '+T47', 'a47');
    p.fio(PRETO, 'a43', '-T43');
    p.fio(PRETO, 'a55', '-T55');
    pin('Série', s2, [-50, 0, 60], [0, -40], '#4053bb', [0, 1]);
    pin('Paralelo', p1, [40, 0, 60], [30, -40], '#4053bb', [0, 2]);
    step('Duas ligações', vista(100), [], { note: 'Mesmas pilhas e mesmas lâmpadas, ligadas de dois jeitos.' });
    step('Em série', vista(160, [0.52, 0]), [], {
      note: 'Uma só corrente passa pelas duas, que dividem a tensão e brilham pouco.',
      badge: '≈ 3,1 V em cada · 0,26 A',
    });
    step('Em paralelo', vista(160, [-0.37, 0], 40, 8), [], {
      note: 'Cada lâmpada recebe quase 6 V; a pilha fornece a soma das correntes.',
      badge: '≈ 5,7 V em cada · 0,96 A',
    });
  },
);

const led = cena('led', 'LED com resistor', 'O resistor limita a corrente', ({ part, step }) => {
  const p = protoboard(part);
  const fonte = bancada(part, 'fonte', -250, 275, { params: { tensao: 5 } });
  const amp = bancada(part, 'multimetro', 100, 275, { name: 'Amperímetro (mA)', params: { modo: 'ma' } });
  const r = p.entre('elx-resistor', 'd9', 'd17', { params: { R: 330 } });
  const d = p.entre('elx-led', 'c17', 'c25', { params: { cor: 'red' } });
  p.fio(VERMELHO, fonte.pos, '+T3');
  p.fio(PRETO, fonte.neg, '-T5');
  p.fio(VERMELHO, '+T8', amp.vma);
  p.fio(AMARELO, amp.com, 'a9');
  p.fio(PRETO, 'a25', '-T25');
  step('LED aceso', vista(110), [], {
    note: 'O resistor segura a tensão que sobra: 5 V menos cerca de 2 V do LED.',
    badge: 'R = 330 Ω',
  });
  step('Resistor menor', vista(110), [[r, { R: 150 }]], {
    note: 'Menos resistência, mais corrente, mais brilho.',
    badge: 'R = 150 Ω',
  });
  step(
    'LED azul',
    vista(110),
    [
      [r, { R: 150 }],
      [d, { cor: 'blue' }],
    ],
    {
      note: 'O azul precisa de mais tensão; sobra menos para o resistor e a corrente cai.',
    },
  );
});

const zener = cena('zener', 'Zener regulando', 'A saída fica perto de 5,1 V', ({ part, step }) => {
  const p = protoboard(part);
  const f = bancada(part, 'fonte', -250, 275, { params: { tensao: 9 } });
  const volt = bancada(part, 'voltimetro', 100, 275, { params: { escala: '10' } });
  p.entre('elx-resistor', 'd3', 'd11', { name: 'R série 220 Ω', params: { R: 220, potencia: '1' } });
  p.entre('elx-zener', 'c19', 'c11', { params: { vz: '5.1' } });
  const carga = p.entre('elx-resistor', 'h11', 'h19', { name: 'Carga', params: { R: 1000 } });
  const fonte = f.peca;
  p.fio(VERMELHO, f.pos, '+T1');
  p.fio(PRETO, f.neg, '-T2');
  p.fio(VERMELHO, '+T3', 'a3');
  p.fio(AMARELO, 'e11', 'f11');
  p.fio(PRETO, 'e19', 'f19');
  p.fio(PRETO, 'a19', '-T19');
  p.fio(AMARELO, volt.pos, 'b11');
  p.fio(PRETO, volt.neg, 'b19');
  step('Entrada de 9 V', vista(105), [], {
    note: 'O zener, invertido, desvia o excesso e prende a saída.',
    badge: 'saída = 4,9 V',
  });
  step('Entrada de 12 V', vista(105), [[fonte, { tensao: 12 }]], {
    note: 'A entrada sobe 3 V e a saída quase não muda.',
    badge: 'saída ≈ 5,0 V',
  });
  step(
    'Carga pesada',
    vista(105),
    [
      [fonte, { tensao: 9 }],
      [carga, { R: 220 }],
    ],
    {
      note: 'A carga puxa corrente demais, o zener para de conduzir e a regulação se perde.',
      badge: 'saída = 4,5 V',
    },
  );
});

/* ================= Sinais e osciloscópio ================= */

const escopo = (part, x, params, y = 150) => part('elx-osciloscopio', { x, y, params });

const rc = cena('rc', 'Carga e descarga RC', 'Capacitor no osciloscópio', ({ part, pin, step }) => {
  const p = protoboard(part);
  const g = bancada(part, 'gerador', -325, 275, { params: { forma: 'square', freq: 100, faixa: '1', vpp: 5, offset: 2.5 } });
  const o = bancada(part, 'osciloscopio', 125, 275, { params: { tdiv: '0.002', vdiv1: '2', pos1: 0.5, vdiv2: '2', pos2: -3, nivel: 2.5 } });
  const r = p.entre('elx-resistor', 'd7', 'd15', { params: { R: 1000 } });
  const c = p.entre('elx-capacitor-poliester', 'c15', 'c23', { params: { C: 1000 } });
  pin('R · 1 kΩ', r, [0, 0, 16], [0, 95], '#087F78', [0]);
  pin('C · 1 µF', c, [0, 0, 16], [0, -100], '#6346A5', [0]);
  p.fio(VERMELHO, g.pos, 'a7');
  p.fio(PRETO, g.neg, '-T4');
  p.fio(PRETO, 'a23', '-T23');
  p.fio(AMARELO, o.ch1, 'b7');
  p.fio(AZUL, o.ch2, 'a15');
  p.fio(PRETO, o.gnd, '-T27');
  step('Onda quadrada no RC', vista(280, [0.04, 0.03], 18), [], {
    note: 'Siga os fios. O amarelo leva a entrada ao CH1. Qual tensão o fio azul leva ao CH2?',
  });
  const tela = vista(220, [-0.14, 0.38], 70);
  step('Carga e descarga', tela, [], {
    note: 'CH1 mostra a entrada. CH2 mede a tensão no capacitor. Qual curva demora mais para subir?',
    badge: '$\\tau=RC=1\\,\\mathrm{ms}$',
  });
  step('Resistor maior', tela, [[r, { R: 4700 }]], {
    note: 'Com $4{,}7\\,\\mathrm{k}\\Omega$, leia o mínimo e o máximo de CH2 nos ciclos seguintes.',
    badge: '$\\tau=4{,}7\\,\\mathrm{ms}$',
  });
});

const passaBaixas = cena(
  'passa-baixas',
  'Filtro passa-baixas',
  'Gerador de funções e osciloscópio',
  ({ part, step }) => {
    const p = protoboard(part);
    const gerador = bancada(part, 'gerador', -325, 275, { params: { forma: 'sine', freq: 0.2, faixa: '1000', vpp: 6 } });
    const osc = bancada(part, 'osciloscopio', 125, 275, { params: { tdiv: '0.001', vdiv1: '2', pos1: 1.5, vdiv2: '2', pos2: -2 } });
    p.entre('elx-resistor', 'd7', 'd15', { params: { R: 1000 } });
    p.entre('elx-capacitor-poliester', 'c15', 'c23', { params: { C: 100 } });
    const g = gerador.peca,
      o = osc.peca;
    p.fio(VERMELHO, gerador.pos, 'a7');
    p.fio(PRETO, gerador.neg, '-T4');
    p.fio(PRETO, 'a23', '-T23');
    p.fio(AMARELO, osc.ch1, 'b7');
    p.fio(AZUL, osc.ch2, 'a15');
    p.fio(PRETO, osc.gnd, '-T27');
    step('200 Hz: passa', vista(95), [], {
      note: 'CH1 entra, CH2 sai sobre o capacitor, quase iguais.',
      badge: 'f ≪ fc',
    });
    step(
      'Frequência de corte',
      vista(150, [-0.22, 0.2], 40),
      [
        [g, { freq: 1.5 }],
        [o, { tdiv: '0.0001' }],
      ],
      {
        note: 'Com 1,5 kHz a saída cai a cerca de 70 % e atrasa 45°.',
        badge: 'fc = 1/(2πRC) ≈ 1,5 kHz',
      },
    );
    step(
      '10 kHz: bloqueia',
      vista(150, [-0.22, 0.2], 40),
      [
        [g, { freq: 10 }],
        [o, { tdiv: '0.00002' }],
      ],
      {
        note: 'Sinal rápido demais para carregar o capacitor: a saída quase some.',
        badge: 'saída ≈ 16 %',
      },
    );
  },
);

const rlc = cena('rlc', 'Ressonância RLC', 'A corrente é máxima em f₀', ({ part, step }) => {
  const p = protoboard(part);
  const gerador = bancada(part, 'gerador', -325, 275, { params: { forma: 'sine', freq: 1, faixa: '1000', vpp: 6 } });
  const osc = bancada(part, 'osciloscopio', 125, 275, { params: { tdiv: '0.0002', vdiv1: '2', pos1: 1.5, vdiv2: '2', pos2: -2 } });
  p.entre('elx-indutor', 'd3', 'd11', { params: { L: 10, rs: 0.5 } });
  p.entre('elx-capacitor-poliester', 'c11', 'c19', { params: { C: 100 } });
  p.entre('elx-resistor', 'd19', 'd27', { params: { R: 100, potencia: '0.5' } });
  const g = gerador.peca,
    o = osc.peca;
  p.fio(VERMELHO, gerador.pos, 'a3');
  p.fio(PRETO, gerador.neg, '-T4');
  p.fio(PRETO, 'a27', '-T27');
  p.fio(AMARELO, osc.ch1, 'b3');
  p.fio(AZUL, osc.ch2, 'a19');
  p.fio(PRETO, osc.gnd, '-T29');
  step('1 kHz: abaixo de f₀', vista(95), [], { note: 'L, C e R em série. CH2 mede o resistor, ou seja, a corrente.' });
  step(
    'Ressonância',
    vista(150, [-0.22, 0.2], 40),
    [
      [g, { freq: 5 }],
      [o, { tdiv: '0.00005' }],
    ],
    {
      note: 'L e C se cancelam: a corrente é máxima e fica em fase com a entrada.',
      badge: 'f₀ = 1/(2π√LC) ≈ 5 kHz',
    },
  );
  step(
    '20 kHz: acima de f₀',
    vista(150, [-0.22, 0.2], 40),
    [
      [g, { freq: 20 }],
      [o, { tdiv: '0.00001' }],
    ],
    {
      note: 'Agora o indutor domina e a corrente volta a cair.',
    },
  );
});

/* ================= Retificadores ================= */

const meiaOnda = cena('meia-onda', 'Retificador de meia onda', 'Diodo e capacitor de filtro', ({ part, step }) => {
  const p = protoboard(part);
  const t = bancada(part, 'transformador-tomada', -300, 275, { params: { tensao: '12' } });
  const o = bancada(part, 'osciloscopio', 150, 275, { params: { tdiv: '0.005', vdiv1: '10', pos1: 1.5, vdiv2: '10', pos2: -2.5 } });
  p.entre('elx-diodo-1n4007', 'c3', 'c11');
  p.entre('elx-resistor', 'h11', 'h19', { name: 'Carga 1 kΩ', params: { R: 1000, potencia: '1' } });
  const ch = p.entre('elx-chave', 'd11', 'd19', { name: 'Liga o capacitor', params: { ligada: false } });
  p.entre('elx-capacitor-eletrolitico', 'c19', 'c27', { params: { C: 100, tensao: '35' } });
  p.fio(VERMELHO, t.pos, 'a3');
  p.fio(PRETO, t.neg, '-T2');
  p.fio(AMARELO, 'e11', 'f11');
  p.fio(PRETO, 'j19', '-B19');
  p.fio(PRETO, '-T29', '-B29');
  p.fio(PRETO, 'a27', '-T27');
  p.fio(AMARELO, o.ch1, 'b3');
  p.fio(AZUL, o.ch2, 'a11');
  p.fio(PRETO, o.gnd, '-T23');
  step('Só o diodo', vista(90), [], {
    note: 'CH1 é a tensão alternada; CH2 é a carga. O diodo corta o semiciclo negativo.',
  });
  step('Meia onda', vista(140, [-0.29, 0.2], 40), [], { note: 'A carga recebe pulsos, um por ciclo, 60 por segundo.' });
  step('Com capacitor', vista(95), [[ch, { ligada: true }]], {
    note: 'O capacitor enche no pico e sustenta a tensão entre os pulsos.',
    badge: '100 µF: ondulação ≈ 2,5 V',
  });
});

const ponte = cena('ponte', 'Ponte retificadora', 'Onda completa com filtro', ({ part, step }) => {
  const p = protoboard(part);
  const t = bancada(part, 'transformador-tomada', -300, 275, { params: { tensao: '12' } });
  const o = bancada(part, 'osciloscopio', 150, 275, { params: { tdiv: '0.005', vdiv1: '5', pos1: -2, on2: false } });
  p.em('elx-ponte', 'e3', [-37.5, 0]);
  p.entre('elx-resistor', 'd13', 'd21', { name: 'Carga 1 kΩ', params: { R: 1000, potencia: '1' } });
  const ch = p.entre('elx-chave', 'h13', 'h21', { name: 'Liga o capacitor', params: { ligada: false } });
  p.entre('elx-capacitor-eletrolitico', 'g21', 'g29', { params: { C: 100, tensao: '35' } });
  p.fio(VERMELHO, t.pos, 'a5');
  p.fio(VERDE, t.neg, 'a7');
  // As saídas + e − da ponte vão para as trilhas.
  p.fio(VERMELHO, 'a3', '+T3');
  p.fio(PRETO, 'a9', '-T9');
  p.fio(VERMELHO, '+T13', 'a13');
  p.fio(PRETO, 'a21', '-T21');
  p.fio(AMARELO, 'e13', 'f13');
  p.fio(PRETO, 'j29', '-B29');
  p.fio(PRETO, '-T28', '-B28');
  p.fio(AMARELO, o.ch1, 'b13');
  p.fio(PRETO, o.gnd, '-T23');
  step('Quatro diodos', vista(90), [], { note: 'A ponte vira o semiciclo negativo para o mesmo sentido.' });
  step('Onda completa', vista(140, [-0.29, 0.2], 40), [], {
    note: 'O osciloscópio vê dois pulsos por ciclo: 120 por segundo.',
  });
  step('Com capacitor', vista(95), [[ch, { ligada: true }]], {
    note: 'Pulsos mais próximos deixam a tensão filtrada com menos ondulação.',
    badge: '100 µF: ondulação ≈ 1,1 V',
  });
});

/* ================= Transistores e amplificadores ================= */

const chaveTransistor = cena(
  'chave-transistor',
  'Transistor como chave',
  'Corrente pequena comanda grande',
  ({ part, pin, step }) => {
    const p = protoboard(part);
    const fonte = bancada(part, 'fonte', -250, 275, { params: { tensao: 5 } });
    p.entre('elx-lampada', 'd3', 'd11', { params: { vn: 6, pn: 0.5 } });
    const q = p.em('elx-bc547', 'e11', [-25, 0]);
    const rb = p.entre('elx-resistor', 'b13', 'b21', { name: 'R da base', params: { R: 1000 } });
    const ch = p.entre('elx-chave', 'c21', 'c29', { params: { ligada: false } });
    p.fio(VERMELHO, fonte.pos, '+T1');
    p.fio(PRETO, fonte.neg, '-T2');
    p.fio(VERMELHO, '+T3', 'a3');
    p.fio(VERMELHO, '+T29', 'a29');
    p.fio(PRETO, 'a15', '-T15');
    pin('BC547', q, [0, 0, 40], [-70, -20], '#4053bb', [0, 1, 2]);
    step('Base sem corrente', vista(125), [], {
      note: 'Chave aberta: o transistor não conduz e a lâmpada fica apagada.',
    });
    step('Chave fechada', vista(125), [[ch, { ligada: true }]], {
      note: 'Poucos miliampères na base fecham o caminho da lâmpada.',
      badge: 'Ib ≈ 4,2 mA comanda Ic ≈ 68 mA',
    });
    step(
      'Base fraca',
      vista(125),
      [
        [ch, { ligada: true }],
        [rb, { R: 100000 }],
      ],
      {
        note: 'Com 100 kΩ o transistor não satura e a lâmpada quase não acende.',
        badge: 'Ic ≈ hFE · Ib',
      },
    );
  },
);

const emissorComum = cena(
  'emissor-comum',
  'Amplificador emissor comum',
  'Ganho visto no osciloscópio',
  ({ part, step }) => {
    const p = protoboard(part);
    const fonte = bancada(part, 'fonte', -450, 275, { params: { tensao: 12 } });
    const osc = bancada(part, 'osciloscopio', -50, 275, { params: { tdiv: '0.0002', vdiv1: '0.5', pos1: 2, acop1: 'ac', vdiv2: '0.5', pos2: -1.5, acop2: 'ac' } });
    const gerador = bancada(part, 'gerador', 375, 275, { params: { forma: 'sine', freq: 1, faixa: '1000', vpp: 0.4 } });
    const g = gerador.peca,
      o = osc.peca;
    p.em('elx-bc547', 'a15', [-25, 0]);
    p.entre('elx-resistor', 'e7', 'e15', { name: 'Rc 4,7 kΩ', params: { R: 4700 } });
    p.entre('elx-resistor', 'b9', 'b17', { name: 'R1 47 kΩ', params: { R: 47000 } });
    p.entre('elx-resistor', 'd17', 'j17', { name: 'R2 10 kΩ', params: { R: 10000 } });
    p.entre('elx-resistor', 'b19', 'b27', { name: 'Re 1 kΩ', params: { R: 1000 } });
    p.entre('elx-capacitor-poliester', 'e17', 'e25', { name: 'C de entrada 100 nF', params: { C: 100 } });
    p.fio(VERMELHO, fonte.pos, '+T4');
    p.fio(PRETO, fonte.neg, '-T3');
    p.fio(VERMELHO, '+T7', 'a7');
    p.fio(VERMELHO, '+T9', 'a9');
    p.fio(PRETO, 'a27', '-T27');
    p.fio(PRETO, 'i17', '-B17');
    p.fio(PRETO, '-T29', '-B29');
    p.fio(AMARELO, gerador.pos, 'a25');
    p.fio(PRETO, gerador.neg, '-T22');
    // CH1 = entrada no gerador; CH2 = coletor.
    p.fio(AMARELO, osc.ch1, 'b25');
    p.fio(AZUL, osc.ch2, 'c15');
    p.fio(PRETO, osc.gnd, '-T23');
    step('Polarização', vista(85), [], { note: 'R1 e R2 fixam a base; o capacitor deixa entrar só o sinal.' });
    step('Ganho no osciloscópio', vista(140, [0.33, 0.34], 40), [], {
      note: 'A saída é maior que a entrada e invertida.',
      badge: 'ganho ≈ −Rc/Re ≈ −4,6',
    });
    step(
      'Entrada grande demais',
      vista(140, [0.33, 0.34], 40),
      [
        [g, { vpp: 4 }],
        [o, { vdiv1: '2', vdiv2: '2' }],
      ],
      {
        note: 'O transistor corta e satura: o topo da onda achata.',
      },
    );
  },
);

const ampOp = cena('amp-op', 'Amp-op inversor', 'O ganho é a razão dos resistores', ({ part, pin, step }) => {
  const p = protoboard(part);
  const gerador = bancada(part, 'gerador', -450, 275, { params: { forma: 'sine', freq: 1, faixa: '1000', vpp: 1 } });
  const g = gerador.peca;
  const fonte = bancada(part, 'fonte-dupla', 0, 275, { params: { tensao: 12 } });
  const osc = bancada(part, 'osciloscopio', 325, 275, { params: { tdiv: '0.0002', vdiv1: '2', pos1: 2, vdiv2: '2', pos2: -1.5 } });
  const o = osc.peca;
  // 741 a cavalo no canal, com o pino 1 à direita: entradas atrás, saída e V+ na frente.
  const ci = p.em('elx-741', 'f15', [-12.5, 18.75], { turn: 180 });
  const rin = p.entre('elx-resistor', 'c6', 'c14', { name: 'Rin 10 kΩ', params: { R: 10000 } });
  const rf = p.entre('elx-resistor', 'b14', 'b22', { name: 'Rf', params: { R: 47000 } });
  p.fio(PRETO, fonte.com, '-T11');
  p.fio(AZUL, fonte.neg, 'a12');
  p.fio(VERMELHO, fonte.pos, '+T27');
  p.fio(VERMELHO, '+T28', '+B28');
  p.fio(VERMELHO, '+B14', 'j14');
  p.fio(PRETO, 'a13', '-T13');
  p.fio(AMARELO, gerador.pos, 'a6');
  p.fio(PRETO, gerador.neg, '-T3');
  p.fio(VERDE, 'e22', 'f22');
  p.fio(VERDE, 'h22', 'h13');
  p.fio(AMARELO, osc.ch1, 'b6');
  p.fio(AZUL, osc.ch2, 'a22');
  p.fio(PRETO, osc.gnd, '-T23');
  pin('741', ci, [0, 0, 20], [70, 75], '#4053bb', [0]);
  pin('Rf', rf, [0, 0, 20], [45, -40], '#4053bb', [0]);
  pin('Rin', rin, [0, 0, 20], [-55, 45], '#4053bb', [0]);
  step('Inversor', vista(85), [], {
    note: 'Entrada por Rin no pino 2; Rf devolve a saída; fonte de ±12 V.',
    badge: 'ganho = −Rf/Rin',
  });
  step('Ganho −4,7', vista(135, [-0.42, 0.29], 40), [], {
    note: '1 Vpp na entrada vira 4,7 Vpp invertidos.',
    badge: 'Rf = 47 kΩ',
  });
  step(
    'Saturação',
    vista(135, [-0.42, 0.29], 40),
    [
      [rf, { R: 100000 }],
      [g, { vpp: 4 }],
      [o, { vdiv1: '5', vdiv2: '5' }],
    ],
    {
      note: 'A saída não passa da alimentação: a senoide é ceifada perto de ±10,5 V.',
      badge: 'Rf = 100 kΩ, 4 Vpp',
    },
  );
});

const ne555 = cena('555', '555 astável', 'Um LED piscando sozinho', ({ part, pin, step }) => {
  const p = protoboard(part);
  const fonte = bancada(part, 'fonte', -300, 275, { params: { tensao: 9 } });
  const osc = bancada(part, 'osciloscopio', 150, 275, { params: { tdiv: '0.2', vdiv1: '5', pos1: 1.5, vdiv2: '5', pos2: -2.5, nivel: 4 } });
  const o = osc.peca;
  const ci = p.em('elx-555', 'f8', [-12.5, -18.75]);
  p.entre('elx-resistor', 'b1', 'b9', { name: 'R1 10 kΩ', params: { R: 10000 } });
  const r2 = p.entre('elx-resistor', 'c9', 'c17', { name: 'R2 68 kΩ', params: { R: 68000 } });
  p.entre('elx-capacitor-eletrolitico', 'd17', 'd25', { name: 'C 10 µF', params: { C: 10, tensao: '16' } });
  p.entre('elx-resistor', 'i10', 'i18', { name: 'R do LED', params: { R: 470 } });
  p.entre('elx-led', 'h18', 'h26');
  p.fio(VERMELHO, fonte.pos, '+T3');
  p.fio(PRETO, fonte.neg, '-T4');
  p.fio(VERMELHO, '+T28', '+B28');
  p.fio(PRETO, '-T29', '-B29');
  // Alimentação (pino 8 e reset) e terra (pino 1).
  p.fio(VERMELHO, '+T8', 'a8');
  p.fio(VERMELHO, 'h11', '+B11');
  p.fio(PRETO, 'j8', '-B8');
  p.fio(VERMELHO, '+T1', 'a1');
  p.fio(PRETO, 'a25', '-T25');
  p.fio(PRETO, 'j26', '-B26');
  // Temporização: nó R1-R2 no pino 7; nó R2-C nos pinos 2 e 6.
  p.fio(AZUL, 'b10', 'b17');
  p.fio(AMARELO, 'e17', 'f17');
  p.fio(AMARELO, 'g17', 'g9');
  p.fio(VERDE, osc.ch1, 'g10');
  p.fio(AZUL, osc.ch2, 'a17');
  p.fio(PRETO, osc.gnd, '-T23');
  pin('NE555', ci, [0, 0, 30], [-60, 70], '#4053bb', [0]);
  step('Pisca sozinho', vista(90), [], {
    note: 'O capacitor carrega e descarrega; o 555 liga e desliga a saída.',
    badge: 'f ≈ 1 Hz',
  });
  step('No osciloscópio', vista(140, [-0.39, 0.29], 40), [], {
    note: 'CH1 é a saída; CH2, o capacitor entre 1/3 e 2/3 de 9 V.',
    badge: '3 V a 6 V',
  });
  step(
    'Mais rápido',
    vista(90),
    [
      [r2, { R: 10000 }],
      [o, { tdiv: '0.05' }],
    ],
    {
      note: 'Com R2 menor o capacitor enche antes e o LED pisca mais depressa.',
      badge: 'f ≈ 1,44/((R1+2R2)C) ≈ 4,7 Hz',
    },
  );
});

/* ================= Digital e relé ================= */

const portas = cena('portas', 'Porta lógica E', 'Chaves montam a tabela verdade', ({ part, pin, step }) => {
  const p = protoboard(part);
  const fonte = bancada(part, 'fonte', 0, 275, { params: { tensao: 5 } });
  const ea = bancada(part, 'entrada', -375, 75, { name: 'Entrada A' });
  const eb = bancada(part, 'entrada', -375, -125, { name: 'Entrada B' });
  const s = bancada(part, 'nivel', 350, -75, { name: 'Saída Y' });
  const a = ea.peca,
    b = eb.peca;
  p.em('elx-7408', 'f5', [-37.5, -18.75]);
  p.fio(VERMELHO, fonte.pos, '+T13');
  p.fio(PRETO, fonte.neg, '-T14');
  p.fio(VERMELHO, '+T28', '+B28');
  p.fio(PRETO, '-T29', '-B29');
  p.fio(VERMELHO, '+T5', 'a5');
  p.fio(PRETO, 'j11', '-B11');
  p.fio(VERMELHO, ea.vcc, '+T1');
  p.fio(PRETO, ea.gnd, '-T2');
  p.fio(VERMELHO, eb.vcc, '+B1');
  p.fio(PRETO, eb.gnd, '-B2');
  p.fio(AMARELO, ea.out, 'h5');
  p.fio(VERDE, eb.out, 'j6');
  p.fio(AZUL, 'g7', s.in);
  p.fio(PRETO, s.gnd, '-B27');
  pin('A', a, [0, 0, 40], [-40, -30]);
  pin('B', b, [0, 0, 40], [-40, -30]);
  pin('Y = A e B', s.peca, [0, 0, 40], [30, -40]);
  step('A = 0, B = 0', vista(105), [], { note: 'Saída apagada.', badge: '0 · 0 = 0' });
  step('Só A ligada', vista(105), [[a, { ligada: true }]], { note: 'Uma entrada não basta.', badge: '1 · 0 = 0' });
  step(
    'Só B ligada',
    vista(105),
    [
      [a, { ligada: false }],
      [b, { ligada: true }],
    ],
    { note: 'Também não basta.', badge: '0 · 1 = 0' },
  );
  step(
    'As duas ligadas',
    vista(105),
    [
      [a, { ligada: true }],
      [b, { ligada: true }],
    ],
    {
      note: 'Só agora a saída acende.',
      badge: '1 · 1 = 1',
    },
  );
});

const contador = cena('contador', 'Contador com display', 'Do relógio ao número', ({ part, pin, step }) => {
  const p = protoboard(part);
  const fonte = bancada(part, 'fonte', -400, 275, { params: { tensao: 5 } });
  const display = bancada(part, 'display7', -50, 300);
  const d = display.peca;
  const relogio = bancada(part, 'entrada', 350, 0, { turn: 0, name: 'Relógio', params: { modo: 'clock', freq: 1 } });
  const clk = relogio.peca;
  // Pino 1 à direita: Q1…Q4 ficam atrás, na mesma ordem das entradas a, b, c, d do decodificador.
  const ci = p.em('elx-contador', 'e15', [-37.5, -18.75], { turn: 180 });
  p.fio(VERMELHO, fonte.pos, '+T1');
  p.fio(PRETO, fonte.neg, '-T2');
  p.fio(VERMELHO, '+T27', '+B27');
  p.fio(PRETO, '-T28', '-B28');
  p.fio(VERMELHO, 'j15', '+B15');
  p.fio(PRETO, 'a8', '-T8');
  p.fio(PRETO, 'a9', '-T9');
  p.fio(AMARELO, 'a13', display.a);
  p.fio(AMARELO, 'a12', display.b);
  p.fio(AMARELO, 'a11', display.c);
  p.fio(AMARELO, 'a10', display.d);
  p.fio(VERMELHO, display.vcc, '+T7');
  p.fio(PRETO, display.gnd, '-T19');
  p.fio(VERMELHO, relogio.vcc, '+T29');
  p.fio(PRETO, relogio.gnd, '-B29');
  p.fio(VERDE, relogio.out, 'a15');
  pin('CD4518', ci, [0, 0, 30], [-90, 30], '#4053bb', [0]);
  step('Um pulso, um número', vista(95, [0, -0.04]), [], {
    note: 'Cada pulso do relógio soma 1 aos quatro bits do contador.',
    badge: '1 Hz',
  });
  step('De 0 a 9', vista(175, [0, 0.07], 40), [], {
    note: 'O decodificador transforma os quatro bits no desenho do algarismo.',
  });
  step(
    'Até F',
    vista(95, [0, -0.04]),
    [
      [ci, { tipo: '4520' }],
      [d, { hex: true }],
      [clk, { freq: 3 }],
    ],
    {
      note: 'O contador binário vai até 1111, mostrado como F.',
      badge: '4520: 0 a 15',
    },
  );
});

const rele = cena('rele', 'Relé acionando lâmpada', 'Um circuito comanda outro', ({ part, pin, step }) => {
  const p = protoboard(part, 'grande');
  const fonte = bancada(part, 'fonte', 225, 275, { params: { tensao: 5 } });
  const pilhas = bancada(part, 'pilhas', -175, 225, { name: 'Pilhas 6 V' });
  // Virado, o corpo fica para a frente e os furos de trás das tiras ficam livres.
  const k = p.em('elx-rele', 'e36', [-50, 0], { turn: 180, params: { bobina: '5' } });
  const ch = p.entre('elx-chave', 'd36', 'd44', { params: { ligada: false } });
  p.entre('elx-lampada', 'd20', 'd28', { name: 'Lâmpada NA', params: { vn: 6, pn: 3 } });
  p.entre('elx-lampada', 'd48', 'd56', { name: 'Lâmpada NF', params: { vn: 6, pn: 3 } });
  p.fio(VERMELHO, fonte.pos, '+T45');
  p.fio(PRETO, fonte.neg, '-T40');
  p.fio(VERMELHO, '+T43', 'a44');
  p.fio(PRETO, 'a34', '-T34');
  p.fio(AMARELO, pilhas.pos, 'b30');
  p.fio(AZUL, 'a32', 'a48');
  p.fio(PRETO, pilhas.neg, 'a20');
  p.fio(PRETO, 'b20', 'b56');
  pin('Comum', k, [-25, 0, 10], [10, -90], '#4053bb', [0]);
  step('Bobina sem corrente', vista(105), [], { note: 'O contato comum encosta no NF: a lâmpada NF fica acesa.' });
  step('Chave fechada', vista(105), [[ch, { ligada: true }]], {
    note: 'A bobina atrai a armadura e o comum passa para o NA.',
    badge: 'bobina ≈ 71 mA',
  });
  step('Dois circuitos isolados', vista(140, [-0.28, -0.07]), [[ch, { ligada: true }]], {
    note: 'As pilhas da lâmpada não têm ligação elétrica com a fonte da bobina.',
  });
});

/* ================= Kit do aluno: Arduino ================= */

const arduinoNaBancada = (part, programa, x = -425, y = -175) =>
  bancada(part, 'arduino', x, y, { params: { programa } });

const semaforoArduino = cena(
  'arduino-semaforo',
  'Arduino: semáforo',
  'Três saídas digitais comandadas pelo programa',
  ({ part, pin, step }) => {
    const p = protoboard(part);
    const ard = arduinoNaBancada(part, 'semaforo');
    const leds = p.em('elx-led-semaforo', 'f8', [-25, -75]);
    p.fio(PRETO, ard.gnd3, 'j8');
    p.fio(AZUL, ard.d12, 'i9');
    p.fio(AMARELO, ard.d11, 'h10');
    p.fio(VERDE, ard.d10, 'g11');
    pin('D12, D11 e D10', ard.peca, [0, 112.5, 10], [-30, -60], '#4053bb', [0]);
    step('A montagem', vista(100), [], {
      note: 'Cada LED do módulo tem um pino do Arduino; o preto fecha o circuito no GND.',
      badge: 'USB alimenta a placa: 5 V',
    });
    step('Uma luz de cada vez', vista(170, [0.06, 0.06]), [], {
      note: 'O programa acende verde, amarelo e vermelho, um de cada vez.',
      badge: 'verde 3 s · amarelo 1 s · vermelho 3 s',
    });
    step('Mudar o programa', vista(100), [[ard.peca, { sinal: 8 }]], {
      note: 'Sem mexer nos fios: só o tempo no código mudou.',
      badge: 'verde 8 s · amarelo 1 s · vermelho 8 s',
    });
  },
);

const distanciaArduino = cena(
  'arduino-distancia',
  'Arduino: sensor de distância',
  'Ultrassom acende um alerta',
  ({ part, pin, step }) => {
    const p = protoboard(part);
    const ard = arduinoNaBancada(part, 'distancia');
    const sensor = p.em('elx-hcsr04', 'f6', [-25, 0]);
    p.entre('elx-resistor', 'i13', 'i21', { name: 'R 220 Ω', params: { R: 220 } });
    const led = p.entre('elx-led', 'h21', 'h29', { params: { cor: 'red' } });
    p.fio(VERMELHO, ard['5v'], 'j6');
    p.fio(AMARELO, ard.d7, 'h7');
    p.fio(VERDE, ard.d6, 'g8');
    p.fio(PRETO, ard.gnd, '-B3');
    p.fio(PRETO, '-B9', 'j9');
    p.fio(AZUL, ard.d13, 'g13');
    p.fio(PRETO, 'j29', '-B29');
    pin('HC-SR04', sensor, [0, 0, 110], [0, -40], '#4053bb', [0]);
    pin('Alerta', led, [0, 0, 30], [30, -50], '#4053bb', [1, 2]);
    step('Obstáculo a 30 cm', vista(100), [], {
      note: 'O som vai e volta; o Arduino mede o tempo do eco. Longe: LED apagado.',
      badge: '30 cm → eco de 1740 µs',
    });
    step('Obstáculo a 10 cm', vista(140, [-0.1, 0]), [[sensor, { distancia: 10 }]], {
      note: 'Abaixo de 20 cm o programa liga o pino 13 e o LED de alerta acende.',
      badge: '10 cm → eco de 580 µs',
    });
    step('Afastar para 100 cm', vista(140, [-0.1, 0]), [[sensor, { distancia: 100 }]], {
      note: 'O obstáculo se afasta, o eco demora mais e o alerta apaga.',
      badge: '100 cm → eco de 5800 µs',
    });
  },
);

const servoArduino = cena(
  'arduino-servo',
  'Arduino: servo e potenciômetro',
  'O botão giratório comanda o braço',
  ({ part, pin, step }) => {
    const p = protoboard(part);
    const ard = arduinoNaBancada(part, 'servopot');
    const pot = p.em('elx-potenciometro', 'h7', [-25, 0], { params: { pos: 0 } });
    const servo = p.em('elx-sg90', 'j21', [-12.5, -100]);
    p.fio(VERMELHO, ard['5v'], '+B2');
    p.fio(PRETO, ard.gnd, '-B3');
    p.fio(PRETO, 'j7', '-B7');
    p.fio(VERMELHO, 'j11', '+B11');
    p.fio(AMARELO, ard.a0, 'g9');
    p.fio(PRETO, 'i21', '-B21');
    p.fio(VERMELHO, 'h22', '+B22');
    p.fio(AZUL, ard.d9, 'g23');
    pin('A0 lê', pot, [0, 28, 50], [-40, -40], '#4053bb', [0]);
    pin('D9 comanda', servo, [-27, 20, 150], [40, -40], '#4053bb', [0]);
    step('Cursor no começo', vista(105), [], {
      note: 'O cursor entrega 0 V a A0 e o programa manda o servo para 0°.',
      badge: 'A0 = 0 V → 0°',
    });
    step('Girar até o meio', vista(105), [[pot, { pos: 50 }]], {
      note: 'Metade da tensão: o braço vai para o meio do curso.',
      badge: 'A0 = 2,5 V → 90°',
    });
    step('Girar até o fim', vista(105), [[pot, { pos: 100 }]], {
      note: 'Com 5 V na entrada o braço chega ao outro extremo.',
      badge: 'A0 = 5 V → 180°',
    });
  },
);

export default {
  groups: [],
  scenes: [
    ohm,
    divisor,
    serieParalelo,
    rc,
    passaBaixas,
    rlc,
    meiaOnda,
    ponte,
    zener,
    led,
    chaveTransistor,
    emissorComum,
    ampOp,
    ne555,
    portas,
    contador,
    rele,
    semaforoArduino,
    distanciaArduino,
    servoArduino,
  ],
};
