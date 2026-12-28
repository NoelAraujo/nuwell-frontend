#!/usr/bin/env node
// CLI do estúdio de formas 3D. Lê e grava cenas .json com as mesmas definições de peça do editor.
// Ajuda: node mockups/formas-3d/formas3d.mjs ajuda
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { carregarCatalogo } from './empacotar.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');

const C = await carregarCatalogo().catch((e) => {
  console.error('Não foi possível carregar o catálogo: ' + e.message);
  process.exit(1);
});

/** Campos do objeto editáveis pela CLI, com os mesmos limites do painel de propriedades. */
const fields = {
  nome: { key: 'name', label: 'Nome', value: '', max: 36 },
  x: { key: 'x', label: 'Posição X', min: -450, max: 450, value: 0 },
  y: { key: 'y', label: 'Posição Y', min: -450, max: 450, value: 0 },
  altura: { key: 'lift', label: 'Elevação', min: -250, max: 500, value: 0 },
  tamanho: { key: 'size3', label: 'Tamanho', min: 8, max: 500, value: 80 },
  giro: { key: 'turn', label: 'Rotação (°)', min: -180, max: 180, value: 0 },
  inclinacao: { key: 'lean', label: 'Inclinação X (°)', min: -180, max: 180, value: 0 },
  'inclinacao-y': { key: 'bank', label: 'Inclinação Y (°)', min: -180, max: 180, value: 0 },
  cor: { key: 'color', label: 'Cor (#rrggbb)', value: '', max: 7 },
  material: {
    key: 'material',
    label: 'Material',
    options: [
      ['matte', 'Fosco'],
      ['metal', 'Metálico'],
      ['neon', 'Luminoso'],
    ],
    value: 'matte',
  },
  bloqueado: { key: 'locked', label: 'Bloqueado', value: false },
  oculto: { key: 'hidden', label: 'Oculto', value: false },
  animar: { key: 'paused', label: 'Animar', value: true, invert: true },
  'giro-automatico': { key: 'spin', label: 'Giro automático', value: false },
};
const view = { giro: [1, -180, 180], inclinacao: [2, -90, 90], zoom: [3, 40, 180] };

class Falha extends Error {}
const fail = (text) => {
  throw new Falha(text);
};
/** Validação compartilhada com o editor; o erro vira mensagem para quem digitou. */
function valueOf(p, raw) {
  try {
    return C.parseValue(p, raw);
  } catch (e) {
    fail(e.message);
  }
}

// ---------- Arquivo de cena ----------
const jsonPath = (file) => (file.endsWith('.json') ? file : file + '.json');
function load(file) {
  const path = jsonPath(file);
  if (!existsSync(path)) fail(`Não encontrei ${path}. Crie com: formas3d.mjs nova ${file} --cena ID`);
  let data;
  try {
    data = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    fail(`${path} não é JSON válido: ${e.message}`);
  }
  const problems = check(data);
  if (problems.length) fail(`${path} tem problemas:\n- ` + problems.join('\n- '));
  return data;
}
/** Grava o .json e o .js que o editor abre com index.html?cena=caminho. */
function save(file, data) {
  const problems = check(data);
  if (problems.length) fail('Cena inválida, nada foi gravado:\n- ' + problems.join('\n- '));
  const path = jsonPath(file),
    text = JSON.stringify(data, null, 1);
  writeFileSync(path, text + '\n');
  writeFileSync(
    path.replace(/\.json$/, '.js'),
    '// Gerado por formas3d.mjs. Edite o .json.\nwindow.formas3dCena = ' + text + ';\n',
  );
  return path;
}
function check(data) {
  const out = [];
  if (!Array.isArray(data?.layers) || !data.layers.length) return ['falta a lista de camadas'];
  const frames = data.steps?.frames;
  if (!Array.isArray(frames) || !frames.length) out.push('falta ao menos uma etapa');
  const ids = new Set();
  for (const l of data.layers)
    for (const o of l.objects || []) {
      if (ids.has(o.id)) out.push('id repetido: ' + o.id);
      ids.add(o.id);
      const def = C.itemOf(o);
      if (o.fixture && !def && !['table', 'laser', 'lens', 'mirror', 'screen'].includes(o.fixture))
        out.push(`${o.name}: peça desconhecida ${o.fixture}`);
      if (def)
        for (const p of def.params || [])
          if (o.params && p.key in o.params)
            try {
              C.parseValue(p, o.params[p.key]); // em check(), o erro vira item da lista
            } catch (e) {
              out.push(`${o.name}: ${e.message}`);
            }
    }
  for (const [i, f] of (frames || []).entries()) {
    if (!Array.isArray(f.values) || f.values.length < 4) out.push(`etapa ${i + 1}: vista incompleta`);
    for (const id of Object.keys(f.params || {}))
      if (!ids.has(id)) out.push(`etapa ${i + 1}: objeto inexistente ${id}`);
  }
  return out;
}
const objectsOf = (data) => data.layers.flatMap((l, layer) => (l.objects || []).map((o) => ({ o, l, layer })));
/** Objeto por número da listagem, nome ou início do id. */
function find(data, ref) {
  const list = objectsOf(data);
  if (/^\d+$/.test(ref)) return list[ref - 1] || fail(`Não há objeto ${ref}. Use: formas3d.mjs listar ARQUIVO`);
  const named = list.filter(({ o }) => C.plain(o.name) === C.plain(ref));
  if (named.length === 1) return named[0];
  if (named.length > 1) fail(`Há ${named.length} objetos chamados "${ref}". Use o número da listagem.`);
  const byId = list.filter(({ o }) => o.id.startsWith(ref));
  if (byId.length === 1 && ref.length >= 4) return byId[0];
  fail(`Objeto "${ref}" não encontrado. Use: formas3d.mjs listar ARQUIVO`);
}
function stepOf(data, ref) {
  const n = Number(ref);
  const frames = data.steps.frames;
  if (Number.isInteger(n) && frames[n - 1]) return n - 1;
  const i = frames.findIndex((f) => C.plain(f.name) === C.plain(ref));
  return i >= 0
    ? i
    : fail(`Etapa "${ref}" não existe. Há ${frames.length}: ${frames.map((f, i) => i + 1 + ' ' + f.name).join(', ')}`);
}

