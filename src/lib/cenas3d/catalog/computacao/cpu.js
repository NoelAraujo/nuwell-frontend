// CPU por dentro: caminho da instrução, pipeline de 5 estágios, execução fora de ordem e barramentos.
// Tudo o que se move vem da simulação em ../../computacao/cpu.js.
import {
  bits,
  caminho,
  ESTAGIOS,
  hex,
  MAPA,
  montar,
  simularForaDeOrdem,
  simularPipeline,
  transacao,
} from '../../computacao/cpu.js';

const DADOS = '#2f6fe4',
  ENDERECO = '#e8852a',
  CONTROLE = '#1f9d68',
  PARADO = '#d9443f',
  OCIOSO = '#b9c0cc',
  EXECUTA = '#5845d9',
  TINTA = '#172338';
const COR = { dados: DADOS, endereco: ENDERECO, controle: CONTROLE };

/** Texto em um painel, nas unidades da peça. Encolhe para caber em `largura`. */
function escrever(c, texto, x, y, altura, { cor = TINTA, largura, alinhar = 'center', peso = 600, mono } = {}) {
  c.font = `${peso} ${altura}px ${mono ? 'ui-monospace, monospace' : 'system-ui, sans-serif'}`;
  c.fillStyle = cor;
  c.textAlign = alinhar;
  c.textBaseline = 'middle';
  c.fillText(texto, x, y, largura);
}
/** Quebra o texto em linhas de até `largura`. Devolve quantas linhas desenhou. */
function paragrafo(c, texto, x, y, altura, largura, opts = {}) {
  c.font = `600 ${altura}px system-ui, sans-serif`;
  const linhas = [''];
  for (const palavra of texto.split(' ')) {
    const junta = (linhas.at(-1) + ' ' + palavra).trim();
    if (c.measureText(junta).width > largura && linhas.at(-1)) linhas.push(palavra);
    else linhas[linhas.length - 1] = junta;
  }
  linhas.forEach((l, i) => escrever(c, l, x, y + i * altura * 1.25, altura, { largura, ...opts }));
  return linhas.length;
}
/** Painel desenhado em unidades da peça (w × h), com fundo `fundo`. */
function quadro(k, w, h, opts = {}) {
  let pintar = () => {};
  const node = k.panel(
    w,
    h,
    (c, W) => {
      c.scale(W / w, W / w);
      pintar(c);
    },
    { density: 4, ...opts },
  );
  node.mostrar = (fn) => {
    pintar = fn;
    node.redraw((c, W) => {
      c.scale(W / w, W / w);
      pintar(c);
    });
  };
  return node;
}
/** Deita o painel em pé para encarar a câmera das cenas (inclinação de 38°). */
const inclinar = (node) => ((node.rotation.x = -0.9), node);
const pintarFundo = (c, w, h, cor) => {
  c.fillStyle = cor;
  c.fillRect(0, 0, w, h);
};
/** Ponto a uma fração `f` do comprimento de uma linha quebrada. */
function ao(pontos, f) {
  const trechos = pontos.slice(1).map((p, i) => Math.hypot(...p.map((v, k) => v - pontos[i][k])));
  let resto = f * trechos.reduce((a, b) => a + b, 0);
  let i = 0;
  while (i < trechos.length - 1 && resto > trechos[i]) resto -= trechos[i++];
  const t = trechos[i] ? resto / trechos[i] : 0;
  return pontos[i].map((v, k) => v + (pontos[i + 1][k] - v) * t);
}
/** `ciclo` fixo mostra aquele ciclo; 0 percorre todos sozinho. */
function relogio(ciclo, total, mostrar, periodo, mover) {
  let atual = ciclo ? Math.min(total, Math.max(1, Math.round(ciclo))) : 1;
  mostrar(atual);
  return (t) => {
    const n = ciclo ? atual : 1 + (Math.floor(t / periodo) % total);
    if (n !== atual) mostrar((atual = n));
    mover?.(t);
  };
}
const CICLO = (max, value = 0) => ({ key: 'ciclo', label: 'Ciclo (0 = roda sozinha)', min: 0, max, step: 1, value });

/* ================= Caminho de uma instrução ================= */

const INSTRUCOES = { add: 'add x3,x1,x2', lw: 'lw x3,8(x1)', sw: 'sw x2,8(x1)', beq: 'beq x1,x2,16' };
const ESTADO = { regs: { x1: 100, x2: 25 }, mem: { 108: 42 }, pc: 64 };

const BLOCOS = [
  { id: 'pc', x: -138, y: -8, w: 26, d: 44, nome: ['PC'] },
  { id: 'imem', x: -84, y: -8, w: 44, d: 44, nome: ['Memória de', 'instruções'] },
  { id: 'regs', x: -8, y: -8, w: 52, d: 44, nome: ['Banco de', 'registradores'] },
  { id: 'ula', x: 66, y: -8, w: 36, d: 44, nome: ['ULA'] },
  { id: 'dmem', x: 130, y: -8, w: 42, d: 44, nome: ['Memória', 'de dados'] },
  { id: 'ctrl', x: -8, y: 46, w: 52, d: 26, nome: ['Controle'] },
];
const Z = 15;
const FIOS = {
  'pc-imem': [
    [-125, -8, Z],
    [-106, -8, Z],
  ],
  'pc-mais4': [
    [-132, -30, Z],
    [-132, -44, Z],
    [-150, -44, Z],
    [-150, -8, Z],
  ],
  'imem-ctrl': [
    [-70, 14, Z],
    [-70, 46, Z],
    [-34, 46, Z],
  ],
  'imem-regs': [
    [-62, -8, Z],
    [-34, -8, Z],
  ],
  'regs-ula': [
    [18, -8, Z],
    [48, -8, Z],
  ],
  'ctrl-ula': [
    [18, 46, Z],
    [66, 46, Z],
    [66, 14, Z],
  ],
  'ctrl-dmem': [
    [18, 54, Z],
    [130, 54, Z],
    [130, 14, Z],
  ],
  'ula-dmem': [
    [84, -8, Z],
    [109, -8, Z],
  ],
  'regs-dmem': [
    [8, -30, Z],
    [8, -44, Z],
    [120, -44, Z],
    [120, -30, Z],
  ],
  'ula-regs': [
    [76, -30, Z],
    [76, -58, Z],
    [-8, -58, Z],
    [-8, -30, Z],
  ],
  'dmem-regs': [
    [140, -30, Z],
    [140, -72, Z],
    [-22, -72, Z],
    [-22, -30, Z],
  ],
  'ula-pc': [
    [60, 14, Z],
    [60, 70, Z],
    [-138, 70, Z],
    [-138, 14, Z],
  ],
};

