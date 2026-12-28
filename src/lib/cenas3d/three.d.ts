import * as T from 'three';
import { Vector3 } from 'three';

export { T };
export function roundedBox(
  width: number,
  height: number,
  depth: number,
  segments: number,
  radius: number,
): T.BufferGeometry;
export function vec(x?: number, y?: number, z?: number): Vector3;
