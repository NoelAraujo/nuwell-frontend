// Simulador de circuitos do laboratório de eletrônica: análise nodal modificada (MNA), Newton-Raphson com
// limitação de junção e transitório BDF2 (Euler regressivo no primeiro passo após uma descontinuidade), com passo
// adaptativo. Puro: sem DOM, sem dependências. Ver CONTRATO.md para os elementos.
//
// Além da API do contrato:
//   stress(key)          razão sobre o máximo (R/Q/M: potência; D/L: corrente; C: tensão)
//   burnt()              { key: true } dos componentes queimados (viram circuito aberto até reset())
//   state(key)           { digit } SEG7, { q } FF, { count } COUNTER, { out } 555/GATE, { closed } SW, { mode } V/REG
//   set(key, campos)     altera campos de um elemento sem perder o estado (closed, R, V, freq...)
//   probe(map, {max})    sondas: map = { nome: netId }; .take() → { t: [], nome: [] } desde a chamada anterior
//   warnings             [{ type: 'short'|'open'|'floating'|'unstable', key?, nets? }]
//   createCircuit(netlist, { from })  herda o estado (capacitores, indutores, latches, queimados, t) por key
//
// MCU (microcontrolador ou módulo com lógica própria): nodes = [gnd, vcc, ...pinos], `pins` nomeia os pinos,
// `run(io, cfg)` é o programa e devolve em quantos segundos quer rodar de novo. Ligado só com vcc − gnd ≥ `vmin`.
//   io = { t, vcc, mem, read(pino) V, input(pino, pullup), write(pino, alto), pwm(pino, 0–1), analog(pino, V) }
// Cada execução parte de todos os pinos em entrada. Saída digital: `rs` Ω até vcc ou gnd. PWM não é chaveado:
// é a fonte Thevenin média (ciclo × vcc, em série com `rs`). Só numa carga de junção (LED, base) sem capacitor no
// caminho vale a corrente média (ciclo × corrente com o pino alto, em regime), que mantém o brilho do LED.
//
// GATE, FF, COUNTER e SEG7 com `supply` (id de um elemento entre VCC e GND do chip) seguem essa alimentação:
// saída até VCC ou GND do chip, limiar em VCC/2 acima do GND dele. Sem `supply`, `vhigh` referido ao terra.
//
// Convenções: corrente de V positiva saindo pelo +; MOSFET Id = k/2·(Vgs−|vth|)² na saturação, com diodo de corpo
// (desligável com body: false); saídas de OPAMP, GATE, FF, COUNTER são referidas ao terra.

const VT = 0.025852; // kT/q a 300 K
const GMIN = 1e-10; // fuga de cada nó ao terra: nós flutuantes ficam determinados
const G_JUNCTION = 1e-12;
const THERMAL_TAU = 0.05; // s, média térmica do stress
const BURN_TIME = 0.5; // s simulados com stress > 1
const PEAK_TAU = 1; // s, retenção do pico de tensão de um capacitor
const MAX_SUBSTEPS = 4000; // por chamada de step()
const T_SETTLE = 1e-9;
const SWING = 0.1; // V, excursão mínima para um nó contar como sinal periódico
const STEADY = 0.05; // variação relativa entre ciclos aceita como regime

const num = (value, fallback) => (Number.isFinite(value) ? value : fallback);
const positive = (value, fallback, min) => Math.max(min, num(value, fallback));

function expLimited(x) {
  if (x < 80) {
    const e = Math.exp(x);
    return [e, e];
  }
  const e = Math.exp(80);
  return [e * (x - 79), e];
}

// Limitação clássica do SPICE para o passo de Newton numa junção exponencial.
function limitJunction(vnew, vold, vt, vcrit) {
  if (vnew > vcrit && Math.abs(vnew - vold) > 2 * vt) {
    if (vold > 0) {
      const arg = 1 + (vnew - vold) / vt;
      return arg > 0 ? vold + vt * Math.log(arg) : vcrit;
    }
    return vt * Math.log(vnew / vt);
  }
  return vnew;
}

const vcritOf = (vt, is) => vt * Math.log(vt / (Math.SQRT2 * is));

function waveform(el, t) {
  const wave = el.wave ?? 'dc';
  if (wave === 'dc') return num(el.V, 0);
  const angle = 2 * Math.PI * num(el.freq, 0) * t + num(el.phase, 0);
  const s = Math.sin(angle);
  const shape = wave === 'square' ? (s >= 0 ? 1 : -1) : wave === 'triangle' ? (2 / Math.PI) * Math.asin(s) : s;
  return num(el.offset, 0) + num(el.amp, 0) * shape;
}

// Matriz densa com eliminação que pula zeros (matrizes de circuito são muito esparsas).
function createMatrix(n) {
  const A = Array.from({ length: n }, () => new Float64Array(n));
  const z = new Float64Array(n);
  const rows = A.slice();
  const cols = new Int32Array(n);
  return {
    z,
    clear() {
      for (let i = 0; i < n; i += 1) A[i].fill(0);
      z.fill(0);
    },
    // Índice −1 é o terra: ignorado.
    add(r, c, value) {
      if (r >= 0 && c >= 0) A[r][c] += value;
    },
    rhs(r, value) {
      if (r >= 0) z[r] += value;
    },
    solve(out) {
      for (let i = 0; i < n; i += 1) rows[i] = A[i];
      for (let k = 0; k < n; k += 1) {
        let p = k;
        let best = Math.abs(rows[k][k]);
        for (let r = k + 1; r < n; r += 1) {
          const v = Math.abs(rows[r][k]);
          if (v > best) {
            best = v;
            p = r;
          }
        }
        if (!(best > 1e-18)) continue;
        if (p !== k) {
          const row = rows[p];
          rows[p] = rows[k];
          rows[k] = row;
          const b = z[p];
          z[p] = z[k];
          z[k] = b;
        }
        const pivot = rows[k];
        let count = 0;
        for (let c = k + 1; c < n; c += 1) if (pivot[c] !== 0) cols[count++] = c;
        for (let r = k + 1; r < n; r += 1) {
          const row = rows[r];
          if (row[k] === 0) continue;
          const f = row[k] / pivot[k];
          for (let j = 0; j < count; j += 1) row[cols[j]] -= f * pivot[cols[j]];
          z[r] -= f * z[k];
        }
      }
      for (let k = n - 1; k >= 0; k -= 1) {
        const row = rows[k];
        let sum = z[k];
        for (let c = k + 1; c < n; c += 1) if (row[c] !== 0) sum -= row[c] * out[c];
        out[k] = Math.abs(row[k]) > 1e-18 ? sum / row[k] : 0;
      }
    },
  };
}

function unionFind() {
  const parent = new Map();
  const find = (a) => {
    if (!parent.has(a)) parent.set(a, a);
    let root = a;
    while (parent.get(root) !== root) root = parent.get(root);
    parent.set(a, root);
    return root;
  };
  return { find, union: (a, b) => parent.set(find(a), find(b)) };
}

