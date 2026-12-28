import { defaultsOf, items } from './registro.js';

// Funções puras, sem DOM: o editor e a CLI (formas3d.mjs) montam cenas e validam valores do mesmo jeito.

/** Campos de um sólido novo. Os mesmos de makeSolid em objects/inspector.js. */
const solidBase = (x = 0, y = 0) => ({
  kind: 0,
  x,
  y,
  id: crypto.randomUUID(),
  name: 'Cubo',
  color: '#6960e8',
  lift: 0,
  size3: 80,
  turn: 0,
  lean: 0,
  material: 'matte',
});
/** Objeto de cena para uma peça do catálogo. Y cresce para o fundo, como no kit. */
function makeItem(id, { x = 0, y = 0, lift = 0, size, turn = 0, name, params, locked, color, desenho, imagem } = {}) {
  const def = items.get(id);
  if (!def) throw Error('Peça desconhecida: ' + id);
  return {
    ...solidBase(x, -y),
    fixture: id,
    name: name || def.name,
    color: color || def.color || '#41526d',
    size3: size ?? def.size ?? 80,
    lift,
    turn,
    params: { ...defaultsOf(def), ...params },
    ...(locked || def.locked ? { locked: true } : null),
    ...(desenho && { desenho }),
    ...(imagem && { imagem }),
  };
}
const layerBase = (name) => ({ uid: crypto.randomUUID(), name, items: [], visible: true, base: false });
/** Vista de uma etapa: [distância, giro, inclinação, zoom, profundidade de cada camada, (opcional: roll, panX, panY)]. */
const stepValues = ({ turn = -28, tilt = 64, zoom = 100, pan } = {}, layers = 1) => {
  const base = [0, turn, tilt, zoom, ...Array(layers).fill(0)];
  return pan ? base.concat([0, pan[0] || 0, pan[1] || 0]) : base;
};
/** Toda etapa define os parâmetros que alguma outra altera. Assim, voltar também desfaz a mudança. */
function fillStepParams(frames, objects) {
  const touched = new Set(frames.flatMap((f) => Object.keys(f.params || {})));
  if (!touched.size) return;
  for (const f of frames) {
    // Na ordem das peças, que é a da montagem personalizada.
    const params = {};
    for (const o of objects) if (touched.has(o.id)) params[o.id] = f.params?.[o.id] ?? { ...o.params };
    const resto = Object.entries(f.params || {}).filter(([id]) => !(id in params));
    f.params = { ...params, ...Object.fromEntries(resto) };
  }
}
/** Cena pronta no formato salvo: { layers, index, steps }. Veja src/catalog/LEIA.md. */
function sceneData(scene) {
  const l = layerBase(scene.name);
  l.scene = scene.name;
  l.objects = [];
  l.marks = [];
  const frames = [];
  const anchor = (o, [x, y, z]) => ({ object: o.id, point: [x / 80, y / 80, z / 80] });
  scene.build({
    part(id, opts) {
      const o = makeItem(id, opts);
      l.objects.push(o);
      return o;
    },
    pin(text, o, at, [dx, dy] = [0, -60], color = '#4053bb', steps = null) {
      l.marks.push({
        id: crypto.randomUUID(),
        type: 'pin',
        text,
        anchors: [anchor(o, at)],
        dx,
        dy,
        color,
        ...(steps ? { steps } : null),
      });
    },
    beam(stops, color = '#ff233f', animate = true) {
      const anchors = stops.map(([o, at]) => anchor(o, at));
      l.marks.push({ id: crypto.randomUUID(), type: 'beam', color, animate, anchors });
    },
    /** Movimento entre duas peças. Cada ponta é a peça ou `[peça, [x, y, z]]`; sem ponto, vale o centro da base. */
    flow(
      de,
      para,
      { efeito = 'caminho', largura = 44, densidade = 60, velocidade = 4, idaEVolta = false, cor = '#4053bb' } = {},
    ) {
      const ponta = (p) => anchor(...(Array.isArray(p) ? p : [p, [0, 0, 0]]));
      l.marks.push({
        id: crypto.randomUUID(),
        type: 'flow',
        color: cor,
        anchors: [ponta(de), ponta(para)],
        efeito,
        largura,
        densidade,
        velocidade,
        idaEVolta,
      });
    },
    step(name, view = {}, changes = [], meta = null) {
      const values = stepValues(view);
      const params = Object.fromEntries(changes.map(([o, next]) => [o.id, { ...o.params, ...next }]));
      const info = typeof meta === 'string' ? { note: meta } : meta || {};
      const focus = info.focus?.length ? info.focus.map((o) => (typeof o === 'string' ? o : o.id)) : null;
      frames.push({
        name,
        values,
        initial: values.slice(),
        params,
        ...(info.note ? { note: info.note } : null),
        ...(info.badge ? { badge: info.badge } : null),
        ...(info.phase ? { phase: info.phase } : null),
        ...(focus ? { focus } : null),
      });
    },
  });
  fillStepParams(frames, l.objects);
  return { layers: [l], index: 0, steps: { frames, current: 0 } };
}

const plain = (text) => String(text).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const flags = {
  sim: true,
  s: true,
  true: true,
  1: true,
  liga: true,
  nao: false,
  n: false,
  false: false,
  0: false,
  desliga: false,
};
/**
 * Converte e valida um valor digitado para o parâmetro `p` de uma peça.
 * Aceita vírgula decimal, sim/não e o id ou o texto de uma opção. Lança um erro explicativo.
 */
function parseValue(p, raw) {
  const text = String(raw).trim();
  if (p.options) {
    const hit = p.options.find(
      ([id, label]) => id === text || plain(id) === plain(text) || plain(label) === plain(text),
    );
    if (!hit) throw Error(`${p.key}: use ${p.options.map(([id]) => id).join(', ')}`);
    return hit[0];
  }
  if (typeof p.value === 'boolean') {
    if (!(plain(text) in flags)) throw Error(`${p.key}: use sim ou não`);
    return flags[plain(text)];
  }
  if (p.min == null) {
    if (text.length > (p.max ?? 40)) throw Error(`${p.key}: até ${p.max ?? 40} caracteres`);
    return text;
  }
  const value = Number(text.replace(',', '.'));
  if (!Number.isFinite(value)) throw Error(`${p.key}: número esperado, recebido "${text}"`);
  if (value < p.min || value > p.max)
    throw Error(`${p.key}: fora da faixa ${p.min} a ${p.max}${p.unit ? ' ' + p.unit : ''}`);
  if (p.step === 1 && !Number.isInteger(value)) throw Error(`${p.key}: número inteiro esperado`);
  return value;
}

export { fillStepParams, layerBase, makeItem, parseValue, plain, sceneData, solidBase, stepValues };
