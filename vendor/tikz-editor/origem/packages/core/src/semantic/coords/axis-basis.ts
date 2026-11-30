import { worldVector } from "../../coords/points.js";
import type { WorldVector } from "../../coords/points.js";
import { pt } from "../../coords/scalars.js";
import { PT_PER_CM } from "../../coords/source.js";
import { worldTransform } from "../../coords/transforms.js";
import type { WorldTransform } from "../../coords/transforms.js";
import { multiplyMatrix } from "../transform.js";

/** PGF's x/y vectors in canvas pt, independent of the coordinate CTM. */
export type AxisBasis = Readonly<{ x: WorldVector; y: WorldVector }>;
export type AxisBasisState = { basis: AxisBasis };
const DEFAULT_BASIS: AxisBasis = Object.freeze({
  x: Object.freeze(worldVector(pt(PT_PER_CM), pt(0))),
  y: Object.freeze(worldVector(pt(0), pt(PT_PER_CM)))
});
// --- Nuwell: sonda de eixos -------------------------------------------------
// O núcleo original só conhece x/y. Para recuperar a 3ª dimensão, a figura é
// avaliada mais de uma vez com vetores de base escolhidos por quem chama
// ("sonda"); enquanto a sonda está ativa, `x=`/`y=`/`z=` do fonte são ignorados.
export type NuwellAxisProbe = { x: [number, number]; y: [number, number]; z: [number, number] };
let nuwellProbe: { basis: AxisBasis; z: WorldVector } | null = null;
// Vetor z padrão do TikZ: (-3.85mm, -3.85mm).
const DEFAULT_Z: WorldVector = Object.freeze(worldVector(pt(-0.385 * PT_PER_CM), pt(-0.385 * PT_PER_CM)));
export function setNuwellAxisProbe(probe: NuwellAxisProbe | null): void {
  nuwellProbe = probe === null ? null : {
    basis: Object.freeze({
      x: Object.freeze(worldVector(pt(probe.x[0] * PT_PER_CM), pt(probe.x[1] * PT_PER_CM))),
      y: Object.freeze(worldVector(pt(probe.y[0] * PT_PER_CM), pt(probe.y[1] * PT_PER_CM)))
    }),
    z: Object.freeze(worldVector(pt(probe.z[0] * PT_PER_CM), pt(probe.z[1] * PT_PER_CM)))
  };
}
export function nuwellAxisProbeActive(): boolean { return nuwellProbe !== null; }
export function currentZVector(): WorldVector { return nuwellProbe?.z ?? DEFAULT_Z; }
export function defaultAxisBasis(): AxisBasis { return nuwellProbe?.basis ?? DEFAULT_BASIS; }

/** Source coordinates remain cm-equivalent pt; dimensional components skip the basis. */
export function coordinateTransform(
  transform: WorldTransform,
  basis: AxisBasis,
  scalarX = true,
  scalarY = true
): WorldTransform {
  if ((!scalarX || (basis.x.x === PT_PER_CM && basis.x.y === 0)) &&
      (!scalarY || (basis.y.x === 0 && basis.y.y === PT_PER_CM))) return transform;
  return multiplyMatrix(transform, worldTransform(
    scalarX ? basis.x.x / PT_PER_CM : 1,
    scalarX ? basis.x.y / PT_PER_CM : 0,
    scalarY ? basis.y.x / PT_PER_CM : 0,
    scalarY ? basis.y.y / PT_PER_CM : 1, 0, 0
  ));
}
