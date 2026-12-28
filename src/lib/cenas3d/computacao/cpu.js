// Modelos puros (sem DOM nem Three.js) de "CPU por dentro": interpretador de um subconjunto do
// RISC-V, caminho de uma instrução, pipeline de 5 estágios ciclo a ciclo, execução fora de ordem
// e uma transação de barramento. As cenas só desenham o que estas funções calculam.

const ARITMETICA = {
  add: (a, b) => (a + b) | 0,
  sub: (a, b) => (a - b) | 0,
  and: (a, b) => a & b,
  or: (a, b) => a | b,
  mul: (a, b) => Math.imul(a, b),
};

/**
 * Monta um programa a partir de linhas como `add x3,x1,x2`, `addi x1,x1,-1`, `lw x3,8(x1)`,
 * `sw x2,8(x1)` e `bne x1,x0,laco` (rótulo declarado como `laco: add …`). Imediatos em decimal.
 */
function montar(linhas) {
  const rotulos = {};
  const limpas = linhas.map((linha, i) => {
    const [, rotulo, resto] = linha.match(/^\s*(?:(\w+):)?\s*(.*)$/);
    if (rotulo) rotulos[rotulo] = i;
    return resto.trim();
  });
  const reg = (t) => {
    const n = Number(/^x(\d+)$/.exec(t)?.[1]);
    if (!(n >= 0 && n < 32)) throw Error('Registrador inválido: ' + t);
    return n;
  };
  return limpas.map((texto, i) => {
    const [op, ...a] = texto.split(/[\s,]+/);
    const base = { op, texto, indice: i, rd: null, rs1: null, rs2: null, imm: 0, alvo: null };
    if (op in ARITMETICA) return { ...base, rd: reg(a[0]), rs1: reg(a[1]), rs2: reg(a[2]) };
    if (op === 'addi') return { ...base, rd: reg(a[0]), rs1: reg(a[1]), imm: Number(a[2]) };
    if (op === 'lw' || op === 'sw') {
      const [, imm, rs1] = /^(-?\d+)\((x\d+)\)$/.exec(a[1]) || [];
      if (rs1 === undefined) throw Error('Endereço inválido: ' + texto);
      return op === 'lw'
        ? { ...base, rd: reg(a[0]), rs1: reg(rs1), imm: Number(imm) }
        : { ...base, rs2: reg(a[0]), rs1: reg(rs1), imm: Number(imm) };
    }
    if (op === 'beq' || op === 'bne') {
      const alvo = a[2] in rotulos ? rotulos[a[2]] : i + Number(a[2]) / 4;
      if (!Number.isInteger(alvo)) throw Error('Desvio inválido: ' + texto);
      return { ...base, rs1: reg(a[0]), rs2: reg(a[1]), alvo };
    }
    throw Error('Instrução desconhecida: ' + texto);
  });
}

function banco(iniciais = {}) {
  const regs = Array(32).fill(0);
  for (const [k, v] of Object.entries(iniciais)) regs[Number(k.replace('x', ''))] = v;
  regs[0] = 0;
  return regs;
}
const fontes = (i) => [i.rs1, i.rs2].filter((r) => r !== null && r !== 0);
const escreve = (i) => i.rd !== null && i.rd !== 0;

/** Resultado da ULA: valor, endereço efetivo ou condição do desvio. */
function ula(i, a, b) {
  if (i.op in ARITMETICA) return ARITMETICA[i.op](a, b);
  if (i.op === 'beq') return a === b ? 1 : 0;
  if (i.op === 'bne') return a !== b ? 1 : 0;
  return (a + i.imm) | 0;
}

/** Execução sequencial (referência da arquitetura). Devolve registradores, memória e a ordem executada. */
function executar(programa, { regs = {}, mem = {}, limite = 500 } = {}) {
  const r = banco(regs),
    m = { ...mem },
    ordem = [];
  let pc = 0;
  while (pc < programa.length && ordem.length < limite) {
    const i = programa[pc],
      v = ula(i, r[i.rs1 ?? 0], r[i.rs2 ?? 0]);
    ordem.push(pc);
    pc++;
    if (i.op === 'sw') m[v] = r[i.rs2];
    else if (i.op === 'beq' || i.op === 'bne') pc = v ? i.alvo : pc;
    else if (escreve(i)) r[i.rd] = i.op === 'lw' ? (m[v] ?? 0) : v;
  }
  return { regs: r, mem: m, ordem };
}

/* ================= Caminho de uma instrução ================= */

const FASES = ['Busca', 'Decodificação', 'Execução', 'Memória', 'Escrita'];

