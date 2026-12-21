import { T } from '../three.js';
import { itemOf, valuesOf } from './registro.js';
import { makeKit } from './kit.js';

// O relógio de cada peça sobrevive à reconstrução da cena. O editor do mockup usa este mapa global;
// quem monta várias cenas ao mesmo tempo passa o seu, pois os ids das peças se repetem entre cenas.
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
function mountItem(rotor, o, l, relogios = clocks) {
  const def = itemOf(o);
  if (!relogios.has(o.id)) relogios.set(o.id, 0);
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
    step?.(still() ? (def.still ?? 0) : relogios.get(o.id), 0);
  }
  function tick(now) {
    const dt = last == null ? 0 : Math.max(0, Math.min(0.05, now - last));
    last = now;
    if (!step || o.paused || o.hidden || !l.visible || still()) return false;
    relogios.set(o.id, relogios.get(o.id) + dt);
    step(relogios.get(o.id), dt);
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
function restartItem(o, relogios = clocks) {
  relogios.set(o.id, 0);
}

export { mountItem, restartItem };
