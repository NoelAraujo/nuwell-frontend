/**
 * Modelos puros da base digital (sem DOM nem Three.js): portas com atraso, somadores, ALU,
 * banco de registradores e uma CPU de um ciclo. Os números das cenas saem daqui.
 */

const PORTAS = {
  AND: (e) => +e.every(Boolean),
  OR: (e) => +e.some(Boolean),
  XOR: (e) => e.reduce((s, x) => s ^ +!!x, 0),
  NAND: (e) => +!e.every(Boolean),
  NOR: (e) => +!e.some(Boolean),
  NOT: (e) => +!e[0],
};
const porta = (op, entradas) => PORTAS[op](entradas);

/* ---------- Redes de portas com atraso unitário ---------- */

const passo = (rede, estado) => {
  const novo = { ...estado };
  for (const g of rede.portas)
    novo[g.sai] = porta(
      g.op,
      g.entra.map((n) => estado[n]),
    );
  return novo;
};
/** Valores estáveis para um conjunto de entradas (rede sem realimentação). */
function estavel(rede, entradas = {}) {
  let estado = {};
  for (const n of rede.entradas) estado[n] = +!!entradas[n];
  for (const g of rede.portas) estado[g.sai] = 0;
  for (let i = 0; i <= rede.portas.length; i++) estado = passo(rede, estado);
  return estado;
}
/**
 * Em t = 0 as entradas passam de `antes` para `entradas`; cada porta leva 1 Δ.
 * Devolve a lista de estados de t = 0 até a rede parar de mudar.
 */
function propagar(rede, entradas, antes = {}) {
  let estado = estavel(rede, antes);
  for (const n of rede.entradas) estado[n] = +!!entradas[n];
  const quadros = [estado];
  for (let t = 0; t <= rede.portas.length; t++) {
    const novo = passo(rede, estado);
    if (Object.keys(novo).every((n) => novo[n] === estado[n])) break;
    quadros.push((estado = novo));
  }
  return quadros;
}
/** Último instante em que o sinal muda. */
function assentaEm(quadros, sinal) {
  for (let t = quadros.length - 1; t > 0; t--) if (quadros[t][sinal] !== quadros[t - 1][sinal]) return t;
  return 0;
}
const g = (sai, op, ...entra) => ({ sai, op, entra });

const SOMADOR_COMPLETO = {
  entradas: ['a', 'b', 'cin'],
  portas: [
    g('p', 'XOR', 'a', 'b'),
    g('g', 'AND', 'a', 'b'),
    g('s', 'XOR', 'p', 'cin'),
    g('h', 'AND', 'p', 'cin'),
    g('cout', 'OR', 'g', 'h'),
  ],
};

const bitsDe = (x, n) => Array.from({ length: n }, (_, i) => (x >> i) & 1);
const valorDe = (bits) => bits.reduce((s, b, i) => s + (b << i), 0);

