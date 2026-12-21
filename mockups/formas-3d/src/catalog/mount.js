import { T } from '../viewport/three.js';
import { itemOf, valuesOf } from './index.js';
import { makeKit } from './kit.js';

// O relógio de cada peça sobrevive à reconstrução da cena.
const clocks = new Map();
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function dispose(root) {
  root.traverse((node) => {
    node.geometry?.dispose();
    if (node.isInstancedMesh) node.dispose();
    for (const m of [].concat(node.material || [])) {
      m.map?.dispose();
      m.dispose();
    }
  });
  root.clear();
}
/** Monta uma peça do catálogo. Devolve tick(s) e refresh(), usados pela cena. */
function mountItem(rotor, o, l) {
  const def = itemOf(o);
  if (!clocks.has(o.id)) clocks.set(o.id, 0);
  let step = null,
    last = null,
    kitRoot = null;
  function refresh() {
    dispose(rotor);
    const g = new T.Group();
    g.scale.setScalar(1 / 80);
    rotor.add(g);
    kitRoot = g;
    const kit = makeKit(g);
    step = def.build(kit, valuesOf(o), o) || null;
    step?.(still() ? (def.still ?? 0) : clocks.get(o.id), 0);
  }
  function tick(now) {
    const dt = last == null ? 0 : Math.max(0, Math.min(0.05, now - last));
    last = now;
    if (!step || o.paused || o.hidden || !l.visible || still()) return false;
    clocks.set(o.id, clocks.get(o.id) + dt);
    step(clocks.get(o.id), dt);
    return true;
  }
  refresh();
  // kitRoot: grupo do kit (recriado a cada refresh). Guarda o onLight da peça.
  return {
    tick,
    refresh,
    animated: () => !!step,
    def,
    get kitRoot() {
      return kitRoot;
    },
  };
}
function restartItem(o) {
  clocks.set(o.id, 0);
}

export { mountItem, restartItem };