const pecaCaminho = {
  id: 'cpt-cpu-caminho',
  name: 'Caminho da instrução',
  words: 'datapath risc-v busca decodificação execução memória escrita pc ula registradores controle',
  icon: 'M3 9h4v6H3zM10 7h4v10h-4zM17 9h4v6h-4zM7 12h3M14 12h3M19 15v4H12v-2',
  params: [
    {
      key: 'instrucao',
      label: 'Instrução',
      options: Object.entries(INSTRUCOES),
      value: 'lw',
    },
    CICLO(5),
  ],
  readings(v) {
    const c = caminho(INSTRUCOES[v.instrucao], ESTADO);
    return [
      ['Fases com trabalho', `${c.fases.filter((f) => f.usa.length).length} de 5`],
      ['Próximo PC', String(c.proximo)],
      [v.instrucao === 'lw' || v.instrucao === 'sw' ? 'Endereço efetivo' : 'Saída da ULA', String(c.resultado)],
    ];
  },
  model:
    'RISC-V simplificado, uma instrução por vez: x1 = 100, x2 = 25, memória[108] = 42, PC = 64. Laranja: endereço; azul: dado; verde: controle.',
  build(k, v) {
    const c = caminho(INSTRUCOES[v.instrucao], ESTADO);
    k.box(312, 178, 3, '#eef1f6', { at: [0, 8, 1.5] });
    const blocos = BLOCOS.map((b) => {
      const corpo = k.box(b.w, b.d, 10, OCIOSO, { at: [b.x, b.y, 8] });
      const face = quadro(k, b.w - 3, b.d - 4, { flat: true, at: [b.x, b.y, 13.4] });
      return { ...b, corpo, face };
    });
    const fios = Object.entries(FIOS).map(([nome, pontos]) => {
      const apagado = k.tube(pontos, 0.9, OCIOSO, { smooth: false, sides: 6 });
      const aceso = k.tube(pontos, 2.2, DADOS, { smooth: false, sides: 8, look: 'flat' });
      const pacote = k.sphere(4, DADOS, { look: 'flat' });
      return { nome, pontos, apagado, aceso, pacote };
    });
    const rotulos = [0, 1, 2].map(() => k.label(' ', [0, 0, 34], { size: 11.5 }));
    const tela = inclinar(quadro(k, 310, 88, { at: [0, 110, 34] }));
    let ativos = [];
    const mostrar = (n) => {
      const fase = c.fases[n - 1];
      for (const b of blocos) {
        const usa = fase.usa.includes(b.id) || (b.id === 'ctrl' && fase.fios.some((f) => f.nome.startsWith('ctrl')));
        b.corpo.material.color.set(usa ? EXECUTA : OCIOSO);
        b.face.mostrar((g) => {
          const [w, h] = [b.w - 3, b.d - 4];
          pintarFundo(g, w, h, usa ? '#e6e2ff' : '#ffffff');
          b.nome.forEach((l, i) =>
            escrever(g, l, w / 2, h / 2 + (i - (b.nome.length - 1) / 2) * 9, b.id === 'pc' || b.id === 'ula' ? 12 : 8, {
              largura: w - 3,
              cor: usa ? '#2a1d8f' : '#5b6478',
            }),
          );
        });
      }
      ativos = fios.filter((f) => fase.fios.some((x) => x.nome === f.nome));
      for (const f of fios) {
        const x = fase.fios.find((y) => y.nome === f.nome);
        f.aceso.visible = f.pacote.visible = !!x;
        if (x) {
          f.aceso.material.color.set(COR[x.tipo]);
          f.pacote.material.color.set(COR[x.tipo]);
          f.pacote.position.set(...ao(f.pontos, 0.5));
        }
      }
      const comValor = fase.fios.filter((x) => x.valor);
      rotulos.forEach((r, i) => {
        const x = comValor[i];
        r.visible = !!x;
        if (!x) return;
        r.write(x.valor);
        const [px, py] = ao(FIOS[x.nome], 0.5);
        r.position.set(px, py, 30 + i * 9);
      });
      tela.mostrar((g) => {
        escrever(g, c.instrucao.texto, 8, 14, 17, { alinhar: 'left', mono: true });
        c.fases.forEach((f, i) => {
          const x = 6 + i * 60;
          g.fillStyle = i === n - 1 ? EXECUTA : f.usa.length ? '#e6e2ff' : '#eceef2';
          g.beginPath();
          g.roundRect(x, 28, 58, 17, 4);
          g.fill();
          escrever(g, `${i + 1} ${f.nome}`, x + 29, 37, 8.5, {
            cor: i === n - 1 ? '#ffffff' : f.usa.length ? '#2a1d8f' : '#7c8496',
            largura: 54,
          });
        });
        paragrafo(g, fase.texto, 155, 60, 10.5, 296);
      });
    };
    return relogio(v.ciclo, 5, mostrar, 2.2, (t) => {
      for (const f of ativos) f.pacote.position.set(...ao(f.pontos, (t * 0.7) % 1));
    });
  },
};

/* ================= Pipeline ================= */

