/* =======================================================================
   Preset — none
   Troca instantânea, sem animação. Existe para que "sem transição" seja
   uma escolha de primeira classe do motor, e não um caso especial no
   orquestrador.

   O core já deixou as peças do destino com opacity 0 para evitar flash;
   aqui elas voltam ao neutro de uma vez, no mesmo frame.
   ======================================================================= */

import { RESET_PIECE } from '../config.ts';
import type { FlowTimeline, PresetContext } from '../preset-types.ts';

export const timing = { beat: 0, travel: 0, ease: 'none' } as const;

export function run(
  tl: FlowTimeline,
  { from, to, piecesOf, camera, background }: Pick<PresetContext, 'from' | 'to' | 'piecesOf' | 'camera' | 'background'>,
): void {
  if (camera) tl.set(camera, { x: 0, y: 0, scale: 1, rotationZ: 0 }, 0);
  if (background) tl.set(background, { x: 0, y: 0, scale: 1 }, 0);

  tl.set(piecesOf(to), RESET_PIECE, 0);
  tl.set(piecesOf(from), { ...RESET_PIECE, opacity: 0 }, 0);
}

export default { timing, run };