/** Somador de n bits. tipo: 'ripple' (vai-um em cascata) ou 'cla' (carry-lookahead de dois níveis). */
function redeSomador(tipo, n = 4) {
  const entradas = ['c0'],
    portas = [];
  for (let i = 0; i < n; i++) {
    entradas.push('a' + i, 'b' + i);
    portas.push(g('p' + i, 'XOR', 'a' + i, 'b' + i), g('g' + i, 'AND', 'a' + i, 'b' + i));
    portas.push(g('s' + i, 'XOR', 'p' + i, 'c' + i));
    if (tipo === 'ripple') {
      portas.push(g('h' + i, 'AND', 'p' + i, 'c' + i), g('c' + (i + 1), 'OR', 'g' + i, 'h' + i));
    } else {
      // c(i+1) = g_i + p_i·g_(i−1) + ... + p_i···p_0·c0
      const termos = ['g' + i];
      for (let j = i - 1; j >= -1; j--) {
        const nome = `t${i + 1}_${j + 1}`;
        const ps = Array.from({ length: i - j }, (_, k) => 'p' + (i - k));
        portas.push(g(nome, 'AND', ...ps, j < 0 ? 'c0' : 'g' + j));
        termos.push(nome);
      }
      portas.push(g('c' + (i + 1), 'OR', ...termos));
    }
  }
  return { entradas, portas };
}
/** Simula a soma a + b + c0 partindo de tudo em zero. */
function somar(tipo, a, b, c0 = 0, n = 4) {
  const entradas = { c0 };
  bitsDe(a, n).forEach((v, i) => (entradas['a' + i] = v));
  bitsDe(b, n).forEach((v, i) => (entradas['b' + i] = v));
  const quadros = propagar(redeSomador(tipo, n), entradas);
  const saidas = Array.from({ length: n }, (_, i) => 's' + i).concat('c' + n);
  const em = (t) => quadros[Math.min(Math.max(0, t), quadros.length - 1)];
  return {
    quadros,
    em,
    /** Resultado lido nas saídas no instante t (pode estar errado enquanto o vai-um não chega). */
    resultado: (t) => valorDe(saidas.map((s) => em(t)[s])),
    atraso: Math.max(...saidas.map((s) => assentaEm(quadros, s))),
    assenta: (sinal) => assentaEm(quadros, sinal),
  };
}
/** Pior caso em atrasos de porta para n bits: ripple cresce com n, lookahead ideal não. */
const atrasoPiorCaso = (tipo, n) => (tipo === 'ripple' ? 2 * n + 1 : 4);

/* ---------- ALU ---------- */

const OPS = ['add', 'sub', 'and', 'or', 'xor'];
/** ALU de `bits` bits. Flags: Z zero, N negativo, C vai-um (na subtração, 1 = sem empréstimo), V estouro com sinal. */
function alu(op, a, b, bits = 8) {
  const mascara = 2 ** bits - 1;
  const x = a & mascara,
    y = b & mascara;
  const efetivo = op === 'sub' ? ~y & mascara : y;
  const soma = op === 'add' || op === 'sub';
  const vaiUm = [];
  let r;
  if (soma) {
    let c = op === 'sub' ? 1 : 0;
    r = 0;
    for (let i = 0; i < bits; i++) {
      vaiUm.push(c);
      const u = (x >> i) & 1,
        v = (efetivo >> i) & 1;
      r |= (u ^ v ^ c) << i;
      c = (u & v) | (c & (u ^ v));
    }
    vaiUm.push(c);
  } else r = op === 'and' ? x & y : op === 'or' ? x | y : x ^ y;
  const c = soma ? vaiUm[bits] : 0;
  return {
    r,
    efetivo,
    vaiUm,
    Z: +(r === 0),
    N: (r >> (bits - 1)) & 1,
    C: c,
    V: soma ? vaiUm[bits - 1] ^ c : 0,
  };
}
const comSinal = (x, bits = 8) => (x >= 2 ** (bits - 1) ? x - 2 ** bits : x);

/* ---------- Banco de registradores ---------- */

/** Um item por ciclo de relógio: o que está nas entradas antes da borda de subida. */
const ESCRITAS = [
  { we: 1, rd: 1, dado: 5, ra: 1, rb: 2 },
  { we: 1, rd: 2, dado: 12, ra: 1, rb: 2 },
  { we: 1, rd: 3, dado: 17, ra: 1, rb: 2 },
  { we: 0, rd: 1, dado: 99, ra: 1, rb: 3 },
  { we: 1, rd: 1, dado: 40, ra: 1, rb: 3 },
  { we: 0, rd: 0, dado: 0, ra: 1, rb: 3 },
];
/** Estado durante o ciclo n (1 a 6): registradores ainda sem a escrita deste ciclo. */
function bancoNoCiclo(n, escritas = ESCRITAS) {
  const ciclo = Math.min(Math.max(1, Math.round(n)), escritas.length);
  const regs = [0, 0, 0, 0];
  for (const e of escritas.slice(0, ciclo - 1)) if (e.we) regs[e.rd] = e.dado;
  const agora = escritas[ciclo - 1];
  return { ciclo, regs, ...agora, lidoA: regs[agora.ra], lidoB: regs[agora.rb] };
}

/* ---------- CPU de um ciclo ---------- */