const PROGRAMAS = {
  dados: {
    nome: 'Dependências na ULA',
    linhas: ['add x3,x1,x2', 'sub x4,x3,x1', 'and x5,x3,x4', 'or x6,x5,x3'],
    regs: { x1: 5, x2: 7 },
  },
  carga: {
    nome: 'Carga seguida de uso',
    linhas: ['lw x3,0(x1)', 'add x4,x3,x2', 'sub x5,x4,x1', 'sw x5,4(x1)'],
    regs: { x1: 100, x2: 7 },
    mem: { 100: 20 },
  },
  laco: {
    nome: 'Laço com 5 voltas',
    linhas: ['addi x1,x0,5', 'laco: add x2,x2,x1', 'addi x1,x1,-1', 'bne x1,x0,laco', 'add x3,x2,x2'],
  },
};
const PREVISORES = [
  ['nunca', 'Segue em PC+4'],
  ['1bit', 'Histórico de 1 bit'],
  ['2bit', 'Histórico de 2 bits'],
];
function pipeline(v) {
  const p = PROGRAMAS[v.programa];
  return simularPipeline(montar(p.linhas), {
    adiantamento: v.adiantamento,
    previsor: v.previsor,
    regs: p.regs,
    mem: p.mem,
  });
}
const X_ESTAGIO = [-124, -62, 0, 62, 124];
const NOMES = ['Busca', 'Decodifica', 'Executa', 'Memória', 'Escrita'];

const pecaPipeline = {
  id: 'cpt-cpu-pipeline',
  name: 'Pipeline de 5 estágios',
  words: 'risc-v if id ex mem wb conflito bolha parada adiantamento forwarding previsão desvio hazard',
  icon: 'M3 5h6v3H3zM7 10h6v3H7zM11 15h6v3h-6zM3 21h18',
  params: [
    {
      key: 'programa',
      label: 'Programa',
      options: Object.entries(PROGRAMAS).map(([id, p]) => [id, p.nome]),
      value: 'dados',
    },
    { key: 'adiantamento', label: 'Adiantamento', value: true },
    {
      key: 'previsor',
      label: 'Previsão de desvio',
      options: PREVISORES,
      value: 'nunca',
      when: (v) => v.programa === 'laco',
    },
    CICLO(60),
  ],
  readings(v) {
    const s = pipeline(v);
    return [
      ['Ciclos do programa', String(s.total)],
      ['Instruções concluídas', String(s.retiradas)],
      ['CPI', k2(s.cpi)],
      ['Ciclos de parada', String(s.paradas)],
      s.desvios
        ? ['Previsões erradas', `${s.erros} de ${s.desvios}`]
        : ['Instruções descartadas', String(s.descartadas)],
    ];
  },
  model:
    'Pipeline em ordem: banco escrito na 1ª metade do ciclo e lido na 2ª; desvio decidido em EX (até 2 descartes); memórias de 1 ciclo; destino do desvio conhecido na busca quando previsto tomado.',
  build(k, v) {
    const s = pipeline(v);
    k.box(312, 92, 3, '#eef1f6', { at: [0, -38, 1.5] });
    const fichas = ESTAGIOS.map((nome, i) => {
      const x = X_ESTAGIO[i];
      k.box(58, 50, 6, OCIOSO, { at: [x, -28, 6] });
      const placa = quadro(k, 58, 22, { flat: true, at: [x, -68, 3.6] });
      placa.mostrar((g) => {
        escrever(g, nome, 29, 7.5, 11);
        escrever(g, NOMES[i], 29, 17.5, 7.5, { cor: '#5b6478' });
      });
      const corpo = k.box(52, 40, 12, DADOS, { at: [x, -28, 15] });
      const face = quadro(k, 49, 37, { flat: true, at: [x, -28, 21.4] });
      return { corpo, face };
    });
    const setas = [
      { origem: 'EX/MEM', x: 62, z: 36 },
      { origem: 'MEM/WB', x: 124, z: 56 },
    ].map(({ origem, x, z }) => {
      const de = [x, -6, 23],
        fim = [origem === 'EX/MEM' ? 8 : -8, -6, 30];
      const tubo = k.tube([de, [x - 4, -6, z], [fim[0] + 6, -6, z], fim], 2, DADOS, { smooth: false, look: 'flat' });
      const ponta = k.cone(5, 9, DADOS, { at: [fim[0], -6, 27], look: 'flat' });
      ponta.rotation.x = Math.PI;
      const rotulo = k.label(' ', [(x + fim[0]) / 2, -6, z + 7], { size: 11, color: '#173f91' });
      return { origem, tubo, ponta, rotulo };
    });
    const tela = inclinar(quadro(k, 312, 150, { at: [0, 68, 52] }));
    const mostrar = (n) => {
      const f = s.ciclos[n - 1];
      ESTAGIOS.forEach((nome, i) => {
        const instr = f[nome],
          vazio = f.vazios?.[nome];
        const parada = f.parada && i < 2 && instr,
          descarte = f.erro && i < 2 && instr;
        const { corpo, face } = fichas[i];
        corpo.visible = face.visible = !!(instr || vazio);
        if (!instr && !vazio) return;
        const cor = !instr || parada || descarte ? PARADO : nome === 'EX' ? EXECUTA : DADOS;
        corpo.material.color.set(cor);
        face.mostrar((g) => {
          pintarFundo(g, 49, 37, !instr || parada || descarte ? '#ffe3e1' : '#ffffff');
          if (!instr) {
            escrever(g, vazio === 'bolha' ? 'bolha' : 'vazio', 24.5, 14, 13, { cor: PARADO });
            escrever(g, vazio === 'bolha' ? '(nada a fazer)' : '(descarte)', 24.5, 28, 7, { cor: PARADO, largura: 46 });
            return;
          }
          const [op, ...resto] = instr.texto.split(' ');
          escrever(g, op, 24.5, 9, 13);
          escrever(g, resto.join(''), 24.5, 22, 9, { mono: true, largura: 47 });
          if (parada) escrever(g, 'PARADA', 24.5, 32, 7.5, { cor: PARADO });
          if (descarte) escrever(g, 'ERRADA', 24.5, 32, 7.5, { cor: PARADO });
        });
      });
      for (const seta of setas) {
        const a = f.adiantou.filter((x) => x.de === seta.origem);
        seta.tubo.visible = seta.ponta.visible = seta.rotulo.visible = a.length > 0;
        if (a.length) seta.rotulo.write(`adianta x${a[0].reg} = ${a[0].valor}`);
      }
      tela.mostrar((g) => desenharDiagrama(g, s, n, v));
    };
    return relogio(v.ciclo, s.total, mostrar, 1.3);
  },
};
const k2 = (x) => x.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function desenharDiagrama(g, s, n, v) {
  const f = s.ciclos[n - 1];
  const aviso = f.erro
    ? `previsão errada: descarta ${f.erro.descartadas.length}`
    : f.parada
      ? `espera x${f.parada.reg}`
      : f.adiantou.length
        ? 'adiantamento'
        : '';
  escrever(g, `Ciclo ${n} de ${s.total}`, 6, 9, 11, { alinhar: 'left' });
  escrever(g, aviso, 156, 9, 10, { cor: f.erro || f.parada ? PARADO : DADOS });
  escrever(g, `adiantamento ${v.adiantamento ? 'ligado' : 'desligado'}`, 306, 9, 9, {
    alinhar: 'right',
    cor: '#5b6478',
  });
  const visiveis = s.linhas.map((l, i) => ({ ...l, i })).filter((l) => Object.keys(l.celulas).some((c) => +c <= n));
  const linhas = visiveis.slice(-9);
  const colunas = 16,
    primeira = Math.max(1, Math.min(n - colunas + 3, s.total - colunas + 1)),
    x0 = 74,
    cw = (310 - x0) / colunas,
    lh = 13;
  for (let j = 0; j < colunas; j++) {
    const c = primeira + j,
      x = x0 + j * cw;
    if (c === n) {
      g.fillStyle = '#fff1bd';
      g.fillRect(x, 17, cw, 133);
    }
    escrever(g, String(c), x + cw / 2, 23, 8, { cor: '#5b6478' });
  }
  linhas.forEach((l, k) => {
    const y = 31 + k * lh;
    escrever(g, l.texto, 4, y + lh / 2, 8, {
      alinhar: 'left',
      mono: true,
      largura: x0 - 6,
      cor: l.descartada && n > 0 ? '#7c8496' : TINTA,
    });
    for (let j = 0; j < colunas; j++) {
      const c = primeira + j,
        cel = l.celulas[c];
      if (!cel || c > n) continue;
      const nome = cel.replace('*', ''),
        ruim = cel === 'X' || cel.endsWith('*');
      g.fillStyle = ruim ? PARADO : nome === 'EX' ? EXECUTA : DADOS;
      g.beginPath();
      g.roundRect(x0 + j * cw + 0.6, y + 0.8, cw - 1.2, lh - 1.6, 2);
      g.fill();
      escrever(g, cel === 'X' ? '✕' : nome, x0 + j * cw + cw / 2, y + lh / 2, nome === 'MEM' ? 5.6 : 7, {
        cor: '#ffffff',
      });
    }
  });
}

