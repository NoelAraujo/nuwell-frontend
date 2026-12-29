// Comunicação e sistema. O comportamento vem de ../../computacao/comunicacao.js; aqui só se desenha.
// Cores (computacao/CONTRATO.md): dados azul, endereço laranja, controle verde, parado vermelho.
import {
  CAMADAS,
  CARGAS,
  ESCRAVOS_I2C,
  GERACOES_PCIE,
  entradaSaida,
  escalonar,
  hex,
  i2c,
  impasse,
  pcie,
  rede,
  spi,
  uart,
  viaDoByte,
  viagem,
} from '../../computacao/comunicacao.js';

const COR = {
  dado: '#2f6fe4',
  endereco: '#e8852a',
  controle: '#1f9d68',
  parado: '#d9443f',
  ocioso: '#b9c0cc',
  exec: '#5845d9',
  tinta: '#172338',
  suave: '#5b677c',
  chip: '#273548',
  placa: '#dfe6f0',
};
const PROCESSOS = ['#2f6fe4', '#e8852a', '#148eb1', '#d64a8b'];
const DENSIDADE = 4;

/* ---------- desenho 2D (unidades do painel) ---------- */

function texto(ctx, s, x, y, tam = 9, cor = COR.tinta, alinhar = 'left', peso = 600) {
  ctx.font = `${peso} ${tam}px system-ui, sans-serif`;
  ctx.fillStyle = cor;
  ctx.textAlign = alinhar;
  ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}
function caixa(ctx, x, y, w, h, cor, raio = 2) {
  ctx.fillStyle = cor;
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(0, w), h, raio);
  ctx.fill();
}
function reta(ctx, x1, y1, x2, y2, cor, larg = 1, tracejado = false) {
  ctx.strokeStyle = cor;
  ctx.lineWidth = larg;
  ctx.setLineDash(tracejado ? [2.5, 2] : []);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);
}
/** Forma de onda digital. `valores` tem uma amostra por passo de `dx`; depois de `ate` fica apagada. */
function onda(ctx, valores, { x, base, alt, dx, ate, cor }) {
  const tracar = (de, para, c, larg) => {
    ctx.strokeStyle = c;
    ctx.lineWidth = larg;
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    for (let i = de; i < para; i++) {
      const y = base - valores[i] * alt;
      if (i === de) ctx.moveTo(x + i * dx, i ? base - valores[i - 1] * alt : y);
      ctx.lineTo(x + i * dx, y);
      ctx.lineTo(x + (i + 1) * dx, y);
    }
    ctx.stroke();
  };
  const corte = Math.max(0, Math.min(valores.length, ate));
  if (corte < valores.length) tracar(corte, valores.length, '#d3d9e4', 1);
  if (corte > 0) tracar(0, corte, cor, 2);
}

/* ---------- peças 3D comuns ---------- */

/** Base e painel em pé ao fundo, que faz o papel de instrumento. */
function bancada(k, { w = 310, d = 170, painel = [300, 156], z = 34, y = 55 } = {}) {
  k.box(w, d, 5, COR.placa, { at: [0, 0, 2.5] });
  const [pw, ph] = painel;
  k.box(pw + 8, 4, ph + 8, COR.chip, { at: [0, y + 2.5, z + ph / 2] });
  for (const x of [-pw / 2 + 12, pw / 2 - 12]) k.box(6, 6, z, COR.chip, { at: [x, y + 4, z / 2 + 3] });
  let pintar = () => {};
  const paint = (ctx) => {
    ctx.scale(DENSIDADE, DENSIDADE);
    pintar(ctx, pw, ph);
  };
  const tela = k.panel(pw, ph, paint, { at: [0, y, z + ph / 2], density: DENSIDADE });
  return (fn) => {
    pintar = fn;
    tela.redraw(paint);
  };
}
function chip(k, x, y, w, d, nome, { cor = COR.chip, h = 12 } = {}) {
  const corpo = k.box(w, d, h, cor, { at: [x, y, 5 + h / 2] });
  for (let i = -2; i <= 2; i++)
    for (const lado of [-1, 1]) k.box(3, 5, 2, '#8ea2bb', { at: [x + (i * w) / 6, y + lado * (d / 2 + 2), 7] });
  k.label(nome, [x, y - d / 2 - 9, 13], { size: 10 });
  return corpo;
}
const pintarCorpo = (corpo, cor) => corpo.material.color.set(cor);
/** Passo atual: `ciclo` fixo ou relógio próprio. `mostrar(n)` só é chamado quando n muda. */
function relogio(ciclo, max, porSegundo, mostrar) {
  if (ciclo > 0) return void mostrar(Math.min(max, Math.round(ciclo)));
  let n = 1;
  mostrar(n);
  return (t) => {
    const agora = 1 + (Math.floor(t * porSegundo) % (max + 4));
    const novo = Math.min(max, agora);
    if (novo !== n) mostrar((n = novo));
  };
}
const pCiclo = (max) => ({ key: 'ciclo', label: 'Ciclo (0 = roda sozinho)', min: 0, max, step: 1, value: 0 });
const nb = (x, c = 3) => Number(x.toPrecision(c)).toLocaleString('pt-BR', { maximumFractionDigits: 8 });
const ascii = (v) => (v >= 32 && v < 127 ? ` '${String.fromCharCode(v)}'` : '');
const BAUDS = [
  ['4800', '4800 baud'],
  ['9600', '9600 baud'],
  ['10000', '10000 baud (+4,2%)'],
  ['19200', '19200 baud'],
];
const BYTES = [
  ['65', "0x41 'A'"],
  ['75', "0x4B 'K'"],
  ['165', '0xA5'],
  ['60', '0x3C'],
  ['90', '0x5A'],
];
const modeloUart = (v) =>
  uart({ byte: +v.byte, baudTx: +v.baudTx, baudRx: +v.baudRx, paridade: v.paridade, paradas: +v.paradas });

/* ================= UART ================= */

