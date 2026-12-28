// Simulação sem DOM nem Three.js: monta a lista de ligações, avança o solver e prepara o que cada peça recebe.
// O editor (system.js) e a CLI (formas3d.mjs circuito) usam este mesmo arquivo. Contrato em CONTRATO.md.
import { connect } from './netlist.js';
import { createCircuit } from './solver.js';

/** Ponto [x, y, z] levado por uma matriz 4×4 coluna-maior. */
const apply = (m, [x, y, z]) => [
  m[0] * x + m[4] * y + m[8] * z + m[12],
  m[1] * x + m[5] * y + m[9] * z + m[13],
  m[2] * x + m[6] * y + m[10] * z + m[14],
];

/**
 * Peça do catálogo → entrada do `connect`, com os terminais no espaço do laboratório.
 * `matrix` leva do kit ao laboratório. Devolve null se a peça não tem circuito.
 */
function buildPiece(id, def, values, o, matrix) {
  const c = def.circuit?.(values, o);
  if (!c) return null;
  const terminals = {};
  for (const [name, p] of Object.entries(c.terminals || {})) terminals[name] = apply(matrix, p);
  const wire = o.fixture === 'elx-fio' || !!c.wire;
  // Caminho da corrente desenhada: o que a peça informar em `path`, ou a reta entre as pontas do fio.
  const path = c.path ? c.path.map((p) => apply(matrix, p)) : wire ? Object.values(terminals).slice(0, 2) : null;
  const elements = c.elements || [];
  const links = c.links || null;
  return { id, terminals, elements, links, board: !!links && !elements.length, probes: c.probes || null, path, wire };
}

/** Frequência da fonte alternada mais rápida (Hz); 0 em circuito contínuo. */
const fastestSource = (pieces) =>
  pieces.reduce(
    (max, p) =>
      p.elements.reduce((m, e) => (e.type === 'V' && e.wave && e.wave !== 'dc' ? Math.max(m, e.freq || 0) : m), max),
    0,
  );

/** Elementos que podem oscilar sem fonte alternada (555, portas, amp-op, multivibradores). */
const mayOscillate = (elements) =>
  elements.some((e) => ['TIMER555', 'OPAMP', 'GATE'].includes(e.type)) ||
  elements.filter((e) => e.type === 'Q' || e.type === 'M').length > 1;

const ANALYSIS_MS = 60; // teto de tempo real da prévia
const ANALYSIS_SIM = 8; // s simulados
const ANALYSIS_GAP = 300; // ms entre prévias, para não travar um controle arrastado

/**
 * Prévia dos osciladores: roda uma cópia do circuito sem as fontes rápidas (que encurtariam o passo), para achar
 * sinais lentos que a câmera lenta levaria minutos para mostrar. Devolve frequências em Hz.
 */
function preview(netlist) {
  const copy = createCircuit(netlist);
  for (const e of netlist.elements)
    if (e.type === 'V' && e.wave && e.wave !== 'dc' && e.freq > 10) copy.set(e.key, { amp: 0 });
  const start = performance.now();
  const found = [];
  let chunk = 1e-3;
  while (copy.t < ANALYSIS_SIM && performance.now() - start < ANALYSIS_MS) {
    copy.step(chunk);
    const now = copy.frequencies();
    found.push(...now);
    const fastest = now.length ? Math.max(...now) : 0;
    chunk = Math.min(chunk * 2, 0.05, fastest ? 20 / fastest : 0.05);
  }
  return distinct(found);
}

/** Uma frequência por faixa de 5 %. */
const distinct = (list) =>
  list.sort((a, b) => a - b).filter((f, i, all) => i === all.length - 1 || all[i + 1] > f * 1.05);

/** Ripple de retificador e afins são múltiplos da fonte: não mudam a velocidade. */
const harmonic = (f, sources) => sources.some((s) => f / s > 0.97 && Math.abs(f / s - Math.round(f / s)) < 0.03);

/**
 * Tempo simulado por segundo real. A fonte ou o oscilador mais rápido faz um ciclo por segundo; osciladores de
 * até 3 Hz ficam em tempo real. Se um sinal bem mais lento ficaria com ciclo de mais de 4 s, acelera até ele
 * caber, sem passar de 250 ciclos do rápido por segundo (as sondas ainda resolvem a onda).
 */
function autoSpeed(sources, oscillators) {
  const fromSource = Math.max(0, ...sources),
    fromOscillator = Math.max(0, ...oscillators);
  let base = fromSource > 1 ? 1 / fromSource : 1;
  if (fromOscillator > 3 && fromOscillator > fromSource) base = 1 / fromOscillator;
  const all = [...sources, ...oscillators].filter((f) => f > 0);
  if (!all.length) return base;
  const fast = Math.max(...all),
    slow = Math.min(...all);
  if (slow * base >= 0.25 || slow > fast / 5) return base;
  return Math.max(base, Math.min(1, 0.25 / slow, 250 / fast));
}