/* ================= Fora de ordem ================= */

const CODIGO_OOO = [
  'lw x1,0(x10)',
  'add x2,x1,x11',
  'mul x3,x12,x13',
  'add x4,x3,x11',
  'sub x5,x12,x11',
  'add x1,x13,x11',
  'add x6,x1,x5',
];
const foraDeOrdem = (v) =>
  simularForaDeOrdem(montar(CODIGO_OOO), {
    emOrdem: v.modo === 'ordem',
    regs: { x10: 100, x11: 2, x12: 6, x13: 7 },
    mem: { 100: 40 },
  });
const UNIDADES = [
  ['ULA', 'ULA · 1 ciclo'],
  ['MUL', 'Multiplicador · 3'],
  ['LOAD', 'Carga · 4'],
];
const ESTADOS = {
  espera: [OCIOSO, 'espera'],
  executa: [EXECUTA, 'executa'],
  pronta: [CONTROLE, 'pronta'],
};

const pecaForaDeOrdem = {
  id: 'cpt-cpu-fora-de-ordem',
  name: 'Execução fora de ordem',
  words: 'out of order renomeação registradores buffer de reordenação rob estação de reserva superescalar tomasulo',
  icon: 'M4 6h10M4 12h16M4 18h7M17 4v5M15 7l2 2 2-2',
  params: [
    {
      key: 'modo',
      label: 'Emissão',
      options: [
        ['fora', 'Fora de ordem'],
        ['ordem', 'Na ordem do programa'],
      ],
      value: 'fora',
    },
    CICLO(20),
  ],
  readings(v) {
    const s = foraDeOrdem(v),
      outro = foraDeOrdem({ modo: v.modo === 'fora' ? 'ordem' : 'fora' });
    return [
      ['Ciclos', String(s.total)],
      ['IPC', k2(s.ipc)],
      [v.modo === 'fora' ? 'Emitindo em ordem' : 'Fora de ordem', `${outro.total} ciclos`],
      ['Registradores físicos novos', String(s.instrucoes.length)],
    ];
  },
  model:
    'Despacho e retirada de até 2 por ciclo, em ordem; 1 ULA, 1 multiplicador (3 ciclos) e 1 unidade de carga (4 ciclos); renomeação sem limite de registradores físicos. Sem desvios nem escritas na memória.',
  build(k, v) {
    const s = foraDeOrdem(v);
    k.box(312, 96, 3, '#eef1f6', { at: [0, -34, 1.5] });
    const unidades = UNIDADES.map(([id, nome], i) => {
      const x = (i - 1) * 102;
      k.box(92, 42, 6, OCIOSO, { at: [x, -10, 6] });
      const corpo = k.box(78, 26, 10, EXECUTA, { at: [x, -10, 14] });
      const face = quadro(k, 75, 23, { flat: true, at: [x, -10, 19.4] });
      const placa = quadro(k, 92, 12, { flat: true, at: [x, 18, 3.6] });
      placa.mostrar((g) => escrever(g, nome, 46, 6, 9, { largura: 88 }));
      return { id, corpo, face };
    });
    const vagas = CODIGO_OOO.map((texto, i) => {
      const x = (i - 3) * 43;
      k.box(40, 34, 3, '#d6dbe6', { at: [x, -61, 4.5] });
      const corpo = k.box(37, 30, 7, OCIOSO, { at: [x, -61, 9] });
      const face = quadro(k, 34, 27, { flat: true, at: [x, -61, 12.9] });
      return { corpo, face };
    });
    const tituloRob = k.label('Buffer de reordenação: retira em ordem, da esquerda', [0, -83, 4], { size: 10 });
    tituloRob.center?.set(0.5, 0.5);
    const tela = inclinar(quadro(k, 312, 128, { at: [0, 78, 45] }));
    const mostrar = (n) => {
      const f = s.ciclos[n - 1];
      for (const u of unidades) {
        const dentro = f.unidades[u.id];
        u.corpo.visible = u.face.visible = !!dentro;
        if (dentro)
          u.face.mostrar((g) => {
            escrever(g, s.instrucoes[dentro.indice].texto, 37.5, 8, 8.5, { mono: true, largura: 72 });
            escrever(g, dentro.resta === 1 ? 'termina agora' : `faltam ${dentro.resta} ciclos`, 37.5, 17.5, 7.5, {
              cor: EXECUTA,
            });
          });
      }
      vagas.forEach((vaga, i) => {
        const na = f.rob.find((e) => e.indice === i),
          e = s.instrucoes[i];
        const retirada = e.retirada && e.retirada <= n;
        vaga.corpo.visible = vaga.face.visible = !!na || !!retirada;
        if (!na && !retirada) return;
        const [cor, estado] = retirada ? ['#dfe6f0', 'retirada'] : ESTADOS[na.estado];
        vaga.corpo.material.color.set(cor);
        vaga.face.mostrar((g) => {
          pintarFundo(g, 34, 27, retirada ? '#eef1f6' : '#ffffff');
          escrever(g, `i${i + 1} ${e.instr.op}`, 17, 7, 8.5, { cor: retirada ? '#7c8496' : TINTA });
          escrever(g, estado, 17, 16, 7.5, { cor: retirada ? '#7c8496' : na.estado === 'espera' ? '#5b6478' : cor });
          if (na?.espera.length && !retirada)
            escrever(g, na.espera.join(' '), 17, 23, 6.5, { cor: PARADO, mono: true });
        });
      });
      tela.mostrar((g) => desenharFora(g, s, n, v));
    };
    return relogio(v.ciclo, s.total, mostrar, 1.3);
  },
};