/**
 * As cinco fases de UMA instrução, com os valores que passam em cada ligação.
 * `fios` usa os nomes: pc-imem, imem-ctrl, imem-regs, regs-ula, ctrl-ula, ula-dmem, regs-dmem,
 * ula-regs, dmem-regs, ula-pc, pc-mais4.
 */
function caminho(texto, { regs = {}, mem = {}, pc = 0 } = {}) {
  const [i] = montar([texto]),
    r = banco(regs),
    a = r[i.rs1 ?? 0],
    b = r[i.rs2 ?? 0],
    v = ula(i, a, b),
    desvio = i.op === 'beq' || i.op === 'bne',
    // Sozinha na lista, a instrução tem índice 0: o deslocamento do desvio vale a partir do PC dado.
    proximo = desvio && v ? pc + i.alvo * 4 : pc + 4,
    lido = mem[v] ?? 0,
    final = i.op === 'lw' ? lido : v;
  const fio = (nome, tipo, valor = '') => ({ nome, tipo, valor });
  const fases = [
    {
      nome: FASES[0],
      usa: ['pc', 'imem'],
      fios: [fio('pc-imem', 'endereco', `PC = ${pc}`), fio('pc-mais4', 'endereco', `PC+4 = ${pc + 4}`)],
      texto: `O PC (${pc}) endereça a memória de instruções e traz "${i.texto}".`,
    },
    {
      nome: FASES[1],
      usa: ['ctrl', 'regs'],
      fios: [
        fio('imem-ctrl', 'controle', i.op),
        fio(
          'imem-regs',
          'dados',
          fontes(i)
            .map((n) => 'x' + n)
            .join(' e '),
        ),
      ],
      texto:
        `O controle reconhece "${i.op}" e o banco lê x${i.rs1} = ${a}` +
        (i.rs2 === null ? `; o imediato vale ${i.imm}.` : `, x${i.rs2} = ${b}.`),
    },
    {
      nome: FASES[2],
      usa: desvio ? ['ula', 'pc'] : ['ula'],
      fios: [
        fio('regs-ula', 'dados', i.rs2 === null || i.op === 'sw' ? `${a} e ${i.imm}` : `${a} e ${b}`),
        fio('ctrl-ula', 'controle'),
        ...(desvio ? [fio('ula-pc', 'endereco', `PC = ${proximo}`)] : []),
      ],
      texto: desvio
        ? `A ULA compara ${a} com ${b}: desvio ${v ? 'tomado' : 'não tomado'}, próximo PC = ${proximo}.`
        : i.op === 'lw' || i.op === 'sw'
          ? `A ULA calcula o endereço: ${a} + ${i.imm} = ${v}.`
          : `A ULA calcula ${a} ${i.op} ${i.imm && i.rs2 === null ? i.imm : b} = ${v}.`,
    },
    {
      nome: FASES[3],
      usa: i.op === 'lw' || i.op === 'sw' ? ['dmem'] : [],
      fios:
        i.op === 'lw'
          ? [fio('ula-dmem', 'endereco', `end. ${v}`), fio('ctrl-dmem', 'controle', 'ler')]
          : i.op === 'sw'
            ? [
                fio('ula-dmem', 'endereco', `end. ${v}`),
                fio('regs-dmem', 'dados', `dado ${b}`),
                fio('ctrl-dmem', 'controle', 'escrever'),
              ]
            : [],
      texto:
        i.op === 'lw'
          ? `A memória de dados lê o endereço ${v} e devolve ${lido}.`
          : i.op === 'sw'
            ? `A memória de dados grava ${b} no endereço ${v}.`
            : `"${i.op}" não acessa a memória de dados: esta fase fica ociosa.`,
    },
    {
      nome: FASES[4],
      usa: escreve(i) ? ['regs'] : [],
      fios: escreve(i) ? [fio(i.op === 'lw' ? 'dmem-regs' : 'ula-regs', 'dados', `x${i.rd} = ${final}`)] : [],
      texto: escreve(i)
        ? `O resultado ${final} é gravado em x${i.rd}.`
        : `"${i.op}" não escreve registrador: nada volta ao banco.`,
    },
  ];
  return { instrucao: i, fases, proximo, resultado: v, final };
}

/* ================= Pipeline de 5 estágios ================= */

const ESTAGIOS = ['IF', 'ID', 'EX', 'MEM', 'WB'];

/**
 * Pipeline clássico em ordem, uma instrução por ciclo. Registrador escrito na primeira metade do ciclo
 * e lido na segunda; desvio decidido em EX (até 2 instruções descartadas).
 * previsor: 'nunca' (segue PC+4) | '1bit' | '2bit' (começa em "fraco não tomado"), com destino conhecido.
 */
