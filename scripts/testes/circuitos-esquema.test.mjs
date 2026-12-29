// MEMÓRIA: não remover este import. Execute via npm test -- scripts/circuitos-esquema.test.mjs.
// systemd-run limita a árvore inteira; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carregarCatalogo } from '../../mockups/formas-3d/empacotar.mjs';
import { desenharEsquema, montarEsquema } from '../../src/lib/cenas3d/circuits/esquema.js';

const C = await carregarCatalogo();
const scenes = C.subjects.flatMap((s) => s.scenes).filter((s) => s.id.startsWith('elx-cena-'));

function pecaDe(o, id = o.id) {
  const def = C.itemOf(o);
  const values = C.valuesOf(o);
  const piece = C.buildPiece(id, def, values, o, C.objectMatrix(o, C.layerBase('t'), { depth: 0 }).matrix);
  return piece && Object.assign(piece, { type: o.fixture, name: o.name, defName: def.name, values });
}
const pecasDaCena = (scene) =>
  C.sceneData(scene)
    .layers.flatMap((l) => l.objects)
    .filter((o) => C.itemOf(o)?.circuit)
    .map((o) => pecaDe(o))
    .filter(Boolean);

/** Cada peça longe das outras; `ligacoes` cria fios de 0,01 Ω entre 'peça.terminal'. */
function montar(lista, ligacoes = []) {
  const pieces = lista.map(([id, tipo, params], n) => pecaDe({ ...C.makeItem(tipo, { x: n * 500, y: 0, params }), id }, id));
  const onde = (nome) => {
    const [id, t] = nome.split('.');
    const at = pieces.find((p) => p.id === id).terminals[t];
    assert.ok(at, `terminal ${nome}`);
    return at;
  };
  ligacoes.forEach(([a, b], i) =>
    pieces.push({
      id: `f${i}`,
      type: 'elx-fio',
      wire: true,
      terminals: { a: onde(a), b: onde(b) },
      elements: [{ id: 'r', type: 'R', nodes: ['a', 'b'], R: 0.01 }],
    }),
  );
  return pieces;
}

/** Nó de cada pino do desenho, reconstruído só pelos fios e junções traçados (o que o aluno lê). */
function ligadosNoDesenho(model) {
  const parent = new Map();
  const find = (k) => {
    while (parent.has(k)) k = parent.get(k);
    return k;
  };
  const union = (a, b) => {
    a = find(a);
    b = find(b);
    if (a !== b) parent.set(a, b);
  };
  model.wires.forEach((wire, w) => {
    const inside = ([x, y], [[x1, y1], [x2, y2]]) =>
      x >= Math.min(x1, x2) && x <= Math.max(x1, x2) && y >= Math.min(y1, y2) && y <= Math.max(y1, y2);
    wire.segments.forEach((s, i) => {
      // Segmentos do mesmo nó que se tocam (quina ou junção).
      wire.segments.forEach((other, j) => {
        // Cruzamento só liga quando tem a bolinha de junção.
        const dot = wire.junctions.some((p) => inside(p, s) && inside(p, other));
        if (j > i && (dot || other.some((p) => inside(p, s)) || s.some((p) => inside(p, other))))
          union(`${w}:${i}`, `${w}:${j}`);
      });
      for (const u of model.units)
        for (const p of u.pins) if (p.net === wire.net && inside([p.px, p.py], s)) union(`${u.order}.${p.t}`, `${w}:${i}`);
    });
  });
  return (u, p) => find(`${u.order}.${p.t}`);
}

/** Comprimento de fio de um nó que passa por cima de fio de outro nó (indistinguível de uma ligação). */
function sobrepostos(model) {
  const out = [];
  const all = model.wires.flatMap((w, i) => w.segments.map((s) => ({ s, i })));
  for (const a of all)
    for (const b of all) {
      if (a.i >= b.i) continue;
      for (const axis of [0, 1]) {
        const other = 1 - axis;
        const flat = (s) => s[0][other] === s[1][other];
        if (!flat(a.s) || !flat(b.s) || a.s[0][other] !== b.s[0][other]) continue;
        const common =
          Math.min(Math.max(a.s[0][axis], a.s[1][axis]), Math.max(b.s[0][axis], b.s[1][axis])) -
          Math.max(Math.min(a.s[0][axis], a.s[1][axis]), Math.min(b.s[0][axis], b.s[1][axis]));
        if (common > 0) out.push([model.wires[a.i].net, model.wires[b.i].net, common]);
      }
    }
  return out;
}

function conferir(model, contexto) {
  const onde = ligadosNoDesenho(model);
  const porNo = new Map();
  for (const u of model.units)
    for (const p of u.pins) {
      if (p.open) continue;
      if (!porNo.has(p.net)) porNo.set(p.net, []);
      porNo.get(p.net).push(onde(u, p));
    }
  for (const [net, grupos] of porNo)
    if (grupos.length > 1) assert.equal(new Set(grupos).size, 1, `${contexto}: nó ${net} desenhado partido`);
  assert.deepEqual(sobrepostos(model), [], `${contexto}: fios de nós diferentes sobrepostos`);
  for (const w of model.wires)
    for (const [[x1, y1], [x2, y2]] of w.segments) assert.ok(x1 === x2 || y1 === y2, `${contexto}: fio inclinado`);
  // Símbolos não se sobrepõem.
  for (const a of model.units)
    for (const b of model.units) {
      if (a.order >= b.order) continue;
      const toca = a.box[0] < b.box[2] && b.box[0] < a.box[2] && a.box[1] < b.box[3] && b.box[1] < a.box[3];
      assert.ok(!toca, `${contexto}: ${a.name} em cima de ${b.name}`);
    }
}

