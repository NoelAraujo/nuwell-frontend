import { $ } from '../core/dom.js';
import { commit } from '../core/history.js';
import { select } from '../core/selection.js';
import { activeLayer, editor } from '../core/state.js';
import { setDrawingMode } from '../layers/actions.js';
import { heightOf, widthOf } from '../layers/appearance.js';
import { fixture, fixtures } from './fixtures.js';
import { subjects } from '../../../../src/lib/cenas3d/catalog/index.js';
import { openScene } from '../catalog/scenes.js';
import { addSolid, selectedSolid, syncInspector } from './inspector.js';
import { partControls, syncParts, updatePart } from './parts.js';
import { feedback } from './transfer.js';
import { syncHint } from '../viewport/hint.js';

// { type: 'pin' | 'beam' | 'support', layer, mark, at, obj, created }
let marking = null,
  benchSignature = '';
function stopMarking() {
  const previous = marking;
  marking = null;
  document.body.classList.remove('marking');
  $('support').classList.remove('active');
  // Um feixe novo só existe a partir de dois pontos.
  if (previous?.created && previous.mark.anchors.length < 2) {
    previous.layer.marks = previous.layer.marks.filter((m) => m !== previous.mark);
    if (editor.markId === previous.mark.id) editor.markId = null;
    editor.engine.annotations.reset();
    editor.engine.invalidate();
  }
  syncModeBar();
}
function startMarking(next) {
  stopMarking();
  editor.timeline.stop();
  if (editor.editing) setDrawingMode(false);
  // Uma marcação nova não deixa a anterior selecionada.
  if (!next.mark && !next.obj) select('layer');
  marking = { layer: activeLayer(), mark: null, at: null, ...next };
  document.body.classList.add('marking');
  syncModeBar();
  syncHint();
}
function leaveMarking() {
  stopMarking();
  syncInspector();
}
function finishMarking() {
  const { type, created, mark } = marking;
  if (type !== 'beam') return;
  const short = !mark || (created && mark.anchors.length < 2);
  leaveMarking();
  if (short) feedback('O feixe precisa de pelo menos dois pontos', true);
}
function syncModeBar() {
  $('modeBar').hidden = !marking;
  if (!marking) return;
  const { type, at, mark, obj } = marking,
    count = mark?.anchors.length || 0;
  const adding = type === 'beam' && at == null;
  $('tip').textContent =
    type === 'support'
      ? 'Clique na superfície onde apoiar ' + obj.name
      : at != null
        ? 'Clique na nova posição' + (type === 'beam' ? ' de P' + (at + 1) : '')
        : type === 'pin'
          ? 'Clique no ponto que deseja anotar'
          : count
            ? count + (count === 1 ? ' ponto marcado' : ' pontos marcados') + '. Clique no próximo'
            : 'Clique no primeiro ponto do feixe';
  $('markDone').hidden = !adding;
  $('markDone').disabled = count < 2;
  $('markCancel').hidden = adding && count >= 2;
}
function placeAnchor(anchor) {
  const { type, layer, mark, at } = marking;
  const m = mark || {
    id: crypto.randomUUID(),
    type,
    color: type === 'beam' ? '#ff233f' : '#4658bc',
    text: 'Anotação',
    anchors: [],
    animate: true,
    dx: 54,
    dy: -66,
  };
  if (!mark) {
    layer.marks ??= [];
    layer.marks.push(m);
  }
  if (at != null) m.anchors[at] = anchor;
  else m.anchors.push(anchor);
  if (at != null || type === 'pin') stopMarking();
  else if (!mark) Object.assign(marking, { mark: m, created: true });
  if (!mark) select('mark', editor.layers.indexOf(layer), m.id);
  // Com um ponto só, o feixe ainda pode ser descartado: fica fora do histórico.
  redrawMarks(type === 'pin' || m.anchors.length > 1);
  syncModeBar();
  if (type === 'pin' && !mark)
    // Depois do mousedown, que tiraria o foco do campo.
    setTimeout(() => {
      $('mark-' + m.id)?.focus();
      $('mark-' + m.id)?.select();
    });
}
function redrawMarks(save = true) {
  editor.engine.annotations.reset();
  syncInspector();
  editor.engine.invalidate();
  if (save) commit();
}
function removeAnchors(ids, uid) {
  for (const l of editor.layers)
    if (l.marks) {
      for (const m of l.marks)
        m.anchors = m.anchors.filter((a) => !ids.includes(a.object) && (!uid || a.layer !== uid));
      l.marks = l.marks.filter((m) => m.anchors.length >= (m.type === 'beam' ? 2 : 1));
    }
}
function field(parent, title, type) {
  const label = document.createElement('label'),
    input = document.createElement('input');
  input.type = type;
  label.append(title, input);
  parent.append(label);
  return input;
}
function action(parent, title, run, wide = false) {
  const b = document.createElement('button');
  b.textContent = title;
  b.onclick = run;
  b.classList.toggle('wide', wide);
  parent.append(b);
  return b;
}
/** Propriedades da anotação ou do feixe selecionado. Nome, duplicar e excluir ficam no cabeçalho do painel. */
function syncBench() {
  if (marking && (marking.layer !== activeLayer() || (marking.obj && marking.obj !== selectedSolid()))) stopMarking();
  const m = activeLayer().marks?.find((m) => m.id === editor.markId),
    box = $('marks');
  const signature = JSON.stringify(m ? [m.id, m.anchors.length] : null);
  if (benchSignature !== signature || (m && box.mark !== m)) {
    const open = box.querySelector('details')?.open;
    benchSignature = signature;
    box.mark = m;
    box.replaceChildren();
    if (m) buildMark(box, m);
    if (open && box.querySelector('details')) box.querySelector('details').open = true;
  }
  if (!m) return;
  const values = { text: m.text, color: m.color };
  for (const input of box.querySelectorAll('[data-key]')) {
    const { key } = input.dataset;
    if (key === 'animate') input.checked = !!m.animate;
    else if (document.activeElement !== input) input.value = values[key] ?? '';
  }
}
function buildMark(box, m) {
  const pin = m.type === 'pin';
  const bind = (input, key, read) => {
    input.dataset.key = key;
    input.oninput = () => {
      m[key] = read();
      editor.engine.invalidate();
    };
    input.onchange = () => {
      syncInspector();
      commit();
    };
  };
  if (pin) {
    const text = field(box, 'Texto', 'text');
    text.id = 'mark-' + m.id;
    text.maxLength = 80;
    bind(text, 'text', () => text.value);
  }
  const color = field(box, 'Cor', 'color');
  bind(color, 'color', () => color.value);
  if (pin) {
    action(box, 'Mudar posição', () => startMarking({ type: 'pin', mark: m, at: 0 }), true);
    return;
  }
  const pulse = field(box, 'Pulso animado', 'checkbox');
  bind(pulse, 'animate', () => pulse.checked);
  action(
    box,
    'Inverter sentido',
    () => {
      m.anchors.reverse();
      redrawMarks();
    },
    true,
  );
  const group = document.createElement('details');
  group.className = 'group';
  group.innerHTML = '<summary>Pontos</summary><small>Escolha um ponto para mudar sua posição.</small>';
  const points = document.createElement('div');
  points.className = 'row points';
  m.anchors.forEach((_, k) => {
    const b = action(points, 'P' + (k + 1), () => startMarking({ type: 'beam', mark: m, at: k }));
    b.title = 'Mudar a posição do ponto ' + (k + 1);
  });
  const edit = document.createElement('div');
  edit.className = 'row actions';
  action(edit, 'Adicionar ponto', () => startMarking({ type: 'beam', mark: m }));
  action(edit, 'Retirar último', () => {
    stopMarking();
    m.anchors.pop();
    redrawMarks();
  }).disabled = m.anchors.length < 3;
  group.append(points, edit);
  box.append(group);
}
function setupBench() {
  // As peças antigas da bancada eram decorativas; a bancada agora usa as peças de óptica com luz calculada.
  $('opticsDemo').onclick = () =>
    openScene(subjects.flatMap((s) => s.scenes).find((c) => c.id === 'opt-cena-reflexao'));
  $('toOptics').onclick = () => $('cat-optica')?.click();
  $('support').onclick = () => {
    const obj = selectedSolid();
    if (marking) return leaveMarking();
    if (activeLayer().motion?.body === obj.id) {
      feedback('Remova a trajetória ou troque o corpo antes de apoiar este objeto', true);
      return;
    }
    startMarking({ type: 'support', obj });
    $('support').classList.add('active');
  };
  for (const [key, [name, image]] of Object.entries(fixtures)) {
    const b = document.createElement('button');
    b.innerHTML = '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="' + image + '"/></svg>' + name;
    b.onclick = () => {
      stopMarking();
      addSolid(fixture(key, key === 'table' ? 0 : (((activeLayer().objects?.length || 1) % 5) - 2) * 50));
    };
    $('fixtures').append(b);
  }
  $('laserTool').onclick = () => startMarking({ type: 'beam' });
  $('pinTool').onclick = () => startMarking({ type: 'pin' });
  $('markDone').onclick = finishMarking;
  $('markCancel').onclick = leaveMarking;
  $('part').onchange = (e) => {
    editor.partIndex = +e.target.value;
    syncParts();
  };
  for (const [key, label, min, max] of partControls) {
    $('partAxes').insertAdjacentHTML(
      'beforeend',
      `<label for="part-${key}">${label}<output></output></label><input id="part-${key}" type="range" min="${min}" max="${max}">`,
    );
    const input = $('part-' + key);
    input.oninput = () => updatePart(key, +input.value);
    input.onchange = commit;
  }
  $('partVisible').onchange = (e) => {
    updatePart('visible', e.target.checked);
    commit();
  };
  $('partColor').oninput = (e) => updatePart('color', e.target.value);
  $('partColor').onchange = commit;
  $('partReset').onclick = () => {
    updatePart();
    commit();
  };
}

function attachToSurface(p) {
  const o = marking.obj,
    l = activeLayer();
  const x = p.x / widthOf(l),
    y = -p.y / heightOf(l);
  if (Math.abs(x) > 450 || Math.abs(y) > 450 || p.z > 500 || p.z < -250) {
    feedback('Ponto fora dos limites da camada.', true);
    return;
  }
  o.x = x;
  o.y = y;
  o.lift = p.z;
  stopMarking();
  editor.engine.update(editor.cameraProjection);
  syncInspector();
  commit();
  feedback(o.name + ' posicionado', true);
}

export {
  attachToSurface,
  leaveMarking as cancelMarking,
  finishMarking,
  marking,
  placeAnchor,
  removeAnchors,
  setupBench,
  stopMarking,
  syncBench,
};