const pUart = {
  id: 'cpt-comunicacao-uart',
  name: 'UART',
  words: 'serial assíncrona baud quadro start stop paridade rs232',
  icon: 'M2 15h4V8h4v7h3V8h3v7h6',
  params: [
    { key: 'byte', label: 'Byte enviado', options: BYTES, value: '65' },
    { key: 'baudTx', label: 'Relógio do transmissor', options: BAUDS, value: '9600' },
    { key: 'baudRx', label: 'Relógio do receptor', options: BAUDS, value: '9600' },
    {
      key: 'paridade',
      label: 'Paridade',
      options: [
        ['nenhuma', 'Nenhuma'],
        ['par', 'Par'],
        ['impar', 'Ímpar'],
      ],
      value: 'nenhuma',
    },
    {
      key: 'paradas',
      label: 'Bits de parada',
      options: [
        ['1', '1'],
        ['2', '2'],
      ],
      value: '1',
    },
    pCiclo(48),
  ],
  readings(v) {
    const m = modeloUart(v);
    return [
      ['Tempo de um bit', nb(m.tempoBit * 1e6) + ' µs'],
      ['Tempo do quadro', nb(m.tempoQuadro * 1e3) + ' ms'],
      ['Erro do relógio do receptor', nb(m.erroRelogio * 100) + ' %'],
      ['Tolerância ideal', '±' + nb(m.tolerancia * 100) + ' %'],
      ['Bits úteis no quadro', nb(m.eficiencia * 100) + ' %'],
    ];
  },
  model:
    'Quadro isolado: linha em repouso em 1, início 0, dados LSB primeiro. O receptor amostra no meio de cada bit do próprio relógio. Cada ciclo é meio bit do transmissor.',
  build(k, v) {
    const m = modeloUart(v);
    const tela = bancada(k);
    chip(k, -112, -45, 56, 42, `TX ${v.baudTx}`);
    const rx = chip(k, 112, -45, 56, 42, `RX ${v.baudRx}`);
    k.box(170, 3, 3, COR.chip, { at: [0, -45, 6.5] });
    const cubos = m.bits.map((b) => k.box(10, 12, b.v ? 20 : 5, b.v ? COR.dado : '#46546c', { at: [0, -45, 8] }));
    const led = k.sphere(8, COR.ocioso, { look: 'glow', at: [112, -45, 26] });
    const fim = Math.max(m.bits.length + 1, m.amostras.at(-1).t + 0.75);
    const x0 = 34;
    const larg = 258 / (fim + 1);
    const X = (t) => x0 + (t + 1) * larg;
    // Linha da onda, em oitavos de bit a partir de -1.
    const linha = Array.from({ length: Math.ceil((fim + 1) * 16) }, (_, i) => m.nivel(-1 + i / 16));
    const max = Math.ceil((fim + 1) * 2);
    return relogio(v.ciclo, max, 3, (n) => {
      const t = -1 + n / 2;
      cubos.forEach((c, i) => {
        // O bit i sai do transmissor no instante i e leva 10 tempos de bit até o receptor.
        const x = -78 + (t - i) * 15.5;
        c.visible = x >= -78 && x <= 78;
        c.position.x = x;
        c.position.z = 8 + (m.bits[i].v ? 10 : 2.5);
      });
      const lidas = m.amostras.filter((a) => a.t <= t);
      const acabou = lidas.length === m.amostras.length;
      const erro = m.erroQuadro || m.erroParidade;
      pintarCorpo(rx, acabou ? (erro ? COR.parado : COR.controle) : COR.chip);
      led.material.color.set(acabou ? (erro ? COR.parado : COR.controle) : COR.ocioso);
      led.material.emissive.copy(led.material.color);
      tela((ctx, W) => {
        texto(ctx, `UART · TX ${v.baudTx} baud  →  RX ${v.baudRx} baud`, 8, 11, 10.5);
        texto(ctx, 'linha', 6, 46, 8, COR.suave);
        m.bits.forEach((b, i) => {
          const x = X(i);
          caixa(ctx, x + 0.6, 23, larg - 1.2, 11, i <= t ? (i === 0 || b.nome === 'PARADA' ? '#dcf2e7' : '#e2ecfd') : '#f1f3f7');
          const nome = b.nome === 'INÍCIO' ? 'INI' : b.nome === 'PARADA' ? 'FIM' : b.nome;
          texto(ctx, nome, x + larg / 2, 28.8, Math.min(7.5, larg * 0.45), i <= t ? COR.tinta : '#9aa4b5', 'center');
        });
        onda(ctx, linha, { x: x0, base: 58, alt: 18, dx: larg / 16, ate: Math.round((t + 1) * 16), cor: COR.dado });
        texto(ctx, 'RX lê', 6, 74, 8, COR.suave);
        for (const a of m.amostras) {
          const lida = a.t <= t;
          const x = X(a.t);
          const ruim = a.nome === 'PARADA' && a.v === 0;
          if (lida) reta(ctx, x, 37, x, 68, ruim ? COR.parado : COR.controle, 0.8, true);
          caixa(ctx, x - 5, 68, 10, 12, lida ? (ruim ? COR.parado : COR.controle) : '#e8ebf1');
          if (lida) texto(ctx, String(a.v), x, 74.5, 8.5, '#fff', 'center', 700);
        }
        if (t <= fim) reta(ctx, X(t), 20, X(t), 84, COR.endereco, 1.2);
        texto(ctx, 'Transmitido', 8, 100, 9, COR.suave);
        texto(ctx, hex(+v.byte) + ascii(+v.byte), 8, 120, 22, COR.tinta, 'left', 700);
        texto(ctx, 'Recebido', W / 2, 100, 9, COR.suave);
        const cor = acabou ? (erro || m.recebido !== +v.byte ? COR.parado : COR.controle) : COR.ocioso;
        texto(ctx, acabou ? hex(m.recebido) + ascii(m.recebido) : '…', W / 2, 120, 22, cor, 'left', 700);
        const aviso = !acabou
          ? 'Recebendo, do bit menos significativo ao mais'
          : m.erroQuadro
            ? 'ERRO DE QUADRO: o bit de parada foi lido como 0'
            : m.erroParidade
              ? 'ERRO DE PARIDADE'
              : m.recebido === +v.byte
                ? 'Quadro correto'
                : 'Byte errado e nenhum erro sinalizado';
        caixa(ctx, 6, 135, W - 12, 16, cor, 3);
        texto(ctx, aviso, W / 2, 143.5, 9.5, '#fff', 'center', 700);
      });
    });
  },
};

/* ================= SPI ================= */

const MODOS = [0, 1, 2, 3].map((m) => [String(m), `Modo ${m} (CPOL ${m >> 1}, CPHA ${m & 1})`]);
const modeloSpi = (v) => spi({ mosi: +v.mosi, miso: +v.miso, modoMestre: +v.modoMestre, modoEscravo: +v.modoEscravo });

const pSpi = {
  id: 'cpt-comunicacao-spi',
  name: 'SPI',
  words: 'serial síncrona mosi miso sclk cs cpol cpha registrador de deslocamento',
  icon: 'M4 5h5v14H4zM15 5h5v14h-5zM9 8h6M9 12h6M9 16h6',
  params: [
    { key: 'mosi', label: 'Byte do mestre', options: BYTES, value: '165' },
    { key: 'miso', label: 'Byte do escravo', options: BYTES, value: '60' },
    { key: 'modoMestre', label: 'Modo do mestre', options: MODOS, value: '0' },
    { key: 'modoEscravo', label: 'Modo do escravo', options: MODOS, value: '0' },
    pCiclo(18),
  ],
  readings(v) {
    const m = modeloSpi(v);
    return [
      ['Escravo recebeu', hex(m.escravoRecebeu)],
      ['Mestre recebeu', hex(m.mestreRecebeu)],
      ['Amostras na troca do dado', String(m.violacoes)],
      ['Fios', '4 (CS, SCLK, MOSI, MISO)'],
    ];
  },
  model:
    'MSB primeiro, um byte em cada sentido. Cada ciclo é meio período de SCLK. Quem amostra lê o nível anterior à borda; dado que muda na própria borda é violação de setup/hold (no circuito real, valor indeterminado).',
  build(k, v) {
    const m = modeloSpi(v);
    const tela = bancada(k);
    chip(k, -100, -45, 92, 44, `Mestre · modo ${v.modoMestre}`);
    chip(k, 100, -45, 92, 44, `Escravo · modo ${v.modoEscravo}`);
    const registrador = (x) =>
      Array.from({ length: 8 }, (_, i) => k.box(8.5, 14, 6, COR.ocioso, { at: [x - 35 + i * 10, -45, 21] }));
    const regM = registrador(-100),
      regS = registrador(100);
    const fios = [
      ['CS', -60, COR.controle, m.cs],
      ['SCLK', -50, COR.controle, m.sclk],
      ['MOSI', -40, COR.dado, m.mosi],
      ['MISO', -30, COR.dado, m.miso],
    ].map(([nome, y, cor, valores]) => {
      const fio = k.box(108, 3.5, 3.5, cor, { at: [0, y, 8] });
      return { nome, y, cor, valores, fio };
    });
    k.label('CS · SCLK · MOSI · MISO', [0, -76, 10], { size: 8 });
    // Depois de n amostras, o registrador já jogou fora n bits e guardou os n recebidos.
    const conteudo = (inicial, amostras, h) => {
      const lidas = amostras.filter((a) => a.h < h);
      const bits = Array.from({ length: 8 }, (_, i) => ({ v: (inicial >> (7 - i)) & 1, novo: false }));
      for (const a of lidas) {
        bits.shift();
        bits.push({ v: a.v, novo: true });
      }
      return bits;
    };
    return relogio(v.ciclo, m.H, 2.5, (n) => {
      const h = n - 1;
      for (const f of fios) f.fio.material.color.set(f.valores[h] ? f.cor : '#46546c');
      for (const [reg, inicial, amostras, cor] of [
        [regM, +v.mosi, m.noMestre, COR.dado],
        [regS, +v.miso, m.noEscravo, COR.dado],
      ])
        conteudo(inicial, amostras, n).forEach((b, i) => {
          reg[i].material.color.set(b.v ? (b.novo ? COR.endereco : cor) : b.novo ? '#f7d3ae' : '#cdd5e2');
          reg[i].scale.z = b.v ? 1.8 : 1;
        });
      const acabou = n > 16;
      tela((ctx, W) => {
        texto(ctx, `SPI · mestre modo ${v.modoMestre} · escravo modo ${v.modoEscravo}`, 8, 10, 10.5);
        const x0 = 34,
          dx = 258 / m.H;
        fios.forEach((f, i) => {
          const base = 34 + i * 22;
          texto(ctx, f.nome, 6, base - 6, 8.5, COR.suave);
          onda(ctx, f.valores, { x: x0, base, alt: 13, dx, ate: n, cor: f.cor });
        });
        for (const [amostras, base] of [
          [m.noEscravo, 78],
          [m.noMestre, 100],
        ])
          for (const a of amostras) {
            if (a.h > h) continue;
            const x = x0 + a.h * dx;
            const cor = a.violacao ? COR.parado : COR.controle;
            reta(ctx, x, 36, x, base, cor, 0.6, true);
            caixa(ctx, x - 4.5, base - 11, 9, 10, cor, 5);
            texto(ctx, String(a.v), x, base - 5.6, 7.5, '#fff', 'center', 700);
          }
        reta(ctx, x0 + (h + 0.5) * dx, 18, x0 + (h + 0.5) * dx, 102, COR.endereco, 1.2);
        const resultado = (rotulo, x, amostras, recebido, enviado) => {
          texto(ctx, `${rotulo} (enviado ${hex(enviado)})`, x, 114, 8.5, COR.suave);
          const ok = recebido === enviado;
          const incerto = amostras.some((a) => a.violacao);
          const cor = !acabou ? COR.ocioso : !ok ? COR.parado : incerto ? COR.endereco : COR.controle;
          const marca = !ok ? ' ✗' : incerto ? ' ?' : ' ✓';
          texto(ctx, acabou ? hex(recebido) + marca : '…', x, 131, 18, cor, 'left', 700);
        };
        resultado('Escravo leu', 8, m.noEscravo, m.escravoRecebeu, +v.mosi);
        resultado('Mestre leu', W / 2 + 8, m.noMestre, m.mestreRecebeu, +v.miso);
        texto(
          ctx,
          m.violacoes ? 'Vermelho: amostrou no instante em que o dado mudava' : 'Cada bit é lido no meio, com o dado parado',
          W / 2,
          149,
          8.5,
          m.violacoes ? COR.parado : COR.suave,
          'center',
        );
      });
    });
  },
};

