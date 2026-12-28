import { itemOf, valuesOf } from '../catalog/registro.js';
import { T } from '../three.js';
import { buildPiece, createSim } from './sim.js';

// Liga a simulação (sim.js, pura) ao motor 3D. Contrato em CONTRATO.md.
// Lab = espaço local de `root`, em mm. A lista de ligações só é refeita quando a assinatura da cena muda;
// o tempo avança a cada quadro pintado.
const round = (n) => Math.round(n * 1e2) / 1e2;
/** Distância entre as bolinhas de corrente, em mm. */
const SPACING = 16;
/** Velocidade desenhada: cresce com o logaritmo da corrente (10 µA já se move; 1 A corre). */
const drift = (amperes) => {
  const a = Math.abs(amperes);
  return a < 1e-6 ? 0 : Math.sign(amperes) * (6 + 22 * Math.log10(1 + a / 1e-4));
};
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** `layers()` devolve as camadas atuais. `sim` permite manter o estado quando a cena é remontada. */
function makeCircuits({ root, solids, invalidate, layers: currentLayers, sim = createSim() }) {
  const group = new T.Group();
  group.name = 'circuito';
  // Fora dos grupos de camada: o raycast do motor só olha as camadas.
  root.add(group);

  const flat = (color) => new T.MeshBasicMaterial({ color, toneMapped: false });
  const ball = new T.SphereGeometry(1, 10, 8),
    ring = new T.TorusGeometry(1, 0.22, 8, 24);
  const kinds = {
    current: { geometry: ball, material: flat('#ffc21a') },
    free: { geometry: ring, material: flat('#ee7d2b') },
    joint: {
      geometry: ball,
      material: new T.MeshStandardMaterial({ color: '#b8c0c8', metalness: 0.8, roughness: 0.3 }),
    },
    chosen: { geometry: ring, material: flat('#3659d6') },
    strip: { geometry: ring, material: flat('#19a35b') },
  };
  const matrix = new T.Matrix4(),
    local = new T.Matrix4(),
    none = new T.Quaternion(),
    position = new T.Vector3(),
    size = new T.Vector3();
  function fill(name, list) {
    const kind = kinds[name];
    if (!kind.mesh || kind.capacity < list.length) {
      kind.mesh?.dispose();
      kind.mesh?.removeFromParent();
      kind.capacity = Math.max(64, 2 ** Math.ceil(Math.log2(list.length || 1)));
      kind.mesh = new T.InstancedMesh(kind.geometry, kind.material, kind.capacity);
      kind.mesh.frustumCulled = false;
      kind.mesh.raycast = () => {};
      group.add(kind.mesh);
    }
    list.forEach(([p, r], i) => kind.mesh.setMatrixAt(i, matrix.compose(position.set(...p), none, size.set(r, r, r))));
    kind.mesh.count = list.length;
    kind.mesh.instanceMatrix.needsUpdate = true;
  }

  let signature = null,
    forced = true,
    last = null,
    pieces = [],
    paused = false,
    factor = 1,
    manual = null, // velocidade escolhida à mão; null = automática
    mode = 'livres',
    chosen = null,
    strip = null, // tira da protoboard em destaque
    settle = false,
    announced = false;
  const offsets = new Map(), // id do fio → deslocamento das bolinhas
    scales = new Map(), // id → escala da peça (size3 / 80)
    listeners = new Set();

  function objects() {
    const out = [];
    for (const l of currentLayers())
      for (const o of l.objects || []) {
        const def = itemOf(o);
        if (def?.circuit) out.push({ o, def, l });
      }
    return out;
  }
  const speedNow = () => manual ?? sim.speed * factor;
  const kitOf = (id) => solids.get(id)?.userData.item?.kitRoot;
  function kitMatrix(o) {
    const kit = kitOf(o.id);
    return kit ? local.copy(root.matrixWorld).invert().multiply(kit.matrixWorld) : null;
  }
  function sign(list) {
    let text = '';
    for (const { o, l } of list) {
      const m = kitMatrix(o);
      text += `${o.id}|${o.hidden ? 1 : 0}${l.visible ? 1 : 0}|${m ? m.elements.map(round).join(',') : '-'}|${JSON.stringify(valuesOf(o))};`;
    }
    return text;
  }
  function collect(list) {
    const out = [];
    scales.clear();
    for (const { o, def, l } of list) {
      if (o.hidden || !l.visible) continue;
      const m = kitMatrix(o);
      if (!m) continue;
      try {
        const piece = buildPiece(o.id, def, valuesOf(o), o, m.elements);
        if (!piece) continue;
        out.push(piece);
        scales.set(o.id, size.setFromMatrixColumn(m, 0).length());
      } catch (e) {
        console.warn(`circuito de ${o.name}: ${e.message}`);
      }
    }
    return out;
  }
  function deliver(id) {
    const fn = kitOf(id)?.userData.onCircuit,
      state = sim.stateOf(id);
    if (fn && state) fn(Object.assign(state, { speed: speedNow() }));
  }
  function deliverAll() {
    for (const p of pieces) {
      deliver(p.id);
      // As amostras valem para uma entrega: uma peça refeita não as repete.
      const state = sim.stateOf(p.id);
      if (state) delete state.samples;
    }
  }
  const terminalOf = (p, name, point) => {
    const key = `${p.id}.${name}`;
    return {
      id: p.id,
      name,
      key,
      point,
      wire: p.wire,
      hole: p.board,
      strip: sim.stripOf(key) ?? null,
      scale: scales.get(p.id) || 1,
      linked: !p.board && sim.linked(p.id, name),
    };
  };
  const terminalsOf = (list) => list.flatMap((p) => Object.entries(p.terminals).map((t) => terminalOf(p, ...t)));
  /** Todos os terminais, no laboratório; os furos de protoboard vêm com `hole`. */
  const terminals = () => terminalsOf(pieces);
  function drawTerminals() {
    const free = [],
      joints = [],
      picked = [],
      lit = [],
      seen = new Set();
    // Furos só aparecem destacados: a tira sob o cursor e o furo escolhido.
    if (mode !== 'nenhum' && (strip || chosen))
      for (const p of pieces.filter((p) => p.board))
        for (const [name, point] of Object.entries(p.terminals)) {
          const key = `${p.id}.${name}`;
          const at = [point[0], point[1], point[2] + 1];
          if (key === chosen) picked.push([at, 6]);
          else if (strip && sim.stripOf(key) === strip) lit.push([at, 4.5]);
        }
    for (const t of mode === 'nenhum' ? [] : terminalsOf(pieces.filter((p) => !p.board))) {
      const at = [t.point[0], t.point[1], t.point[2] + 2 * t.scale];
      if (t.key === chosen) picked.push([at, 8 * t.scale]);
      else if (t.linked) {
        // Na protoboard a perna entra no furo: uma bolinha ali a esconderia.
        if (t.strip) continue;
        const where = at.map((n) => Math.round(n / 6)).join();
        if (!seen.has(where)) joints.push([at, 3.2 * t.scale]);
        seen.add(where);
        if (mode === 'todos') free.push([at, 5 * t.scale]);
      } else free.push([at, (mode === 'todos' ? 7 : 5) * t.scale]);
    }
    fill('free', free);
    fill('joint', joints);
    fill('chosen', picked);
    fill('strip', lit);
  }
  function drawCurrent(seconds) {
    const dots = [];
    for (const p of pieces) {
      if (!p.path || p.path.length < 2) continue;
      const state = sim.stateOf(p.id),
        element = p.elements.find((e) => e.type === 'R') || p.elements[0],
        amperes = state?.i[element?.id] || 0;
      const speed = drift(amperes);
      if (!speed || !state.linked) continue;
      const offset = ((((offsets.get(p.id) || 0) + speed * seconds) % SPACING) + SPACING) % SPACING;
      offsets.set(p.id, offset);
      const scale = scales.get(p.id) || 1;
      let walked = 0,
        next = offset;
      for (let i = 1; i < p.path.length; i++) {
        const a = p.path[i - 1],
          b = p.path[i],
          length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        for (; next < walked + length; next += SPACING) {
          const t = (next - walked) / length;
          dots.push([[0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t), 3 * scale]);
        }
        walked += length;
      }
    }
    fill('current', dots);
  }
  const notify = () => {
    for (const fn of listeners) fn();
  };

  /** Chamado a cada quadro pintado, depois de root.updateMatrixWorld. Devolve true se precisa de mais quadros. */
  function sync(ms = performance.now()) {
    const list = objects();
    if (!list.length && !pieces.length) {
      // Cena sem circuito: avisa uma vez, para a interface esconder os controles.
      if (!announced) notify();
      announced = true;
      last = null;
      return false;
    }
    const next = sign(list);
    const changed = forced || next !== signature;
    if (changed) {
      forced = false;
      signature = next;
      pieces = collect(list);
      sim.load(pieces);
      settle = true;
    }
    const still = reduced();
    const dt = last == null || paused || still ? 0 : Math.max(0, Math.min(0.05, (ms - last) / 1000));
    last = ms;
    const running = !paused && !still && sim.links().length > 0;
    let seconds = dt * speedNow();
    // Sem movimento, a cena mostra o circuito já em regime; pausada, mostra o instante das mudanças.
    if (settle && !seconds) {
      // Seis ciclos, contados como se tivessem sido assistidos: uma sobrecarga mantida aparece queimada.
      const fast = sim.fast;
      if (still) sim.advance(fast > 0.5 ? 6 / fast : 1, { real: 6, slices: 20 });
      else sim.advance(1e-6);
      seconds = 1e-6;
    } else if (seconds) sim.advance(seconds, { real: dt });
    if (seconds) {
      settle = false;
      deliverAll();
    }
    drawCurrent(dt);
    if (changed || seconds) {
      drawTerminals();
      notify();
    }
    return running;
  }
  const refresh = () => {
    forced = true;
    invalidate();
  };

  /** Contorno [x0, y0, x1, y1] de uma peça vista de cima, no laboratório. */
  function footprint(id) {
    const kit = kitOf(id);
    if (!kit) return null;
    root.updateMatrixWorld(true);
    const toLab = root.matrixWorld.clone().invert(),
      box = new T.Box3(),
      part = new T.Box3();
    kit.traverse((mesh) => {
      if (!mesh.isMesh || !mesh.visible) return;
      const source = mesh.isInstancedMesh ? mesh : mesh.geometry;
      source.computeBoundingBox();
      box.union(part.copy(source.boundingBox).applyMatrix4(local.multiplyMatrices(toLab, mesh.matrixWorld)));
    });
    return box.isEmpty() ? null : [box.min.x, box.min.y, box.max.x, box.max.y];
  }

  return {
    sim,
    sync,
    footprint,
    /** Depois que uma peça é refeita, o onCircuit recriado recebe de novo o último estado. */
    redeliver: deliver,
    invalidate: refresh,
    /** Estado para `readings`: undefined quando a peça não está ligada a nada. */
    stateOf(id) {
      const state = sim.stateOf(id);
      return state?.linked ? Object.assign(state, { speed: speedNow() }) : undefined;
    },
    terminals,
    /** `'livres'` (padrão), `'todos'` (ferramenta de fio) ou `'nenhum'`; `key` destaca um terminal, `lit` uma tira. */
    mark(next, key = null, lit = null) {
      mode = next;
      chosen = key;
      strip = lit;
      drawTerminals();
      invalidate();
    },
    get paused() {
      return paused;
    },
    set paused(value) {
      paused = !!value;
      last = null;
      invalidate();
      notify();
    },
    /** Multiplica a velocidade automática. */
    get factor() {
      return factor;
    },
    set factor(value) {
      factor = value;
      notify();
    },
    /** Tempo simulado por segundo real fixado à mão; null volta à automática. */
    get manual() {
      return manual;
    },
    set manual(value) {
      manual = value > 0 ? value : null;
      invalidate();
      notify();
    },
    reset() {
      offsets.clear();
      sim.reset();
      settle = true;
      // As peças queimadas são refeitas para voltar à aparência nova.
      for (const p of pieces) solids.get(p.id)?.userData.item?.refresh();
      refresh();
    },
    info: () => ({
      count: pieces.length,
      t: sim.t,
      speed: speedNow(),
      auto: manual == null,
      converged: sim.converged,
      error: sim.error,
      burnt: sim.burnt,
      warnings: sim.warnings,
    }),
    /** Avisa a cada quadro simulado ou remontagem. */
    onFrame(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispose() {
      for (const kind of Object.values(kinds)) {
        kind.mesh?.dispose();
        kind.material.dispose();
      }
      ball.dispose();
      ring.dispose();
      group.removeFromParent();
      listeners.clear();
    },
  };
}

export { makeCircuits };