function simularPipeline(programa, { adiantamento = true, previsor = 'nunca', regs = {}, mem = {} } = {}) {
  const r = banco(regs),
    m = { ...mem },
    tabela = new Map(),
    linhas = [],
    ciclos = [];
  let pc = 0,
    buscando = null,
    idex = null,
    exmem = null,
    memwb = null,
    ifid = null,
    paradas = 0,
    descartadas = 0,
    erros = 0,
    desvios = 0,
    retiradas = 0;
  const prever = (n) => {
    const i = programa[n];
    if (!i || i.alvo === null || previsor === 'nunca') return n + 1;
    const c = tabela.get(n) ?? (previsor === '1bit' ? 0 : 1);
    return (previsor === '1bit' ? c === 1 : c >= 2) ? i.alvo : n + 1;
  };
  for (let c = 1; c <= 200; c++) {
    if (!buscando && pc < programa.length) {
      buscando = { instr: programa[pc], n: pc, id: linhas.length, previsto: prever(pc) };
      linhas.push({ texto: programa[pc].texto, n: pc, celulas: {} });
      pc = buscando.previsto;
    }
    const est = { IF: buscando, ID: ifid, EX: idex, MEM: exmem, WB: memwb };
    if (!Object.values(est).some(Boolean)) break;
    // WB (primeira metade do ciclo)
    if (memwb) {
      retiradas++;
      if (escreve(memwb.instr)) r[memwb.instr.rd] = memwb.valor;
    }
    // EX
    const adiantou = [];
    let novoExmem = null,
      corrigir = null;
    if (idex) {
      const i = idex.instr;
      const operando = (reg, lido) => {
        if (!adiantamento || !reg) return lido;
        for (const [origem, p] of [
          ['EX/MEM', exmem],
          ['MEM/WB', memwb],
        ])
          if (p && escreve(p.instr) && p.instr.rd === reg) {
            const valor = origem === 'EX/MEM' ? p.alu : p.valor;
            adiantou.push({ de: origem, reg, valor });
            return valor;
          }
        return lido;
      };
      const a = operando(i.rs1, idex.a),
        b = operando(i.rs2, idex.b),
        alu = ula(i, a, b);
      novoExmem = { ...idex, b, alu };
      if (i.alvo !== null) {
        desvios++;
        const real = alu ? i.alvo : idex.n + 1;
        const c2 = tabela.get(idex.n) ?? (previsor === '1bit' ? 0 : 1);
        tabela.set(idex.n, previsor === '1bit' ? alu : Math.max(0, Math.min(3, c2 + (alu ? 1 : -1))));
        if (real !== idex.previsto) {
          erros++;
          corrigir = real;
        }
        novoExmem.tomado = !!alu;
      }
    }
    // MEM
    let novoMemwb = null;
    if (exmem) {
      const i = exmem.instr;
      if (i.op === 'sw') m[exmem.alu] = exmem.b;
      novoMemwb = { ...exmem, valor: i.op === 'lw' ? (m[exmem.alu] ?? 0) : exmem.alu };
    }
    // Conflito de dados: decidido com o que está em ID.
    let esperando = null;
    if (ifid && corrigir === null) {
      const produtores = adiantamento ? [idex?.instr.op === 'lw' ? idex : null] : [idex, exmem];
      for (const p of produtores)
        if (p && escreve(p.instr) && fontes(ifid.instr).includes(p.instr.rd)) {
          esperando = { reg: p.instr.rd, de: p.instr.texto };
          break;
        }
    }
    for (const nome of ESTAGIOS) if (est[nome]) linhas[est[nome].id].celulas[c] = nome;
    const foto = (x) => (x ? { id: x.id, n: x.n, texto: x.instr.texto } : null);
    ciclos.push({
      ciclo: c,
      IF: foto(buscando),
      ID: foto(ifid),
      EX: foto(idex),
      MEM: foto(exmem),
      WB: foto(memwb),
      adiantou,
      parada: esperando,
      bolhaEX: !!idex?.bolha,
      erro:
        corrigir === null
          ? null
          : {
              tomado: !!novoExmem.tomado,
              destino: corrigir,
              descartadas: [buscando, ifid].filter(Boolean).map((x) => x.instr.texto),
            },
    });
    memwb = novoMemwb;
    exmem = novoExmem;
    if (corrigir !== null) {
      for (const x of [buscando, ifid])
        if (x) {
          linhas[x.id].celulas[c + 1] = 'X';
          linhas[x.id].descartada = true;
          descartadas++;
        }
      idex = ifid = buscando = null;
      pc = corrigir;
    } else if (esperando) {
      paradas++;
      idex = null;
    } else {
      idex = ifid ? { ...ifid, a: r[ifid.instr.rs1 ?? 0], b: r[ifid.instr.rs2 ?? 0] } : null;
      ifid = buscando;
      buscando = null;
    }
  }
  // Ciclo repetido no mesmo estágio é parada: marca com "*".
  for (const { celulas } of linhas)
    for (const c of Object.keys(celulas).map(Number).reverse())
      if (celulas[c] !== 'X' && celulas[c - 1] === celulas[c]) celulas[c] += '*';
  // Os estágios vazios viram "bolha" (parada) ou "descarte" para o desenho.
  ciclos.forEach((f, k) => {
    const origem = {};
    for (const nome of ['ID', 'EX', 'MEM', 'WB']) {
      if (f[nome]) continue;
      const antes = ciclos[k - 1];
      if (!antes) continue;
      const anterior = ESTAGIOS[ESTAGIOS.indexOf(nome) - 1];
      if (antes.erro && (nome === 'ID' || nome === 'EX')) origem[nome] = 'descarte';
      else if (antes.parada && nome === 'EX') origem[nome] = 'bolha';
      else if (antes.vazios?.[anterior]) origem[nome] = antes.vazios[anterior];
    }
    f.vazios = origem;
  });
  return {
    ciclos,
    linhas,
    regs: r,
    mem: m,
    total: ciclos.length,
    retiradas,
    paradas,
    descartadas,
    desvios,
    erros,
    cpi: retiradas ? ciclos.length / retiradas : 0,
  };
}