/* ================= I²C ================= */

const modeloI2c = (v) => i2c({ endereco: +v.endereco, leitura: v.operacao === 'ler', dado: +v.dado });

const pI2c = {
  id: 'cpt-comunicacao-i2c',
  name: 'I²C',
  words: 'barramento sda scl endereço ack nack dreno aberto pull-up',
  icon: 'M3 8h18M3 16h18M7 8v8M12 4v4M17 16v4',
  params: [
    {
      key: 'endereco',
      label: 'Endereço chamado',
      options: [
        ['72', '0x48 (sensor)'],
        ['60', '0x3C (tela)'],
        ['80', '0x50 (ninguém)'],
      ],
      value: '72',
    },
    {
      key: 'operacao',
      label: 'Operação',
      options: [
        ['escrever', 'Mestre escreve'],
        ['ler', 'Mestre lê'],
      ],
      value: 'escrever',
    },
    { key: 'dado', label: 'Byte escrito', options: BYTES, value: '90' },
    pCiclo(20),
  ],
  readings(v) {
    const m = modeloI2c(v);
    return [
      ['Quem responde', m.alvo?.nome ?? 'ninguém'],
      ['1º byte no fio', hex((+v.endereco << 1) | (v.operacao === 'ler' ? 1 : 0))],
      ['Tempos de SCL', String(m.casas.length - 2)],
      ['Duração a 100 kHz', nb((m.casas.length - 2) * 10) + ' µs'],
      ['Byte transferido', m.dado === null ? 'nenhum' : hex(m.dado)],
    ];
  },
  model:
    'Endereço de 7 bits + R/W, um byte de dados. SDA e SCL são dreno aberto com resistor de pull-up. Sem clock stretching nem arbitragem entre mestres; a duração ignora os tempos de início e parada.',
  build(k, v) {
    const m = modeloI2c(v);
    const tela = bancada(k);
    for (const [y, cor] of [
      [-22, COR.controle],
      [-12, COR.dado],
    ])
      k.box(270, 3, 3, cor, { at: [0, y, 9] });
    k.label('SCL · SDA', [-104, -6, 20], { size: 8 });
    // Resistores de pull-up ligados ao VCC.
    for (const x of [-136, -124]) {
      k.cylinder(3.2, 16, '#d4a843', { at: [x, -17, 20] });
      k.sphere(3, COR.parado, { at: [x, -17, 30] });
    }
    k.label('pull-up', [-130, -17, 40], { size: 8 });
    const mestre = chip(k, -80, -55, 56, 30, 'Mestre');
    const escravos = ESCRAVOS_I2C.map((e, i) => {
      const x = 10 + i * 90;
      k.box(3, 20, 3, COR.chip, { at: [x, -33, 9] });
      return { e, corpo: chip(k, x, -55, 62, 30, `${e.nome.split(' ')[0]} ${hex(e.endereco)}`) };
    });
    k.box(3, 20, 3, COR.chip, { at: [-80, -33, 9] });
    const bolha = k.sphere(6, COR.dado, { look: 'glow', at: [-80, -12, 16] });
    return relogio(v.ciclo, m.casas.length, 2, (n) => {
      const casa = m.casas[n - 1];
      const alvo = escravos.find((s) => s.e === m.alvo);
      const achado = m.ack && n >= 10;
      for (const s of escravos) pintarCorpo(s.corpo, achado && s === alvo ? COR.controle : COR.chip);
      const quem = casa.quem === 'escravo' ? alvo.corpo : casa.quem === 'mestre' ? mestre : null;
      bolha.visible = !!quem;
      if (quem) bolha.position.set(quem.position.x, -35, 20);
      tela((ctx, W) => {
        texto(ctx, `I²C · mestre ${v.operacao === 'ler' ? 'lê de' : 'escreve em'} ${hex(+v.endereco)}`, 8, 10, 10.5);
        const x0 = 28,
          dx = 266 / Math.max(20, m.casas.length);
        m.casas.forEach((c, i) => {
          const x = x0 + i * dx;
          const cor =
            c.fase === 'endereco' || c.fase === 'rw'
              ? COR.endereco
              : c.fase === 'dado'
                ? COR.dado
                : c.nome === 'NACK'
                  ? COR.parado
                  : COR.controle;
          const visto = i < n;
          caixa(ctx, x + 0.4, 20, dx - 0.8, 12, visto ? cor : '#eef1f6');
          const nome = c.fase === 'inicio' ? 'S' : c.fase === 'parada' ? 'P' : c.fase === 'ack' ? c.nome[0] : c.nome;
          texto(ctx, nome, x + dx / 2, 26.4, 7.5, visto ? '#fff' : '#9aa4b5', 'center', 700);
          if (c.v !== undefined && visto) texto(ctx, String(c.v), x + dx / 2, 93, 10, cor, 'center', 700);
          if (visto && c.scl[1]) reta(ctx, x + dx / 2, 34, x + dx / 2, 86, '#c3cbda', 0.5, true);
        });
        texto(ctx, 'SCL', 6, 46, 8.5, COR.suave);
        onda(ctx, m.scl, { x: x0, base: 52, alt: 13, dx: dx / 4, ate: n * 4, cor: COR.controle });
        texto(ctx, 'SDA', 6, 74, 8.5, COR.suave);
        onda(ctx, m.sda, { x: x0, base: 80, alt: 13, dx: dx / 4, ate: n * 4, cor: COR.dado });
        const donos = { mestre: 'o mestre', escravo: 'o escravo', ninguem: 'ninguém (o pull-up deixa em 1)' };
        texto(ctx, `Agora: ${casa.nome} · quem comanda SDA: ${donos[casa.quem]}`, 8, 110, 9, COR.tinta);
        const fim = n >= 10;
        const cor = !fim ? COR.ocioso : m.ack ? COR.controle : COR.parado;
        caixa(ctx, 6, 122, W - 12, 24, cor, 3);
        texto(
          ctx,
          !fim
            ? 'Todos escutam o endereço…'
            : m.ack
              ? `ACK: ${m.alvo.nome} respondeu`
              : 'NACK: ninguém puxou SDA para 0',
          W / 2,
          134.5,
          12,
          '#fff',
          'center',
          700,
        );
      });
    });
  },
};

/* ================= PCIe ================= */

const modeloPcie = (v) => pcie({ geracao: v.geracao, vias: +v.vias, carga: v.carga });
const CAMPOS_PCIE = { 'STP+seq.': COR.controle, Cabeçalho: COR.endereco, Dados: COR.dado, LCRC: COR.controle };

