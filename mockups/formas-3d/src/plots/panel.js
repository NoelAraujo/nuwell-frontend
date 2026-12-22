import { $ } from '../core/dom.js';
import { commit, restore } from '../core/history.js';
import { select } from '../core/selection.js';
import { closeSheet, openSheet } from '../core/sheets.js';
import { activeLayer, createLayer, editor } from '../core/state.js';
import { restructure } from '../layers/actions.js';
import { rebuildScene } from '../layers/list.js';
import { laserSource, matrixSource, pySource } from './examples.js';
import { parseGraph } from './reader.js';
import { plotLive } from './renderer.js';
import { plotText, savePlotData } from './storage.js';

const plotNames = { volume: 'Cortes do campo', surface: 'Superfície', wire: 'Malha', points: 'Pontos', line: 'Linha' };
let shownPlot;
function syncPlotPanel() {
  const p = activeLayer().plot;
  if (p === shownPlot) return;
  shownPlot = p;
  $('plotInfo').textContent = '';
  $('plotList').replaceChildren();
  if (!p) return;
  const result = parseGraph(p);
  $('plotInfo').textContent = result.warnings.length
    ? result.warnings.join(' · ') + '.'
    : 'Dados fornecidos pelo código ou pela matriz externa.';
  function control(parent, name, val, max, fn, min = 0) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    label.textContent = name;
    if (!max) {
      input.type = 'checkbox';
      input.checked = val;
      label.append(input);
      parent.append(label);
    } else {
      input.type = 'range';
      input.max = max;
      input.min = min;
      input.value = val;
      const out = document.createElement('output');
      out.value = val;
      label.append(out);
      parent.append(label, input);
      label.htmlFor = input.id = 'series-' + $('plotList').querySelectorAll('input').length;
    }
    input.oninput = () => {
      if (max) label.lastChild.value = input.value;
      fn(max ? +input.value : input.checked);
      editor.engine.invalidate();
    };
    input.onchange = commit;
  }
  control($('plotList'), 'Eixos e caixa', p.axes !== false, 0, (v) => {
    p.axes = v;
    plotLive.get(p).axes();
  });
  result.series.forEach((s, i) => {
    const row = document.createElement('article'),
      card = document.createElement('details'),
      summary = document.createElement('summary'),
      visible = document.createElement('input');
    const settings = p.settings[i],
      name = s.name || plotNames[s.kind];
    const redraw = () => plotLive.get(p)[i]();
    card.className = 'group';
    summary.textContent = name + (s.kind === 'points' ? ' · ' + s.x.length.toLocaleString('pt-BR') : '');
    card.append(summary);
    visible.type = 'checkbox';
    visible.checked = settings.visible;
    visible.title = 'Mostrar ' + name;
    visible.setAttribute('aria-label', visible.title);
    visible.oninput = () => {
      settings.visible = visible.checked;
      redraw();
      editor.engine.invalidate();
    };
    visible.onchange = commit;
    row.append(card, visible);
    $('plotList').append(row);
    function option(label, key, max, min) {
      control(
        card,
        label,
        settings[key],
        max,
        (v) => {
          settings[key] = v;
          redraw();
        },
        min,
      );
    }
    if (s.kind === 'points') option('Diâmetro', 'size', 50, 1);
    else option('Opacidade (%)', 'opacity', 100);
    if (s.kind === 'volume')
      for (let k = 0; k < 3; k++) {
        control(
          card,
          'Corte ' + ['YZ', 'XZ', 'XY'][k],
          settings.slices[k],
          s['xyz'[k]].length,
          (v) => {
            settings.slices[k] = v;
            redraw();
          },
          1,
        );
      }
  });
}
function configurePlot(source, data, demo) {
  const config = { source, data, demo, axes: true };
  const result = parseGraph(config);
  config.settings = result.series.map((s) => ({
    visible: true,
    size: s.size,
    opacity: s.kind === 'wire' ? 60 : 100,
    slices: s.slices?.slice(),
  }));
  return config;
}
function atomsDemo() {
  const l = createLayer('Átomos e laser');
  l.scene = l.name;
  l.plot = configurePlot(laserSource, '', true);
  const frames = [
    [0, -41, 66, 103],
    [0, 0, 0, 105],
    [0, -4, 87, 110],
  ].map((v, i) => {
    const values = v.concat(0);
    return { name: ['Perspectiva', 'Superior', 'Lateral'][i], values, initial: values };
  });
  editor.editing = false;
  restore(JSON.stringify({ layers: [l], index: 0, steps: { frames, current: 0 } }));
  select('plot');
  commit();
}
function setupPlots() {
  const load = (source, data = '', demo = false) => {
    $('plotCode').value = source;
    $('plotData').value = data;
    $('illustrative').checked = demo;
    $('plotError').textContent = '';
  };
  function edit() {
    const p = activeLayer().plot;
    load(p?.source || matrixSource, p ? plotText(p) : '', p?.demo);
    openSheet('codeDialog');
  }
  $('codeImport').onclick = $('editPlot').onclick = edit;
  $('exitCode').onclick = closeSheet;
  $('atomsDemo').onclick = atomsDemo;
  $('loadAtoms').onclick = () => load(laserSource, '', true);
  $('loadMatrix').onclick = () => load(matrixSource);
  $('loadPython').onclick = () => load(pySource);
  for (const [id, button, field] of [
    ['scriptFile', 'sourceFile', 'plotCode'],
    ['dataFile', 'matrixFile', 'plotData'],
  ]) {
    $(button).onclick = () => $(id).click();
    $(id).onchange = async (e) => {
      const file = e.target.files[0];
      if (file) $(field).value = await file.text();
      e.target.value = '';
    };
  }
  async function apply(create) {
    try {
      const p = configurePlot($('plotCode').value, $('plotData').value, $('illustrative').checked);
      if (p.data.length > 1000000) await savePlotData(p);
      if (create) {
        restructure((frames) => {
          const l = createLayer('Gráfico 3D');
          l.plot = p;
          editor.layers.splice(editor.layerIndex, 0, l);
          for (const f of frames.frames) for (const a of [f.values, f.initial]) a.splice(4 + editor.layerIndex, 0, 0);
        });
      } else {
        activeLayer().plot = p;
        activeLayer().visible = true;
        rebuildScene();
      }
      if (editor.view[2] < 5) {
        editor.view[1] = -35;
        editor.view[2] = 65;
        editor.timeline.update();
      }
      select('plot');
      commit();
      closeSheet();
    } catch (e) {
      $('plotError').textContent = e.message;
    }
  }
  $('newPlot').onclick = () => apply(true);
  $('applyPlot').onclick = () => apply(false);
}

// Keep large measured volumes outside the undo history and localStorage.

export { setupPlots, syncPlotPanel };
