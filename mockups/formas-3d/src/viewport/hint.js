import { activeLayer, editor, isLocked } from '../core/state.js';
import { selection } from '../core/selection.js';
import { isWiring } from '../circuits/ui.js';
import { marking } from '../objects/bench.js';
import { isAiming, isOptical, sceneHasLight } from '../optics/ui.js';
import { extraSelection } from './orbit.js';

const orbit = 'Arraste para girar · Roda para aproximar';
function message() {
  if (editor.editing)
    return (
      { select: 'Arraste para mover · Use os cantos para redimensionar', text: 'Clique para escrever' }[editor.tool] ||
      'Arraste na prancheta para desenhar'
    );
  // A barra da marcação já traz a instrução.
  if (marking) return '';
  if (extraSelection.size) return 'Setas movem todos · Shift + clique inclui ou remove';
  if (isWiring()) return 'Clique em um terminal e depois em outro · Esc encerra';
  if (isAiming()) return 'Clique na peça que deve receber a luz · Esc cancela';
  const { kind, id } = selection();
  if (
    kind === 'solid' &&
    isLocked(
      activeLayer().objects.find((o) => o.id === id),
      activeLayer(),
    )
  )
    return 'Bloqueado · L desbloqueia · ' + orbit;
  const chosen = kind === 'solid' && activeLayer().objects.find((o) => o.id === id);
  if (chosen && isOptical(chosen) && !activeLayer().motion?.body)
    return 'Arraste até o feixe para encaixar (segure Alt para soltar) · [ ] gira 1° · Shift 0,1°';
  if (kind === 'scene' && sceneHasLight()) return 'Arraste uma peça até o feixe para encaixar · [ ] gira 1°';
  if (kind === 'solid')
    return activeLayer().motion?.body === id
      ? 'A trajetória controla a posição deste objeto'
      : 'Arraste ou use as setas para mover · Ctrl + arrastar gira · Ctrl + roda redimensiona';
  if (kind === 'mark')
    return activeLayer().marks.find((m) => m.id === id).type === 'pin'
      ? 'Arraste o texto para afastá-lo do ponto'
      : 'Edite os pontos do feixe em Propriedades';
  if (kind === 'layer' && activeLayer().locked) return 'Bloqueada · L desbloqueia · ' + orbit;
  return (
    {
      scene: 'Clique em um item para selecionar · ' + orbit,
      layer: 'Duplo clique para desenhar · ' + orbit,
    }[kind] || orbit
  );
}
function syncHint() {
  const hint = document.querySelector('.hint'),
    text = message();
  if (hint.textContent !== text) hint.textContent = text;
}

export { syncHint };
