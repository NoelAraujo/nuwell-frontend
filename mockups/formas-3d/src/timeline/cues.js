import { editor } from '../core/state.js';
import { itemOf, valuesOf } from '../catalog/index.js';
import { player } from '../motion/model.js';

function captureTimes() {
  return Object.fromEntries(
    editor.layers
      .filter((l) => l.motion)
      .map((l) => {
        const m = l.motion;
        return [l.uid, (player(m).time - m.t0) / (m.t1 - m.t0)];
      }),
  );
}
function cueTransition(frame) {
  const tracks = [];
  const morphs = [];
  for (const l of editor.layers)
    for (const o of l.objects || []) {
      const to = frame.appearances?.[o.id];
      if (to) morphs.push([o, visualValues(o), to]);
    }
  const changes = [];
  for (const l of editor.layers)
    for (const o of l.objects || []) {
      const to = itemOf(o) && frame.params?.[o.id];
      if (!to) continue;
      const from = valuesOf(o);
      if (Object.keys(to).some((key) => to[key] !== from[key])) changes.push([o, from, to]);
    }
  for (const l of editor.layers) {
    const m = l.motion,
      f = frame.times?.[l.uid];
    if (!m || f == null) continue;
    const state = player(m);
    state.playing = false;
    tracks.push([state, state.time, m.t0 + f * (m.t1 - m.t0)]);
  }
  return (t) => {
    for (const [state, from, to] of tracks) state.time = from + (to - from) * t;
    for (const [o, from, to] of morphs) for (const key in to) o[key] = from[key] + (to[key] - from[key]) * t;
    for (const [o, from, to] of changes) {
      o.params = { ...from };
      for (const key in to) o.params[key] = between(itemOf(o), key, from[key], to[key], t);
      editor.engine.refreshItem(o.id);
    }
  };
}

// Só grandezas contínuas passam por valores intermediários.
function between(def, key, from, to, t) {
  const p = def.params.find((p) => p.key === key);
  if (t === 1 || typeof to !== 'number') return t < 0.5 ? from : to;
  const value = from + (to - from) * t;
  return p?.step === 1 ? Math.round(value) : value;
}
function visualValues(o) {
  return { warp: o.warp || 0, soft: o.soft || 0, alpha: o.alpha ?? 100, seed: o.seed || 0 };
}

export { captureTimes, cueTransition, visualValues };
