import { editor } from '../core/state.js';
import { transicaoDeParametros } from '../../../../src/lib/cenas3d/transicao.js';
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
  const advanceParams = transicaoDeParametros(
    editor.layers.flatMap((l) => l.objects || []),
    frame,
    (id) => editor.engine.refreshItem(id),
  );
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
    advanceParams(t);
  };
}

function visualValues(o) {
  return { warp: o.warp || 0, soft: o.soft || 0, alpha: o.alpha ?? 100, seed: o.seed || 0 };
}

export { captureTimes, cueTransition, visualValues };