const pPcie = {
  id: 'cpt-comunicacao-pcie',
  name: 'PCI Express',
  words: 'pcie lanes vias tlp banda root complex gpu nvme',
  icon: 'M3 6h13v10H3zM16 8h5v6h-5M5 16v3M8 16v3M11 16v3',
  params: [
    {
      key: 'geracao',
      label: 'Geração',
      options: Object.entries(GERACOES_PCIE).map(([g, x]) => [g, `${g}.0 (${nb(x.gt)} GT/s)`]),
      value: '4',
    },
    {
      key: 'vias',
      label: 'Vias (lanes)',
      options: [
        ['1', 'x1'],
        ['4', 'x4'],
        ['8', 'x8'],
        ['16', 'x16'],
      ],
      value: '4',
    },
    { key: 'carga', label: 'Dados por pacote', unit: 'B', min: 16, max: 512, step: 16, value: 256 },
    pCiclo(24),
  ],
  readings(v) {
    const m = modeloPcie(v);
    return [
      ['Código de linha', m.codigo],
      ['Banda por sentido', nb(m.bruta) + ' GB/s'],
      ['Pacote no enlace', m.total + ' B'],
      ['Banda de dados', nb(m.util) + ' GB/s'],
      ['Tempo para um pacote', nb(m.ns) + ' ns'],
    ];
  },
  model:
    'TLP de escrita com endereço de 64 bits, sem ECRC. Ignora ACK, controle de fluxo e latência do caminho. Os cubos são os primeiros 32 bytes, distribuídos byte a byte pelas vias.',
  build(k, v) {
    const m = modeloPcie(v);
    const vias = +v.vias;
    const tela = bancada(k);
    chip(k, -122, -40, 42, 96, 'CPU', { h: 16 });
    chip(k, 122, -40, 42, 96, 'GPU', { h: 16 });
    const passo = Math.min(14, 84 / vias);
    const yVia = (i) => -40 + (i - (vias - 1) / 2) * passo;
    for (let i = 0; i < vias; i++) k.box(200, 0.8, 0.8, '#8ea2bb', { at: [0, yVia(i), 6] });
    k.label(`x${vias}: ${vias} ${vias > 1 ? 'vias' : 'via'}`, [0, -96, 12], { size: 10 });
    const corte = [];
    let fimAnterior = 0;
    for (const c of m.campos) corte.push([(fimAnterior += c.bytes), CAMPOS_PCIE[c.nome]]);
    const n32 = Math.min(32, m.total);
    const cubos = Array.from({ length: n32 }, (_, i) =>
      k.box(4.6, Math.min(8, passo * 0.8), 6, corte.find(([f]) => i < f)[1], { at: [0, yVia(viaDoByte(i, vias)), 11] }),
    );
    const colunas = Math.ceil(n32 / vias);
    return relogio(v.ciclo, 24, 6, (n) => {
      const frente = -90 + (n / 24) * 180;
      cubos.forEach((c, i) => {
        const x = frente - Math.floor(i / vias) * 5.6;
        c.visible = x > -100;
        c.position.x = x;
      });
      tela((ctx, W) => {
        texto(ctx, `PCIe ${v.geracao}.0 x${vias} · ${m.codigo}`, 8, 11, 10.5);
        texto(ctx, 'Banda por sentido', 8, 29, 9, COR.suave);
        texto(ctx, nb(m.bruta) + ' GB/s', 8, 47, 22, COR.tinta, 'left', 700);
        texto(ctx, `1º pacote: ${n32} B em ${colunas} ${colunas > 1 ? 'colunas' : 'coluna'}`, W - 8, 47, 10, COR.suave, 'right');
        texto(ctx, `Pacote (TLP) de ${m.total} B`, 8, 68, 9, COR.suave);
        const minimo = 46;
        const resto = W - 16 - minimo * (m.campos.length - 1);
        let x = 8;
        for (const c of m.campos) {
          const w = c.nome === 'Dados' ? resto : minimo;
          caixa(ctx, x + 0.5, 76, w - 1, 28, CAMPOS_PCIE[c.nome]);
          texto(ctx, c.nome, x + w / 2, 85, 7.4, '#fff', 'center', 700);
          texto(ctx, c.bytes + ' B', x + w / 2, 96, 9, '#fff', 'center', 700);
          x += w;
        }
        texto(ctx, `Aproveitamento: ${nb(m.proporcao * 100)} %  →  ${nb(m.util)} GB/s de dados`, 8, 118, 10.5);
        caixa(ctx, 8, 128, W - 16, 10, '#e8ebf1');
        caixa(ctx, 8, 128, (W - 16) * m.proporcao, 10, COR.dado);
        texto(ctx, 'Escrita não espera resposta; a leitura volta em outro pacote', W / 2, 149, 8, COR.suave, 'center');
      });
    });
  },
};

/* ================= DMA e interrupções ================= */

const modeloDma = (v) => entradaSaida({ modo: v.modo, periodo: v.periodo, custoIrq: v.custoIrq });
const ESTADOS = {
  util: [COR.exec, 'programa'],
  irq: [COR.controle, 'interrupção'],
  copia: [COR.dado, 'copiando'],
  espera: [COR.parado, 'esperando'],
  preparo: [COR.endereco, 'configurando'],
};
const NOMES_MODO = { espera: 'Espera ocupada', irq: 'Uma interrupção por palavra', dma: 'DMA' };

