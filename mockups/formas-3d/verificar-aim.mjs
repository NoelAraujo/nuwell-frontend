// MEMÓRIA: não remover este import. Use ./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar-aim.mjs
// systemd-run limita Node; veja docs/TESTES-E-MEMORIA.md.
import '../../scripts/exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import * as A from './src/optics/aim.js';

const D = Math.PI / 180;
// R = Rz(−turn) Rx(lean) Ry(bank), como o motor.
function R(v, t, b, l = 0) {
  let [x, y, z] = v;
  [x, z] = [x * Math.cos(b * D) + z * Math.sin(b * D), -x * Math.sin(b * D) + z * Math.cos(b * D)];
  [y, z] = [y * Math.cos(l * D) - z * Math.sin(l * D), y * Math.sin(l * D) + z * Math.cos(l * D)];
  const a = -t * D;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z];
}
const close = (a, b, eps = 1e-6) =>
  assert.ok(
    a.every((c, i) => Math.abs(c - b[i]) < eps),
    `${a} ≠ ${b}`,
  );
// Pontaria: o eixo do kit chega à direção pedida, para normais +x e −x.
for (const k of [
  [1, 0, 0],
  [-1, 0, 0],
])
  for (const w of [
    [1, 0, 0],
    [0, 1, 0],
    [-0.3, 0.5, 0.4],
    [0.2, -0.9, -0.3],
  ]) {
    const n = Math.hypot(...w),
      want = w.map((c) => c / n),
      { turn, bank } = A.anglesForNormal(k, want);
    close(R(k, turn, bank), want);
  }
close(R([1, 0, 0], 33, 12), A.directionOf(33, 12));
close(A.toKit(R([1, 0, 0], 33, 12), 33, 12), [1, 0, 0]);
// Espelho: normal = bissetriz; o refletido sai rumo ao alvo.
const inc = [1, 0, 0],
  n = A.mirrorNormal(inc, [100, 0, 60], [100, 150, 60]);
close(n, [-Math.SQRT1_2, Math.SQRT1_2, 0]);
assert.ok(Math.abs(A.incidenceAngle(inc, n) - 45) < 1e-9);
// Encaixe: perpendicular ao feixe, escolhendo o lado que gira menos.
assert.equal(A.perpendicularTurn([1, 0, 0], 37), 0);
assert.equal(A.perpendicularTurn([0, 1, 0], 37), 90);
assert.equal(A.perpendicularTurn([1, 0, 0], 170), 180);
const seg = { a: [-400, 0, 60], b: [100, 0, 60], source: 's' };
const hit = A.snapToBeam([-50, 12, 70], [seg], 20);
close(hit.point, [-50, 0, 60]);
assert.equal(A.snapToBeam([-50, 25, 60], [seg], 20), null);
// Segmentos próprios: o que parte da peça sai; o que termina nela é prolongado.
const mine = A.usableSegments([seg, { a: [100, 0, 60], b: [100, 900, 60] }], [100, 0, 60], 'x');
assert.equal(mine.length, 1);
assert.ok(mine[0].b[0] >= 1000);
// Trecho livre mais longo, recortado à bancada.
const span = A.longestFreeSpan([seg, { a: [100, 0, 60], b: [100, 1400, 60] }]);
close(span.point, [-170 + 10, 0, 60], 31);
assert.ok(span.span >= 500 && span.span < 900);
assert.deepEqual(A.clipToBox([0, 0, 0], [0, 2000, 0]), [
  [0, 0, 0],
  [0, 440, 0],
]);
assert.equal(A.formatLength(45), '45 mm');
assert.equal(A.formatLength(455), '45,5 cm');
assert.equal(A.formatPower(4.8), '4,8 mW');
console.log('aim.js ok');