// ---------- Luz ----------
/** Valores de uma peça na etapa (ou os do objeto, sem etapa). */
const valuesAt = (data, o, step) =>
  step != null && data.steps.frames[step].params?.[o.id]
    ? { ...C.valuesOf(o), ...data.steps.frames[step].params[o.id] }
    : C.valuesOf(o);
/**
 * Traça a luz da cena com o mesmo código do editor (kit → lab por objectMatrix + place).
 * Devolve { result, lights: Map(id → { hits }), placed, names } ou null se a cena não tem óptica.
 */
function lightOf(data, step) {
  const list = objectsOf(data).filter(({ o }) => C.itemOf(o)?.optics && !o.hidden);
  if (!list.length) return null;
  const placed = [],
    lights = new Map(),
    names = new Map();
  for (const { o, l, layer } of objectsOf(data)) names.set(o.id, o.name);
  for (const { o, l, layer } of list) {
    if (l.visible === false) continue;
    // Mesma profundidade de renderEditor: camadas centradas, afastadas por (distância + 12).
    const view = data.steps.frames[step ?? data.steps.current ?? 0].values;
    const depth = ((data.layers.length - 1) / 2 - layer) * ((view[0] ?? 0) + 12) + (view[4 + layer] ?? 0);
    const { matrix, scale } = C.objectMatrix(o, l, { depth });
    for (const el of C.itemOf(o).optics(valuesAt(data, o, step), o) || []) {
      const p = C.place(el, matrix, scale);
      p.object = o.id;
      p.element ??= el.id;
      placed.push(p);
    }
  }
  const result = C.trace(placed, {});
  for (const { o } of list) lights.set(o.id, { hits: {} });
  for (const h of result.hits) {
    const bucket = lights.get(h.object)?.hits;
    if (bucket && h.element != null) (bucket[h.element] ??= []).push(h);
  }
  return { result, lights, placed, names };
}
const verbs = {
  emit: 'emite',
  reflect: 'reflete',
  refract: 'refrata',
  transmit: 'transmite',
  split: 'divide',
  diffract: 'difrata',
  polarize: 'polariza',
  absorb: 'absorve',
  tir: 'reflexão total',
  escape: 'segue até o infinito',
};
/** Caminho de cada fonte: "Laser (633 nm, 5 mW) → Espelho: reflete, θ = 45°, 150 mm, 4,9 mW → …". */
function describePath(path, names) {
  return path
    .map((e, i) => {
      const name = names.get(e.object) || e.object;
      if (!i) return `${name} (${C.num(e.wavelength, 4)} nm, ${C.num(e.power, 3)} mW)`;
      const parts = [verbs[e.event] || e.event];
      if (e.angle != null && e.event !== 'escape')
        parts.push(`θ = ${C.num(Math.abs(e.angle) < 0.005 ? 0 : e.angle, 3)}°`);
      parts.push(`${C.num(e.distance, 4)} mm`, `${C.num(e.power, 3)} mW`);
      return `${name}: ${parts.join(', ')}`;
    })
    .join(' → ');
}
const detects = (o) =>
  C.itemOf(o)
    ?.optics?.(C.valuesOf(o), o)
    .some((el) => el.type === 'screen' || el.type === 'meter');