const pDma = {
  id: 'cpt-comunicacao-dma',
  name: 'DMA e interrupções',
  words: 'entrada saída irq polling controlador de dma cpu',
  icon: 'M3 4h7v7H3zM14 13h7v7h-7zM10 7h8v6M17 11l1 2 2-2',
  params: [
    { key: 'modo', label: 'Quem move os dados', options: Object.entries(NOMES_MODO), value: 'irq' },
    { key: 'periodo', label: 'Ciclos entre palavras', min: 10, max: 100, step: 1, value: 40 },
    { key: 'custoIrq', label: 'Custo de entrar e sair da interrupção', unit: 'ciclos', min: 4, max: 60, step: 1, value: 16 },
    pCiclo(1000),
  ],
  readings(v) {
    const m = modeloDma(v);
    return [
      ['CPU no programa', nb(m.livre * 100) + ' %'],
      ['Interrupções', String(m.interrupcoes)],
      ['Palavras perdidas', String(m.perdidas)],
      ['Ciclos até terminar', String(m.ciclos)],
      ['Ciclos de barramento do DMA', String(m.roubados)],
    ];
  },
  model:
    '8 palavras, buffer de uma posição no dispositivo, 4 ciclos para a CPU copiar cada uma e 20 para configurar. O DMA rouba um ciclo do barramento por palavra, sem parar a CPU (supõe cache).',
  build(k, v) {
    const m = modeloDma(v);
    const tela = bancada(k);
    const dma = v.modo === 'dma';
    const cpu = chip(k, 24, -20, 46, 36, 'CPU', { h: 14 });
    const disp = chip(k, -122, -52, 46, 36, 'Disco/rede');
    const ctl = chip(k, -44, -68, 46, 22, 'DMA', { cor: dma ? COR.chip : COR.ocioso, h: 8 });
    k.box(60, 40, 8, '#1d6b52', { at: [105, -45, 9] });
    k.label('Memória', [105, -76, 14], { size: 10 });
    const celulas = Array.from({ length: 8 }, (_, i) =>
      k.box(11, 14, 6, COR.placa, { at: [83 + (i % 4) * 14.5, -37 - Math.floor(i / 4) * 17, 16] }),
    );
    const rota = dma
      ? [
          [-99, -68, 9],
          [-44, -68, 18],
          [75, -68, 9],
        ]
      : [
          [-99, -20, 9],
          [24, -20, 24],
          [75, -20, 9],
        ];
    k.tube(rota, 2, COR.dado, { smooth: false });
    const irq = k.tube(
      dma
        ? [
            [-24, -60, 12],
            [6, -34, 12],
          ]
        : [
            [-108, -34, 12],
            [-50, -2, 12],
            [0, -6, 12],
          ],
      2.2,
      COR.ocioso,
      { smooth: false, look: 'glow' },
    );
    k.label('IRQ', dma ? [-6, -48, 26] : [-56, 0, 26], { size: 9 });
    const palavra = k.box(11, 11, 11, COR.dado, { at: [0, 0, 0] });
    const total = m.ciclos;
    return relogio(v.ciclo, total, 60, (n) => {
      const c = n - 1;
      const estado = m.cpu[c] ?? 'util';
      pintarCorpo(cpu, ESTADOS[estado][0]);
      const gravadas = m.eventos.filter((e) => (e.tipo === 'gravada' || e.tipo === 'dma') && e.c <= c);
      celulas.forEach((x, i) => x.material.color.set(gravadas.some((e) => e.i === i) ? COR.dado : COR.placa));
      const chamando = estado === 'irq';
      irq.material.color.set(chamando ? COR.parado : COR.ocioso);
      irq.material.emissive.copy(irq.material.color);
      // Palavra em trânsito: a última que chegou, até ser gravada.
      const i = m.chegadas.findLastIndex((x) => x <= c);
      const destino = m.eventos.find((e) => (e.tipo === 'gravada' || e.tipo === 'dma') && e.i === i);
      palavra.visible = i >= 0 && !!destino && c <= destino.c + 6;
      if (palavra.visible) {
        const q = Math.min(1, (c - m.chegadas[i]) / Math.max(6, destino.c - m.chegadas[i]));
        const [a, b, d] = rota;
        const [p0, p1, f] = q < 0.5 ? [a, b, q * 2] : [b, d, q * 2 - 1];
        palavra.position.set(...p0.map((x, j) => x + (p1[j] - x) * f + (j === 2 ? 6 : 0)));
      }
      pintarCorpo(disp, m.chegadas.includes(c) ? COR.dado : COR.chip);
      pintarCorpo(ctl, dma ? COR.chip : COR.ocioso);
      tela((ctx, W) => {
        const titulo = v.modo === 'irq' ? 'Interrupção por palavra' : NOMES_MODO[v.modo];
        texto(ctx, `${titulo} · 1 palavra a cada ${v.periodo} ciclos`, 8, 11, 10);
        const x0 = 10,
          larg = W - 20,
          X = (ciclo) => x0 + (ciclo / total) * larg;
        texto(ctx, 'palavras que chegam (✗ = perdida)', 8, 25, 8.5, COR.suave);
        for (const [i, ch] of m.chegadas.entries()) {
          const perdida = m.eventos.some((e) => e.tipo === 'perda' && e.i === i && e.c <= c);
          const cor = perdida ? COR.parado : ch <= c ? COR.dado : '#d3d9e4';
          texto(ctx, perdida ? '✗' : '▼', X(ch), 36, 10, cor, 'center', 700);
        }
        texto(ctx, 'o que a CPU faz', 8, 50, 8.5, COR.suave);
        caixa(ctx, x0, 57, larg, 26, '#eef1f6');
        for (let i = 0; i < n && i < total; i++) {
          ctx.fillStyle = ESTADOS[m.cpu[i]][0];
          ctx.fillRect(X(i), 57, larg / total + 0.3, 26);
        }
        reta(ctx, X(n), 30, X(n), 88, COR.tinta, 1);
        texto(ctx, '0', x0, 92, 8, COR.suave);
        texto(ctx, total + ' ciclos', W - 10, 92, 8, COR.suave, 'right');
        const legenda = v.modo === 'espera' ? ['util', 'preparo', 'espera', 'copia'] : ['util', 'preparo', 'irq'];
        legenda.forEach((e, i) => {
          caixa(ctx, 10 + i * 78, 101, 8, 8, ESTADOS[e][0]);
          texto(ctx, ESTADOS[e][1], 21 + i * 78, 105.5, 8.5, COR.tinta);
        });
        const feito = m.cpu.slice(0, n).filter((x) => x === 'util').length;
        texto(ctx, 'CPU livre para o programa', 8, 123, 9, COR.suave);
        texto(ctx, nb((feito / Math.min(n, total)) * 100) + ' %', 8, 141, 21, COR.exec, 'left', 700);
        texto(ctx, 'interrupções', W / 2 + 10, 123, 9, COR.suave);
        const irqs = m.eventos.filter((e) => e.tipo === 'irq' && e.c <= c).length;
        texto(ctx, String(irqs), W / 2 + 10, 141, 21, COR.controle, 'left', 700);
        texto(ctx, 'perdidas', W - 60, 123, 9, COR.suave);
        const perdas = m.eventos.filter((e) => e.tipo === 'perda' && e.c <= c).length;
        texto(ctx, String(perdas), W - 60, 141, 21, perdas ? COR.parado : COR.tinta, 'left', 700);
      });
    });
  },
};

/* ================= Camadas de rede ================= */

const CORES_CAMPO = { eth: '#6f52d9', ip: COR.endereco, l4: COR.controle, dados: COR.dado, fcs: '#6f52d9' };

const pRede = {
  id: 'cpt-comunicacao-rede',
  name: 'Camadas de rede',
  words: 'pacote encapsulamento tcp udp ip ethernet quadro mtu osi',
  icon: 'M5 4h14v4H5zM5 10h14v4H5zM5 16h14v4H5z',
  params: [
    { key: 'dados', label: 'Dados da aplicação', unit: 'B', min: 1, max: 4000, step: 1, value: 100 },
    {
      key: 'protocolo',
      label: 'Transporte',
      options: [
        ['tcp', 'TCP'],
        ['udp', 'UDP'],
      ],
      value: 'tcp',
    },
    pCiclo(11),
  ],
  readings(v) {
    const m = rede(v);
    const q = m.quadros[0];
    return [
      ['Quadros no fio', String(m.quadros.length)],
      ['1º quadro Ethernet', q.quadro + ' B'],
      ['Enchimento no 1º quadro', q.enchimento + ' B'],
      ['Ocupação total do fio', m.fio + ' B'],
      ['Eficiência', nb(m.eficiencia * 100) + ' %'],
    ];
  },
  model:
    'Ethernet com MTU 1500 B, IPv4 e TCP/UDP sem opções; o fio inclui preâmbulo (8 B) e intervalo (12 B). Não mostra abertura de conexão, ACK nem roteadores.',
  build(k, v) {
    const m = rede(v);
    const q = m.quadros[0];
    const tela = bancada(k, { d: 180, painel: [240, 108], z: 100, y: 62 });
    const zCamada = (c) => 10 + (4 - c) * 19;
    for (const lado of [-1, 1]) {
      CAMADAS.forEach((nome, c) => {
        k.box(52, 30, 5, ['#c9d6f2', '#cfe9dc', '#f8dfc5', '#ded6f6', '#d5dbe6'][c], { at: [lado * 122, -40, zCamada(c)] });
        k.label(nome, [lado * 122, -58, zCamada(c)], { size: 8 });
      });
      k.label(lado < 0 ? 'Computador A' : 'Computador B', [lado * 122, -40, 100], { size: 10 });
    }
    k.box(196, 3, 3, COR.chip, { at: [0, -40, 8] });
    k.label('cabo', [0, -62, 8], { size: 8 });
    const pacote = k.group([0, -66, 0]);
    const larguraDados = Math.max(12, Math.min(34, q.dados / 45));
    const partes = [
      ['eth', 8, 3],
      ['ip', 9, 2],
      ['l4', 9, 1],
      ['dados', larguraDados, 0],
      ['fcs', 5, 3],
    ].map(([campo, w, desde]) => ({ campo, w, desde, no: k.box(w - 0.8, 12, 11, CORES_CAMPO[campo], { to: pacote }) }));
    return relogio(v.ciclo, viagem.length, 1.5, (n) => {
      const passo = viagem[n - 1];
      const nivel = passo.lado === 'cabo' ? 3 : passo.camada; // 0 só dados … 3 quadro completo
      const visiveis = partes.filter((p) => p.desde <= Math.min(nivel, 3));
      const largura = visiveis.reduce((a, p) => a + p.w, 0);
      let x = -largura / 2;
      for (const p of partes) p.no.visible = visiveis.includes(p);
      for (const p of visiveis) {
        p.no.position.x = x + p.w / 2;
        x += p.w;
      }
      const meio = passo.lado === 'A' ? -68 : passo.lado === 'B' ? 68 : 0;
      pacote.position.set(meio, -48, passo.lado === 'cabo' ? 14 : zCamada(passo.camada) + 2);
      tela((ctx, W) => {
        const onde = passo.lado === 'cabo' ? 'no cabo' : `no computador ${passo.lado}: ${CAMADAS[passo.camada]}`;
        texto(ctx, `Pacote ${onde}`, 8, 11, 10.5);
        const acao =
          passo.lado === 'B' ? 'cada camada lê e RETIRA o seu cabeçalho' : 'cada camada ACRESCENTA o seu cabeçalho';
        texto(ctx, passo.lado === 'cabo' ? 'sinais elétricos levam o quadro inteiro' : acao, 8, 24, 8.5, COR.suave);
        const campos = [
          ['Enlace', 14, 'eth', 3],
          ['IP', q.ip, 'ip', 2],
          [v.protocolo.toUpperCase(), q.l4, 'l4', 1],
          ['Dados', q.dados, 'dados', 0],
          ...(q.enchimento ? [['Ench.', q.enchimento, 'ench', 3]] : []),
          ['FCS', 4, 'fcs', 3],
        ];
        const fixos = campos.filter((c) => c[2] !== 'dados').length;
        const wFixo = 34,
          wDados = W - 16 - wFixo * fixos;
        let px = 8;
        for (const [nome, bytes, campo, desde] of campos) {
          const w = campo === 'dados' ? wDados : wFixo;
          const ligado = desde <= Math.min(nivel, 3);
          caixa(ctx, px + 0.5, 34, w - 1, 27, ligado ? (CORES_CAMPO[campo] ?? COR.ocioso) : '#eef1f6');
          texto(ctx, nome, px + w / 2, 42, 8, ligado ? '#fff' : '#9aa4b5', 'center', 700);
          texto(ctx, bytes + ' B', px + w / 2, 53, 8.5, ligado ? '#fff' : '#9aa4b5', 'center', 700);
          px += w;
        }
        texto(ctx, 'Eficiência do fio', 8, 74, 9, COR.suave);
        texto(ctx, nb(m.eficiencia * 100) + ' %', 8, 92, 22, COR.dado, 'left', 700);
        texto(ctx, `${v.dados} B úteis de ${m.fio} B no fio`, W - 8, 85, 8.5, COR.tinta, 'right');
        texto(ctx, `${m.quadros.length} ${m.quadros.length > 1 ? 'quadros' : 'quadro'}`, W - 8, 99, 10, COR.suave, 'right');
      });
    });
  },
};

