import { $ } from '../core/dom.js';
import { commit } from '../core/history.js';
import { activeLayer, editor } from '../core/state.js';
import { heightOf, widthOf } from '../layers/appearance.js';
import { benchDemo, fixture, fixtures } from './fixtures.js';
import { addSolid, selectedSolid, showPanel, syncInspector } from './inspector.js';
import { partControls, syncParts, updatePart } from './parts.js';
import { feedback } from './transfer.js';

let marking = null,
  benchSignature = '';
function stopMarking() {
  marking = null;
  document.body.classList.remove('marking');
  $('laserTool').classList.remove('active');
  $('pinTool').classList.remove('active');
  $('support').classList.remove('active');
  $('supportTip').hidden = true;
}
function beginMark(type, m = null, at = null) {
  if (marking && marking.type === type && !m) {
    stopMarking();
    syncBench();
    return;
  }
  stopMarking();
  editor.timeline.stop();
  marking = { type, layer: activeLayer(), mark: m, at };
  document.body.classList.add('marking');
  $(type === 'beam' ? 'laserTool' : 'pinTool').classList.add('active');
  syncBench();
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
  else marking.mark = m;
  redrawMarks();
  if (type === 'pin' && !mark) {
    const input = $('mark-' + m.id);
    input.focus();
    input.select();
  }
}
function redrawMarks() {
  editor.engine.annotations.reset();
  editor.engine.invalidate();
  syncBench();
  commit();
}
function removeAnchors(ids, uid) {
  for (const l of editor.layers)
    if (l.marks) {
      for (const m of l.marks)
        m.anchors = m.anchors.filter((a) => !ids.includes(a.object) && (!uid || a.layer !== uid));
      l.marks = l.marks.filter((m) => m.anchors.length);
    }
}
function syncBench() {
  if (marking && (marking.layer !== activeLayer() || (marking.obj && marking.obj !== selectedSolid()))) stopMarking();
  $('laserTool').textContent = marking?.type === 'beam' ? 'Concluir' : '＋ Feixe';
  $('pinTool').textContent = marking?.type === 'pin' ? 'Cancelar' : '＋ Anotação';
  $('tip').textContent = !marking
    ? 'Escolha uma ferramenta e clique na superfície de um objeto.'
    : marking.type === 'pin'
      ? 'Clique no ponto que deseja anotar. Esc cancela.'
      : marking.at != null
        ? 'Clique na nova posição do ponto.'
        : 'Clique nos pontos em ordem. Enter ou Concluir encerra o feixe.';
  const marks = activeLayer().marks || [];
  const signature = JSON.stringify([activeLayer().uid, marks]);
  if (benchSignature === signature) return;
  benchSignature = signature;
  $('marks').replaceChildren();
  for (const m of marks) {
    const card = document.createElement('article');
    const pin = m.type === 'pin';
    card.innerHTML =
      '<div class="row">' +
      (pin
        ? '<input type="text" maxlength="80" aria-label="Anotação">'
        : '<h2>Feixe · ' + m.anchors.length + ' pontos</h2>') +
      '<input type="color" aria-label="Cor"><button title="Excluir" aria-label="Excluir">×</button></div>';
    if (pin) {
      const input = card.querySelector('input');
      input.id = 'mark-' + m.id;
      input.value = m.text;
      input.oninput = () => {
        m.text = input.value;
        editor.engine.invalidate();
      };
      input.onchange = () => {
        benchSignature = JSON.stringify([activeLayer().uid, marks]);
        commit();
      };
    }
    const color = card.querySelector('[type=color]');
    color.value = m.color;
    color.oninput = () => {
      m.color = color.value;
      editor.engine.invalidate();
    };
    color.onchange = commit;
    card.querySelector('button').onclick = () => {
      stopMarking();
      activeLayer().marks = marks.filter((v) => v !== m);
      redrawMarks();
    };
    const controls = document.createElement('div');
    controls.className = 'row';
    controls.style.flexWrap = 'wrap';
    const button = (title, fn) => {
      const b = document.createElement('button');
      b.textContent = title;
      b.onclick = fn;
      controls.append(b);
    };
    m.anchors.forEach((a, k) =>
      button(pin ? 'Reposicionar' : 'P' + (k + 1), () => {
        stopMarking();
        beginMark(m.type, m, k);
      }),
    );
    if (!pin) {
      button('＋ Ponto', () => {
        stopMarking();
        beginMark('beam', m);
      });
      if (m.anchors.length > 1)
        button('Retirar último', () => {
          stopMarking();
          m.anchors.pop();
          redrawMarks();
        });
      button(m.animate ? 'Pausar' : 'Animar', () => {
        m.animate = !m.animate;
        redrawMarks();
      });
      button('Inverter', () => {
        m.anchors.reverse();
        redrawMarks();
      });
    }
    card.append(controls);
    $('marks').append(card);
  }
}
function setupBench() {
  $('opticsDemo').onclick = benchDemo;
  $('support').onclick = () => {
    if (marking) {
      stopMarking();
      return;
    }
    if (activeLayer().motion?.body === selectedSolid().id) {
      feedback('Desative a trajetória antes de posicionar o corpo.', true);
      return;
    }
    editor.timeline.stop();
    marking = { type: 'support', layer: activeLayer(), obj: selectedSolid() };
    document.body.classList.add('marking');
    $('support').classList.add('active');
    $('supportTip').hidden = false;
  };
  $('benchImport').onclick = () => $('glb').click();
  for (const [key, [name, icon]] of Object.entries(fixtures)) {
    const b = document.createElement('button');
    b.innerHTML = '<svg viewBox="0 0 24 24"><path d="' + icon + '"/></svg>' + name;
    b.onclick = () => {
      stopMarking();
      addSolid(fixture(key, key === 'table' ? 0 : (((activeLayer().objects?.length || 1) % 5) - 2) * 50));
      showPanel('bench');
    };
    $('fixtures').append(b);
  }
  $('laserTool').onclick = () => beginMark('beam');
  $('pinTool').onclick = () => beginMark('pin');
  window.addEventListener('keydown', (e) => {
    if (marking && ['Enter', 'Escape'].includes(e.key)) {
      stopMarking();
      syncBench();
    }
  });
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

export { attachToSurface, marking, placeAnchor, removeAnchors, setupBench, stopMarking, syncBench };