// ---------- Circuito ----------
/**
 * Resolve o circuito da cena com o mesmo código do editor. Contínuo: ponto de operação (ou `tempo` segundos a partir
 * do zero); com fonte alternada ou peça digital: transitório, medindo tensão eficaz e de pico.
 * Devolve null se a cena não tem peças de circuito.
 */
function circuitOf(data, step, seconds) {
  const view = data.steps.frames[step ?? data.steps.current ?? 0].values;
  const pieces = [];
  for (const { o, l, layer } of objectsOf(data)) {
    const def = C.itemOf(o);
    if (!def?.circuit || o.hidden || l.visible === false) continue;
    const depth = ((data.layers.length - 1) / 2 - layer) * ((view[0] ?? 0) + 12) + (view[4 + layer] ?? 0);
    const values = valuesAt(data, o, step);
    const piece = C.buildPiece(o.id, def, values, o, C.objectMatrix(o, l, { depth }).matrix);
    // Tipo, nome e valores são usados pelo comando `esquema`.
    if (piece) pieces.push(Object.assign(piece, { type: o.fixture, name: o.name, defName: def.name, values }));
  }
  if (!pieces.length) return null;
  const sim = C.createSim();
  sim.load(pieces);
  if (sim.error) fail('Não foi possível montar o circuito: ' + sim.error);
  if (!sim.circuit) return { sim, pieces, mode: 'vazio' };
  const digital = sim.netlist.elements.some((e) => ['TIMER555', 'GATE', 'FF', 'COUNTER'].includes(e.type));
  if (seconds == null && !sim.fmax && !digital) {
    sim.dc();
    return { sim, pieces, mode: 'dc' };
  }
  const total = seconds ?? (sim.fmax ? 10 / sim.fmax : 2);
  const count = 2000,
    half = count / 2,
    measured = new Map(),
    elements = new Map(); // chave → corrente eficaz² e potência média
  for (let n = 0; n < count; n++) {
    sim.advance(total / count);
    // Eficaz e pico da segunda metade, depois do transitório de partida.
    if (n < half) continue;
    for (const net of new Set(Object.values(sim.netlist.nets))) {
      const v = sim.circuit.voltage(net),
        m = measured.get(net) || { square: 0, peak: 0 };
      m.square += (v * v) / half;
      m.peak = Math.max(m.peak, Math.abs(v));
      measured.set(net, m);
    }
    for (const { key } of sim.netlist.elements) {
      const i = sim.circuit.current(key),
        e = elements.get(key) || { square: 0, power: 0 };
      e.square += (i * i) / half;
      e.power += sim.circuit.power(key) / half;
      elements.set(key, e);
    }
  }
  return { sim, pieces, mode: 'tran', total, measured, elements };
}

// ---------- Texto ----------
const describe = (p) =>
  p.options
    ? p.options.map(([id, label]) => (id === label ? id : `${id} (${label})`)).join(' | ')
    : typeof p.value === 'boolean'
      ? 'sim | não'
      : p.min == null
        ? `texto até ${p.max ?? 40}`
        : `${p.min} a ${p.max}${p.unit ? ' ' + p.unit : ''}${p.step ? ', passo ' + p.step : ''}`;
const shown = (v) => (typeof v === 'boolean' ? (v ? 'sim' : 'não') : typeof v === 'number' ? C.num(v, 6) : String(v));
function results(def, values, light) {
  const lines = (def.readings?.(values, light) || []).map(([k, v]) => `  ${k}: ${v}`);
  const model = typeof def.model === 'function' ? def.model(values) : def.model;
  return lines.join('\n') + (model ? '\n  Modelo: ' + model : '');
}
function printObject({ o }, data, step) {
  const def = C.itemOf(o);
  console.log(`${o.name}  [${o.fixture || 'forma'} · id ${o.id.slice(0, 8)}]`);
  for (const [name, f] of Object.entries(fields)) {
    if (name === 'material' && o.fixture) continue;
    const raw = o[f.key] ?? f.value;
    console.log(`  ${name} = ${shown(f.invert ? !raw : raw)}`);
  }
  if (!def) return;
  const steps = data.steps.frames;
  const values =
    step != null && steps[step].params?.[o.id] ? { ...C.valuesOf(o), ...steps[step].params[o.id] } : C.valuesOf(o);
  console.log(step != null ? `Parâmetros na etapa ${step + 1} (${steps[step].name}):` : 'Parâmetros:');
  for (const p of def.params || []) {
    const per = steps.filter((f) => f.params?.[o.id]).map((f) => shown(f.params[o.id][p.key]));
    const varies = new Set(per).size > 1 ? `   etapas: ${per.join(' → ')}` : '';
    console.log(
      `  ${p.key} = ${shown(values[p.key])}${p.unit ? ' ' + p.unit : ''}   (${p.label}; ${describe(p)})${varies}`,
    );
  }
  const text = results(def, values, lightOf(data, step)?.lights.get(o.id));
  if (text.trim()) console.log('Resultados:\n' + text);
}