function desenharFora(g, s, n, v) {
  escrever(g, `Ciclo ${n} de ${s.total}`, 6, 9, 11, { alinhar: 'left' });
  escrever(g, v.modo === 'ordem' ? 'emissão em ordem' : 'emissão fora de ordem', 306, 9, 10, {
    alinhar: 'right',
    cor: EXECUTA,
  });
  escrever(g, 'programa', 4, 23, 7.5, { alinhar: 'left', cor: '#5b6478' });
  escrever(g, 'renomeada (p)', 66, 23, 7.5, { alinhar: 'left', cor: '#5b6478' });
  const colunas = 13,
    primeira = Math.max(1, Math.min(n - colunas + 2, s.total - colunas + 1)),
    x0 = 154,
    cw = (310 - x0) / colunas,
    lh = 13.4;
  for (let j = 0; j < colunas; j++) {
    const c = primeira + j;
    if (c === n) {
      g.fillStyle = '#fff1bd';
      g.fillRect(x0 + j * cw, 17, cw, 111);
    }
    escrever(g, String(c), x0 + j * cw + cw / 2, 23, 7.5, { cor: '#5b6478' });
  }
  s.instrucoes.forEach((e, i) => {
    const y = 30 + i * lh;
    escrever(g, `i${i + 1} ${e.texto}`, 4, y + lh / 2, 7.2, { alinhar: 'left', mono: true, largura: 60 });
    if (e.despacho > n) return;
    escrever(g, e.renomeada, 66, y + lh / 2, 7.2, { alinhar: 'left', mono: true, largura: 86, cor: EXECUTA });
    for (let j = 0; j < colunas; j++) {
      const c = primeira + j;
      if (c > n || c < e.despacho || (e.retirada && c > e.retirada)) continue;
      const [letra, cor] =
        c === e.retirada
          ? ['R', CONTROLE]
          : e.inicio && c >= e.inicio && c <= e.fim
            ? ['X', EXECUTA]
            : c === e.despacho
              ? ['D', DADOS]
              : e.inicio && c > e.fim
                ? ['·', '#9bd3b8']
                : ['·', OCIOSO];
      g.fillStyle = cor;
      g.fillRect(x0 + j * cw + 0.6, y + 1, cw - 1.2, lh - 2);
      escrever(g, letra, x0 + j * cw + cw / 2, y + lh / 2, 8, { cor: '#ffffff' });
    }
  });
}

/* ================= Barramentos ================= */

const DESTINOS = { ram: 0x2004, es: 0x8001, rom: 0xc010 };
const barramento = (v) => transacao({ operacao: v.operacao, endereco: DESTINOS[v.destino], dado: v.byte });
const X_DISP = { ram: -30, es: 48, rom: 122 };
const LINHAS = [
  { id: 'endereco', nome: 'Endereço', y: -4, z: 20, cor: ENDERECO, dx: -18 },
  { id: 'dado', nome: 'Dados', y: -36, z: 13, cor: DADOS, dx: 0 },
  { id: 'sinal', nome: 'Controle', y: -68, z: 6, cor: CONTROLE, dx: 18 },
];

