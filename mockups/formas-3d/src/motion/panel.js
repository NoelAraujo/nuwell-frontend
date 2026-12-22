import { $ } from '../core/dom.js';
import { commit, restore } from '../core/history.js';
import { select } from '../core/selection.js';
import { activeLayer, createLayer, editor } from '../core/state.js';
import { setupEffects } from '../drawing/effects.js';
import { refreshDesign } from '../layers/appearance.js';
import { buildMotion, penPaths, player, readTikz } from './model.js';
import { makeSolid } from '../objects/inspector.js';
import { feedback } from '../objects/transfer.js';

let draft = null;
const overlays = {
  path: 'Trajetória completa',
  trail: 'Rastro',
  velocity: 'Velocidade',
  accel: 'Aceleração',
  position: 'Vetor posição',
  xy: 'Projeção XY',
  xz: 'Projeção XZ',
  yz: 'Projeção YZ',
  grid: 'Eixos e grade',
};
const defaultTikz = String.raw`\begin{tikzpicture}
\draw[blue, thick] (0,0,0) .. controls (2,1,4) and (4,3,4) .. (6,4,0);
\draw[->] (0,0,0) -- (6,0,0);
\draw[->] (0,0,0) -- (0,4,0);
\draw[->] (0,0,0) -- (0,0,4);
\end{tikzpicture}`;
const defaultCSV = 't,x,y,z\n0,0,0,0\n1,2,1,3\n2,4,2,4\n3,6,3,3\n4,8,4,0';
let loadedLayer, lastMotion;
const fmt = (x) => (Math.abs(x) < 0.005 ? '0' : x.toFixed(2));
function showValues(m, state, p, v, acc) {
  $('run').textContent = state.playing ? 'Pausar' : 'Simular';
  $('clock').textContent = fmt(state.time) + ' s';
  $('time').value = (1000 * (state.time - m.t0)) / (m.t1 - m.t0);
  $('readings').innerHTML = [
    ['r', p, '#354fc1'],
    ['v', v, '#128561'],
    ['a', acc, '#e34459'],
  ]
    .map(([name, val, c]) => '<b style="color:' + c + '">' + name + '</b> (' + val.toArray().map(fmt).join(', ') + ')')
    .join('<br>');
}
function fail(text) {
  $('message').textContent = text;
  $('message').classList.add('error');
}
function fillPaths(paths, choice = 0) {
  $('pathIndex').replaceChildren(...paths.map((p, i) => new Option(i + 1 + ' · ' + p.name, i)));
  $('pathIndex').value = choice;
}
function previewXYZ() {
  const path = draft?.paths[+$('pathIndex').value];
  $('coordinates').hidden = !path;
  if (!path) return;
  $('xyz').value = path.pts.map((p) => p.map((v) => Number(v.toFixed(7))).join(', ')).join('\n');
  $('pathColor').value = path.color;
}
function form(method, m) {
  draft =
    method === 'tikz' && m
      ? { paths: structuredClone(m.paths), markers: structuredClone(m.markers), warnings: m.warnings }
      : null;
  $('method').value = method;
  $('formula').hidden = method !== 'formula';
  $('dataBox').hidden = !['tikz', 'csv'].includes(method);
  $('pathChoice').hidden = !['tikz', 'pen'].includes(method);
  $('analyze').hidden = method !== 'tikz';
  $('startTime').hidden = $('endTime').hidden = method === 'csv';
  $('data').value = m?.data ?? (method === 'tikz' ? defaultTikz : defaultCSV);
  $('t0').value = m?.t0 ?? 0;
  $('t1').value = m?.t1 ?? (method === 'formula' ? 4.08163265 : 5);
  ['fx', 'fy', 'fz'].forEach((id, i) => ($(id).value = m?.formulas?.[i] ?? $(id).defaultValue));
  fillPaths(method === 'pen' ? penPaths() : m?.paths || [], m?.pathIndex);
  previewXYZ();
  $('message').classList.remove('error');
  $('message').textContent =
    m?.warnings ||
    {
      tikz: 'Leia o TikZ para escolher a curva. Velocidade constante ao longo do traço. Unidades do desenho por segundo.',
      pen: 'Use a ferramenta de desenho livre. O movimento acompanha o traço a velocidade constante.',
      csv: 'Colunas t, x, y, z em ordem crescente de tempo. Interpolação linear entre medidas.',
      formula: 'Vetores com escala visual independente. Valores numéricos em m, m/s e m/s².',
    }[method];
}
function syncLab() {
  const l = activeLayer(),
    m = l.motion;
  $('plane').value =
    l.pitch === 90 && !l.roll ? 'XZ' : l.roll === 90 && !l.pitch ? 'YZ' : l.pitch || l.roll ? 'Inclinado' : 'XY';
  for (const id of ['pitch', 'roll']) {
    $(id).value = l[id] || 0;
    $(id).previousElementSibling.lastElementChild.value = $(id).value + '°';
  }
  const body = $('bodyChoice'),
    signature = JSON.stringify(l.objects || [], ['id', 'name', 'locked']);
  if (loadedLayer !== l || lastMotion !== m || body.dataset.signature !== signature) {
    body.dataset.signature = signature;
    body.replaceChildren(
      new Option('Esfera guia', ''),
      ...(l.objects || []).map((o) => {
        const option = new Option(o.name + (o.locked ? ' (bloqueado)' : ''), o.id);
        // Um objeto bloqueado não pode passar a seguir uma trajetória.
        option.disabled = !!o.locked && m?.body !== o.id;
        return option;
      }),
    );
    body.value = m?.body || '';
  }
  if (loadedLayer === l && lastMotion === m) return;
  // Quem está ajustando a equação continua com o grupo aberto ao aplicar.
  if (loadedLayer !== l || !m) $('motionSource').open = !m;
  loadedLayer = l;
  lastMotion = m;
  form(m?.method || 'formula', m);
  $('transport').hidden = !m;
  if (!m) return;
  $('rate').value = player(m).rate;
  for (const id in overlays) $('opt-' + id).checked = !!m[id];
  for (const id of ['run', 'rewind', 'time', 'rate']) $(id).disabled = !!m.static;
  if (m.static) {
    $('readings').textContent = 'Figura estática';
    $('clock').textContent = '';
  }
}
function physicsDemo(helix) {
  const l = createLayer(helix ? 'Hélice' : 'Lançamento oblíquo');
  l.scene = l.name;
  l.motion = buildMotion({
    method: 'formula',
    formulas: helix ? ['3*cos(2*t)', '3*sin(2*t)', 't'] : ['15*t', '0', '20*t-4.9*t^2'],
    t0: 0,
    t1: helix ? 3 * Math.PI : 40 / 9.8,
  });
  const m = l.motion;
  m.accel = true;
  m.xy = helix;
  m.xz = helix;
  player(m).time = m.t1 * 0.34;
  const frames = [
    [0, helix ? -28 : 12, helix ? 64 : 79, 115],
    [0, -44, 51, 106],
    [0, 0, 0, 100],
  ].map((a, i) => {
    const values = (!helix && i === 2 ? [0, -24, 78, 112] : a).concat(0);
    return {
      name: (helix ? ['Trajetória', 'Perspectiva', 'Plano XY'] : ['Lançamento', 'Ápice', 'Impacto'])[i],
      values,
      initial: values,
      times: { [l.uid]: [0.34, 0.5, 1][i] },
    };
  });
  editor.editing = false;
  const data = JSON.stringify({ layers: [l], index: 0, steps: { frames, current: 0 } });
  restore(data);
  player(activeLayer().motion).time = m.t1 * 0.34;
  select('motion');
  commit();
  editor.engine.invalidate();
}
function setupLab() {
  for (const b of document.querySelectorAll('[data-load]'))
    b.onclick = () => {
      const kind = b.dataset.load;
      if (kind === 'svg') {
        select('layer');
        $('pick').click();
        return;
      }
      select('motion');
      form(kind, activeLayer().motion?.method === kind ? activeLayer().motion : null);
      $('motionSource').open = true;
      $('data').focus();
    };
  $('physics').onclick = () => physicsDemo(false);
  $('helix').onclick = () => physicsDemo(true);
  $('cloud').onclick = () => {
    const l = createLayer('Nuvem');
    l.scene = 'Forma amorfa';
    const o = { ...makeSolid(1), warp: 90, soft: 26, alpha: 92, breathe: true, size3: 196, color: '#8248df' };
    l.objects = [o];
    editor.solidId = o.id;
    editor.editing = false;
    const values = [0, -15, 58, 130, 0];
    restore(
      JSON.stringify({
        layers: [l],
        index: 0,
        steps: { frames: [{ name: 'Nuvem', values, initial: values }], current: 0 },
      }),
    );
    select('solid', 0, o.id);
    commit();
  };
  $('method').onchange = () => form($('method').value);
  $('pathIndex').onchange = previewXYZ;
  $('data').oninput = () => {
    draft = null;
    previewXYZ();
    fillPaths([]);
  };
  $('analyze').onclick = () => {
    try {
      const m = readTikz($('data').value);
      draft = m;
      fillPaths(m.paths);
      previewXYZ();
      $('message').textContent =
        m.paths.length + ' caminhos. ' + (m.warnings || 'Escolha um caminho e aplique. Velocidade constante.');
    } catch (e) {
      fail(e.message);
    }
  };
  $('fileData').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 400000) {
      fail('Arquivo acima de 400 kB. Use um arquivo menor.');
      return;
    }
    $('data').value = await file.text();
    if ($('method').value === 'tikz') $('analyze').click();
  };
  $('applyMotion').onclick = () => {
    try {
      const l = activeLayer();
      if (draft && !$('coordinates').hidden) {
        const path = draft.paths[+$('pathIndex').value];
        const pts = $('xyz')
          .value.trim()
          .split(/\r?\n/)
          .map((row) =>
            row
              .trim()
              .split(/[,;\s]+/)
              .map(Number),
          );
        if (pts.length < 2 || pts.length > 6000 || pts.some((p) => p.length !== 3 || !p.every(Number.isFinite)))
          throw Error('Use três números por linha, separados por vírgulas.');
        path.pts = pts;
        path.color = $('pathColor').value;
      }
      const m = buildMotion({
        converted: structuredClone(draft),
        method: $('method').value,
        data: $('data').value,
        formulas: ['fx', 'fy', 'fz'].map((id) => $(id).value),
        t0: $('t0').valueAsNumber,
        t1: $('t1').valueAsNumber,
        pathIndex: +$('pathIndex').value,
        body: $('bodyChoice').value,
      });
      if (l.motion && m.method === l.motion.method) for (const k in overlays) m[k] = l.motion[k];
      l.motion = m;
      l.visible = true;
      if (editor.view[2] < 10) {
        editor.view[2] = 65;
        editor.view[1] = -28;
        editor.timeline.update();
      }
      refreshDesign();
      feedback('Trajetória aplicada', true);
    } catch (e) {
      fail(e.message);
    }
  };
  $('cue').onclick = () => {
    editor.timeline.cue();
    feedback('Tempo gravado nesta etapa', true);
  };
  $('time').oninput = () => {
    editor.timeline.stop();
    const m = activeLayer().motion,
      p = player(m);
    p.time = m.t0 + ((m.t1 - m.t0) * $('time').value) / 1000;
    p.playing = false;
    editor.engine.invalidate();
  };
  $('rewind').onclick = () => {
    $('time').value = 0;
    $('time').oninput();
  };
  $('rate').onchange = () => (player(activeLayer().motion).rate = +$('rate').value);
  $('run').onclick = () => {
    editor.timeline.stop();
    const m = activeLayer().motion,
      p = player(m);
    p.playing = !p.playing;
    p.last = performance.now() / 1000;
    if (p.time >= m.t1) p.time = m.t0;
    editor.engine.invalidate();
  };
  for (const [id, name] of Object.entries(overlays)) {
    const label = document.createElement('label');
    label.innerHTML = name + '<input type="checkbox" id="opt-' + id + '">';
    $('overlays').append(label);
    label.lastChild.onchange = (e) => {
      activeLayer().motion[id] = e.target.checked;
      refreshDesign();
    };
  }
  setupEffects();
}

export { setupLab, showValues, syncLab };
