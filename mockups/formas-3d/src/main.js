import '../../../src/lib/ui/seletor.js';
import { items, subjects, valuesOf } from '../../../src/lib/cenas3d/catalog/index.js';
import { setupCatalog } from './catalog/panel.js';
import { setupDiagrama } from './circuits/diagrama.js';
import { setupCircuits } from './circuits/ui.js';
import { makeItem, openScene } from './catalog/scenes.js';
import { setupAddMenu } from './core/add-menu.js';
import { $, embedded, stage } from './core/dom.js';
import { setupEmbed } from './core/embed.js';
import { boot, commit, setupHistory } from './core/history.js';
import { renderEditor } from './core/render.js';
import { select, selection } from './core/selection.js';
import { activeLayer, editor } from './core/state.js';
import { guardEscape, setupWindow } from './core/window.js';
import { setupDrawing } from './drawing/tools.js';
import { setDrawingMode, setupLayers } from './layers/actions.js';
import { setupDesign } from './layers/appearance.js';
import { player, sampleAt } from './motion/model.js';
import { setupLab } from './motion/panel.js';
import { setupArrange } from './objects/arrange.js';
import { setupBench } from './objects/bench.js';
import { selectedSolid, setupStudio } from './objects/inspector.js';
import { laserSource } from './plots/examples.js';
import { setupPlots } from './plots/panel.js';
import { parseGraph } from './plots/reader.js';
import { createSteps } from './timeline/steps.js';
import { makeEngine } from './viewport/engine.js';
import { setupCamera } from './viewport/input.js';
import { chosenSolids, orientation } from './viewport/orbit.js';
import { vec } from './viewport/three.js';

// ?apresentar mostra só a cena, para a CLI gravar imagens e vídeos.
if (new URLSearchParams(location.search).has('apresentar')) document.body.classList.add('apresentar');
setupWindow();
editor.timeline = createSteps({
  read: () => editor.view,
  apply: (s) => {
    editor.view = s;
    renderEditor();
  },
  before: () => setDrawingMode(false),
  busy: () => selection().kind === 'solid',
  commit,
});
setupHistory();
setupLayers();
setupDrawing();
setupCamera();
editor.engine = makeEngine();
setupLab();
setupDesign();
setupStudio();
setupBench();
setupPlots();
setupArrange();
setupCatalog();
setupCircuits();
setupDiagrama();
setupAddMenu();
guardEscape();
boot().then(() => embedded && setupEmbed());

export {
  $,
  activeLayer,
  chosenSolids,
  editor,
  items,
  laserSource,
  makeItem,
  openScene,
  orientation,
  parseGraph,
  player,
  renderEditor,
  sampleAt,
  select,
  selectedSolid,
  selection,
  stage,
  subjects,
  valuesOf,
  vec,
};