// ---------- Argumentos ----------
function parse(argv) {
  const pos = [],
    opts = {},
    sets = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      opts[k] = v ?? (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true);
    } else if (/^[\w.-]+=/.test(a)) sets.push([a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)]);
    else pos.push(a);
  }
  return { pos, opts, sets };
}
const need = (value, usage) => value ?? fail('Uso: formas3d.mjs ' + usage);

/** Aplica chave=valor em um objeto. Sem etapa, vale para o objeto e para todas as etapas que guardam o parâmetro. */
function apply(data, entry, sets, step) {
  const { o } = entry,
    def = C.itemOf(o),
    changed = [];
  for (const [rawKey, raw] of sets) {
    const [scope, name] = rawKey.includes('.') ? rawKey.split('.', 2) : [null, rawKey];
    const param = def?.params?.find((p) => p.key === name || C.plain(p.key) === C.plain(name));
    const field = fields[C.plain(name)];
    if (param && field && !scope)
      fail(`"${name}" é parâmetro e campo do objeto. Use parametro.${name} ou objeto.${name}.`);
    if (param && scope !== 'objeto') {
      const value = valueOf(param, raw);
      const frames = data.steps.frames;
      if (step != null) {
        (frames[step].params ??= {})[o.id] = { ...C.valuesOf(o), ...frames[step].params?.[o.id], [param.key]: value };
        C.fillStepParams(
          frames,
          objectsOf(data).map((e) => e.o),
        );
      } else {
        o.params = { ...C.valuesOf(o), [param.key]: value };
        for (const f of frames) if (f.params?.[o.id]) f.params[o.id][param.key] = value;
      }
      changed.push(`${param.key} = ${shown(value)}${param.unit ? ' ' + param.unit : ''}`);
      continue;
    }
    if (!field || scope === 'parametro')
      fail(
        `"${name}" não existe em ${o.name}. Campos: ${Object.keys(fields).join(', ')}` +
          (def?.params?.length ? `. Parâmetros: ${def.params.map((p) => p.key).join(', ')}` : ''),
      );
    if (step != null) fail(`--etapa vale só para parâmetros da peça; "${name}" é do objeto e vale em todas as etapas.`);
    let value;
    if (name === 'cor') {
      if (!/^#[0-9a-f]{6}$/i.test(raw)) fail('cor: use #rrggbb, por exemplo #e0433f');
      value = raw.toLowerCase();
    } else {
      value = valueOf({ ...field, key: name }, raw);
      if (name === 'material' && o.fixture) fail('material: só para formas simples');
    }
    o[field.key] = field.invert ? !value : value;
    changed.push(`${name} = ${shown(value)}`);
  }
  return changed;
}

// ---------- Comandos ----------
const commands = {
  catalogo({ pos }) {
    const only = pos[0] && C.plain(pos[0]);
    for (const s of C.subjects) {
      if (only && only !== s.id && only !== C.plain(s.name)) continue;
      console.log(`\n${s.name} (${s.id})`);
      for (const g of s.groups) console.log(`  ${g.name}: ` + g.parts.map((p) => `${p.id} (${p.name})`).join(', '));
      if (s.scenes.length) console.log('  Cenas prontas: ' + s.scenes.map((c) => `${c.id} (${c.name})`).join(', '));
    }
  },
  peca({ pos }) {
    const id = need(pos[0], 'peca ID');
    const def = C.items.get(id) || fail(`Peça ${id} não existe. Veja: formas3d.mjs catalogo`);
    console.log(`${def.name} (${def.id})${def.words ? '\n  Busca: ' + def.words : ''}`);
    console.log('Parâmetros:');
    for (const p of def.params || [])
      console.log(`  ${p.key} = ${shown(p.value)}${p.unit ? ' ' + p.unit : ''}   (${p.label}; ${describe(p)})`);
    console.log('Campos do objeto: ' + Object.keys(fields).join(', '));
    const text = results(def, C.defaultsOf(def));
    if (text.trim()) console.log('Resultados no padrão:\n' + text);
  },
  nova({ pos, opts }) {
    const file = need(pos[0], 'nova ARQUIVO [--cena ID | --titulo TEXTO] [--forcar]');
    if (existsSync(jsonPath(file)) && !opts.forcar) fail(`${jsonPath(file)} já existe. Use --forcar para substituir.`);
    let data;
    if (opts.cena) {
      const scene = C.subjects.flatMap((s) => s.scenes).find((c) => c.id === opts.cena);
      if (!scene) fail(`Cena ${opts.cena} não existe. Veja: formas3d.mjs catalogo`);
      data = C.sceneData(scene);
    } else {
      const l = {
        ...C.layerBase(typeof opts.titulo === 'string' ? opts.titulo : 'Minha cena'),
        objects: [],
        marks: [],
      };
      l.scene = l.name;
      const values = C.stepValues({ zoom: 135 });
      data = {
        layers: [l],
        index: 0,
        steps: { frames: [{ name: 'Vista', values, initial: values.slice(), params: {} }], current: 0 },
      };
    }
    console.log('Gravado ' + save(file, data) + opener(file));
  },
  listar({ pos }) {
    const file = need(pos[0], 'listar ARQUIVO');
    const data = load(file);
    const light = lightOf(data, null);
    console.log(data.layers.map((l) => l.scene || l.name).find(Boolean));
    objectsOf(data).forEach(({ o, l }, i) => {
      const def = C.itemOf(o);
      const flags = [o.locked && 'bloqueado', o.hidden && 'oculto'].filter(Boolean).join(', ');
      const main = def?.readings?.(C.valuesOf(o), light?.lights.get(o.id))?.[0];
      console.log(
        `  ${i + 1}. ${o.name} [${o.fixture || 'forma'}]${data.layers.length > 1 ? ' em ' + l.name : ''}${flags ? ' · ' + flags : ''}${main ? ` · ${main[0]}: ${main[1]}` : ''}`,
      );
    });
    console.log('Etapas:');
    data.steps.frames.forEach((f, i) => {
      const [, giro, inclinacao, zoom] = f.values;
      const n = Object.keys(f.params || {}).length;
      console.log(
        `  ${i + 1}. ${f.name} · giro ${C.num(giro)}°, inclinação ${C.num(inclinacao)}°, zoom ${C.num(zoom)}${n ? ` · valores de ${n} objeto(s)` : ''}`,
      );
    });
  },
  ler({ pos, opts }) {
    const usage = 'ler ARQUIVO OBJETO [--etapa N]';
    const data = load(need(pos[0], usage));
    printObject(find(data, need(pos[1], usage)), data, opts.etapa != null ? stepOf(data, opts.etapa) : null);
  },
  alterar({ pos, opts, sets }) {
    const usage = 'alterar ARQUIVO OBJETO chave=valor ... [--etapa N]';
    const file = need(pos[0], usage);
    const data = load(file),
      entry = find(data, need(pos[1], usage));
    if (!sets.length) fail('Nada para alterar. Uso: formas3d.mjs ' + usage);
    const step = opts.etapa != null ? stepOf(data, opts.etapa) : null;
    const changed = apply(data, entry, sets, step);
    save(file, data);
    console.log(`${entry.o.name}${step != null ? ` (etapa ${step + 1})` : ''}: ${changed.join(', ')}`);
    const def = C.itemOf(entry.o);
    if (def) {
      const f = step != null ? data.steps.frames[step].params?.[entry.o.id] : null;
      const text = results(def, { ...C.valuesOf(entry.o), ...f }, lightOf(data, step)?.lights.get(entry.o.id));
      if (text.trim()) console.log(text);
    }
  },
  feixe({ pos, opts }) {
    const usage = 'feixe ARQUIVO [--etapa N]';
    const data = load(need(pos[0], usage));
    const step = opts.etapa != null ? stepOf(data, opts.etapa) : null;
    const light = lightOf(data, step);
    if (!light) fail('A cena não tem peças de óptica. Veja: formas3d.mjs catalogo optica');
    const { result, names } = light;
    console.log(step != null ? `Etapa ${step + 1} (${data.steps.frames[step].name})` : 'Cena');
    const paths = Object.entries(result.paths);
    if (!paths.length) console.log('Nenhuma fonte ligada.');
    for (const [, path] of paths) console.log('  ' + describePath(path, names));
    console.log(`${result.segments.length} segmentos, ${result.hits.length} impactos.`);
    for (const { o } of objectsOf(data)) {
      if (!detects(o)) continue;
      const text = results(C.itemOf(o), valuesAt(data, o, step), light.lights.get(o.id));
      console.log(`${o.name}:` + (text.trim() ? '\n' + text : ' sem leituras'));
    }
  },
  circuito({ pos, opts }) {
    const usage = 'circuito ARQUIVO [--etapa N] [--tempo SEGUNDOS]';
    const data = load(need(pos[0], usage));
    const step = opts.etapa != null ? stepOf(data, opts.etapa) : null;
    const seconds = opts.tempo != null ? valueOf({ key: 'tempo', min: 1e-9, max: 100, value: 1 }, opts.tempo) : null;
    const run = circuitOf(data, step, seconds);
    if (!run) fail('A cena não tem peças de eletrônica. Veja: formas3d.mjs catalogo eletronica');
    const { sim, pieces, mode, measured, elements, total } = run;
    console.log(step != null ? `Etapa ${step + 1} (${data.steps.frames[step].name})` : 'Cena');
    if (mode === 'vazio') return console.log('Nenhum elemento elétrico.');
    console.log(
      mode === 'dc'
        ? 'Ponto de operação em corrente contínua.'
        : `Transitório: valores em t = ${C.num(total, 3)} s a partir do repouso; eficaz e pico na segunda metade.`,
    );
    const names = new Map(objectsOf(data).map(({ o }) => [o.id, o.name]));
    // Nomes repetidos recebem o número do objeto na listagem.
    const all = objectsOf(data).map(({ o }) => o.name);
    objectsOf(data).forEach(({ o }, i) => {
      if (all.filter((n) => n === o.name).length > 1) names.set(o.id, `${o.name} #${i + 1}`);
    });
    const nets = new Map();
    for (const p of pieces)
      for (const terminal of Object.keys(p.terminals)) {
        const net = sim.netlist.nets[`${p.id}.${terminal}`];
        if (!nets.has(net)) nets.set(net, []);
        nets.get(net).push(`${names.get(p.id)}.${terminal}`);
      }
    // Fugas numéricas do solver aparecem como zero.
    const clean = (x) => (Math.abs(x) < 1e-8 ? 0 : x);
    console.log('Nós:');
    [...nets].forEach(([net, members], i) => {
      const m = measured?.get(net);
      console.log(
        `  N${i + 1} = ${C.num(sim.circuit.voltage(net), 4)} V${m ? ` (eficaz ${C.num(Math.sqrt(m.square), 3)}, pico ${C.num(m.peak, 3)})` : ''} · ` +
          members.join(', ') +
          (members.length === 1 ? '  [solto]' : ''),
      );
    });
    console.log('Elementos:');
    const burnt = new Set(sim.burnt);
    // No transitório: corrente agora, corrente eficaz e potência média da segunda metade.
    const amps = (key) => {
      const rms = elements?.get(key) ? `, eficaz ${C.num(clean(Math.sqrt(elements.get(key).square)) * 1000, 4)} mA` : '';
      return `I = ${C.num(clean(sim.circuit.current(key)) * 1000, 4)} mA${rms}`;
    };
    for (const p of pieces) {
      if (p.wire) continue;
      for (const el of p.elements) {
        const key = `${p.id}:${el.id}`,
          power = elements?.get(key)?.power ?? sim.circuit.power(key);
        console.log(
          `  ${names.get(p.id)} · ${el.id} (${el.type}): ${amps(key)}, P = ${C.num(clean(power) * 1000, 4)} mW${burnt.has(key) ? '  QUEIMADO' : ''}`,
        );
      }
    }
    const wires = pieces.filter((p) => p.wire);
    if (wires.length) console.log('Fios:');
    for (const p of wires) console.log(`  ${names.get(p.id)}: ${amps(`${p.id}:${p.elements[0]?.id}`)}`);
    let header = false;
    for (const { o } of objectsOf(data)) {
      const def = C.itemOf(o),
        state = sim.stateOf(o.id);
      if (!def?.circuit || !def.readings || !state?.linked) continue;
      if (!header) console.log('Leituras:');
      header = true;
      for (const [name, value] of def.readings(valuesAt(data, o, step), state))
        console.log(`  ${names.get(o.id)} · ${name}: ${value}`);
    }
    const warn = { short: 'curto ou fonte no limite de corrente', open: 'fonte de corrente sem carga', unstable: 'não convergiu', floating: 'há nós sem caminho ao terra' };
    for (const type of new Set(sim.warnings.map((w) => w.type))) console.log('Aviso: ' + (warn[type] || type));
  },
  esquema({ pos, opts }) {
    const usage = 'esquema ARQUIVO [--saida ARQUIVO.svg] [--etapa N] [--valores] [--tema claro|escuro] [--tempo S]';
    const data = load(need(pos[0], usage));
    const step = opts.etapa != null ? stepOf(data, opts.etapa) : null;
    const seconds = opts.tempo != null ? valueOf({ key: 'tempo', min: 1e-9, max: 100, value: 1 }, opts.tempo) : null;
    const tema = opts.tema ?? 'claro';
    if (!['claro', 'escuro'].includes(tema)) fail('--tema aceita claro ou escuro');
    const run = circuitOf(data, step, seconds);
    if (!run) fail('A cena não tem peças de eletrônica. Veja: formas3d.mjs catalogo eletronica');
    const { sim, pieces } = run;
    for (const p of pieces) if (p.type === 'elx-rele') p.state = sim.stateOf(p.id);
    const model = C.montarEsquema(pieces);
    const svg = C.desenharEsquema(model, {
      tema,
      valores: opts.valores ? (id) => sim.stateOf(id) : null,
      titulo: jsonPath(pos[0]).replace(/^.*[\\/]|\.json$/g, ''),
    });
    const target = typeof opts.saida === 'string' ? opts.saida : jsonPath(pos[0]).replace(/\.json$/, '.svg');
    writeFileSync(target, svg + '\n');
    console.log(`Diagrama ${target}: ${model.units.length} símbolos.`);
  },
  adicionar({ pos, opts, sets }) {
    const usage = 'adicionar ARQUIVO PECA [chave=valor ...]';
    const file = need(pos[0], usage),
      id = need(pos[1], usage);
    const data = load(file);
    if (!C.items.get(id)) fail(`Peça ${id} não existe. Veja: formas3d.mjs catalogo`);
    const layer = data.layers[opts.camada ? Number(opts.camada) - 1 : (data.index ?? 0)] || fail('Camada inexistente');
    const count = (layer.objects ??= []).length;
    const o = C.makeItem(id, { x: [0, -130, 130, -260, 260][count % 5], y: count >= 5 ? -110 : 0 });
    layer.objects.push(o);
    const entry = { o, l: layer };
    const changed = sets.length ? apply(data, entry, sets, null) : [];
    save(file, data);
    console.log(
      `Adicionado ${o.name} como objeto ${objectsOf(data).findIndex((e) => e.o === o) + 1}${changed.length ? ': ' + changed.join(', ') : ''}`,
    );
  },
  remover({ pos }) {
    const usage = 'remover ARQUIVO OBJETO';
    const file = need(pos[0], usage);
    const data = load(file),
      { o, l } = find(data, need(pos[1], usage));
    if (o.locked) fail(`${o.name} está bloqueado. Antes: formas3d.mjs alterar ${file} "${o.name}" bloqueado=não`);
    l.objects = l.objects.filter((x) => x !== o);
    // Marcações presas ao objeto somem com ele, como no editor.
    for (const layer of data.layers)
      layer.marks = (layer.marks || []).filter((m) => !m.anchors?.some((a) => a.object === o.id));
    for (const f of data.steps.frames) delete f.params?.[o.id];
    save(file, data);
    console.log('Removido ' + o.name);
  },
  etapa({ pos, opts }) {
    const usage =
      'etapa ARQUIVO (listar | adicionar NOME | alterar N | remover N) [--nome --giro --inclinacao --zoom --depois N]';
    const file = need(pos[0], usage),
      action = need(pos[1], usage);
    const data = load(file),
      frames = data.steps.frames;
    const camera = (f) => {
      for (const [name, [index, min, max]] of Object.entries(view)) {
        if (opts[name] == null) continue;
        const value = valueOf({ key: name, min, max, value: 0 }, opts[name]);
        f.values[index] = f.initial[index] = value;
      }
      if (typeof opts.nome === 'string') f.name = opts.nome.slice(0, 28);
    };
    if (action === 'listar') return commands.listar({ pos: [file] });
    if (action === 'adicionar') {
      const after = opts.depois != null ? stepOf(data, opts.depois) : frames.length - 1;
      const base = frames[after];
      const f = {
        name: need(pos[2], 'etapa ARQUIVO adicionar NOME').slice(0, 28),
        values: base.values.slice(),
        initial: base.values.slice(),
        params: structuredClone(base.params || {}),
      };
      camera(f);
      frames.splice(after + 1, 0, f);
    } else if (action === 'alterar') camera(frames[stepOf(data, need(pos[2], usage))]);
    else if (action === 'remover') {
      if (frames.length === 1) fail('A cena precisa de ao menos uma etapa.');
      frames.splice(stepOf(data, need(pos[2], usage)), 1);
      data.steps.current = Math.min(data.steps.current, frames.length - 1);
    } else fail('Uso: formas3d.mjs ' + usage);
    save(file, data);
    commands.listar({ pos: [file] });
  },
  conferir({ pos }) {
    const file = need(pos[0], 'conferir ARQUIVO');
    load(file);
    console.log(jsonPath(file) + ' está válido.');
  },
  renderizar({ pos, opts }) {
    const file = need(
      pos[0],
      'renderizar ARQUIVO --saida PASTA [--video] [--etapa N] [--largura 1280 --altura 720] [--segundos S]',
    );
    load(file);
    const args = [jsonPath(file), ...Object.entries(opts).flatMap(([k, v]) => ['--' + k, String(v)])];
    // O navegador só roda dentro do limitador de memória do projeto (AGENTS.md).
    const run = spawnSync(
      resolve(root, 'scripts/teste-memoria-limitada.sh'),
      [
        'node',
        relative(root, resolve(here, 'renderizar-cena.mjs')),
        ...args.map((a) => (a.startsWith('--') ? a : resolve(a))),
      ],
      { cwd: root, stdio: 'inherit' },
    );
    if (run.status === 75) fail('Outra verificação está usando o limitador de memória. Tente de novo em instantes.');
    process.exitCode = run.status ?? 1;
  },
  ajuda() {
    console.log(`Estúdio de formas 3D pela linha de comando. Grava ARQUIVO.json e ARQUIVO.js.
Abra no editor: mockups/formas-3d/index.html?cena=CAMINHO/ARQUIVO (relativo ao index.html).

  catalogo [DISCIPLINA]                 Disciplinas, peças e cenas prontas
  peca ID                               Parâmetros de uma peça, faixas e resultados
  nova ARQUIVO [--cena ID] [--titulo T] Cena vazia ou a partir de uma cena pronta
  listar ARQUIVO                        Objetos (com número) e etapas
  ler ARQUIVO OBJETO [--etapa N]        Campos, parâmetros e resultados (com a luz traçada) de um objeto
  alterar ARQUIVO OBJETO k=v ... [--etapa N]
        Sem --etapa, o valor vale para o objeto e para todas as etapas.
        Com --etapa, só naquela etapa; a transição entre etapas interpola o valor.
  feixe ARQUIVO [--etapa N]             Caminho da luz de cada fonte (fonte → peça: evento, θ, mm, mW)
        e as leituras das peças de detecção (anteparo, medidor). Usa o mesmo traçador do editor.
  circuito ARQUIVO [--etapa N] [--tempo S]
        Nós, tensões, correntes, potências e leituras das peças de eletrônica. Contínuo: ponto de operação;
        com fonte alternada ou peça digital (ou --tempo): transitório a partir do repouso.
  esquema ARQUIVO [--saida F.svg] [--etapa N] [--valores] [--tema claro|escuro]
        O mesmo circuito como diagrama eletrônico convencional (SVG). --valores escreve tensões e correntes.
  adicionar ARQUIVO PECA [k=v ...]      Nova peça na cena
  remover ARQUIVO OBJETO
  etapa ARQUIVO listar | adicionar NOME | alterar N | remover N
        Opções: --nome --giro --inclinacao --zoom --depois N
  conferir ARQUIVO                      Valida o arquivo
  renderizar ARQUIVO --saida PASTA [--video] [--etapa N] [--largura L --altura A] [--segundos S] [--fps F]
        PNG de cada etapa e, com --video, um .mp4 que percorre as etapas (usa o ffmpeg do sistema).

OBJETO é o número de "listar", o nome ou o início do id. Números aceitam vírgula.
Campos de todo objeto: ${Object.keys(fields).join(', ')}.

Exemplo:
  node mockups/formas-3d/formas3d.mjs nova aula --cena ele-cena-ressonancia
  node mockups/formas-3d/formas3d.mjs alterar aula 1 f=1200 --etapa 2
  node mockups/formas-3d/formas3d.mjs feixe aula --etapa 2
  node mockups/formas-3d/formas3d.mjs renderizar aula --saida saida --video`);
  },
};
commands.peça = commands.peca;
commands['catálogo'] = commands.catalogo;

function opener(file) {
  const path = relative(here, resolve(jsonPath(file))).replace(/\.json$/, '');
  return `\nAbra: ${pathToFileURL(resolve(here, 'index.html')).href}?cena=${encodeURI(path)}`;
}

const { pos, opts, sets } = parse(process.argv.slice(2));
const name = pos.shift() || 'ajuda';
try {
  (commands[C.plain(name)] || commands[name] || fail(`Comando "${name}" não existe. Veja: formas3d.mjs ajuda`))({
    pos,
    opts,
    sets,
  });
} catch (e) {
  // Erro inesperado: mostra a mensagem e onde ocorreu, sem despejar o catálogo empacotado.
  console.error(
    e instanceof Falha
      ? e.message
      : 'Erro interno: ' +
          e.message +
          '\n' +
          (e.stack || '')
            .split('\n')
            .filter((l) => !l.includes('data:'))
            .slice(1, 4)
            .join('\n'),
  );
  process.exitCode = e instanceof Falha ? 2 : 1;
}