/* ================= Execução fora de ordem ================= */

const LATENCIA = { lw: 4, mul: 3 };
const unidadeDe = (op) => (op === 'mul' ? 'MUL' : op === 'lw' ? 'LOAD' : 'ULA');

/**
 * Despacha e retira até 2 instruções por ciclo, em ordem. Cada escrita ganha um registrador físico novo
 * (p1, p2…). Unidades ULA (1 ciclo), MUL (3) e LOAD (4). `emOrdem` só emite na ordem do programa.
 * Sem desvios nem escritas na memória.
 */
function simularForaDeOrdem(programa, { emOrdem = false, regs = {}, mem = {}, rob = 8 } = {}) {
  const arq = banco(regs),
    fisicos = new Map(),
    mapa = new Map(),
    janela = [],
    instrucoes = [],
    ciclos = [];
  let proxima = 0,
    feitas = 0,
    nomes = 0;
  for (let c = 1; feitas < programa.length && c <= 200; c++) {
    const retirou = [];
    while (retirou.length < 2 && janela[0]?.fim < c) {
      const e = janela.shift();
      e.retirada = c;
      arq[e.instr.rd] = fisicos.get(e.destino);
      feitas++;
      retirou.push(e.indice);
    }
    const ocupada = new Set(janela.filter((e) => e.inicio && e.fim >= c).map((e) => e.unidade));
    for (const e of janela) {
      if (e.inicio) continue;
      const pronto = e.deps.every((d) => instrucoes[d].fim < c);
      if (pronto && !ocupada.has(e.unidade) && e.despacho < c) {
        const [a, b] = e.operandos.map((o) => (o.fisico ? fisicos.get(o.fisico) : o.valor));
        const v = ula(e.instr, a, b);
        fisicos.set(e.destino, e.instr.op === 'lw' ? (mem[v] ?? 0) : v);
        e.inicio = c;
        e.fim = c + (LATENCIA[e.instr.op] ?? 1) - 1;
        ocupada.add(e.unidade);
      } else if (emOrdem) break;
    }
    for (let n = 0; n < 2 && proxima < programa.length && janela.length < rob; n++, proxima++) {
      const instr = programa[proxima];
      if (!escreve(instr) || instr.alvo !== null) throw Error('Fora de ordem: só instruções que escrevem registrador');
      const deps = [];
      const operandos = [instr.rs1, instr.rs2].map((reg) => {
        if (reg === null) return { valor: 0 };
        const m = mapa.get(reg);
        if (!m) return { valor: arq[reg], nome: 'x' + reg };
        deps.push(m.indice);
        return { fisico: m.fisico, nome: m.fisico };
      });
      const e = {
        indice: proxima,
        instr,
        texto: instr.texto,
        operandos,
        deps,
        unidade: unidadeDe(instr.op),
        destino: 'p' + ++nomes,
        despacho: c,
        inicio: 0,
        fim: Infinity,
        retirada: 0,
      };
      e.renomeada = `${instr.op} ${e.destino} ← ${operandos
        .filter((o, k) => k === 0 || instr.rs2 !== null)
        .map((o) => o.nome)
        .join(', ')}`;
      mapa.set(instr.rd, { fisico: e.destino, indice: e.indice });
      janela.push(e);
      instrucoes.push(e);
    }
    ciclos.push({
      ciclo: c,
      retirou,
      mapa: [...mapa].map(([reg, m]) => ({ reg: 'x' + reg, fisico: m.fisico })),
      rob: janela.map((e) => ({
        indice: e.indice,
        estado: !e.inicio ? 'espera' : e.fim >= c ? 'executa' : 'pronta',
        espera: e.deps.filter((d) => !(instrucoes[d].fim < c)).map((d) => instrucoes[d].destino),
      })),
      unidades: Object.fromEntries(
        janela
          .filter((e) => e.inicio && e.inicio <= c && e.fim >= c)
          .map((e) => [e.unidade, { indice: e.indice, resta: e.fim - c + 1 }]),
      ),
    });
  }
  return { instrucoes, ciclos, regs: arq, total: ciclos.length, ipc: programa.length / ciclos.length };
}