const PROGRAMA = [
  { op: 'addi', rd: 1, rs: 0, imm: 5 },
  { op: 'addi', rd: 2, rs: 0, imm: 7 },
  { op: 'add', rd: 3, rs: 1, rt: 2 },
  { op: 'sw', rt: 3, rs: 0, imm: 0 },
  { op: 'lw', rd: 4, rs: 0, imm: 0 },
  { op: 'sub', rd: 5, rs: 4, rt: 1 },
  { op: 'beq', rs: 5, rt: 2, imm: 1 },
  { op: 'addi', rd: 1, rs: 0, imm: 99 },
  { op: 'add', rd: 6, rs: 5, rt: 5 },
];
const texto = (i) =>
  i.op === 'lw' || i.op === 'sw'
    ? `${i.op} r${i.op === 'lw' ? i.rd : i.rt}, ${i.imm}(r${i.rs})`
    : i.op === 'beq'
      ? `beq r${i.rs}, r${i.rt}, +${i.imm}`
      : `${i.op} r${i.rd}, r${i.rs}, ${i.op === 'addi' ? i.imm : 'r' + i.rt}`;

/** Sinais de controle de cada instrução. */
const controle = (op) => ({
  RegWrite: +['add', 'sub', 'addi', 'lw'].includes(op),
  ALUSrc: +['addi', 'lw', 'sw'].includes(op),
  MemRead: +(op === 'lw'),
  MemWrite: +(op === 'sw'),
  MemToReg: +(op === 'lw'),
  Branch: +(op === 'beq'),
  ALUOp: op === 'sub' || op === 'beq' ? 'sub' : 'add',
});

/** Atrasos típicos de livro-texto (Patterson e Hennessy), em ps. */
const ATRASOS = { busca: 200, leitura: 100, alu: 200, memoria: 200, escrita: 100 };
const tempoDe = (op) => {
  const c = controle(op),
    t = ATRASOS;
  return t.busca + t.leitura + t.alu + (c.MemRead || c.MemWrite ? t.memoria : 0) + (c.RegWrite ? t.escrita : 0);
};
/** Relógio do projeto de um ciclo: a instrução mais lenta (lw). */
const PERIODO = tempoDe('lw');

/** Executa o programa. Cada item é um ciclo, com os valores que passam pelos fios. */
function executar(programa = PROGRAMA) {
  const regs = Array(8).fill(0),
    mem = { 0: 0, 4: 0 },
    ciclos = [];
  for (let pc = 0; pc / 4 < programa.length && ciclos.length < 64; ) {
    const i = programa[pc / 4],
      c = controle(i.op);
    const a = regs[i.rs],
      rt = i.rt === undefined ? 0 : regs[i.rt],
      b = c.ALUSrc ? i.imm : rt;
    const res = c.ALUOp === 'sub' ? a - b : a + b;
    const zero = +(res === 0);
    const lido = c.MemRead ? (mem[res] ?? 0) : null;
    const volta = c.RegWrite ? (c.MemToReg ? lido : res) : null;
    const desvia = !!(c.Branch && zero);
    const proximo = pc + 4 + (desvia ? i.imm * 4 : 0);
    ciclos.push({
      pc,
      instr: i,
      texto: texto(i),
      c,
      a,
      rt,
      b,
      res,
      zero,
      lido,
      volta,
      desvia,
      proximo,
      regs: regs.slice(),
      mem: { ...mem },
      tempo: tempoDe(i.op),
    });
    if (c.MemWrite) mem[res] = rt;
    if (c.RegWrite && i.rd) regs[i.rd] = volta;
    pc = proximo;
  }
  return { ciclos, regs, mem };
}

export {
  alu,
  assentaEm,
  atrasoPiorCaso,
  ATRASOS,
  bancoNoCiclo,
  bitsDe,
  comSinal,
  controle,
  ESCRITAS,
  estavel,
  executar,
  OPS,
  PERIODO,
  porta,
  PROGRAMA,
  propagar,
  redeSomador,
  somar,
  SOMADOR_COMPLETO,
  tempoDe,
  texto,
  valorDe,
};