test('LED com resistor: fonte à esquerda, alimentação em cima, terra embaixo', () => {
  const model = montarEsquema(
    montar(
      [
        ['fonte', 'elx-fonte', { tensao: 5 }],
        ['r', 'elx-resistor', { R: 330 }],
        ['d', 'elx-led'],
      ],
      [
        ['fonte.pos', 'r.a'],
        ['r.b', 'd.a'],
        ['d.k', 'fonte.neg'],
      ],
    ),
  );
  const por = (sym) => model.units.find((u) => u.sym === sym);
  assert.deepEqual(model.units.map((u) => u.name).sort(), ['D1', 'R1', 'V1']);
  assert.equal(por('resistor').value, '330 Ω');
  assert.ok(por('fonte').x < por('resistor').x, 'fonte à esquerda');
  const pino = (u, t) => u.pins.find((p) => p.t === t);
  assert.ok(pino(por('fonte'), 'pos').py < pino(por('fonte'), 'neg').py, '+ em cima');
  assert.equal(model.grounds.length, 1);
  assert.ok(model.grounds[0].y > por('led').y, 'terra embaixo');
  conferir(model, 'led');
  const svg = desenharEsquema(model);
  assert.match(svg, /^<svg xmlns=/);
  assert.match(svg, />330 Ω</);
  assert.doesNotMatch(svg, /data-peca="f\d/, 'fio não é símbolo');
});

test('protoboard e fios só ligam: o desenho é o mesmo do circuito solto', () => {
  const board = pecaDe({ ...C.makeItem('elx-protoboard', { x: 0, y: 0 }), id: 'pb' }, 'pb');
  const hole = (name) => board.terminals[name];
  const tira = board.links.find((g) => g.length === 5);
  const fonte = pecaDe({ ...C.makeItem('elx-fonte', { x: 300, y: 0 }), id: 'v' }, 'v');
  const r = pecaDe({ ...C.makeItem('elx-resistor', { x: 0, y: 0 }), id: 'r' }, 'r');
  const outra = board.links.filter((g) => g.length === 5)[20];
  r.terminals = { a: hole(tira[0]), b: hole(outra[0]) };
  const fio = (id, a, b) => ({
    id,
    type: 'elx-fio',
    wire: true,
    terminals: { a, b },
    elements: [{ id: 'r', type: 'R', nodes: ['a', 'b'], R: 0.01 }],
  });
  const model = montarEsquema([
    board,
    fonte,
    r,
    fio('f1', fonte.terminals.pos, hole(tira[4])),
    fio('f2', fonte.terminals.neg, hole(outra[4])),
  ]);
  assert.deepEqual(
    model.units.map((u) => u.piece.id),
    ['v', 'r'],
  );
  assert.ok(model.units.every((u) => u.pins.every((p) => !p.open)));
  conferir(model, 'protoboard');
});

test('terminal solto aparece como ponta aberta; circuito vazio não falha', () => {
  const model = montarEsquema(montar([['r', 'elx-resistor']]));
  assert.ok(model.units[0].pins.every((p) => p.open));
  assert.match(desenharEsquema(model), /class="aberto"/);
  assert.match(desenharEsquema(montarEsquema([])), /Nenhum componente/);
});

test('tema, valores ao vivo e texto de usuário escapado', () => {
  const pieces = montar(
    [
      ['v', 'elx-fonte', { tensao: 9 }],
      ['r', 'elx-resistor', { R: 1000 }],
    ],
    [
      ['v.pos', 'r.a'],
      ['v.neg', 'r.b'],
    ],
  );
  pieces[1].name = '<script>';
  const sim = C.createSim();
  sim.load(pieces);
  sim.dc();
  const svg = desenharEsquema(montarEsquema(pieces), { tema: 'escuro', valores: (id) => sim.stateOf(id) });
  assert.match(svg, /esquema-escuro/);
  assert.match(svg, /9 V · 9 mA/);
  assert.doesNotMatch(svg, /<script>/);
});

test('toda peça de eletrônica tem desenho', () => {
  for (const [id, def] of C.items) {
    if (!id.startsWith('elx-') || !def.circuit) continue;
    const pieces = montar([['p', id]]);
    const model = montarEsquema(pieces);
    const semSimbolo = ['elx-fio', 'elx-juncao', 'elx-protoboard', 'elx-placa', 'elx-terra'].includes(id);
    assert.equal(model.units.length > 0, !semSimbolo, id);
    assert.doesNotMatch(desenharEsquema(model), /NaN|undefined/, id);
  }
});

test('cenas prontas: ligações do desenho iguais às do circuito', () => {
  assert.ok(scenes.length >= 17);
  for (const scene of scenes) {
    const model = montarEsquema(pecasDaCena(scene));
    conferir(model, scene.id);
    assert.doesNotMatch(desenharEsquema(model), /NaN|undefined/, scene.id);
  }
});
