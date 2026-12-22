import { itemOf, valuesOf } from '../catalog/registro.js';
import { T } from '../three.js';
import { place } from './space.js';
import { trace } from './trace.js';

// Liga o traçador (puro) ao motor 3D. Contrato em CONTRATO.md.
// Lab = espaço local de `root`, em mm. O traçado só roda quando a assinatura da cena muda.
// Os feixes são estáticos (sem pulso), então já respeitam o pedido de menos movimento.
const MIN_RADIUS = 1.2,
  MAX_RADIUS = 5,
  ABSORBERS = new Set(['screen', 'meter', 'block']);
/** Brilho em escala logarítmica da potência (mW): 1 mW ≈ 0,45, 100 mW ≈ 0,95. */
const glow = (power) => Math.max(0.2, Math.min(1, 0.62 + 0.2 * Math.log10(Math.max(power, 1e-6))));
const round = (n) => Math.round(n * 1e3) / 1e3;

/** `layers()` devolve as camadas atuais; `sizeOf(camada)`, a escala [x, y] do plano dela. */
function makeOptics({ root, solids, planes, invalidate, layers: currentLayers, sizeOf = () => [1, 1] }) {
  const group = new T.Group();
  group.name = 'luz';
  // Fora dos grupos de camada: o raycast do motor só olha as camadas.
  group.userData.beams = true;
  group.visible = false;
  root.add(group);

  const unit = new T.CylinderGeometry(1, 1, 1, 8, 1, true),
    ball = new T.SphereGeometry(1, 12, 8),
    cone = new T.ConeGeometry(1, 2.6, 8);
  // O fundo da cena é claro, então a soma aditiva não aparece: camadas opacas e translúcidas em mistura normal.
  const material = (opacity) =>
    new T.MeshBasicMaterial({
      color: 0xffffff,
      transparent: opacity < 1,
      opacity,
      depthWrite: false,
      toneMapped: false,
    });
  // Halo largo e translúcido, núcleo colorido, centro quase branco, brilho nos pontos de impacto e setas de sentido.
  const layers = [
    { geometry: unit, material: material(0.2), mesh: null, size: 0 },
    { geometry: unit, material: material(1), mesh: null, size: 0 },
    { geometry: unit, material: material(1), mesh: null, size: 0 },
    { geometry: ball, material: material(0.6), mesh: null, size: 0 },
    { geometry: cone, material: material(0.95), mesh: null, size: 0 },
  ];
  const [halo, core, hot, spots, arrows] = layers;
  const tmp = {
    m: new T.Matrix4(),
    q: new T.Quaternion(),
    p: new T.Vector3(),
    s: new T.Vector3(),
    up: new T.Vector3(0, 1, 0),
    d: new T.Vector3(),
    c: new T.Color(),
  };
  function ensure(layer, count) {
    if (layer.mesh && layer.size >= count) return;
    layer.mesh?.dispose();
    layer.mesh?.removeFromParent();
    layer.size = Math.max(64, 2 ** Math.ceil(Math.log2(count)));
    layer.mesh = new T.InstancedMesh(layer.geometry, layer.material, layer.size);
    layer.mesh.frustumCulled = false;
    layer.mesh.renderOrder = 10 + layers.indexOf(layer);
    layer.mesh.count = 0;
    group.add(layer.mesh);
  }

  let result = { segments: [], hits: [], paths: {} },
    placed = [],
    signature = null,
    forced = true,
    traced = false;
  const byObject = new Map(), // id → elementos posicionados
    lights = new Map(), // id → { hits }
    listeners = new Set();

  /** Objetos do catálogo com óptica, na ordem das camadas. */
  function opticalObjects() {
    const out = [];
    currentLayers().forEach((l, layer) => {
      for (const o of l.objects || []) {
        const def = itemOf(o);
        if (def?.optics) out.push({ o, def, layer, l });
      }
    });
    return out;
  }
  function kitMatrix(o) {
    const kit = solids.get(o.id)?.userData.item?.kitRoot;
    if (!kit) return null;
    return tmp.m.copy(root.matrixWorld).invert().multiply(kit.matrixWorld);
  }
  /** Assinatura barata: nada de traçar se as matrizes, os parâmetros e a visibilidade não mudaram. */
  function sign(list) {
    let text = '';
    for (const { o, l } of list) {
      const m = kitMatrix(o);
      text += `${o.id}|${o.hidden ? 1 : 0}${l.visible ? 1 : 0}|${m ? m.elements.map(round).join(',') : '-'}|${JSON.stringify(valuesOf(o))};`;
    }
    return text;
  }
  function collect(list) {
    const all = [];
    byObject.clear();
    for (const { o, def, l } of list) {
      byObject.set(o.id, []);
      if (o.hidden || !l.visible) continue;
      const m = kitMatrix(o);
      if (!m) continue;
      const scale = new T.Vector3().setFromMatrixColumn(m, 0).length();
      let elements = [];
      try {
        elements = def.optics(valuesOf(o), o) || [];
      } catch (e) {
        console.warn(`óptica de ${o.name}: ${e.message}`);
      }
      for (const el of elements) {
        const p = place(el, m.elements.slice(), scale);
        p.object = o.id;
        p.element ??= el.id;
        all.push(p);
        byObject.get(o.id).push(p);
      }
    }
    return all;
  }
  function distribute(list) {
    lights.clear();
    for (const { o } of list) lights.set(o.id, { hits: {} });
    for (const h of result.hits) {
      const bucket = lights.get(h.object)?.hits;
      if (bucket && h.element != null) (bucket[h.element] ??= []).push(h);
    }
  }
  function deliver(id) {
    const kit = solids.get(id)?.userData.item?.kitRoot;
    const light = lights.get(id);
    if (kit && light) kit.userData.onLight?.(light);
  }
  function draw() {
    const { segments, hits } = result;
    for (const layer of [halo, core, hot]) ensure(layer, segments.length);
    const spotList = hits.filter((h) => !h.hidden && ABSORBERS.has(h.type));
    ensure(spots, spotList.length);
    ensure(arrows, segments.length);
    // Potência baixa esmaece a cor em direção ao fundo claro.
    const tone = ([r, g, b], level, white = 0) => {
      const fade = 1 - level,
        k = (c, bg) => (c + (1 - c) * white) * (1 - fade * 0.5) + bg * fade * 0.5;
      return tmp.c.setRGB(k(r, 0.86), k(g, 0.88), k(b, 0.95));
    };
    let arrowCount = 0;
    segments.forEach((s, i) => {
      tmp.d.set(s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]);
      const length = tmp.d.length();
      tmp.p.set((s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2, (s.a[2] + s.b[2]) / 2);
      tmp.q.setFromUnitVectors(tmp.up, tmp.d.divideScalar(length || 1));
      const r = Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, s.radius || 0)),
        b = glow(s.power);
      for (const [layer, k, white] of [
        [halo, 3, 0],
        [core, 1, 0],
        [hot, 0.4, 0.75],
      ]) {
        tmp.m.compose(tmp.p, tmp.q, tmp.s.set(r * k, length, r * k));
        layer.mesh.setMatrixAt(i, tmp.m);
        layer.mesh.setColorAt(i, tone(s.rgb, b, white));
      }
      // Seta discreta de sentido ao longo de segmentos suficientemente longos (≥ 45 mm).
      if (length >= 45 && s.power >= 0.05) {
        const frac = Math.min(0.55, 160 / length);
        tmp.p.set(
          s.a[0] + (s.b[0] - s.a[0]) * frac,
          s.a[1] + (s.b[1] - s.a[1]) * frac,
          s.a[2] + (s.b[2] - s.a[2]) * frac,
        );
        const ar = Math.max(2.6, r * 2.4);
        tmp.m.compose(tmp.p, tmp.q, tmp.s.set(ar, ar * 1.15, ar));
        arrows.mesh.setMatrixAt(arrowCount, tmp.m);
        arrows.mesh.setColorAt(arrowCount, tone(s.rgb, b, 0.15));
        arrowCount++;
      }
    });
    spotList.forEach((h, i) => {
      const r = Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, 1.6 * (h.radius || 1.2))) * 1.8;
      tmp.m.compose(tmp.p.set(...h.point), tmp.q.identity(), tmp.s.set(r, r, r));
      spots.mesh.setMatrixAt(i, tmp.m);
      spots.mesh.setColorAt(i, tone(h.rgb, glow(h.power), 0.5));
    });
    for (const [layer, n] of [
      [halo, segments.length],
      [core, segments.length],
      [hot, segments.length],
      [spots, spotList.length],
      [arrows, arrowCount],
    ]) {
      layer.mesh.count = n;
      layer.mesh.instanceMatrix.needsUpdate = true;
      if (layer.mesh.instanceColor) layer.mesh.instanceColor.needsUpdate = true;
    }
    group.visible = segments.length > 0;
  }
  /** Chamado a cada quadro pintado, depois de root.updateMatrixWorld. Devolve true se retraçou. */
  function sync() {
    const list = opticalObjects();
    if (!list.length && !traced) return false;
    const next = sign(list);
    if (!forced && next === signature) return false;
    forced = false;
    signature = next;
    placed = collect(list);
    result = placed.length ? trace(placed, {}) : { segments: [], hits: [], paths: {} };
    traced = list.length > 0;
    distribute(list);
    draw();
    for (const { o } of list) deliver(o.id);
    for (const fn of listeners) fn(result);
    return true;
  }
  /** Depois que uma peça é refeita, o onLight recriado recebe de novo a luz da última vez. */
  function redeliver(id) {
    deliver(id);
  }
  function inverse(i) {
    planes[i].updateMatrix();
    return planes[i].matrix.clone().invert();
  }
  /** [x, y, z] do lab → { x, y, lift } do objeto na camada (o.y é invertido; x e y escalam com a camada). */
  function labToLayer(p, i) {
    const [width, height] = sizeOf(currentLayers()[i]),
      q = new T.Vector3(...p).applyMatrix4(inverse(i));
    return { x: q.x / width, y: -q.y / height, lift: q.z };
  }
  function layerToLab(p, i) {
    const [width, height] = sizeOf(currentLayers()[i]);
    planes[i].updateMatrix();
    return new T.Vector3(p.x * width, -p.y * height, p.lift ?? 0).applyMatrix4(planes[i].matrix).toArray();
  }
  function dispose() {
    for (const layer of layers) layer.mesh?.dispose();
    for (const layer of layers) layer.material.dispose();
    unit.dispose();
    ball.dispose();
    cone.dispose();
    group.removeFromParent();
    listeners.clear();
  }
  return {
    sync,
    redeliver,
    dispose,
    result: () => result,
    lightOf: (id) => lights.get(id),
    elementsOf: (id) => byObject.get(id) || [],
    onTrace(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    labToLayer,
    layerToLab,
    invalidate() {
      forced = true;
      invalidate();
    },
  };
}

export { makeOptics };