/* ================= Escalonador ================= */

const NOMES_ALGORITMO = { fcfs: 'Ordem de chegada (FCFS)', sjf: 'Menor primeiro (SJF)', rr: 'Rodízio (RR)' };
const modeloEsc = (v) =>
  escalonar({ algoritmo: v.algoritmo, quantum: v.quantum, troca: v.troca, processos: CARGAS[v.carga] });

const pEscalonador = {
  id: 'cpt-comunicacao-escalonador',
  name: 'Escalonador',
  words: 'processos fila de prontos troca de contexto quantum rodízio fcfs sjf gantt',
  icon: 'M3 6h8v3H3zM11 11h6v3h-6zM17 16h4v3h-4zM3 3v18',
  params: [
    { key: 'algoritmo', label: 'Algoritmo', options: Object.entries(NOMES_ALGORITMO), value: 'rr' },
    { key: 'quantum', label: 'Fatia de tempo', unit: 'ms', min: 1, max: 12, step: 1, value: 3, when: (v) => v.algoritmo === 'rr' },
    { key: 'troca', label: 'Custo da troca de contexto', unit: 'ms', min: 0, max: 2, step: 1, value: 1 },
    {
      key: 'carga',
      label: 'Processos',
      options: [
        ['comboio', 'Um longo na frente'],
        ['iguais', 'Quatro iguais'],
        ['chegadas', 'Chegadas espalhadas'],
      ],
      value: 'comboio',
    },
    pCiclo(120),
  ],
  readings(v) {
    const m = modeloEsc(v);
    return [
      ['Resposta média', nb(m.resposta) + ' ms'],
      ['Espera média', nb(m.espera) + ' ms'],
      ['Retorno médio', nb(m.retorno) + ' ms'],
      ['Trocas de contexto', String(m.trocas)],
      ['CPU em trabalho útil', nb(m.utilizacao * 100) + ' %'],
    ];
  },
  model:
    'Uma CPU, passos de 1 ms, sem E/S. A troca custa o tempo indicado e só ocorre quando muda o processo. A troca de 1 ms está exagerada para aparecer: na prática são microssegundos.',
  build(k, v) {
    const m = modeloEsc(v);
    const tela = bancada(k, { d: 180 });
    k.box(52, 46, 6, COR.chip, { at: [30, -45, 8] });
    k.label('CPU', [30, -76, 12], { size: 10 });
    k.label('fila de prontos ←', [-78, -76, 12], { size: 9 });
    k.label('terminados', [112, -76, 12], { size: 9 });
    k.box(100, 24, 2, '#c7d0df', { at: [-70, -45, 6] });
    const pcb = k.box(30, 18, 5, COR.controle, { at: [30, -10, 9] });
    const fichas = m.processos.map((p, i) => {
      const g = k.group([0, 0, 0]);
      k.box(18, 18, 18, PROCESSOS[i], { to: g });
      k.label(p.nome, [0, -12, 14], { size: 10, to: g });
      return g;
    });
    return relogio(v.ciclo, m.total, 3, (n) => {
      const casa = m.linha[n - 1];
      const { fila, resta } = m.filas[n - 1];
      const trocando = casa.tipo === 'troca';
      pintarCorpo(pcb, trocando ? COR.controle : '#c7d0df');
      let feitos = 0;
      fichas.forEach((g, i) => {
        const p = m.processos[i];
        const pos = fila.indexOf(i);
        g.visible = p.chegada < n;
        if (casa.p === i) g.position.set(30, trocando ? -22 : -45, trocando ? 24 : 21);
        else if (resta[i] === 0) g.position.set(80 + 23 * feitos++, -45, 15);
        else g.position.set(-32 - Math.max(0, pos) * 25, -45, 16);
      });
      tela((ctx, W) => {
        const nome = v.algoritmo === 'rr' ? `Rodízio, fatia ${v.quantum} ms` : NOMES_ALGORITMO[v.algoritmo];
        texto(ctx, `${nome} · troca ${v.troca} ms`, 8, 10, 10.5);
        const x0 = 22,
          larg = W - 30,
          dx = larg / Math.max(30, m.total);
        m.processos.forEach((p, i) => {
          const y = 22 + i * 18;
          texto(ctx, p.nome, 6, y + 7, 9, PROCESSOS[i], 'left', 700);
          caixa(ctx, x0, y, larg, 14, '#f1f3f7');
          texto(ctx, '▸', x0 + p.chegada * dx - 1, y + 7, 8, COR.suave, 'right');
        });
        m.linha.slice(0, n).forEach((c, t) => {
          if (c.p === null) return;
          const y = 22 + c.p * 18;
          caixa(ctx, x0 + t * dx + 0.3, y + (c.tipo === 'troca' ? 3 : 0), dx - 0.6, c.tipo === 'troca' ? 8 : 14, c.tipo === 'troca' ? '#6b7587' : PROCESSOS[c.p], 1);
        });
        reta(ctx, x0 + n * dx, 19, x0 + n * dx, 94, COR.tinta, 1);
        for (let t = 0; t <= Math.max(30, m.total); t += 5) texto(ctx, String(t), x0 + t * dx, 100, 7.5, COR.suave, 'center');
        caixa(ctx, W - 92, 108, 8, 8, '#6b7587');
        texto(ctx, 'troca de contexto', W - 81, 112.5, 8, COR.suave);
        const agora =
          casa.tipo === 'troca'
            ? `PCB: salva ${m.processos[casa.de].nome}, restaura ${m.processos[casa.p].nome}`
            : casa.tipo === 'exec'
              ? `executando ${m.processos[casa.p].nome}`
              : 'CPU ociosa';
        texto(ctx, `t = ${n} ms · ${agora}`, 8, 112, 9, trocando ? COR.controle : COR.tinta);
        const valor = (rotulo, x, s, cor) => {
          texto(ctx, rotulo, x, 127, 8.5, COR.suave);
          texto(ctx, s, x, 143, 17, cor, 'left', 700);
        };
        valor('resposta média', 8, nb(m.resposta) + ' ms', COR.tinta);
        valor('espera média', 108, nb(m.espera) + ' ms', COR.tinta);
        valor('CPU útil', 208, nb(m.utilizacao * 100) + ' %', COR.exec);
      });
    });
  },
};

/* ================= Impasse ================= */

const LETRAS = 'ABCDE';
const modeloImpasse = (v) => impasse({ tarefas: v.tarefas, ordem: v.ordem });

