import { $ } from '../core/dom.js';
import { clearSpot, plugNew } from '../circuits/ui.js';
import { commit } from '../core/history.js';
import { activeLayer, editor } from '../core/state.js';
import { addSolid, selectedSolid } from '../objects/inspector.js';
import { feedback } from '../objects/transfer.js';
import { itemOf, subjects, valuesOf } from '../../../../src/lib/cenas3d/catalog/index.js';
import { restartItem } from '../../../../src/lib/cenas3d/catalog/mount.js';
import { makeItem, openScene } from './scenes.js';
import { placeInBeam } from '../optics/ui.js';

const art = (path) => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`;
const fieldId = (p) => 'param-' + p.key;
let shown = '';

function change(key, value) {
  const o = selectedSolid();
  o.params = { ...valuesOf(o), [key]: value };
  editor.engine.refreshItem(o.id);
  editor.timeline.followParams(o);
  syncItem();
}
function makeField(p) {
  const id = fieldId(p),
    row = document.createElement(p.min == null ? 'label' : 'div');
  if (p.options) {
    const select = document.createElement('select');
    select.id = id;
    select.append(...p.options.map(([value, text]) => new Option(text, value)));
    select.onchange = () => {
      change(p.key, select.value);
      commit();
    };
    row.append(p.label, select);
    return row;
  }
  const input = document.createElement(p.lines ? 'textarea' : 'input');
  input.id = id;
  row.append(p.label, input);
  if (p.min == null) {
    const flag = typeof p.value === 'boolean';
    if (p.lines) Object.assign(input, { rows: p.lines, spellcheck: false });
    else input.type = flag ? 'checkbox' : 'text';
    if (!flag) input.maxLength = p.max ?? 40;
    input.oninput = () => change(p.key, flag ? input.checked : input.value);
    input.onchange = commit;
    return row;
  }
  row.className = 'field';
  row.innerHTML = `<label for="${id}"></label><input id="${id}-number" type="number" step="any"><input id="${id}" type="range">`;
  const [name, number, range] = row.children;
  name.textContent = p.label + (p.unit ? ` (${p.unit})` : '');
  number.setAttribute('aria-label', name.textContent + ', valor exato');
  for (const el of [number, range]) {
    el.min = p.min;
    el.max = p.max;
  }
  range.step = p.step ?? 'any';
  const fit = (value) => {
    const inside = Math.max(p.min, Math.min(p.max, value));
    return p.step === 1 ? Math.round(inside) : inside;
  };
  range.oninput = () => change(p.key, +range.value);
  range.onchange = commit;
  number.oninput = () => {
    const value = number.valueAsNumber;
    if (value >= p.min && value <= p.max) change(p.key, fit(value));
  };
  number.onchange = () => {
    const value = number.valueAsNumber;
    change(p.key, Number.isFinite(value) ? fit(value) : valuesOf(selectedSolid())[p.key]);
    number.value = valuesOf(selectedSolid())[p.key];
    commit();
  };
  return row;
}
/** Leituras da peça, com a luz que chegou nela. Só mexe em #itemReadings. */
function showReadings(o, def, values) {
  const received = def.circuit ? editor.engine.circuits?.stateOf(o.id) : editor.engine.optics?.lightOf(o.id);
  const readings = def.readings?.(values, received) || [];
  $('itemReadings').hidden = !readings.length;
  $('itemReadings').replaceChildren(
    ...readings.flatMap(([name, value]) => {
      const dt = document.createElement('dt'),
        dd = document.createElement('dd');
      dt.textContent = name;
      dd.textContent = value;
      dd.classList.toggle('multilinha', String(value).includes('\n'));
      return [dt, dd];
    }),
  );
}
/** Parâmetros e resultados da peça selecionada. */
function syncItem() {
  const o = selectedSolid(),
    def = itemOf(o);
  $('item').hidden = !def;
  if (!def) {
    shown = '';
    return;
  }
  if (shown !== def.id) {
    shown = def.id;
    $('itemFields').replaceChildren(...(def.params || []).map(makeField));
  }
  const values = valuesOf(o);
  for (const p of def.params || []) {
    const input = $(fieldId(p)),
      number = $(fieldId(p) + '-number');
    if (input.type === 'checkbox') input.checked = values[p.key];
    else if (input !== document.activeElement || !['text', 'textarea'].includes(input.type)) input.value = values[p.key];
    if (number && number !== document.activeElement) number.value = Math.round(values[p.key] * 1e6) / 1e6;
    const row = input.closest('#itemFields > *');
    row.hidden = !!p.when && !p.when(values);
  }
  showReadings(o, def, values);
  const model = typeof def.model === 'function' ? def.model(values) : def.model;
  $('itemModel').hidden = !model;
  $('itemModel').textContent = model || '';
  const animated = editor.engine.solids.get(o.id)?.userData.item?.animated();
  $('itemMotion').hidden = !animated;
  $('itemRun').checked = !o.paused;
  $('itemCue').hidden = !def.params?.length;
}
function addItem(def) {
  const count = activeLayer().objects?.length || 0;
  // Vista de topo esconde peças em pé, e a vista padrão as mostra pequenas.
  if (!count) {
    if (editor.view[2] < 10) {
      editor.view[1] = -28;
      editor.view[2] = 64;
    }
    editor.view[3] = Math.max(editor.view[3], 135);
    editor.timeline.update();
  }
  // Peças de circuito entram na grade de 25 mm dos terminais, sem encostar na vizinha.
  const columns = def.circuit ? [0, -150, 150, -300, 300] : [0, -130, 130, -260, 260];
  const item = makeItem(def.id, { x: columns[count % 5], y: count >= 5 ? (def.circuit ? -125 : -110) : 0 });
  // Com uma protoboard na cena, a peça já nasce encaixada nela.
  const plugged = plugNew(item, editor.layerIndex);
  addSolid(item, plugged ? null : () => clearSpot(item, editor.layerIndex));
  // Peça óptica nova entra direto no feixe, se já houver luz na cena (espelhos a 45°).
  if (def.optics && !def.optics(valuesOf({ fixture: def.id })).some((e) => e.type === 'source')) {
    editor.engine.optics?.traceNow();
    if (editor.engine.optics?.result()?.segments?.length) placeInBeam();
  }
}
/** Preenche o menu Adicionar e as cenas prontas. Precisa vir antes de setupAddMenu. */
function setupCatalog() {
  const tabs = $('addMenu').querySelector('[role=tablist]');
  for (const s of subjects) {
    const tab = document.createElement('button');
    tab.id = 'cat-' + s.id;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', 'add-' + s.id);
    tab.setAttribute('aria-selected', 'false');
    tab.innerHTML = art(s.icon);
    tab.append(s.name);
    tabs.append(tab);
    const panel = document.createElement('div');
    panel.id = 'add-' + s.id;
    panel.hidden = true;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    for (const g of s.groups) {
      const title = document.createElement('h3'),
        tiles = document.createElement('div');
      title.textContent = g.name;
      tiles.className = 'tiles';
      for (const def of g.parts) {
        const b = document.createElement('button');
        b.dataset.item = def.id;
        b.dataset.words = [def.name, def.words, g.name, s.name].join(' ');
        b.innerHTML = art(def.icon);
        b.append(def.name);
        b.onclick = () => addItem(def);
        tiles.append(b);
      }
      panel.append(title, tiles);
    }
    $('addMenu').append(panel);

    const section = document.createElement('section');
    section.dataset.subject = s.id;
    section.innerHTML = '<h3></h3>';
    section.firstChild.textContent = s.name;
    for (const scene of s.scenes) {
      const b = document.createElement('button');
      b.dataset.scene = scene.id;
      b.innerHTML = '<b></b><small></small>';
      b.firstChild.textContent = scene.name;
      b.lastChild.textContent = scene.hint;
      b.onclick = () => openScene(scene);
      section.append(b);
    }
    if (s.scenes.length) $('cards').append(section);
  }
  const sections = [...$('cards').children];
  const filters = ['Todas', ...sections.map((s) => s.querySelector('h3').textContent)].map((name, i) => {
    const b = document.createElement('button');
    b.textContent = name;
    b.setAttribute('aria-pressed', !i);
    b.onclick = () => {
      for (const other of filters) other.setAttribute('aria-pressed', other === b);
      sections.forEach((s, j) => (s.hidden = i > 0 && j !== i - 1));
      $('cards').classList.toggle('one', i > 0);
    };
    return b;
  });
  $('subjects').append(...filters);
  // As leituras elétricas mudam com o tempo: no máximo cinco atualizações por segundo.
  let shownAt = 0,
    pending = 0;
  const refreshReadings = () => {
    pending = 0;
    shownAt = performance.now();
    const o = selectedSolid(),
      def = itemOf(o);
    if (def?.circuit && def.readings && !$('item').hidden) showReadings(o, def, valuesOf(o));
  };
  editor.engine.circuits.onFrame(() => {
    if (!pending) pending = setTimeout(refreshReadings, Math.max(0, shownAt + 200 - performance.now()));
  });
  // A luz muda sem que o painel seja reconstruído: só as leituras são atualizadas.
  editor.engine.optics.onTrace(() => {
    const o = selectedSolid(),
      def = itemOf(o);
    if (def?.readings && !$('item').hidden) showReadings(o, def, valuesOf(o));
  });
  $('itemRun').onchange = () => {
    selectedSolid().paused = !$('itemRun').checked;
    editor.engine.invalidate();
    commit();
  };
  $('itemRestart').onclick = () => {
    const o = selectedSolid();
    restartItem(o);
    editor.engine.refreshItem(o.id);
  };
  $('itemCue').onclick = () => {
    editor.timeline.params(selectedSolid());
    feedback('Parâmetros gravados nesta etapa', true);
  };
}

export { setupCatalog, syncItem };
