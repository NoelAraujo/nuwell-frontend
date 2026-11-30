import { ZOOM_DEFAULT, clampZoom } from '../../../zoom/zoomLimits';
import type { ModoPassos } from './modelo';

/**
 * Preferências do passo a passo do produto matricial. Vivem na SESSÃO (módulo):
 * reabrir o diálogo mantém o que o professor escolheu, mas nada vai para o
 * disco — só `windows/armazenamento.ts` toca o armazenamento do navegador.
 */
class PreferenciasProdutoMatricial {
  modo = $state<ModoPassos>('celula');
  indices = $state(true);
  zoom = $state(ZOOM_DEFAULT);

  ajustarZoom(valor: number) {
    this.zoom = clampZoom(valor);
  }
}

export const preferenciasProduto = new PreferenciasProdutoMatricial();