const pImpasse = {
  id: 'cpt-comunicacao-impasse',
  name: 'Impasse',
  words: 'deadlock trava mutex jantar dos filósofos espera circular ordem',
  icon: 'M12 4a8 8 0 1 1-7 4M5 3v5h5M9 12h6',
  params: [
    { key: 'tarefas', label: 'Tarefas e travas', min: 2, max: 5, step: 1, value: 3 },
    {
      key: 'ordem',
      label: 'Ordem de travar',
      options: [
        ['circular', 'Cada uma começa pela sua'],
        ['global', 'Sempre a de menor letra primeiro'],
      ],
      value: 'circular',
    },
    pCiclo(20),
  ],
  readings(v) {
    const m = modeloImpasse(v);
    return [
      ['Desfecho', m.impasse.length ? 'impasse' : 'todas terminam'],
      ['Tarefas que terminam', `${m.concluidas} de ${v.tarefas}`],
      ['Passos simulados', String(m.passos.length - 1)],
      ['Tarefas na espera circular', String(m.impasse.length)],
    ];
  },
  model:
    'Cada tarefa precisa de duas travas exclusivas, sem preempção nem tempo limite; a cada passo cada uma tenta uma ação, em ordem. Impasse = ciclo no grafo de espera. A ordem global impede o ciclo.',
  build(k, v) {
    const m = modeloImpasse(v);
    const N = v.tarefas;
    const tela = bancada(k, { w: 310, d: 240, painel: [260, 96], z: 62, y: 98 });
    const polar = (graus, r, z) => [r * 1.35 * Math.cos((graus * Math.PI) / 180), -18 + r * Math.sin((graus * Math.PI) / 180), z];
    const aTarefa = (i) => 90 + (i * 360) / N + (N === 2 ? 90 : 0);
    const posT = Array.from({ length: N }, (_, i) => polar(aTarefa(i), 82, 16));
    const posR = Array.from({ length: N }, (_, i) => polar(aTarefa(i) - 180 / N, N === 2 ? 46 : 46, 14));
    const tarefas = posT.map((p, i) => {
      const c = k.cylinder(14, 20, COR.chip, { at: p });
      k.label('T' + (i + 1), [p[0], p[1], 36], { size: 13 });
      return c;
    });
    const travas = posR.map((p, i) => {
      const c = k.box(20, 20, 16, '#d4a843', { at: p });
      k.label('trava ' + LETRAS[i], [p[0], p[1], 30], { size: 9 });
      return c;
    });
    const borda = (a, b, r) => {
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const len = Math.hypot(...d) || 1;
      return a.map((x, j) => x + (d[j] / len) * r);
    };
    const setas = Array.from({ length: N * 2 }, () => k.arrow([0, 0, 0], [0, 0, 10], COR.controle, { r: 1.8 }));
    const passos = m.passos.length;
    return relogio(v.ciclo, passos, 1, (n) => {
      const p = m.passos[n - 1];
      let usada = 0;
      const seta = (a, b, cor) => {
        const s = setas[usada++];
        s.place(borda(a, b, 15), borda(b, a, 16));
        s.traverse((x) => x.material && (x.material.color.set(cor), x.material.emissive.set(cor)));
      };
      p.dono.forEach((t, r) => t !== null && seta(posR[r], posT[t], COR.controle));
      p.pede.forEach((r, t) => r !== null && seta(posT[t], posR[r], COR.parado));
      setas.slice(usada).forEach((s) => (s.visible = false));
      tarefas.forEach((c, i) => {
        const cor = p.ciclo.includes(i)
          ? COR.parado
          : p.fase[i] === 4
            ? COR.controle
            : p.pede[i] !== null
              ? COR.endereco
              : p.fase[i] >= 2
                ? COR.exec
                : COR.chip;
        pintarCorpo(c, cor);
      });
      travas.forEach((c, r) => pintarCorpo(c, p.dono[r] === null ? '#d4a843' : '#8a6a1c'));
      tela((ctx, W) => {
        texto(ctx, `Passo ${n - 1} · ${v.ordem === 'global' ? 'ordem única: menor letra primeiro' : 'cada uma começa pela sua trava'}`, 8, 10, 9.5);
        const alt = Math.min(13, 60 / N);
        for (let i = 0; i < N; i++) {
          const tem = p.dono.flatMap((d, r) => (d === i ? [LETRAS[r]] : []));
          const estado =
            p.fase[i] === 4
              ? 'terminou'
              : (tem.length ? 'tem ' + tem.join(' e ') : 'sem trava') +
                (p.pede[i] !== null ? `, espera ${LETRAS[p.pede[i]]}` : '');
          const y = 24 + i * alt;
          texto(ctx, `T${i + 1} quer ${m.planos[i].map((r) => LETRAS[r]).join(' → ')}`, 10, y, alt * 0.68, COR.suave);
          texto(ctx, estado, 120, y, alt * 0.72, p.pede[i] !== null ? COR.parado : COR.tinta);
        }
        const preso = p.ciclo.length > 0;
        const fim = p.fase.every((f) => f === 4);
        caixa(ctx, 6, 81, W - 12, 13, preso ? COR.parado : fim ? COR.controle : COR.ocioso, 3);
        texto(
          ctx,
          preso ? 'IMPASSE: espera circular, ninguém avança' : fim ? 'Todas terminaram' : 'Em andamento',
          W / 2,
          88,
          9,
          '#fff',
          'center',
          700,
        );
      });
    });
  },
};

/* ================= Cenas ================= */

/** Vista de frente para o painel da peça. */
const geral = { turn: -12, tilt: 66, zoom: 130, pan: [0, 0.02] };
const noPainel = { turn: 0, tilt: 86, zoom: 165, pan: [0, 0.04] };
const noChao = { turn: -10, tilt: 48, zoom: 138, pan: [0, 0.02] };

const cenaUart = {
  id: 'cpt-cena-comunicacao-uart',
  name: 'UART: relógios que não combinam',
  hint: 'Sem fio de relógio, baud importa',
  build({ part, step }) {
    const u = part('cpt-comunicacao-uart', { params: { ciclo: 12 } });
    step('1. Um fio, dois relógios', geral, [[u, { baudRx: '9600', ciclo: 12 }]], {
      badge: '9600 baud nas duas pontas',
      note: 'Não há fio de relógio: o receptor acha o início na descida da linha e conta o tempo sozinho.',
    });
    step('2. Antes: quadro lido certo', noPainel, [[u, { baudRx: '9600', ciclo: 26 }]], {
      badge: "enviado 0x41 · lido 0x41",
      note: 'Cada amostra (quadrado verde) cai no meio de um bit. O recebido é igual ao enviado.',
    });
    step('3. Ação: só o receptor muda', noChao, [[u, { baudRx: '19200', ciclo: 8 }]], {
      badge: 'RX: 9600 → 19200 baud',
      note: 'O receptor passa a contar duas vezes mais rápido. A linha enviada continua a mesma.',
    });
    step('4. Depois: erro de quadro', noPainel, [[u, { baudRx: '19200', ciclo: 26 }]], {
      badge: '0x41 → 0x06 · erro de quadro',
      note: 'As amostras se amontoam no começo: lê cada bit duas vezes e acha 0 onde esperava o bit de parada.',
    });
  },
};

const cenaSerial = {
  id: 'cpt-cena-comunicacao-spi-i2c',
  name: 'SPI e I²C: relógio no fio',
  hint: 'Modo do SPI e endereço I²C',
  build({ part, step }) {
    const s = part('cpt-comunicacao-spi', { x: -165, params: { ciclo: 18 } });
    const i = part('cpt-comunicacao-i2c', { x: 165, params: { ciclo: 20 } });
    const sPainel = { turn: 0, tilt: 86, zoom: 190, pan: [0.42, 0.08] };
    const iPainel = { turn: 0, tilt: 86, zoom: 190, pan: [-0.42, 0.08] };
    const base = [
      [s, { modoEscravo: '0', ciclo: 18 }],
      [i, { endereco: '72', ciclo: 20 }],
    ];
    const com = (sm, im) => [
      [s, { ...base[0][1], ...sm }],
      [i, { ...base[1][1], ...im }],
    ];
    step('1. Dois barramentos com relógio', { turn: -6, tilt: 66, zoom: 120, pan: [0, 0] }, base, {
      badge: 'SPI: 4 fios · I²C: 2 fios',
      note: 'À esquerda o SPI escolhe o escravo por um fio (CS). À direita o I²C chama pelo endereço.',
    });
    step('2. SPI: modos iguais', sPainel, com({}, {}), {
      badge: '0xA5 ⇄ 0x3C',
      focus: [s],
      note: 'Mestre e escravo no modo 0: cada bit é lido com o dado parado e os dois bytes se trocam.',
    });
    step('3. SPI: escravo no modo 1', sPainel, com({ modoEscravo: '1' }, {}), {
      badge: 'CPHA diferente',
      focus: [s],
      note: 'Só o modo do escravo muda. As amostras vermelhas caem na troca do dado: o mestre já lê 0x9E, não 0x3C.',
    });
    step('4. I²C: alguém responde', iPainel, com({}, {}), {
      badge: '0x48 → ACK',
      focus: [i],
      note: 'No 9º tempo de relógio o sensor puxa SDA para 0: é o ACK. SDA só muda com SCL em 0.',
    });
    step('5. I²C: endereço sem dono', iPainel, com({}, { endereco: '80' }), {
      badge: '0x50 → NACK',
      focus: [i],
      note: 'Ninguém tem o endereço 0x50: SDA fica em 1 pelo pull-up e o mestre encerra.',
    });
  },
};

