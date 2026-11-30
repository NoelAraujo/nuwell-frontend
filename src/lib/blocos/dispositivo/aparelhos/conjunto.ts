import * as THREE from 'three';
import { CONJUNTO as C, DIMENSOES_CELULAR } from '../geometria.ts';
import { construirLaje } from './celular-tablet.ts';
import { pousar } from './formas.ts';
import { construirNotebook } from './notebook.ts';
import type { ContextoAparelho, TelaAparelho } from './tipos.ts';

/** Notebook (tela principal) + celular em pé à frente, levemente girado (tela secundária). Os dois apoiados no mesmo chão. */
export function construirConjunto(
  ctx: ContextoAparelho,
  abertura: number,
): { grupo: THREE.Group; telas: TelaAparelho[] } {
  const grupo = new THREE.Group();
  const nb = construirNotebook(ctx, abertura);
  pousar(nb.grupo);
  nb.grupo.position.x = C.notebookX;

  const cel = construirLaje(DIMENSOES_CELULAR, 'secundaria', ctx, false);
  cel.grupo.scale.setScalar(C.celularEscala);
  cel.grupo.rotation.y = THREE.MathUtils.degToRad(C.celularRotacaoYGraus);
  cel.grupo.position.set(C.celularX, 0, C.celularZ);
  pousar(cel.grupo);

  grupo.add(nb.grupo, cel.grupo);
  return { grupo, telas: [nb.tela, cel.tela] };
}