const pecaBarramentos = {
  id: 'cpt-cpu-barramentos',
  name: 'Barramentos',
  words: 'barramento dados endereço controle leitura escrita decodificador mapa de memória ram rom entrada saída',
  icon: 'M3 8h18M3 12h18M3 16h18M7 4v4M16 16v4',
  params: [
    {
      key: 'operacao',
      label: 'Operação',
      options: [
        ['ler', 'Leitura'],
        ['escrever', 'Escrita'],
      ],
      value: 'ler',
    },
    {
      key: 'destino',
      label: 'Endereço',
      options: [
        ['ram', '0x2004 (RAM)'],
        ['es', '0x8001 (E/S)'],
        ['rom', '0xC010 (ROM)'],
      ],
      value: 'ram',
    },
    { key: 'byte', label: 'Byte transferido', min: 0, max: 255, step: 1, value: 90 },
    CICLO(5),
  ],
  readings(v) {
    const t = barramento(v);
    return [
      ['Endereço', hex(t.endereco, 4)],
      ['Byte', `${hex(t.dado, 2)} = ${bits(t.dado, 8)}`],
      ['Selecionado', t.alvo.nome],
      ['Espaço de 16 bits', '65 536 bytes'],
      ['Resultado', t.aceita ? 'aceito' : 'recusado (ROM)'],
    ];
  },
  model:
    'Barramento paralelo didático: 16 linhas de endereço, 8 de dados, sinais LER/ESCREVER. Mapa: RAM 0x0000–0x7FFF, E/S 0x8000–0x80FF, ROM 0xC000–0xFFFF. Fases sem escala de tempo.',
  build(k, v) {
    const t = barramento(v);
    k.box(312, 146, 3, '#eef1f6', { at: [0, -14, 1.5] });
    k.box(46, 108, 18, TINTA, { at: [-130, -24, 12] });
    const cpu = quadro(k, 42, 30, { flat: true, at: [-130, -12, 21.4] });
    cpu.mostrar((g) => escrever(g, 'CPU', 21, 15, 15));
    const disps = MAPA.map((m) => {
      const x = X_DISP[m.id];
      const corpo = k.box(68, 34, 16, OCIOSO, { at: [x, 45, 11] });
      const face = quadro(k, 65, 31, { flat: true, at: [x, 45, 19.4] });
      return { ...m, x, corpo, face };
    });
    const linhas = LINHAS.map((l) => {
      const tronco = [
        [-107, l.y, l.z],
        [140, l.y, l.z],
      ];
      k.tube(tronco, 2.2, OCIOSO, { smooth: false, sides: 8 });
      const aceso = k.tube(tronco, 3.6, l.cor, { smooth: false, look: 'flat' });
      const ramais = MAPA.map((m) => {
        const x = X_DISP[m.id] + l.dx;
        const pontos = [
          [x, l.y, l.z],
          [x, 30, l.z],
        ];
        k.tube(pontos, 1.4, OCIOSO, { smooth: false, sides: 6 });
        const luz = k.tube(pontos, 2.8, l.cor, { smooth: false, look: 'flat' });
        return { id: m.id, x, luz };
      });
      const nome = quadro(k, 50, 14, { flat: true, at: [-79, l.y - 13, 3.6] });
      nome.mostrar((g) => escrever(g, l.nome, 25, 7, 10, { cor: l.cor, largura: 48 }));
      const pacotes = [0, 1, 2].map(() => k.sphere(5, l.cor, { look: 'flat' }));
      return { ...l, aceso, ramais, pacotes, caminho: null };
    });
    const tela = inclinar(quadro(k, 310, 100, { at: [0, 108, 36] }));
    const mostrar = (n) => {
      const f = t.fases[n - 1];
      for (const d of disps) {
        const sel = f.selecionado === d.id,
          falha = sel && !t.aceita && n === 5;
        d.corpo.material.color.set(falha ? PARADO : sel ? EXECUTA : OCIOSO);
        d.face.mostrar((g) => {
          pintarFundo(g, 65, 31, falha ? '#ffe3e1' : sel ? '#e6e2ff' : '#ffffff');
          escrever(g, d.nome, 32.5, 10, 12);
          escrever(g, `${hex(d.de, 4)}–${hex(d.ate, 4)}`, 32.5, 23, 7, { mono: true, largura: 62 });
        });
      }
      for (const l of linhas) {
        const ativo = f[l.id] !== null;
        l.aceso.visible = ativo;
        for (const r of l.ramais) r.luz.visible = ativo && r.id === f.selecionado;
        // Endereço e controle saem da CPU; o dado vem de quem responde.
        const ramal = l.ramais.find((r) => r.id === f.selecionado);
        const ida = ramal
          ? [
              [-107, l.y, l.z],
              [ramal.x, l.y, l.z],
              [ramal.x, 30, l.z],
            ]
          : [
              [-107, l.y, l.z],
              [140, l.y, l.z],
            ];
        l.caminho = !ativo ? null : l.id === 'dado' && f.sentido === 'para-cpu' ? [...ida].reverse() : ida;
        l.pacotes.forEach((p, i) => {
          p.visible = ativo;
          if (ativo) p.position.set(...ao(l.caminho, (i + 0.5) / 3));
        });
      }
      tela.mostrar((g) => {
        escrever(g, `Fase ${n}: ${f.nome}`, 6, 11, 11.5, { alinhar: 'left', largura: 106 });
        paragrafo(g, f.texto, 213, 7, 7.8, 186);
        const linhaBits = (rotulo, valor, total, y, cor) => {
          escrever(g, rotulo, 6, y, 9, { alinhar: 'left', cor });
          const texto = valor === null ? '' : bits(valor, total);
          for (let i = 0; i < total; i++) {
            const x = 52 + i * 14 + Math.floor(i / 4) * 5;
            g.fillStyle = texto[i] === '1' ? cor : '#e4e8ef';
            g.fillRect(x, y - 8, 12.5, 16);
            escrever(g, texto[i] ?? '–', x + 6.2, y, 10, { cor: texto[i] === '1' ? '#ffffff' : '#5b6478', mono: true });
          }
        };
        linhaBits('end.', f.endereco, 16, 43, ENDERECO);
        linhaBits('dados', f.dado, 8, 64, DADOS);
        escrever(g, 'controle', 6, 86, 9, { alinhar: 'left', cor: CONTROLE });
        ['LER', 'ESCREVER'].forEach((nome, i) => {
          g.fillStyle = f.sinal === nome ? CONTROLE : '#e4e8ef';
          g.fillRect(52 + i * 66, 78, 62, 16);
          escrever(g, nome, 83 + i * 66, 86, 9, { cor: f.sinal === nome ? '#ffffff' : '#7c8496' });
        });
      });
    };
    return relogio(v.ciclo, 5, mostrar, 2, (tempo) => {
      for (const l of linhas)
        if (l.caminho) l.pacotes.forEach((p, i) => p.position.set(...ao(l.caminho, (tempo * 0.45 + i / 3) % 1)));
    });
  },
};