export function createCircuit(netlist, { from } = {}) {
  const parts = netlist.elements.map((el, index) => ({ el: { ...el, nodes: [...el.nodes] }, index }));
  const byKey = new Map(parts.map((p) => [p.el.key, p]));
  let netCount = netlist.count ?? 0;
  for (const p of parts) for (const node of p.el.nodes) netCount = Math.max(netCount, node + 1);

  // Referências: nós com GND; em ilha sem GND, o terminal − da primeira fonte, senão o primeiro nó.
  const islands = unionFind();
  for (const { el } of parts) {
    const n = el.nodes;
    if (el.type === 'K') {
      islands.union(n[0], n[1]);
      islands.union(n[2], n[3]);
    } else {
      for (let i = 1; i < n.length; i += 1) islands.union(n[0], n[i]);
    }
    // Lógica alimentada: as saídas são referidas ao GND do chip, que está na mesma ilha.
    const chip = byKey.get(el.supply);
    if (chip) islands.union(n[0], chip.el.nodes[1]);
  }
  const reference = new Map();
  const grounded = new Set();
  for (const { el } of parts) {
    if (el.type !== 'GND') continue;
    grounded.add(el.nodes[0]);
    reference.set(islands.find(el.nodes[0]), el.nodes[0]);
  }
  for (const { el } of parts) {
    if (el.type === 'V' && !reference.has(islands.find(el.nodes[1]))) {
      reference.set(islands.find(el.nodes[1]), el.nodes[1]);
      grounded.add(el.nodes[1]);
    }
  }
  for (const { el } of parts) {
    for (const node of el.nodes) {
      if (reference.has(islands.find(node))) continue;
      reference.set(islands.find(node), node);
      grounded.add(node);
    }
  }

  // Incógnitas: nós (menos conectados primeiro, para reduzir o preenchimento), nós internos e correntes de ramo.
  const degree = new Array(netCount).fill(0);
  for (const { el } of parts) for (const node of el.nodes) degree[node] += 1;
  const index = new Int32Array(netCount).fill(-1);
  let size = 0;
  [...degree.keys()]
    .filter((net) => !grounded.has(net))
    .sort((a, b) => degree[a] - degree[b])
    .forEach((net) => {
      index[net] = size++;
    });
  for (const p of parts) {
    p.n = p.el.nodes.map((node) => index[node]);
    if (p.el.type === 'D' && p.el.rs > 0) p.inner = size++;
  }
  const nodeUnknowns = size;
  // Trilhos [VCC, GND] da lógica alimentada.
  for (const p of parts) if (p.el.supply !== undefined) p.rail = byKey.get(p.el.supply)?.n;
  for (const p of parts) {
    if (['V', 'L', 'OPAMP', 'REG'].includes(p.el.type)) p.br = size++;
    if (p.el.type === 'K') {
      p.br = size++;
      p.br2 = size++;
    }
  }

  const matrix = createMatrix(size);
  let x = new Float64Array(size); // solução aceita
  let guess = new Float64Array(size);
  const next = new Float64Array(size);

  const DIGITAL = ['GATE', 'FF', 'COUNTER', 'TIMER555'];
  const LEVEL = ['GATE', 'TIMER555'];
  // Ligações por onde um pino PWM enxerga a carga, para saber se ela é uma junção ou pode ser mediada.
  const paths = [];
  const junctions = new Set();
  const capacitors = new Map();
  for (const p of parts) {
    const [a, b] = p.el.nodes;
    if (['R', 'SW', 'L', 'D'].includes(p.el.type)) {
      (paths[a] ??= []).push([b, p]);
      (paths[b] ??= []).push([a, p]);
    }
    if (p.el.type === 'D') junctions.add(a).add(b);
    if (p.el.type === 'Q') junctions.add(p.el.nodes[1]).add(p.el.nodes[2]);
    if (p.el.type === 'C') for (const node of [a, b]) capacitors.set(node, p);
  }
  const sequential = parts.filter((p) => p.el.type === 'FF' || p.el.type === 'COUNTER');
  const level = parts.filter((p) => LEVEL.includes(p.el.type) || (p.el.type === 'SW' && p.el.controlledBy));
  const mcus = parts.filter((p) => p.el.type === 'MCU');
  const reactive = parts.filter((p) => ['C', 'L', 'K'].includes(p.el.type));
  const nonlinear = parts.some(
    (p) => ['D', 'Q', 'M', 'OPAMP', 'REG', 'TIMER555', 'I'].includes(p.el.type) || (p.el.type === 'V' && p.el.imax > 0),
  );

  let time = 0;
  let converged = true;
  let hNext = 0;
  let hPrev = 0;
  let history = 0; // passos aceitos desde a última descontinuidade
  let warnings = [];
  const probes = new Set();

  function resetPart(p) {
    const { el } = p;
    p.cur = el.nodes.map(() => 0);
    p.i = 0;
    p.stress = 0;
    p.peak = 0;
    p.energyAc = 0;
    p.mean = null;
    p.average = undefined;
    p.over = 0;
    p.burnt = false;
    p.mode = el.type === 'V' || el.type === 'I' ? 'cv' : el.type === 'REG' ? 'reg' : 'lin';
    p.sign = 1;
    p.on = false; // 555 / GATE: saída
    p.energized = false; // bobina de um SW controlado
    p.q = false;
    p.count = 0;
    p.clk = null;
    p.vj = [0, 0, 0];
    if (el.type === 'MCU') {
      p.pins = el.pins.map(() => ({ mode: 'in', value: 0 }));
      p.full = el.pins.map(() => 0); // corrente de cada pino PWM se ficasse alto
      p.mem = {};
      p.wake = 0;
    }
    if (el.type === 'C') p.x1 = p.x2 = num(el.ic, 0);
    if (el.type === 'L') p.x1 = p.x2 = num(el.ic, 0);
    if (el.type === 'K') p.x1 = p.x2 = p.y1 = p.y2 = 0;
  }

  // Estado elétrico de um contato; `invert` é o contato normalmente fechado.
  const contact = (p) => (p.el.controlledBy ? p.energized !== Boolean(p.el.invert) : Boolean(p.el.closed));

  function reset() {
    parts.forEach(resetPart);
    nets.forEach(clearNet);
    clearCycle();
    x.fill(0);
    guess.fill(0);
    time = 0;
    hNext = 0;
    hPrev = 0;
    history = 0;
    converged = true;
    period = 0;
    span = 0;
    warnings = [];
    for (const probe of probes) probe.clear();
  }

  const at = (vector, i) => (i >= 0 ? vector[i] : 0);

  function conductance(a, b, g) {
    matrix.add(a, a, g);
    matrix.add(b, b, g);
    matrix.add(a, b, -g);
    matrix.add(b, a, -g);
  }
  // Fonte de corrente que leva `i` do nó a para o nó b através do elemento.
  function source(a, b, i) {
    matrix.rhs(a, -i);
    matrix.rhs(b, i);
  }

  // Corrente linearizada saindo do nó `a`, dependente de v(c) − v(d).
  function transconductance(a, b, c, d, g) {
    matrix.add(a, c, g);
    matrix.add(a, d, -g);
    matrix.add(b, c, -g);
    matrix.add(b, d, g);
  }

  // Diodo (com ruptura zener opcional): devolve [i, g] na tensão v.
  function diodeCurve(el, v, scale) {
    const vt = positive(el.n, 1, 0.5) * VT;
    const is = positive(el.Is, 1e-14, 1e-30) * scale;
    const [e, de] = expLimited(v / vt);
    let i = is * (e - 1) + G_JUNCTION * v;
    let g = (is * de) / vt + G_JUNCTION;
    if (el.vz > 0) {
      const vtz = 1.5 * VT;
      const [ez, dez] = expLimited((-v - el.vz) / vtz);
      i -= 1e-3 * (ez - Math.exp(-el.vz / vtz));
      g += (1e-3 * dez) / vtz;
    }
    return [i, g];
  }

  function limitDiode(p, el, v) {
    const vt = positive(el.n, 1, 0.5) * VT;
    const is = positive(el.Is, 1e-14, 1e-30);
    const old = p.vj[0];
    let out = v;
    if (el.vz > 0 && v < Math.min(0, -el.vz + 10 * vt)) {
      const vtz = 1.5 * VT;
      const u = limitJunction(-v - el.vz, -old - el.vz, vtz, vcritOf(vtz, 1e-3));
      out = -(u + el.vz);
    } else {
      out = limitJunction(v, old, vt, vcritOf(vt, is));
    }
    p.vj[0] = out;
    return out;
  }

  // Assimetria minúscula e determinística: componentes reais não são idênticos (multivibradores partem).
  const mismatch = (p) => 1 + 1e-4 * ((p.index * 7919) % 13);

  let limited = false;

  // Elementos com máximo declarado: só eles aquecem.
  const rated = parts.filter(
    (p) =>
      p.el.pmax > 0 ||
      (p.el.imax > 0 && p.el.type !== 'V' && p.el.type !== 'REG') ||
      (p.el.vmax > 0 && (p.el.type === 'C' || p.el.type === 'R')),
  );

  // A onda quadrada é avaliada no meio do passo: o lado certo da borda.
  const sourceTime = (el, ctx) => (el.wave === 'square' && ctx.mid !== undefined ? ctx.mid : ctx.t);

  function stamp(ctx) {
    matrix.clear();
    limited = false;
    for (let i = 0; i < nodeUnknowns; i += 1) matrix.add(i, i, ctx.gmin);
    const { dc, a0, a1, a2, t, scale } = ctx;

    for (const p of parts) {
      const { el, n } = p;
      if (p.burnt) {
        // Aberto; o ramo (se houver) fica com corrente nula.
        if (p.br !== undefined) matrix.add(p.br, p.br, 1);
        if (p.br2 !== undefined) matrix.add(p.br2, p.br2, 1);
        if (p.inner !== undefined) matrix.add(p.inner, p.inner, 1);
        continue;
      }
      switch (el.type) {
        case 'R':
          conductance(n[0], n[1], 1 / positive(el.R, 1000, 1e-4));
          break;
        case 'SW':
          conductance(n[0], n[1], contact(p) ? 100 : 1e-9);
          break;
        case 'C': {
          if (dc) break;
          const C = positive(el.C, 1e-6, 1e-15);
          conductance(n[0], n[1], C * a0);
          source(n[0], n[1], C * (a1 * p.x1 + a2 * p.x2));
          break;
        }
        case 'L': {
          const L = positive(el.L, 1e-3, 1e-12);
          matrix.add(n[0], p.br, 1);
          matrix.add(n[1], p.br, -1);
          matrix.add(p.br, n[0], 1);
          matrix.add(p.br, n[1], -1);
          matrix.add(p.br, p.br, -(1e-3 + (dc ? 0 : L * a0)));
          if (!dc) matrix.rhs(p.br, L * (a1 * p.x1 + a2 * p.x2));
          break;
        }
        case 'K': {
          const L1 = positive(el.L1, 1, 1e-9);
          const L2 = L1 / positive(el.ratio, 1, 1e-4) ** 2;
          const M = Math.min(0.99999, Math.max(0, num(el.coupling, 0.999))) * Math.sqrt(L1 * L2);
          const windings = [
            [p.br, n[0], n[1]],
            [p.br2, n[2], n[3]],
          ];
          for (const [br, plus, minus] of windings) {
            matrix.add(plus, br, 1);
            matrix.add(minus, br, -1);
            matrix.add(br, plus, 1);
            matrix.add(br, minus, -1);
          }
          // Resistência dos enrolamentos (r1, r2): é o que desfaz a corrente contínua de partida.
          const r1 = positive(el.r1, 2 * L1, 1e-3);
          const r2 = positive(el.r2, 2 * L2, 1e-3);
          matrix.add(p.br, p.br, -(r1 + (dc ? 0 : L1 * a0)));
          matrix.add(p.br2, p.br2, -(r2 + (dc ? 0 : L2 * a0)));
          if (!dc) {
            matrix.add(p.br, p.br2, -M * a0);
            matrix.add(p.br2, p.br, -M * a0);
            const d1 = a1 * p.x1 + a2 * p.x2;
            const d2 = a1 * p.y1 + a2 * p.y2;
            matrix.rhs(p.br, L1 * d1 + M * d2);
            matrix.rhs(p.br2, M * d1 + L2 * d2);
          }
          break;
        }
        case 'V': {
          matrix.add(n[0], p.br, 1);
          matrix.add(n[1], p.br, -1);
          if (p.mode === 'cc') {
            matrix.add(p.br, p.br, 1);
            matrix.rhs(p.br, -p.sign * el.imax * scale);
          } else {
            matrix.add(p.br, n[0], 1);
            matrix.add(p.br, n[1], -1);
            matrix.add(p.br, p.br, -positive(el.rs, 1e-3, 1e-3));
            matrix.rhs(p.br, waveform(el, sourceTime(el, ctx)) * scale);
          }
          break;
        }
        case 'I': {
          const I = num(el.I, 0) * scale;
          // Sem carga, a fonte satura na tensão de conformidade em vez de ir ao infinito.
          if (p.mode === 'cc') {
            const vmax = positive(el.vmax, 1000, 1);
            conductance(n[0], n[1], 1);
            source(n[0], n[1], p.sign * vmax);
          } else source(n[0], n[1], I);
          break;
        }
        case 'D': {
          const anode = n[0];
          const junction = p.inner ?? anode;
          if (p.inner !== undefined) conductance(anode, p.inner, 1 / el.rs);
          const raw = at(guess, junction) - at(guess, n[1]);
          const v = limitDiode(p, el, raw);
          if (Math.abs(v - raw) > 1e-3) limited = true;
          const [i, g] = diodeCurve(el, v, mismatch(p));
          conductance(junction, n[1], g);
          source(junction, n[1], i - g * v);
          break;
        }
        case 'Q': {
          const [c, b, e] = n;
          const s = el.kind === 'pnp' ? -1 : 1;
          const is = positive(el.Is, 1e-14, 1e-30) * mismatch(p);
          const bf = positive(el.beta, 100, 0.1);
          const br = positive(el.betaR, 2, 0.01);
          const vcrit = vcritOf(VT, is);
          const rbe = s * (at(guess, b) - at(guess, e));
          const rbc = s * (at(guess, b) - at(guess, c));
          const vbe = limitJunction(rbe, p.vj[0], VT, vcrit);
          const vbc = limitJunction(rbc, p.vj[1], VT, vcrit);
          p.vj[0] = vbe;
          p.vj[1] = vbc;
          if (Math.abs(vbe - rbe) > 1e-3 || Math.abs(vbc - rbc) > 1e-3) limited = true;
          const [ef, def] = expLimited(vbe / VT);
          const [er, der] = expLimited(vbc / VT);
          const If = is * (ef - 1);
          const Ir = is * (er - 1);
          const gf = (is * def) / VT;
          const gr = (is * der) / VT;
          // Junções B-E e B-C (diodos) mais a fonte de transporte C→E.
          const gbe = gf / bf + G_JUNCTION;
          const gbc = gr / br + G_JUNCTION;
          conductance(b, e, gbe);
          source(b, e, s * (If / bf + G_JUNCTION * vbe - gbe * vbe));
          conductance(b, c, gbc);
          source(b, c, s * (Ir / br + G_JUNCTION * vbc - gbc * vbc));
          transconductance(c, e, b, e, gf);
          transconductance(c, e, b, c, -gr);
          source(c, e, s * (If - Ir - gf * vbe + gr * vbc));
          break;
        }
        case 'M': {
          const [d, g, sNode] = n;
          const s = el.kind === 'pmos' ? -1 : 1;
          let vgs = s * (at(guess, g) - at(guess, sNode));
          let vds = s * (at(guess, d) - at(guess, sNode));
          const limitStep = (v, old) => {
            const max = Math.max(1, Math.abs(old) * 0.5);
            const out = Math.min(old + max, Math.max(old - max, v));
            if (out !== v) limited = true;
            return out;
          };
          vgs = p.vj[0] = limitStep(vgs, p.vj[0]);
          vds = p.vj[1] = limitStep(vds, p.vj[1]);
          // Dreno e fonte trocam de papel quando Vds < 0.
          const swapped = vds < 0;
          const drain = swapped ? sNode : d;
          const src = swapped ? d : sNode;
          const ugs = swapped ? vgs - vds : vgs;
          const uds = Math.abs(vds);
          const vov = ugs - Math.abs(num(el.vth, 2));
          const k = positive(el.k, 0.1, 1e-9) * mismatch(p);
          const lambda = Math.max(0, num(el.lambda, 0));
          let id = 0;
          let gm = 0;
          let gds = 0;
          if (vov > 0 && uds < vov) {
            id = k * (vov * uds - (uds * uds) / 2) * (1 + lambda * uds);
            gm = k * uds * (1 + lambda * uds);
            gds = k * (vov - uds) * (1 + lambda * uds) + k * (vov * uds - (uds * uds) / 2) * lambda;
          } else if (vov > 0) {
            id = (k / 2) * vov * vov * (1 + lambda * uds);
            gm = k * vov * (1 + lambda * uds);
            gds = (k / 2) * vov * vov * lambda;
          }
          gds += 1e-9;
          id += 1e-9 * uds;
          conductance(drain, src, gds);
          transconductance(drain, src, g, src, gm);
          source(drain, src, s * (id - gm * ugs - gds * uds));
          if (el.body !== false) {
            const anode = s > 0 ? sNode : d;
            const cathode = s > 0 ? d : sNode;
            const raw = at(guess, anode) - at(guess, cathode);
            const v = limitJunction(raw, p.vj[2], VT, vcritOf(VT, 1e-12));
            p.vj[2] = v;
            if (Math.abs(v - raw) > 1e-3) limited = true;
            const [e, de] = expLimited(v / VT);
            const gb = (1e-12 * de) / VT + G_JUNCTION;
            conductance(anode, cathode, gb);
            source(anode, cathode, 1e-12 * (e - 1) + G_JUNCTION * v - gb * v);
          }
          break;
        }
        case 'OPAMP': {
          const [plus, minus, out, vp, vn] = n;
          const rout = positive(el.rout, 75, 0.01);
          const supplied = el.nodes.length === 5;
          matrix.add(out, p.br, 1);
          if (p.mode === 'off') {
            matrix.add(p.br, p.br, 1);
            break;
          }
          // A corrente de saída vem de V+ (fornecendo) ou vai para V− (absorvendo).
          if (supplied) matrix.add(at(guess, p.br) < 0 ? vp : vn, p.br, -1);
          matrix.add(p.br, out, 1);
          matrix.add(p.br, p.br, -rout);
          if (supplied && (p.mode === 'high' || p.mode === 'low')) {
            const high = p.mode === 'high';
            matrix.add(p.br, high ? vp : vn, -1);
            matrix.rhs(p.br, high ? -num(el.headHigh, 1.5) : num(el.headLow, 1.5));
          } else if (p.mode === 'high') matrix.rhs(p.br, num(el.vmax, 12) * scale);
          else if (p.mode === 'low') matrix.rhs(p.br, num(el.vmin, -12) * scale);
          else {
            const gain = positive(el.gain, 1e5, 1e-3);
            matrix.add(p.br, plus, -gain);
            matrix.add(p.br, minus, gain);
          }
          break;
        }
        case 'REG': {
          const [input, common, out] = n;
          conductance(input, common, 1 / 3000); // corrente quiescente
          matrix.add(input, p.br, 1);
          matrix.add(out, p.br, -1);
          if (p.mode === 'off') matrix.add(p.br, p.br, 1);
          else if (p.mode === 'limit') {
            matrix.add(p.br, p.br, 1);
            matrix.rhs(p.br, positive(el.imax, 1.5, 1e-3));
          } else {
            matrix.add(p.br, out, 1);
            matrix.add(p.br, p.br, 0.02);
            if (p.mode === 'drop') {
              matrix.add(p.br, input, -1);
              matrix.rhs(p.br, -num(el.dropout, 2));
            } else {
              matrix.add(p.br, common, -1);
              matrix.rhs(p.br, num(el.vout, 5) * scale);
            }
          }
          break;
        }
        case 'GATE':
          drive(p, n[n.length - 1], p.on, scale);
          break;
        case 'FF':
        case 'COUNTER':
          outputsOf(p).forEach(([node, on]) => drive(p, node, on, scale));
          break;
        case 'TIMER555': {
          const [gnd, , out, rst, ctrl, , disch, vcc] = n;
          conductance(vcc, ctrl, 1 / 5000);
          conductance(ctrl, gnd, 1 / 10000);
          conductance(vcc, rst, 1e-5);
          if (p.on) {
            const supply = at(guess, vcc) - at(guess, gnd);
            const drop = Math.max(0, Math.min(1.2, 0.3 * supply));
            conductance(vcc, out, 0.1);
            source(vcc, out, -0.1 * drop);
          } else {
            conductance(out, gnd, 0.1);
            conductance(disch, gnd, 0.1);
          }
          break;
        }
        case 'MCU': {
          const [gnd, vcc] = n;
          const g = 1 / positive(el.rs, 25, 0.01);
          p.pins.forEach(({ mode, value }, k) => {
            const pin = n[k + 2];
            if (mode === 'pullup') conductance(vcc, pin, 1 / 35000);
            else if (mode === 'out') conductance(value ? vcc : gnd, pin, g);
            else if (mode === 'analog') {
              conductance(pin, gnd, g);
              source(gnd, pin, g * value * scale);
            } else if (mode === 'pwm') {
              if (ctx.full) conductance(vcc, pin, g);
              else if (Math.abs(p.full[k]) > 1e-6) source(vcc, pin, value * p.full[k]);
              else {
                // Thevenin média, ciclo × (vcc − gnd) com `rs`, tirada do VCC sem curto entre os trilhos.
                conductance(vcc, pin, g);
                transconductance(pin, vcc, vcc, gnd, g * (1 - value));
              }
            }
          });
          break;
        }
        default:
          break;
      }
    }
  }

  // Saída lógica de 50 Ω: para o VCC ou o GND do chip; sem `supply`, fonte referida ao terra.
  function drive(p, node, on, scale) {
    if (p.rail) return conductance(p.rail[on ? 0 : 1], node, 1 / 50);
    conductance(node, -1, 1 / 50);
    matrix.rhs(node, on ? (positive(p.el.vhigh, 5, 0) * scale) / 50 : 0);
  }
  // Tensão que a saída tem sem carga, em relação ao terra.
  const openLevel = (p, sol, on, scale) =>
    p.rail ? at(sol, p.rail[on ? 0 : 1]) : on ? positive(p.el.vhigh, 5, 0) * scale : 0;

  // FF com `setClear`: os dois últimos nós são set e clear; o resto segue a ordem de sempre.
  const flipFlopSize = (el) => el.nodes.length - (el.setClear ? 2 : 0);

  function outputsOf(p) {
    const n = p.n;
    if (p.el.type === 'FF') {
      const size = flipFlopSize(p.el);
      return [
        [n[size - 2], p.q],
        [n[size - 1], !p.q],
      ];
    }
    return [0, 1, 2, 3].map((bit) => [n[2 + bit], ((p.count >> bit) & 1) === 1]);
  }

  // Troca o modo de operação dos elementos por partes (limite de corrente, saturação, regulador).
  function updateModes(sol, flips) {
    let changed = false;
    const change = (p, mode) => {
      if (p.mode === mode) return;
      const count = (flips.get(p) ?? 0) + 1;
      if (count > 8) return;
      flips.set(p, count);
      p.mode = mode;
      changed = true;
    };
    for (const p of parts) {
      const { el, n } = p;
      if (p.burnt) continue;
      if (el.type === 'V' && el.imax > 0) {
        const out = -sol[p.br];
        if (p.mode === 'cv') {
          if (Math.abs(out) > el.imax * (1 + 1e-9)) {
            p.sign = Math.sign(out);
            change(p, 'cc');
          }
        } else {
          const v = at(sol, n[0]) - at(sol, n[1]);
          const set = waveform(el, p.tw) * p.scale - p.sign * el.imax * positive(el.rs, 1e-3, 1e-3);
          if (p.sign * (v - set) > 1e-9) change(p, 'cv');
        }
      } else if (el.type === 'I') {
        const vmax = positive(el.vmax, 1000, 1);
        const v = at(sol, n[1]) - at(sol, n[0]); // tensão que a fonte impõe
        const I = num(el.I, 0);
        if (p.mode === 'cv') {
          if (I !== 0 && Math.abs(v) > vmax) {
            p.sign = Math.sign(v);
            change(p, 'cc');
          }
        } else {
          // corrente entregue no modo saturado: não pode passar da nominal
          const delivered = p.sign * vmax - v; // 1 S · (conformidade − tensão)
          if (Math.abs(delivered) > Math.abs(I) * 1.000001 || delivered * I < 0) change(p, 'cv');
        }
      } else if (el.type === 'OPAMP') {
        const drive = positive(el.gain, 1e5, 1e-3) * (at(sol, n[0]) - at(sol, n[1]));
        const supplied = el.nodes.length === 5;
        const hi = supplied ? at(sol, n[3]) - num(el.headHigh, 1.5) : num(el.vmax, 12);
        const lo = supplied ? at(sol, n[4]) + num(el.headLow, 1.5) : num(el.vmin, -12);
        if (supplied && hi <= lo) change(p, 'off');
        else if (p.mode === 'off') change(p, 'lin');
        else if (p.mode === 'lin') {
          let target = drive > hi ? 'high' : drive < lo ? 'low' : 'lin';
          // Realimentação positiva: se a região linear devolve à saturação de onde saiu, vai para a oposta.
          if (target !== 'lin' && p.left === target) target = target === 'high' ? 'low' : 'high';
          if (target !== 'lin') change(p, target);
          p.left = null;
        } else if ((p.mode === 'high' && drive < hi) || (p.mode === 'low' && drive > lo)) {
          p.left = p.mode;
          change(p, 'lin');
        }
      } else if (el.type === 'REG') {
        const vc = at(sol, n[1]);
        const avail = at(sol, n[0]) - vc - num(el.dropout, 2);
        const set = num(el.vout, 5);
        const vout = at(sol, n[2]) - vc;
        const imax = positive(el.imax, 1.5, 1e-3);
        const j = sol[p.br];
        const on = avail < set ? 'drop' : 'reg';
        const target = Math.min(set, Math.max(0, avail));
        if (p.mode === 'off') {
          if (avail > 0 && vout < target - 1e-6) change(p, on);
        } else if (p.mode === 'limit') {
          if (vout > target + 1e-6) change(p, on);
        } else if (j > imax) change(p, 'limit');
        else if (j < -1e-9 || avail <= 0) change(p, 'off');
        else change(p, on);
      }
    }
    return changed;
  }

  // Resolve o circuito num instante; deixa o resultado em `next`. Devolve se Newton fechou.
  function newton(ctx, limit = 60) {
    const flips = new Map();
    for (const p of parts) {
      p.tw = sourceTime(p.el, ctx);
      p.scale = ctx.scale;
      if (p.el.type === 'OPAMP') p.left = null;
    }
    guess.set(x);
    for (let iteration = 0; iteration < limit; iteration += 1) {
      stamp(ctx);
      matrix.solve(next);
      for (let i = 0; i < size; i += 1) {
        if (!Number.isFinite(next[i])) return false;
      }
      const changed = updateModes(next, flips);
      let done = !changed && !limited;
      if (done && nonlinear) {
        for (let i = 0; i < nodeUnknowns; i += 1) {
          if (Math.abs(next[i] - guess[i]) > 1e-6 + 2e-4 * Math.abs(next[i])) {
            done = false;
            break;
          }
        }
      }
      guess.set(next);
      if (done) return true;
    }
    return false;
  }

  // Correntes por terminal (entrando na peça) a partir da solução `sol`.
  function measure(p, sol, ctx) {
    const { el, n } = p;
    const cur = p.cur;
    cur.fill(0);
    p.i = 0;
    if (p.burnt) return;
    const v = (k) => at(sol, n[k]);
    const two = (i) => {
      p.i = i;
      cur[0] = i;
      cur[1] = -i;
    };
    switch (el.type) {
      case 'R':
        two((v(0) - v(1)) / positive(el.R, 1000, 1e-4));
        break;
      case 'SW':
        two((v(0) - v(1)) * (contact(p) ? 100 : 1e-9));
        break;
      case 'C':
        two(ctx.dc ? 0 : positive(el.C, 1e-6, 1e-15) * (ctx.a0 * (v(0) - v(1)) + ctx.a1 * p.x1 + ctx.a2 * p.x2));
        break;
      case 'L':
        two(sol[p.br]);
        break;
      case 'K':
        two(sol[p.br]);
        cur[2] = sol[p.br2];
        cur[3] = -sol[p.br2];
        break;
      case 'V':
        p.i = -sol[p.br];
        cur[0] = sol[p.br];
        cur[1] = -sol[p.br];
        break;
      case 'I':
        two(p.mode === 'cc' ? v(0) - v(1) + p.sign * positive(el.vmax, 1000, 1) : num(el.I, 0) * ctx.scale);
        break;
      case 'D': {
        const junction = p.inner !== undefined ? sol[p.inner] : v(0);
        two(p.inner !== undefined ? (v(0) - junction) / el.rs : diodeCurve(el, junction - v(1), mismatch(p))[0]);
        break;
      }
      case 'Q': {
        const s = el.kind === 'pnp' ? -1 : 1;
        const is = positive(el.Is, 1e-14, 1e-30) * mismatch(p);
        const bf = positive(el.beta, 100, 0.1);
        const br = positive(el.betaR, 2, 0.01);
        const vbe = s * (v(1) - v(2));
        const vbc = s * (v(1) - v(0));
        const If = is * (expLimited(vbe / VT)[0] - 1);
        const Ir = is * (expLimited(vbc / VT)[0] - 1);
        const ibe = If / bf + G_JUNCTION * vbe;
        const ibc = Ir / br + G_JUNCTION * vbc;
        const ic = s * (If - Ir - ibc);
        const ib = s * (ibe + ibc);
        p.i = cur[0] = ic;
        cur[1] = ib;
        cur[2] = -(ic + ib);
        break;
      }
      case 'M': {
        const s = el.kind === 'pmos' ? -1 : 1;
        const vgs = s * (v(1) - v(2));
        const vds = s * (v(0) - v(2));
        const uds = Math.abs(vds);
        const vov = (vds < 0 ? vgs - vds : vgs) - Math.abs(num(el.vth, 2));
        const k = positive(el.k, 0.1, 1e-9) * mismatch(p);
        let id = 0;
        if (vov > 0) id = uds < vov ? k * (vov * uds - (uds * uds) / 2) : (k / 2) * vov * vov;
        id = (id * (1 + Math.max(0, num(el.lambda, 0)) * uds) + 2e-9 * uds) * (vds < 0 ? -s : s);
        if (el.body !== false) {
          const vb = -vds;
          id -= s * (1e-12 * (expLimited(vb / VT)[0] - 1) + G_JUNCTION * vb);
        }
        p.i = cur[0] = id;
        cur[2] = -id;
        break;
      }
      case 'OPAMP':
        p.i = -sol[p.br];
        cur[2] = sol[p.br];
        if (el.nodes.length === 5) cur[sol[p.br] < 0 ? 3 : 4] = -sol[p.br];
        break;
      case 'REG': {
        const j = sol[p.br];
        const iq = (v(0) - v(1)) / 3000;
        p.i = j;
        cur[0] = j + iq;
        cur[1] = -iq;
        cur[2] = -j;
        break;
      }
      case 'GATE': {
        const out = (openLevel(p, sol, p.on, ctx.scale) - v(n.length - 1)) / 50;
        p.i = out;
        cur[n.length - 1] = -out;
        break;
      }
      case 'FF':
      case 'COUNTER': {
        outputsOf(p).forEach(([node, on], k) => {
          const out = (openLevel(p, sol, on, ctx.scale) - at(sol, node)) / 50;
          const terminal = el.type === 'FF' ? flipFlopSize(el) - 2 + k : 2 + k;
          cur[terminal] = -out;
          if (k === 0) p.i = out;
        });
        break;
      }
      case 'TIMER555': {
        const [gnd, , out, rst, ctrl, , disch, vcc] = [0, 1, 2, 3, 4, 5, 6, 7];
        const flow = (a, b, i) => {
          cur[a] += i;
          cur[b] -= i;
        };
        flow(vcc, ctrl, (v(vcc) - v(ctrl)) / 5000);
        flow(ctrl, gnd, (v(ctrl) - v(gnd)) / 10000);
        flow(vcc, rst, (v(vcc) - v(rst)) * 1e-5);
        if (p.on) {
          const drop = Math.max(0, Math.min(1.2, 0.3 * (v(vcc) - v(gnd))));
          flow(vcc, out, 0.1 * (v(vcc) - v(out) - drop));
        } else {
          flow(out, gnd, 0.1 * (v(out) - v(gnd)));
          flow(disch, gnd, 0.1 * (v(disch) - v(gnd)));
        }
        p.i = -cur[out];
        break;
      }
      case 'MCU': {
        const g = 1 / positive(el.rs, 25, 0.01);
        p.pins.forEach(({ mode, value }, k) => {
          const pin = k + 2;
          // `i`: corrente que sai pelo pino; `from`: terminal de onde ela vem.
          let i = 0;
          let from = 0;
          if (mode === 'pullup') [i, from] = [(v(1) - v(pin)) / 35000, 1];
          else if (mode === 'out') [i, from] = [(v(value ? 1 : 0) - v(pin)) * g, value ? 1 : 0];
          else if (mode === 'analog') i = (value * ctx.scale - (v(pin) - v(0))) * g;
          else if (mode === 'pwm') {
            if (Math.abs(p.full[k]) > 1e-6) [i, from] = [value * p.full[k], 1];
            else [i, from] = [(value * (v(1) - v(0)) - (v(pin) - v(0))) * g, 1];
          }
          cur[pin] -= i;
          cur[from] += i;
          p.i = Math.max(p.i, Math.abs(i));
        });
        break;
      }
      default:
        break;
    }
  }

  // ---- microcontroladores ----

  // Roda os programas na hora de acordar, lendo a última solução. Devolve true se algum pino mudou.
  function runPrograms() {
    let changed = false;
    for (const p of mcus) {
      if (p.burnt || time < p.wake - 1e-9) continue;
      const { el, n } = p;
      const vcc = at(x, n[1]) - at(x, n[0]);
      const before = JSON.stringify(p.pins);
      p.pins = el.pins.map(() => ({ mode: 'in', value: 0 }));
      let sleep = 2e-3;
      if (vcc >= num(el.vmin, 3)) {
        const set = (name, mode, value = 0) => {
          const k = el.pins.indexOf(name);
          if (k >= 0) p.pins[k] = { mode, value };
        };
        const io = {
          t: time,
          vcc,
          mem: p.mem,
          read: (name) => at(x, n[el.pins.indexOf(name) + 2]) - at(x, n[0]),
          input: (name, pullup) => set(name, pullup ? 'pullup' : 'in'),
          write: (name, high) => set(name, 'out', high ? 1 : 0),
          pwm: (name, duty) => {
            const d = Math.min(1, Math.max(0, num(duty, 0)));
            set(name, d <= 0 || d >= 1 ? 'out' : 'pwm', d);
          },
          analog: (name, volts) => set(name, 'analog', Math.min(vcc, Math.max(0, num(volts, 0)))),
        };
        sleep = el.run(io, el.cfg ?? {});
      } else p.mem = {};
      p.wake = time + Math.max(1e-4, num(sleep, 0.01));
      if (JSON.stringify(p.pins) !== before) changed = true;
    }
    return changed;
  }

  // O pino vê uma junção e nenhum capacitor? A busca para nos trilhos (e no que estiver ligado a eles por fio).
  function junctionLoad(pin, rails) {
    const short = (p) => (p.el.type === 'SW' ? contact(p) : p.el.type === 'R' && p.el.R <= 1);
    const stop = new Set(rails);
    for (const node of stop) for (const [other, p] of paths[node] ?? []) if (short(p)) stop.add(other);
    const seen = new Set([pin]);
    let found = false;
    for (const node of seen) {
      if (capacitors.has(node) && !capacitors.get(node).burnt) return false;
      found ||= junctions.has(node);
      for (const [other, p] of paths[node] ?? [])
        if (!stop.has(other) && !p.burnt && (p.el.type !== 'SW' || contact(p))) seen.add(other);
    }
    return found;
  }

  // Corrente de cada pino PWM como se estivesse alto, em regime (C aberto, L em curto): só para cargas de junção.
  function measureFull() {
    if (!mcus.some((p) => p.pins.some((pin) => pin.mode === 'pwm'))) return;
    newton({ ...context(true, 0, time), full: true });
    if (!next.every(Number.isFinite)) return;
    for (const p of mcus) {
      const g = 1 / positive(p.el.rs, 25, 0.01);
      p.pins.forEach(({ mode }, k) => {
        if (mode !== 'pwm') return;
        const load = junctionLoad(p.el.nodes[k + 2], p.el.nodes.slice(0, 2));
        p.full[k] = load ? (at(next, p.n[1]) - at(next, p.n[k + 2])) * g : 0;
      });
    }
  }

  // ---- digital: 555, portas, relés (por nível) e flip-flops/contadores (por borda) ----

  // Limiar em relação ao terra: metade da alimentação, acima do GND do chip.
  function threshold(p, sol) {
    if (!p.rail) return positive(p.el.vhigh, 5, 0.1) / 2;
    const gnd = at(sol, p.rail[1]);
    return gnd + Math.max(0.5, (at(sol, p.rail[0]) - gnd) / 2);
  }

  // Sinais cujo cruzamento por zero muda algum estado: servem para localizar o instante do evento.
  function comparators(sol, out) {
    let k = 0;
    for (const p of parts) {
      if (p.burnt) continue;
      const { el, n } = p;
      const v = (i) => at(sol, n[i]);
      if (el.type === 'TIMER555') {
        const ref = v(4) - v(0);
        if (p.on) out[k++] = v(5) - v(0) - ref;
        else out[k++] = v(1) - v(0) - ref / 2;
        out[k++] = v(3) - v(0) - 0.7;
      } else if (el.type === 'GATE') {
        for (let i = 0; i < n.length - 1; i += 1) out[k++] = v(i) - threshold(p, sol);
      } else if (el.type === 'FF') {
        const size = flipFlopSize(el);
        out[k++] = v(size === 4 && el.fn === 'sr' ? 0 : size - 3) - threshold(p, sol);
        if (el.setClear) {
          out[k++] = v(size) - threshold(p, sol);
          out[k++] = v(size + 1) - threshold(p, sol);
        }
      } else if (el.type === 'COUNTER') {
        out[k++] = v(0) - threshold(p, sol);
        out[k++] = v(1) - threshold(p, sol);
      } else if (el.type === 'SW' && el.controlledBy) {
        const coil = byKey.get(el.controlledBy);
        if (!coil) continue;
        let i = 0;
        if (coil.br !== undefined) i = Math.abs(sol[coil.br]);
        else i = Math.abs(at(sol, coil.n[0]) - at(sol, coil.n[1])) / positive(coil.el.R, 1000, 1e-4);
        out[k++] = i - num(p.energized ? el.drop : el.pickup, 0.01);
      }
    }
    out.length = k;
    return out;
  }

  function wantsLevel(p, sol) {
    const { el, n } = p;
    const v = (i) => at(sol, n[i]);
    if (el.type === 'GATE') {
      const inputs = [];
      for (let i = 0; i < n.length - 1; i += 1) inputs.push(v(i) > threshold(p, sol));
      const all = inputs.every(Boolean);
      const any = inputs.some(Boolean);
      const odd = inputs.filter(Boolean).length % 2 === 1;
      const value = { not: !inputs[0], and: all, or: any, nand: !all, nor: !any, xor: odd }[el.fn];
      return Boolean(value);
    }
    if (el.type === 'TIMER555') {
      const supply = v(7) - v(0);
      if (supply < 1 || v(3) - v(0) < 0.7) return false;
      const ref = v(4) - v(0);
      if (v(1) - v(0) < ref / 2) return true; // disparo tem prioridade
      if (v(5) - v(0) > ref) return false;
      return p.on;
    }
    const coil = byKey.get(el.controlledBy);
    if (!coil || coil.burnt) return false;
    const i = Math.abs(coil.i);
    if (p.energized) return i > num(el.drop, 0.005);
    return i >= num(el.pickup, 0.01);
  }

  // Um evento por vez nos elementos por nível (latches de portas se acomodam); os sequenciais juntos.
  function digitalPass(sol) {
    for (const p of level) {
      if (p.burnt) continue;
      const value = wantsLevel(p, sol);
      const key = p.el.type === 'SW' ? 'energized' : 'on';
      if (value !== p[key]) {
        p[key] = value;
        return true;
      }
    }
    let changed = false;
    for (const p of sequential) {
      if (p.burnt) continue;
      const { el, n } = p;
      const high = (i) => at(sol, n[i]) > threshold(p, sol);
      const before = el.type === 'FF' ? p.q : p.count;
      if (el.type === 'COUNTER') {
        const clk = high(0);
        const modulo = Math.min(16, Math.max(1, num(el.modulo, 16)));
        if (high(1)) p.count = 0;
        else if (clk && p.clk === false) p.count = (p.count + 1) % modulo;
        p.clk = clk;
        changed ||= p.count !== before;
        continue;
      }
      const size = flipFlopSize(el);
      const latch = el.fn === 'sr' && size === 4;
      const clk = latch ? true : high(size - 3);
      const edge = latch || (clk && p.clk === false);
      p.clk = clk;
      if (el.setClear) {
        // Assíncronos, acima do relógio; com os dois ativos vale o clear.
        const set = high(size) !== Boolean(el.activeLow);
        const clear = high(size + 1) !== Boolean(el.activeLow);
        if (set || clear) {
          p.q = !clear;
          changed ||= p.q !== before;
          continue;
        }
      }
      if (!edge) continue;
      if (el.fn === 'd') p.q = high(0);
      else if (el.fn === 't') p.q = high(0) ? !p.q : p.q;
      else {
        const set = high(0);
        const clear = high(1);
        if (el.fn === 'jk' && set && clear) p.q = !p.q;
        else if (set && !clear) p.q = true;
        else if (clear) p.q = false;
      }
      changed ||= p.q !== before;
    }
    return changed;
  }

  const hasDigital = parts.some((p) => DIGITAL.includes(p.el.type) || (p.el.type === 'SW' && p.el.controlledBy));

  function context(dc, h, t, mid) {
    const ctx = { dc, t, mid, scale: 1, gmin: GMIN, a0: 0, a1: 0, a2: 0 };
    if (!dc) {
      if (history >= 1 && hPrev > 0 && h / hPrev <= 2) {
        const r = h / hPrev;
        ctx.a0 = (1 + 2 * r) / ((1 + r) * h);
        ctx.a1 = -(1 + r) / h;
        ctx.a2 = (r * r) / ((1 + r) * h);
      } else {
        ctx.a0 = 1 / h;
        ctx.a1 = -1 / h;
      }
    }
    return ctx;
  }

  function accept(ctx) {
    x.set(next);
    for (const p of parts) measure(p, x, ctx);
  }

  // Propaga mudanças digitais sem avançar o tempo (capacitores e indutores praticamente parados).
  function settle(dc, mid) {
    const limit = 2 * (level.length + sequential.length) + 8;
    const saved = history;
    history = 0;
    for (let k = 0; k < limit && digitalPass(x); k += 1) {
      const ctx = context(dc, T_SETTLE, time, mid);
      if (!newton(ctx)) converged = false;
      if (!next.every(Number.isFinite)) break;
      accept(ctx);
    }
    history = saved;
  }

  function solveDc() {
    const ctx = context(true, 0, 0);
    let ok = newton(ctx, 100);
    if (!ok) {
      // Passos de gmin e depois de fontes: cada um parte do anterior.
      const before = x.slice();
      for (const gmin of [1e-2, 1e-4, 1e-6, 1e-8, GMIN]) {
        ok = newton({ ...ctx, gmin }, 100);
        if (ok) x.set(next);
      }
      if (!ok) {
        x.fill(0);
        for (const p of parts) p.vj.fill(0);
        for (let k = 1; k <= 20; k += 1) {
          ok = newton({ ...ctx, scale: k / 20 }, 100);
          if (next.every(Number.isFinite)) x.set(next);
        }
      }
      if (!ok && !next.every(Number.isFinite)) next.set(before);
    }
    return { ctx, ok };
  }

  function dc() {
    converged = true;
    const { ctx, ok } = solveDc();
    converged = ok;
    if (next.every(Number.isFinite)) accept(ctx);
    // Programas: ligar, ler as entradas já com os pinos configurados e resolver de novo.
    for (let k = 0; mcus.length && k < 2; k += 1) {
      for (const p of mcus) p.wake = time;
      runPrograms();
      measureFull();
      const again = solveDc();
      converged = again.ok;
      if (next.every(Number.isFinite)) accept(again.ctx);
    }
    if (hasDigital) settle(true);
    for (const p of parts) p.stress = ratio(p);
    history = 0;
    diagnose();
    return api;
  }

  // ---- stress ----

  function powerOf(p) {
    let sum = 0;
    for (let k = 0; k < p.n.length; k += 1) sum += at(x, p.n[k]) * p.cur[k];
    return sum;
  }

  function ratio(p) {
    const { el } = p;
    if (p.burnt) return 0;
    let r = 0;
    if (el.pmax > 0) r = Math.max(r, Math.abs(powerOf(p)) / el.pmax);
    if (el.imax > 0 && el.type !== 'V' && el.type !== 'REG') r = Math.max(r, Math.abs(p.i) / el.imax);
    if (el.vmax > 0 && (el.type === 'C' || el.type === 'R'))
      r = Math.max(r, Math.max(p.peak, Math.abs(at(x, p.n[0]) - at(x, p.n[1]))) / el.vmax);
    return r;
  }

  // Devolve true se algo queimou (o circuito mudou).
  function heat(h) {
    let burned = false;
    const k = 1 - Math.exp(-h / THERMAL_TAU);
    for (const p of rated) {
      if (p.burnt) continue;
      // O dielétrico rompe pelo pico: ele é retido entre um ciclo e outro da alternada.
      if (p.el.type === 'C' && p.el.vmax > 0)
        p.peak = Math.max(Math.abs(at(x, p.n[0]) - at(x, p.n[1])), p.peak * Math.exp(-h / PEAK_TAU));
      p.stress += (ratio(p) - p.stress) * k;
      p.over = p.stress > 1 ? p.over + h : 0;
      if (p.over > BURN_TIME) {
        p.burnt = true;
        burned = true;
      }
    }
    return burned;
  }

  // ---- sinais periódicos e calor em câmera lenta ----

  // Por nó: instante da última subida e período, para a velocidade automática achar os osciladores.
  const nets = Array.from({ length: netCount }, () => ({}));
  function clearNet(s) {
    Object.assign(s, { lo: Infinity, hi: -Infinity, plo: Infinity, phi: -Infinity, high: false });
    Object.assign(s, { rise: null, period: 0, steady: false });
  }

  function watch(t) {
    for (let net = 0; net < netCount; net += 1) {
      const i = index[net];
      if (i < 0) continue;
      const s = nets[net];
      const v = x[i];
      if (v < s.lo) s.lo = v;
      if (v > s.hi) s.hi = v;
      const low = Math.min(s.lo, s.plo);
      const top = Math.max(s.hi, s.phi);
      if (top - low < SWING) continue;
      const mid = (top + low) / 2;
      const band = 0.2 * (top - low);
      if (!s.high && v > mid + band) {
        s.high = true;
        if (s.rise !== null) {
          const period = t - s.rise;
          s.steady = Math.abs(period - s.period) < 0.1 * period;
          s.period = period;
          s.plo = s.lo;
          s.phi = s.hi;
          s.lo = s.hi = v;
        }
        s.rise = t;
      } else if (s.high && v < mid - band) s.high = false;
    }
  }

  // Períodos (s) dos nós que estão oscilando agora.
  const periods = () => nets.filter((s) => s.steady && time - s.rise < 3 * s.period).map((s) => s.period);

  // Ciclo mais lento entre fontes alternadas e osciladores.
  function cyclePeriod() {
    let slowest = 0;
    for (const { el } of parts) {
      if (el.type === 'V' && (el.wave ?? 'dc') !== 'dc' && el.freq > 0 && el.amp)
        slowest = Math.max(slowest, 1 / el.freq);
    }
    for (const period of periods()) slowest = Math.max(slowest, period);
    return slowest;
  }

  let cycleStart = 0;
  function clearCycle() {
    cycleStart = time;
    for (const p of rated) {
      p.energy = 0;
      p.mean = null;
      p.sure = 0;
      p.held = 0;
    }
  }

  // Em câmera lenta, 0,5 s simulado levaria minutos. Quando a sobrecarga média se repete igual por três ciclos
  // (regime, não um pico), o resultado já é conhecido: o relógio térmico passa a andar no tempo real.
  // `pace` = segundos reais por segundo simulado.
  function anticipate(h, pace) {
    let burned = false;
    for (const p of rated) p.energy += ratio(p) * h;
    const span = time - cycleStart;
    const period = cyclePeriod();
    if (!(period > 0) || span < period * (1 - 1e-6)) return false;
    for (const p of rated) {
      const mean = p.energy / span;
      const steady = p.mean !== null && Math.abs(mean - p.mean) <= STEADY * mean;
      p.sure = steady && mean > 1 ? p.sure + 1 : 0;
      p.mean = mean;
      p.energy = 0;
      if (p.sure < 2) p.held = 0;
      else if (!p.burnt) {
        p.stress = mean;
        p.held += span * pace;
        if (p.held > BURN_TIME) {
          p.burnt = true;
          burned = true;
        }
      }
    }
    cycleStart = time;
    return burned;
  }

  // ---- média por ciclo ----

  let period = 0; // ciclo mais lento do circuito; 0 em contínua
  let span = 0;

  function clearAverage() {
    span = 0;
    for (const p of parts) {
      p.energyAc = 0;
      p.average = undefined;
    }
  }

  // Potência média do último ciclo completo, com sinal (negativa: fornece).
  function accumulate(h) {
    const part = Math.min(h, period - span);
    for (const p of parts) p.energyAc += powerOf(p) * part;
    span += part;
    if (span < period * (1 - 1e-9)) return;
    for (const p of parts) {
      p.average = p.energyAc / span;
      p.energyAc = powerOf(p) * (h - part);
    }
    span = h - part;
  }

  // ---- transitório ----

  // Próxima borda de onda quadrada depois de t.
  function nextEdge(t) {
    let edge = Infinity;
    for (const { el, burnt } of parts) {
      if (burnt || el.type !== 'V' || el.wave !== 'square' || !(el.freq > 0)) continue;
      const half = 1 / (2 * el.freq);
      const shift = (num(el.phase, 0) / (2 * Math.PI)) * 2;
      let k = Math.floor(t / half + shift) + 1;
      let at_ = (k - shift) * half;
      if (at_ - t < half * 1e-9) at_ = (k + 1 - shift) * half;
      edge = Math.min(edge, at_);
    }
    return edge;
  }

  function maxStepFor(dt) {
    let h = dt;
    for (const { el } of parts) {
      if (el.type !== 'V' || (el.wave ?? 'dc') === 'dc' || !(el.freq > 0) || !el.amp) continue;
      h = Math.min(h, 1 / (el.freq * (el.wave === 'square' ? 40 : 100)));
    }
    return h;
  }

  // Erro do preditor linear nas variáveis de estado, em múltiplos da tolerância.
  function stateError(h) {
    if (history < 1 || !(hPrev > 0)) return 0;
    let worst = 0;
    const check = (value, x1, x2, abs) => {
      const predicted = x1 + ((x1 - x2) * h) / hPrev;
      const tolerance = abs + 0.005 * Math.max(Math.abs(value), Math.abs(x1));
      worst = Math.max(worst, Math.abs(value - predicted) / tolerance);
    };
    for (const p of reactive) {
      if (p.burnt) continue;
      if (p.el.type === 'C') check(at(next, p.n[0]) - at(next, p.n[1]), p.x1, p.x2, 0.01);
      else {
        check(next[p.br], p.x1, p.x2, 2e-4);
        if (p.br2 !== undefined) check(next[p.br2], p.y1, p.y2, 2e-4);
      }
    }
    return worst;
  }

  function commit(h) {
    for (const p of reactive) {
      p.x2 = p.x1;
      if (p.el.type === 'C') p.x1 = at(x, p.n[0]) - at(x, p.n[1]);
      else p.x1 = p.br !== undefined && !p.burnt ? x[p.br] : 0;
      if (p.el.type === 'K') {
        p.y2 = p.y1;
        p.y1 = p.burnt ? 0 : x[p.br2];
      }
    }
    hPrev = h;
    history += 1;
  }

  const before = [];
  const after = [];

  /** `real`: segundos reais que este avanço representa (câmera lenta quando maior que `dt`). */
  function step(dt, real = dt) {
    const pace = real / dt;
    if (!(dt > 0) || !Number.isFinite(dt)) return api;
    converged = true;
    const end = time + dt;
    const floor = dt / MAX_SUBSTEPS;
    const hmax = Math.max(floor, maxStepFor(dt));
    const resolution = Math.max(floor / 10, hmax * 1e-3);
    if (!(hNext > 0)) hNext = hmax / 50;
    const cycle = cyclePeriod();
    if (Math.abs(cycle - period) > 0.05 * period) clearAverage();
    period = cycle;
    let count = 0;
    let retries = 0;
    while (end - time > dt * 1e-9) {
      count += 1;
      const exhausted = count > 3 * MAX_SUBSTEPS;
      if (mcus.length && runPrograms()) {
        history = 0;
        hNext = Math.max(floor, Math.min(hNext, hmax / 200));
      }
      const remaining = end - time;
      let h = Math.min(Math.max(hNext, floor), hmax);
      // Orçamento esgotando: avança o necessário para terminar.
      if (count > MAX_SUBSTEPS) h = Math.max(h, remaining / Math.max(1, 2 * MAX_SUBSTEPS - count));
      const edge = nextEdge(time);
      let onEdge = false;
      if (edge <= time + h * 1.001 && edge <= end && edge - time > floor * 0.01) {
        h = edge - time;
        onEdge = true;
      }
      if (h >= remaining) h = remaining;
      else if (h > remaining / 2 && !onEdge) h = remaining / 2;
      for (const p of mcus) if (!p.burnt && p.wake - time > floor * 0.01) h = Math.min(h, p.wake - time);
      measureFull();

      const ctx = context(false, h, time + h, time + h / 2);
      const ok = newton(ctx);
      const finite = next.every(Number.isFinite);
      const canShrink = h > floor * 1.5 && !exhausted && retries < 12;
      if ((!ok || !finite) && canShrink) {
        hNext = h / 4;
        retries += 1;
        continue;
      }
      const error = finite ? stateError(h) : 0;
      if (error > 4 && canShrink) {
        hNext = h * Math.max(0.2, 1.5 / Math.sqrt(error));
        retries += 1;
        continue;
      }
      // Evento digital no meio do passo: recua até o instante do cruzamento.
      if (hasDigital && finite && h > resolution * 2 && retries < 6 && !exhausted) {
        comparators(x, before);
        comparators(next, after);
        let fraction = 1;
        for (let k = 0; k < before.length; k += 1) {
          if (before[k] > 0 !== after[k] > 0 && before[k] !== after[k]) {
            fraction = Math.min(fraction, before[k] / (before[k] - after[k]));
          }
        }
        if (fraction < 0.98 && h * (1 - fraction) > resolution) {
          hNext = Math.max(resolution, h * fraction + resolution / 2);
          retries += 1;
          continue;
        }
      }
      retries = 0;
      if (!ok || !finite) converged = false;
      const modes = parts.map((p) => p.mode);
      if (finite) accept(ctx);
      time += h;
      commit(h);
      if (period > 0) accumulate(h);
      hNext = h * Math.min(1.6, Math.max(0.5, 1 / Math.sqrt(Math.max(error, 0.3))));
      let broke = onEdge;
      if (heat(h)) broke = true;
      if (pace > 1 && rated.length && anticipate(h, pace)) broke = true;
      watch(time);
      for (let k = 0; k < parts.length; k += 1) {
        if (parts[k].mode !== modes[k]) broke = true;
      }
      for (const probe of probes) probe.record(time);
      if (hasDigital) {
        const states = digitalKey();
        settle(false, time - h / 2);
        if (digitalKey() !== states) {
          broke = true;
          for (const probe of probes) probe.record(time);
        }
      }
      if (broke) {
        history = 0;
        // Sem histórico não há estimativa de erro: recomeça com passo curto.
        hNext = Math.max(floor, Math.min(hNext / 8, hmax / 200));
      }
    }
    time = end;
    diagnose();
    return api;
  }

  function digitalKey() {
    let key = '';
    for (const p of level) key += p.on || p.energized ? '1' : '0';
    for (const p of sequential) key += `${p.q ? 1 : 0}.${p.count};`;
    return key;
  }

  // ---- diagnóstico ----

  function floatingNets() {
    const paths = unionFind();
    const ground = -1;
    for (const net of grounded) paths.union(net, ground);
    for (const p of parts) {
      const { el } = p;
      const n = el.nodes;
      if (p.burnt) continue;
      if (['R', 'L', 'V', 'D'].includes(el.type)) paths.union(n[0], n[1]);
      else if (el.type === 'SW' && contact(p)) paths.union(n[0], n[1]);
      else if (el.type === 'K') {
        paths.union(n[0], n[1]);
        paths.union(n[2], n[3]);
      } else if (el.type === 'Q') {
        paths.union(n[0], n[1]);
        paths.union(n[1], n[2]);
      } else if (el.type === 'M') paths.union(n[0], n[2]);
      else if (el.type === 'REG') {
        paths.union(n[0], n[1]);
        paths.union(n[2], ground);
      } else if (el.type === 'TIMER555') {
        for (const k of [3, 4, 7]) paths.union(n[0], n[k]);
        paths.union(n[0], n[2]);
      } else if (el.type === 'OPAMP') paths.union(n[2], ground);
      else if (['GATE', 'FF', 'COUNTER'].includes(el.type)) {
        const rail = byKey.get(el.supply)?.el.nodes[1] ?? ground;
        if (el.type === 'GATE') paths.union(n[n.length - 1], rail);
        else if (el.type === 'FF') {
          paths.union(n[flipFlopSize(el) - 2], rail);
          paths.union(n[flipFlopSize(el) - 1], rail);
        } else for (let k = 2; k < 6; k += 1) paths.union(n[k], rail);
      } else if (el.type === 'MCU') for (const node of n) paths.union(n[0], node);
    }
    const out = new Set();
    for (const p of parts) {
      for (const node of p.el.nodes) if (paths.find(node) !== paths.find(ground)) out.add(node);
    }
    return [...out];
  }

  function diagnose() {
    warnings = [];
    for (const p of parts) {
      if (p.burnt) continue;
      if (p.el.type === 'V' && (p.mode === 'cc' || Math.abs(p.i) > 10)) warnings.push({ type: 'short', key: p.el.key });
      if (p.el.type === 'I' && p.mode === 'cc') warnings.push({ type: 'open', key: p.el.key });
    }
    if (!converged) warnings.push({ type: 'unstable' });
  }

  // ---- sondas ----

  function probe(map, { max = 400 } = {}) {
    const names = Object.keys(map);
    let data;
    let stride = 1;
    let skip = 0;
    const clear = () => {
      data = { t: [] };
      for (const name of names) data[name] = [];
      stride = 1;
      skip = 0;
    };
    clear();
    const sample = {
      clear,
      record(t) {
        skip += 1;
        if (skip < stride) return;
        skip = 0;
        data.t.push(t);
        for (const name of names) data[name].push(voltage(map[name]));
        if (data.t.length > max) {
          // Mantém no máximo `max` amostras, ainda igualmente espaçadas em passos.
          for (const key of Object.keys(data)) data[key] = data[key].filter((_, i) => i % 2 === 0);
          stride *= 2;
        }
      },
      take() {
        const out = data;
        clear();
        return out;
      },
      close() {
        probes.delete(sample);
      },
    };
    probes.add(sample);
    return sample;
  }

  // ---- API ----

  const voltage = (net) => (net >= 0 && net < netCount ? at(x, index[net]) : 0);

  const api = {
    dc,
    step,
    reset,
    probe,
    get t() {
      return time;
    },
    get converged() {
      return converged;
    },
    get warnings() {
      const floating = floatingNets();
      return floating.length ? [...warnings, { type: 'floating', nets: floating }] : warnings;
    },
    voltage,
    current: (key) => byKey.get(key)?.i ?? 0,
    currents: (key) => [...(byKey.get(key)?.cur ?? [])],
    power: (key) => (byKey.has(key) ? powerOf(byKey.get(key)) : 0),
    stress: (key) => byKey.get(key)?.stress ?? 0,
    /** Período (s) do ciclo em curso; 0 em contínua. */
    get period() {
      return period;
    },
    /** Potência média (W) do último ciclo completo; undefined antes dele. */
    mean: (key) => byKey.get(key)?.average,
    burnt: () => Object.fromEntries(parts.filter((p) => p.burnt).map((p) => [p.el.key, true])),
    state(key) {
      const p = byKey.get(key);
      if (!p) return undefined;
      const { el } = p;
      if (el.type === 'SEG7') {
        const half = threshold(p, x);
        return { digit: p.n.reduce((sum, i, bit) => sum + (at(x, i) > half ? 1 << bit : 0), 0) };
      }
      if (el.type === 'FF') return { q: p.q };
      if (el.type === 'COUNTER') return { count: p.count };
      if (el.type === 'SW') return { closed: contact(p) };
      if (el.type === 'TIMER555' || el.type === 'GATE') return { out: p.on };
      return { mode: p.mode };
    },
    set(key, fields) {
      const p = byKey.get(key);
      if (!p) return;
      const { nodes, type, key: own } = p.el;
      Object.assign(p.el, fields, { nodes, type, key: own });
      history = 0;
      hNext = 0;
      if (p.el.type === 'MCU') p.wake = time;
      clearCycle();
      clearAverage();
    },
    /** Frequências (Hz) dos nós que oscilam, medidas na própria simulação. */
    frequencies: () => periods().map((period) => 1 / period),
    snapshot() {
      return {
        t: time,
        parts: new Map(
          parts.map(
            ({
              el,
              x1,
              x2,
              y1,
              y2,
              burnt,
              stress,
              peak,
              over,
              on,
              energized,
              q,
              count,
              clk,
              mode,
              pins,
              full,
              mem,
              wake,
            }) => [
              el.key,
              {
                type: el.type,
                x1,
                x2,
                y1,
                y2,
                burnt,
                stress,
                peak,
                over,
                on,
                energized,
                q,
                count,
                clk,
                mode,
                pins,
                full,
                mem,
                wake,
              },
            ],
          ),
        ),
      };
    },
  };

  reset();
  if (from) {
    const old = from.snapshot();
    time = old.t;
    clearCycle();
    for (const p of parts) {
      const saved = old.parts.get(p.el.key);
      if (saved?.type !== p.el.type) continue;
      const { type: _, mode, ...state } = saved;
      for (const [field, value] of Object.entries(state)) if (value !== undefined) p[field] = value;
      if (p.el.type === 'OPAMP') p.mode = mode;
    }
  }
  return api;
}