/**
 * Uma simulação que sobrevive à edição da cena: enquanto as ligações não mudam, só os valores são atualizados;
 * quando mudam, o circuito novo herda o estado (capacitores, indutores, contadores, queimados) pelo mesmo elemento.
 */
function createSim() {
  let pieces = [],
    netlist = null,
    circuit = null,
    shape = '',
    values = new Map(), // chave → campos já entregues ao solver
    probes = [], // { id, probe }
    fmax = 0,
    sources = [], // Hz das fontes alternadas ligadas
    loose = [], // Hz das fontes alternadas sem fio
    previewed = [], // Hz achados pela prévia
    previewKey = '',
    previewAt = -Infinity,
    speed = 1,
    error = null;
  const states = new Map(),
    groups = new Map(), // nó → ['peça.terminal', …], sem os furos de protoboard
    holes = new Map(), // 'placa.furo' → tira ('placa:n')
    strips = new Map(); // nó → tira em que ele está
  let joined = []; // grupos com dois terminais ou mais

  const fields = ({ nodes: _, type: __, key: ___, ...rest }) => rest;
  const shapeOf = (list) => list.elements.map((e) => `${e.key}:${e.type}:${e.nodes.join(',')}`).join(';');

  function build(previous) {
    const known = previous && netlist.elements.some((e) => previous.has(e.key));
    circuit = netlist.elements.length ? createCircuit(netlist, known ? { from: circuit } : {}) : null;
  }
  function bindProbes() {
    probes = [];
    for (const p of circuit ? pieces : []) {
      if (!p.probes) continue;
      const map = {};
      for (const name of p.probes) map[name] = netlist.nets[`${p.id}.${name}`] ?? -1;
      probes.push({ id: p.id, probe: circuit.probe(map, { max: 400 }) });
    }
  }
  function rebuild() {
    error = null;
    try {
      const next = connect(pieces);
      const nextShape = shapeOf(next);
      if (circuit && nextShape === shape) {
        netlist = next;
        for (const el of next.elements) {
          const text = JSON.stringify(fields(el));
          if (values.get(el.key) === text) continue;
          values.set(el.key, text);
          circuit.set(el.key, fields(el));
        }
        // As sondas guardam os nós, que não mudaram: só são refeitas se mudarem.
        if (probes.length !== pieces.filter((p) => p.probes).length) bindProbes();
      } else {
        const previous = circuit ? new Set(netlist.elements.map((e) => e.key)) : null;
        netlist = next;
        build(previous);
        shape = nextShape;
        values = new Map(next.elements.map((el) => [el.key, JSON.stringify(fields(el))]));
        bindProbes();
      }
    } catch (e) {
      netlist = null;
      circuit = null;
      shape = '';
      error = e.message;
    }
    holes.clear();
    for (const p of pieces)
      if (p.board) p.links.forEach((group, i) => group.forEach((name) => holes.set(`${p.id}.${name}`, `${p.id}:${i}`)));
    groups.clear();
    strips.clear();
    for (const [name, net] of Object.entries(netlist?.nets || {})) {
      const strip = holes.get(name);
      if (strip !== undefined) strips.set(net, strip);
      else if (groups.has(net)) groups.get(net).push(name);
      else groups.set(net, [name]);
    }
    joined = [...groups.values()].filter((g) => g.length > 1);
  }
  // Furo vazio não conta: só há ligação entre dois terminais de peças.
  const linked = (id, terminal) => (groups.get(netlist?.nets[`${id}.${terminal}`])?.length || 0) > 1;
  /** Tira da protoboard de um furo, ou em que um terminal está encaixado. */
  const stripOf = (label) => holes.get(label) ?? strips.get(netlist?.nets[label]);
  const isLinked = (p) => Object.keys(p.terminals).some((t) => linked(p.id, t));
  const voltageAt = (id, terminal) => {
    const net = netlist?.nets[`${id}.${terminal}`];
    return net === undefined || !circuit ? 0 : circuit.voltage(net);
  };

  function analyze() {
    if (!circuit) return void ((previewed = []), (previewKey = ''));
    const key = shape + [...values.values()].join();
    if (key === previewKey || performance.now() - previewAt < ANALYSIS_GAP) return;
    previewKey = key;
    previewed = [];
    try {
      if (mayOscillate(netlist.elements)) previewed = preview(netlist);
    } catch (e) {
      console.warn(`prévia dos osciladores: ${e.message}`);
    }
    previewAt = performance.now();
  }
  const oscillators = () =>
    distinct([...previewed, ...(circuit?.frequencies() ?? [])]).filter((f) => !harmonic(f, sources) && !harmonic(f, loose));
  /** A velocidade só muda se a nova diferir mais de 10 %: a medida oscila um pouco. */
  function retune() {
    const next = autoSpeed(sources, oscillators());
    if (Math.abs(next - speed) > 0.1 * speed) speed = next;
    return speed;
  }

  /** Troca as peças (montadas por buildPiece). */
  function load(list) {
    pieces = list;
    fmax = fastestSource(list);
    const present = new Set(list.map((p) => p.id));
    for (const id of states.keys()) if (!present.has(id)) states.delete(id);
    rebuild();
    // Fonte solta na bancada não dita a velocidade: um gerador de 1 kHz sem fios esconderia um pisca de 1 Hz.
    const waves = (part) =>
      part.flatMap((p) =>
        p.elements
          .filter((e) => e.type === 'V' && e.wave && e.wave !== 'dc' && e.freq > 0 && e.amp !== 0)
          .map((e) => e.freq),
      );
    // Só vale numa montagem com jumpers: uma peça sozinha continua mostrando o próprio sinal.
    const wired = list.some((p) => p.wire && isLinked(p));
    sources = waves(list.filter((p) => !wired || isLinked(p)));
    loose = waves(list.filter((p) => wired && !isLinked(p)));
    analyze();
    speed = autoSpeed(sources, oscillators());
  }

  /** O que cada peça recebe (k.onCircuit e readings). */
  function collect() {
    const burnt = circuit.burnt();
    const samples = new Map(probes.map(({ id, probe }) => [id, probe.take()]));
    for (const p of pieces) {
      // A protoboard não tem o que mostrar: centenas de furos a cada quadro só pesariam.
      if (p.board) continue;
      const state = {
        v: {},
        i: {},
        p: {},
        stress: {},
        t: circuit.t,
        linked: isLinked(p),
        converged: circuit.converged,
        speed,
        ac: circuit.period > 0,
      };
      for (const name of Object.keys(p.terminals)) state.v[name] = voltageAt(p.id, name);
      for (const el of p.elements) {
        const key = `${p.id}:${el.id}`;
        state.i[el.id] = circuit.current(key);
        state.p[el.id] = circuit.power(key);
        state.stress[el.id] = circuit.stress(key);
        if (burnt[key]) (state.burnt ??= {})[el.id] = true;
        if (el.type === 'SEG7') state.digit = circuit.state(key)?.digit;
      }
      // Potência média por ciclo, quando já houve um ciclo inteiro.
      const means = state.ac ? p.elements.map((el) => [el.id, circuit.mean(`${p.id}:${el.id}`)]) : [];
      if (means.length && means.every(([, w]) => w !== undefined)) state.pm = Object.fromEntries(means);
      if (samples.has(p.id)) state.samples = samples.get(p.id);
      states.set(p.id, state);
    }
  }

  /**
   * Avança `seconds` de tempo simulado e atualiza o estado de cada peça. `real` são os segundos reais que o avanço
   * representa (câmera lenta); `slices` divide o avanço em vários passos com uma só entrega de amostras.
   */
  function advance(seconds, { real = seconds, slices = 1 } = {}) {
    if (!circuit) return void states.clear();
    try {
      analyze();
      for (let i = 0; i < slices; i += 1) circuit.step(seconds / slices, real / slices);
      retune();
      collect();
    } catch (e) {
      error = e.message;
    }
  }

  return {
    load,
    advance,
    /** Ponto de operação (capacitor aberto, indutor em curto), sem avançar o tempo. */
    dc() {
      if (!circuit) return;
      circuit.dc();
      collect();
    },
    /** Começa de novo: capacitores descarregados, componentes queimados trocados, t = 0. */
    reset() {
      states.clear();
      circuit = null;
      shape = '';
      rebuild();
    },
    stateOf: (id) => states.get(id),
    voltageAt,
    linked,
    stripOf,
    /** Grupos de terminais ligados entre si: [['peça.terminal', …], …]. Furos de protoboard não entram. */
    links: () => joined,
    get netlist() {
      return netlist;
    },
    get circuit() {
      return circuit;
    },
    get pieces() {
      return pieces;
    },
    get t() {
      return circuit?.t || 0;
    },
    get fmax() {
      return fmax;
    },
    /** Tempo simulado por segundo real que deixa os sinais visíveis (ver autoSpeed). */
    get speed() {
      return speed;
    },
    /** Sinal mais rápido (Hz), de fonte ou oscilador; 0 em circuito contínuo. */
    get fast() {
      return Math.max(0, ...sources, ...oscillators());
    },
    get error() {
      return error;
    },
    get converged() {
      return circuit ? circuit.converged !== false : true;
    },
    get warnings() {
      return circuit?.warnings ?? [];
    },
    get burnt() {
      return circuit ? Object.keys(circuit.burnt()) : [];
    },
  };
}

export { buildPiece, createSim };