/* ================= Barramentos ================= */

const MAPA = [
  { id: 'ram', nome: 'RAM', de: 0x0000, ate: 0x7fff },
  { id: 'es', nome: 'E/S', de: 0x8000, ate: 0x80ff },
  { id: 'rom', nome: 'ROM', de: 0xc000, ate: 0xffff },
];
const hex = (v, casas) => '0x' + v.toString(16).toUpperCase().padStart(casas, '0');
const bits = (v, n) => v.toString(2).padStart(n, '0');

/** Leitura ou escrita de 1 byte em um barramento de 16 bits de endereço e 8 de dados. */
function transacao({ operacao = 'ler', endereco = 0x2004, dado = 0x5a } = {}) {
  const e = endereco & 0xffff,
    d = dado & 0xff,
    alvo = MAPA.find((r) => e >= r.de && e <= r.ate) || null,
    escrita = operacao === 'escrever',
    aceita = !!alvo && !(escrita && alvo.id === 'rom'),
    quem = alvo?.nome ?? 'ninguém';
  const fase = (nome, texto, { end = true, dados = null, sinal = null, selecionado = true } = {}) => ({
    nome,
    texto,
    endereco: end ? e : null,
    dado: dados,
    sentido: dados === null ? null : escrita ? 'para-dispositivo' : 'para-cpu',
    sinal,
    selecionado: selecionado ? (alvo?.id ?? null) : null,
  });
  const comando = escrita ? 'ESCREVER' : 'LER';
  const endFase = fase('Endereço', `A CPU põe ${hex(e, 4)} no barramento de endereço (só ela o escreve).`, {
    selecionado: false,
  });
  const decod = fase(
    'Decodificação',
    alvo
      ? `O decodificador vê que ${hex(e, 4)} cai na faixa ${hex(alvo.de, 4)}–${hex(alvo.ate, 4)} e seleciona só ${alvo.nome}.`
      : `Nenhum dispositivo responde pela faixa de ${hex(e, 4)}.`,
  );
  const fases = escrita
    ? [
        endFase,
        decod,
        fase('Dado', `A CPU põe o byte ${hex(d, 2)} no barramento de dados.`, { dados: d }),
        fase('Comando', `O sinal ${comando} no barramento de controle manda gravar.`, { dados: d, sinal: comando }),
        fase(
          'Gravação',
          aceita
            ? `${quem} grava ${hex(d, 2)} em ${hex(e, 4)}.`
            : `${alvo ? 'ROM não aceita escrita' : 'Sem destino'}: o byte se perde.`,
          { dados: d, sinal: comando },
        ),
      ]
    : [
        endFase,
        decod,
        fase('Comando', `O sinal ${comando} no barramento de controle pede o conteúdo.`, { sinal: comando }),
        fase(
          'Resposta',
          alvo
            ? `${quem} põe o byte ${hex(d, 2)} no barramento de dados.`
            : 'Ninguém dirige os dados: valor indefinido.',
          {
            dados: alvo ? d : null,
            sinal: comando,
          },
        ),
        fase(
          'Captura',
          alvo ? `A CPU copia ${hex(d, 2)} para um registrador.` : 'A CPU leria lixo: erro de barramento.',
          {
            dados: alvo ? d : null,
          },
        ),
      ];
  return { alvo, aceita, escrita, endereco: e, dado: d, fases };
}

export {
  banco,
  bits,
  caminho,
  ESTAGIOS,
  executar,
  FASES,
  hex,
  MAPA,
  montar,
  simularForaDeOrdem,
  simularPipeline,
  transacao,
};
