const createLayer = (name) => ({ uid: crypto.randomUUID(), name, items: [], visible: true, base: false });
// Vista: distância, rotação, inclinação, zoom, profundidades por camada e giro lateral opcional.
const editor = {
  layers: ['Superfície', 'Aquífero', 'Rocha'].map((name, map) => ({ ...createLayer(name), map, base: true })),
  layerIndex: 0,
  editing: false,
  tool: 'select',
  shapeId: null,
  view: [165, -36, 61, 100, 0, 0, 0],
  cameraProjection: null,
  solidId: null,
  markId: null,
  panel: 'style',
  drag: null,
  partIndex: -1,
  engine: null,
  timeline: null,
};
editor.layers[0].items = [
  [72, 217],
  [292, 108],
].map(([x, y], i) => ({ type: 'circle', id: 'pin' + i, color: '#ff5927', x: x - 12, y: y - 12, w: 24, h: 24 }));
const activeLayer = () => editor.layers[editor.layerIndex],
  selectedShape = () => activeLayer().items.find((i) => i.id === editor.shapeId);

// O bloqueio da camada vale para tudo que está nela.
const isLocked = (o, l) => !!(o?.locked || l?.locked);

export { activeLayer, createLayer, editor, isLocked, selectedShape };
