import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Único ponto de contato das peças com o Three.js. No mockup offline, o build troca `three` pela cópia de vendor/.
const vec = (...args) => new T.Vector3(...args);

// Arredondar a caixa é o passo mais caro da montagem, e as mesmas medidas se repetem (pinos, teclas, furos).
const boxes = new Map();
const BOX_LIMIT = 400;

/** Caixa arredondada: cópia própria (o chamador pode mover, girar e descartar) de um molde calculado uma vez. */
function roundedBox(width, height, depth, segments, radius) {
  const key = `${width},${height},${depth},${segments},${radius}`;
  let mold = boxes.get(key);
  if (!mold) {
    mold = new RoundedBoxGeometry(width, height, depth, segments, radius);
    if (boxes.size >= BOX_LIMIT) boxes.delete(boxes.keys().next().value);
    boxes.set(key, mold);
  }
  // Não usa mold.clone(): o construtor da RoundedBoxGeometry calcularia outra caixa antes de copiar.
  const copy = new T.BufferGeometry().copy(mold);
  copy.type = mold.type;
  copy.parameters = { ...mold.parameters };
  return copy;
}

export { roundedBox, T, vec };