/* ================= Cenas ================= */

const vista = (zoom = 200, pan = [0, 0.025], tilt = 38) => ({ turn: 0, tilt, zoom, pan });
const GERAL = vista(190);
/** Mais perto do painel de trás (diagrama), para ler o total. */
const DIAGRAMA = vista(216, [0, 0.055]);
/** Cenas com conteúdo mais alto na frente sobem um pouco para fugir do cartão. */
const ALTA = vista(198, [0, -0.005]);
const cena = (id, name, hint, build) => ({ id: `cpt-cpu-cena-${id}`, name, hint, build });

const cenaInstrucao = cena('instrucao', 'Caminho de uma instrução', 'Busca até a escrita', ({ part, step }) => {
  const a = part('cpt-cpu-caminho', { params: { instrucao: 'lw', ciclo: 1 } });
  const lw = caminho(INSTRUCOES.lw, ESTADO);
  const notas = [
    'Siga o fio laranja: o PC diz o endereço e a memória de instruções entrega o lw.',
    'O controle (verde) reconhece a instrução e o banco lê o registrador base.',
    'A ULA soma base e deslocamento: isso é um endereço, não o dado.',
    'O endereço vai à memória de dados, que devolve o conteúdo.',
    'O dado volta ao banco pelo caminho de baixo e é gravado em x3.',
  ];
  const selos = ['PC = 64', 'x1 = 100', '100 + 8 = 108', 'mem[108] = 42', `x3 = ${lw.final}`];
  lw.fases.forEach((f, i) =>
    step(`${i + 1}. ${f.nome}`, i === 0 ? GERAL : vista(), [[a, { ciclo: i + 1 }]], {
      badge: selos[i],
      note: notas[i],
    }),
  );
  step('6. add não usa a memória', vista(), [[a, { instrucao: 'add', ciclo: 4 }]], {
    badge: 'fase 4 ociosa',
    note: 'Numa soma, a memória de dados fica apagada: o hardware existe, mas não trabalha.',
  });
});

const cenaAdiantamento = cena('adiantamento', 'Conflito de dados', 'Parar ou adiantar o valor', ({ part, step }) => {
  const a = part('cpt-cpu-pipeline', { params: { programa: 'dados', adiantamento: false, ciclo: 1 } });
  const base = { programa: 'dados' },
    sem = pipeline({ ...base, adiantamento: false, previsor: 'nunca' }),
    com = pipeline({ ...base, adiantamento: true, previsor: 'nunca' });
  step('1. Uma entra por ciclo', GERAL, [[a, { adiantamento: false, ciclo: 2 }]], {
    badge: '5 estágios',
    note: 'Cada instrução avança um estágio por ciclo; o sub precisa do x3 que o add ainda calcula.',
  });
  step('2. Sem adiantamento: parada', vista(), [[a, { adiantamento: false, ciclo: 4 }]], {
    badge: 'espera x3',
    note: 'O sub fica preso em ID até o add gravar x3. Atrás dele entra uma bolha no EX.',
  });
  step('3. Sem adiantamento: total', DIAGRAMA, [[a, { adiantamento: false, ciclo: sem.total }]], {
    badge: `${sem.total} ciclos · ${sem.paradas} paradas`,
    note: 'No diagrama, cada célula vermelha é um ciclo perdido.',
  });
  step('4. Com adiantamento', vista(), [[a, { adiantamento: true, ciclo: 4 }]], {
    badge: 'EX/MEM → EX',
    note: 'O resultado vai direto da saída do EX para a entrada da ULA, sem esperar a escrita.',
  });
  step('5. Dois atalhos', vista(206), [[a, { adiantamento: true, ciclo: 5 }]], {
    badge: 'EX/MEM e MEM/WB',
    note: 'O and recebe x4 da instrução anterior e x3 da que está duas à frente.',
  });
  step('6. Com adiantamento: total', DIAGRAMA, [[a, { adiantamento: true, ciclo: com.total }]], {
    badge: `${sem.total} → ${com.total} ciclos`,
    note: 'Mesmo programa e mesmo resultado, sem nenhuma parada.',
  });
});

const cenaCarga = cena('carga-uso', 'Bolha depois de uma carga', 'Quando adiantar não basta', ({ part, step }) => {
  const a = part('cpt-cpu-pipeline', { params: { programa: 'carga', ciclo: 1 } });
  const s = pipeline({ programa: 'carga', adiantamento: true, previsor: 'nunca' });
  step('1. A carga e o uso', GERAL, [[a, { ciclo: 2 }]], {
    badge: 'lw x3 → add ..,x3',
    note: 'O add quer o dado que o lw só terá no fim do estágio MEM.',
  });
  step('2. Tarde demais', vista(206), [[a, { ciclo: 3 }]], {
    badge: 'espera x3',
    note: 'O lw está em EX: ele só calculou o endereço. O add fica parado em ID.',
  });
  step('3. A bolha', vista(206), [[a, { ciclo: 4 }]], {
    badge: '1 bolha',
    note: 'O EX recebe um espaço vazio enquanto o lw lê a memória.',
  });
  step('4. Dado adiantado', vista(206), [[a, { ciclo: 5 }]], {
    badge: 'MEM/WB → EX',
    note: 'Um ciclo depois, o valor lido (20) vai direto para a ULA.',
  });
  step('5. O preço', DIAGRAMA, [[a, { ciclo: s.total }]], {
    badge: `${s.total} ciclos · ${s.paradas} parada`,
    note: 'Um compilador pode pôr outra instrução entre o lw e o add e evitar a bolha.',
  });
});

