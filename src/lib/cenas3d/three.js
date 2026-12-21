import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Único ponto de contato das peças com o Three.js. No mockup offline, o build troca `three` pela cópia de vendor/.
const vec = (...args) => new T.Vector3(...args);

export { RoundedBoxGeometry, T, vec };
