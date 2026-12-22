import { $ } from '../core/dom.js';
import { commit, restore } from '../core/history.js';
import { select } from '../core/selection.js';
import { editor } from '../core/state.js';
import { makeItem, sceneData } from '../../../../src/lib/cenas3d/catalog/data.js';

/** Abre uma cena pronta. A montagem fica em data.js, compartilhada com a CLI. */
function openScene(scene) {
  editor.editing = false;
  const data = sceneData(scene);
  editor.lockHorizon = data.layers.some((l) => l.objects?.some((o) => o.fixture === 'opt-mesa'));
  $('lockHorizon')?.setAttribute('aria-pressed', String(editor.lockHorizon));
  restore(JSON.stringify(data));
  // Sem seleção, o contorno não cobre linhas finas na primeira vista da cena.
  select('scene');
  commit();
}

export { makeItem, openScene };
