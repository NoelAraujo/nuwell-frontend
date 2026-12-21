// MEMÓRIA: não remover este import. Use ./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar-cenas-optica.mjs
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
//
// Percorre todas as cenas opt-cena-* em Node (sem navegador) usando o traçador puro.
// Em cada etapa, confere que a luz chega a um detector (anteparo, medidor, câmera, olho, fotodiodo) com potência > 0
// (exceto nas etapas explicitamente de extinção).
import '../../scripts/exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const { outputFiles } = await build({
  absWorkingDir: here,
  entryPoints: ['src/catalog/cli.js'],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  logLevel: 'silent',
});
globalThis.window ??= { lib3: { THREE: await import('three') } };
const C = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));

// Etapas onde a extinção (potência ≈ 0 no detector) é o resultado físico esperado.
const EXTINCAO = new Set(['opt-cena-malus:3']);

const optica = C.subjects.find((s) => s.id === 'optica');
assert.ok(optica, 'disciplina optica existe');
const cenas = optica.scenes.filter((s) => s.id.startsWith('opt-cena-'));
assert.ok(cenas.length > 0, 'há cenas opt-cena-*');

let totalEtapas = 0;
for (const scene of cenas) {
  const data = C.sceneData(scene);
  const frames = data.steps.frames;
  assert.ok(frames.length > 0, `${scene.id}: precisa ter ao menos uma etapa`);

  for (let si = 0; si < frames.length; si++) {
    const frame = frames[si];
    const view = frame.values;
    const placed = [];
    const detectors = new Set();

    data.layers.forEach((l, li) => {
      if (l.visible === false) return;
      const depth = ((data.layers.length - 1) / 2 - li) * ((view[0] ?? 0) + 12) + (view[4 + li] ?? 0);
      for (const o of l.objects || []) {
        if (o.hidden) continue;
        const def = C.itemOf(o);
        if (!def?.optics) continue;
        const vals = frame.params?.[o.id] ? { ...C.valuesOf(o), ...frame.params[o.id] } : C.valuesOf(o);
        const { matrix, scale } = C.objectMatrix(o, l, { depth });
        for (const el of def.optics(vals, o) || []) {
          const p = C.place(el, matrix, scale);
          p.object = o.id;
          p.element ??= el.id;
          placed.push(p);
          if (p.type === 'screen' || p.type === 'meter') detectors.add(o.id);
        }
      }
    });

    assert.ok(detectors.size > 0, `${scene.id} etapa ${si + 1}: cena sem detector`);
    const res = C.trace(placed, {});
    const hits = res.hits.filter((h) => h.type === 'screen' || h.type === 'meter');
    const power = hits.reduce((s, h) => s + h.power, 0);
    const key = `${scene.id}:${si}`;

    if (EXTINCAO.has(key)) {
      assert.ok(power <= 1e-4, `${scene.id} etapa ${si + 1} (${frame.name}): esperava extinção, obteve ${power} mW`);
      console.log(`  ok  ${scene.id} [${si + 1}/${frames.length}] ${frame.name} → extinção (${power.toFixed(4)} mW)`);
    } else {
      assert.ok(
        power > 0,
        `${scene.id} etapa ${si + 1} (${frame.name}): nenhuma luz chegou ao detector (hits=${hits.length}, segments=${res.segments.length})`,
      );
      console.log(
        `  ok  ${scene.id} [${si + 1}/${frames.length}] ${frame.name} → ${power.toFixed(3)} mW (${hits.length} impactos)`,
      );
    }
    totalEtapas++;
  }
}

console.log(`Cenas de óptica OK (${cenas.length} cenas, ${totalEtapas} etapas)`);