const cenaDma = {
  id: 'cpt-cena-comunicacao-dma',
  name: 'Interrupção, DMA e PCIe',
  hint: 'Quem move os dados',
  build({ part, step }) {
    const d = part('cpt-comunicacao-dma', { x: -165, params: { ciclo: 1000 } });
    const p = part('cpt-comunicacao-pcie', { x: 165, params: { ciclo: 16 } });
    const dPainel = { turn: 0, tilt: 86, zoom: 190, pan: [0.42, 0.08] };
    const dChao = { turn: -8, tilt: 46, zoom: 165, pan: [0.36, 0.04] };
    const pChao = { turn: -8, tilt: 40, zoom: 165, pan: [-0.36, 0.04] };
    const com = (dm, pm = {}) => [
      [d, { modo: 'irq', ciclo: 1000, ...dm }],
      [p, { vias: '4', ciclo: 16, ...pm }],
    ];
    step('1. Do dispositivo à memória', { turn: -6, tilt: 66, zoom: 120, pan: [0, 0] }, com({ ciclo: 100 }), {
      badge: '8 palavras para a memória',
      note: 'À esquerda, quem leva cada palavra até a memória. À direita, o enlace PCIe por onde elas viajam.',
    });
    step('2. Antes: interrupção por palavra', dPainel, com({}), {
      badge: '8 interrupções',
      focus: [d],
      note: 'Cada bloco verde é a CPU largando o programa para atender o dispositivo.',
    });
    step('3. Ação: ligar o DMA', dChao, com({ modo: 'dma', ciclo: 100 }), {
      badge: 'CPU configura e volta',
      focus: [d],
      note: 'A CPU só informa origem, destino e tamanho; o controlador de DMA copia sozinho.',
    });
    step('4. Depois: uma interrupção', dPainel, com({ modo: 'dma' }), {
      badge: 'CPU livre: 50 % → 90 %',
      focus: [d],
      note: 'Na mesma vista: quase toda a barra é programa, com um único aviso no fim.',
    });
    step('5. PCIe: 4 vias', pChao, com({ modo: 'dma' }), {
      badge: 'PCIe 4.0 x4 · 7,88 GB/s',
      focus: [p],
      note: 'Os bytes do pacote se revezam entre as vias: 32 bytes formam 8 colunas.',
    });
    step('6. PCIe: 16 vias', pChao, com({ modo: 'dma' }, { vias: '16' }), {
      badge: 'x16 · 31,5 GB/s',
      focus: [p],
      note: 'Com 16 vias os mesmos 32 bytes cabem em 2 colunas: quatro vezes a banda.',
    });
  },
};

const cenaRede = {
  id: 'cpt-cena-comunicacao-camadas',
  name: 'Um pacote pelas camadas',
  hint: 'Encapsular, enviar, desencapsular',
  build({ part, step }) {
    const r = part('cpt-comunicacao-rede', { params: { dados: 10, ciclo: 1 } });
    const painel = { turn: 0, tilt: 84, zoom: 165, pan: [0, 0.14] };
    const com = (ciclo, dados = 10) => [[r, { ciclo, dados }]];
    step('1. 10 bytes para enviar', geral, com(1), {
      badge: 'aplicação: 10 B',
      note: 'A mensagem começa no topo da pilha do computador A.',
    });
    step('2. Desce e ganha cabeçalhos', { turn: -10, tilt: 70, zoom: 138, pan: [0.1, 0.06] }, com(4), {
      badge: 'TCP + IP + Ethernet',
      note: 'Cada camada embrulha o que veio de cima com o seu cabeçalho.',
    });
    step('3. No cabo', geral, com(6), {
      badge: '10 B viram 88 B no fio',
      note: 'Viaja o quadro inteiro, mais o preâmbulo e o intervalo que o Ethernet exige entre quadros.',
    });
    step('4. Sobe e desembrulha', { turn: 10, tilt: 70, zoom: 138, pan: [-0.1, 0.06] }, com(11), {
      badge: 'só os dados chegam',
      note: 'No computador B cada camada retira o cabeçalho que a sua par colocou.',
    });
    step('5. Antes: mensagem pequena', painel, com(6), {
      badge: 'eficiência 11,4 %',
      note: 'Com 10 B úteis, quase tudo o que ocupa o fio é embalagem.',
    });
    step('6. Depois: 1460 bytes', painel, com(6, 1460), {
      badge: '11,4 % → 94,9 %',
      note: 'Só o tamanho dos dados muda: os mesmos cabeçalhos agora pesam pouco.',
    });
  },
};

const cenaEscalonador = {
  id: 'cpt-cena-comunicacao-escalonador',
  name: 'Escalonador e troca de contexto',
  hint: 'Fila, rodízio e seu custo',
  build({ part, step }) {
    const e = part('cpt-comunicacao-escalonador', { params: { algoritmo: 'fcfs', ciclo: 8 } });
    const com = (algoritmo, quantum, ciclo) => [[e, { algoritmo, quantum, ciclo }]];
    step('1. Um longo na frente', noChao, com('fcfs', 3, 8), {
      badge: 'P1 usa a CPU, três esperam',
      note: 'Em ordem de chegada, os processos curtos ficam presos atrás do longo.',
    });
    step('2. Antes: ordem de chegada', noPainel, com('fcfs', 3, 120), {
      badge: 'resposta média 11 ms',
      note: 'Olhe as barras: P2, P3 e P4 só começam depois que P1 termina.',
    });
    step('3. Ação: rodízio de 3 ms', noChao, com('rr', 3, 11), {
      badge: 'troca de contexto',
      note: 'Ao fim da fatia, os registradores vão para o PCB e os do próximo são restaurados.',
    });
    step('4. Depois: todos andam cedo', noPainel, com('rr', 3, 120), {
      badge: 'resposta 11 → 4,25 ms',
      note: 'Os curtos começam logo. O preço: uma troca a mais e P1 termina mais tarde.',
    });
    step('5. Fatia de 1 ms: trocas demais', noPainel, com('rr', 1, 120), {
      badge: 'CPU útil: 83 % → 62,5 %',
      note: 'Fatia do tamanho do custo da troca: mais de um terço do tempo vai para salvar e restaurar.',
    });
  },
};

const cenaImpasse = {
  id: 'cpt-cena-comunicacao-impasse',
  name: 'Impasse e ordem das travas',
  hint: 'Espera circular e como evitar',
  build({ part, step }) {
    const i = part('cpt-comunicacao-impasse', { params: { ciclo: 1 } });
    const roda = { turn: 0, tilt: 46, zoom: 150, pan: [0, -0.03] };
    const com = (ordem, ciclo) => [[i, { ordem, ciclo }]];
    step('1. Três tarefas, três travas', geral, com('circular', 1), {
      badge: 'cada uma precisa de duas',
      note: 'T1 quer A e B, T2 quer B e C, T3 quer C e A.',
    });
    step('2. Cada uma pega a primeira', roda, com('circular', 2), {
      badge: 'seta verde: trava → dona',
      note: 'Todas as travas ficam ocupadas e, por enquanto, nada parece errado.',
    });
    step('3. Antes: impasse', roda, com('circular', 3), {
      badge: 'seta vermelha: espera',
      note: 'Siga as setas: elas fecham um círculo. Ninguém solta, ninguém avança.',
    });
    step('4. Ação: mesma ordem para todas', roda, com('global', 2), {
      badge: 'T3 agora pede A antes de C',
      note: 'T3 espera sem segurar nada; a trava C fica livre para T2.',
    });
    step('5. Depois: todas terminam', roda, com('global', 20), {
      badge: '0 → 3 tarefas concluídas',
      note: 'Sem espera circular não há impasse: todas as tarefas ficam verdes.',
    });
  },
};

export default {
  groups: [
    { name: 'Barramentos', parts: [pUart, pSpi, pI2c, pPcie] },
    { name: 'Sistema operacional e E/S', parts: [pDma, pRede, pEscalonador, pImpasse] },
  ],
  scenes: [cenaUart, cenaSerial, cenaDma, cenaRede, cenaEscalonador, cenaImpasse],
};
