// Entrada usada pela CLI formas3d.mjs, empacotada para Node. Não pode tocar no DOM ao carregar.
export { defaultsOf, itemOf, items, subjects, valuesOf } from './index.js';
export { fillStepParams, layerBase, makeItem, parseValue, plain, sceneData, stepValues } from './data.js';
export { num } from './kit.js';
// O traçado é puro (sem DOM nem Three.js): a CLI usa os mesmos arquivos do editor.
export { objectMatrix, place } from '../optics/space.js';
export { trace } from '../optics/trace.js';
export { buildPiece, createSim } from '../circuits/sim.js';
export { desenharEsquema, montarEsquema } from '../circuits/esquema.js';
