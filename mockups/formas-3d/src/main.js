import { $, stage } from './core/dom.js';
import { boot, commit, setupHistory } from './core/history.js';
import { renderEditor } from './core/render.js';
import { activeLayer, editor } from './core/state.js';
import { setupDrawing } from './drawing/tools.js';
import { setDrawingMode, setupLayers } from './layers/actions.js';
import { setupDesign } from './layers/appearance.js';
import { player, sampleAt } from './motion/model.js';
import { setupLab } from './motion/panel.js';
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

editor.timeline = createSteps({
  read: () => editor.view,
  apply: (s) => {
    editor.view = s;
    renderEditor();
  },
  before: () => setDrawingMode(false),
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
boot();

export {
  $,
  activeLayer,
  chosenSolids,
  editor,
  laserSource,
  orientation,
  parseGraph,
  player,
  renderEditor,
  sampleAt,
  selectedSolid,
  stage,
  vec,
};