const cenaDesvio = cena('desvio', 'Previsão de desvio errada', 'O que é descartado', ({ part, step }) => {
  const a = part('cpt-cpu-pipeline', { params: { programa: 'laco', previsor: 'nunca', ciclo: 1 } });
  const nunca = pipeline({ programa: 'laco', adiantamento: true, previsor: 'nunca' }),
    hist = pipeline({ programa: 'laco', adiantamento: true, previsor: '2bit' });
  const erro = nunca.ciclos.find((f) => f.erro).ciclo;
  step('1. A aposta', GERAL, [[a, { previsor: 'nunca', ciclo: erro - 1 }]], {
    badge: 'aposta: não desvia',
    note: 'Antes de o bne ser decidido, a busca segue em PC+4 e pega o add de depois do laço.',
  });
  step('2. Errou', vista(206), [[a, { previsor: 'nunca', ciclo: erro }]], {
    badge: '2 ciclos perdidos',
    note: 'No EX o bne decide voltar ao laço: o que entrou atrás dele está errado.',
  });
  step('3. Descarte', vista(206), [[a, { previsor: 'nunca', ciclo: erro + 1 }]], {
    badge: 'busca corrigida',
    note: 'Os estágios atrás ficam vazios e a busca recomeça no alvo certo.',
  });
  step('4. Sem histórico: total', DIAGRAMA, [[a, { previsor: 'nunca', ciclo: nunca.total }]], {
    badge: `${nunca.erros} erros · ${nunca.total} ciclos`,
    note: 'Quase toda volta do laço paga o descarte.',
  });
  step('5. Histórico de 2 bits: total', DIAGRAMA, [[a, { previsor: '2bit', ciclo: hist.total }]], {
    badge: `${hist.erros} erros · ${hist.total} ciclos`,
    note: 'Depois da primeira volta o previsor aposta no salto e só erra na saída do laço.',
  });
});

const cenaFora = cena(
  'fora-de-ordem',
  'Execução fora de ordem',
  'Renomear, esperar, retirar em ordem',
  ({ part, step }) => {
    const a = part('cpt-cpu-fora-de-ordem', { params: { modo: 'ordem', ciclo: 1 } });
    const ordem = foraDeOrdem({ modo: 'ordem' }),
      fora = foraDeOrdem({ modo: 'fora' });
    step('1. Em ordem: a fila trava', vista(188), [[a, { modo: 'ordem', ciclo: 4 }]], {
      badge: 'i2 segura a fila',
      note: 'i2 espera a carga, e i3, que não depende de nada, espera junto.',
    });
    step('2. Fora de ordem: i3 passa', ALTA, [[a, { modo: 'fora', ciclo: 4 }]], {
      badge: 'mul antes do add',
      note: 'No mesmo ciclo, o multiplicador e a ULA já trabalham nas instruções de trás.',
    });
    step('3. Dois x1, sem confusão', ALTA, [[a, { modo: 'fora', ciclo: 5 }]], {
      badge: 'x1 → p1 e depois p6',
      note: 'A renomeação dá um registrador físico a cada escrita: i6 não precisa esperar i1.',
    });
    step('4. Retirada em ordem', vista(200, [0, -0.005]), [[a, { modo: 'fora', ciclo: 7 }]], {
      badge: 'sai da esquerda',
      note: 'Instruções prontas esperam no buffer até todas as anteriores saírem.',
    });
    step('5. O ganho', ALTA, [[a, { modo: 'fora', ciclo: fora.total }]], {
      badge: `${ordem.total} → ${fora.total} ciclos`,
      note: 'Mesmo resultado nos registradores, com menos ciclos.',
    });
  },
);

const cenaBarramentos = cena('barramentos', 'Os três barramentos', 'Endereço, dados e controle', ({ part, step }) => {
  const a = part('cpt-cpu-barramentos', { params: { operacao: 'ler', destino: 'ram', ciclo: 1 } });
  step('1. Endereço', vista(188), [[a, { ciclo: 1 }]], {
    badge: '0x2004 em 16 linhas',
    note: 'A CPU diz ONDE: cada quadrado aceso é um fio em nível 1.',
  });
  step('2. Quem responde', ALTA, [[a, { ciclo: 2 }]], {
    badge: 'só a RAM',
    note: 'O decodificador escolhe um único dispositivo pela faixa do endereço.',
  });
  step('3. Leitura', ALTA, [[a, { ciclo: 4 }]], {
    badge: 'LER · 0x5A volta',
    note: 'O controle diz O QUE fazer; o dado vem da RAM para a CPU.',
  });
  step('4. Escrita', ALTA, [[a, { operacao: 'escrever', ciclo: 5 }]], {
    badge: 'ESCREVER · 0x5A vai',
    note: 'Agora o mesmo barramento de dados leva o byte da CPU para a RAM.',
  });
  step('5. Escrever na ROM', ALTA, [[a, { operacao: 'escrever', destino: 'rom', ciclo: 5 }]], {
    badge: '0xC010: recusado',
    note: 'O endereço seleciona a ROM, que não aceita gravação: o byte se perde.',
  });
});

export default {
  groups: [{ name: 'CPU por dentro', parts: [pecaCaminho, pecaPipeline, pecaForaDeOrdem, pecaBarramentos] }],
  scenes: [cenaInstrucao, cenaAdiantamento, cenaCarga, cenaDesvio, cenaFora, cenaBarramentos],
};
