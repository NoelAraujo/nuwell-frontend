import { ZOOM_DEFAULT, clampZoom } from '../../../zoom/zoomLimits';
import type { ModoNumero } from './formatacao';
import { VISAO_INICIAL } from './graficoSvg';

export type MetodoSistema = 'gauss' | 'cramer' | 'grafico';

/**
 * Preferências do sistema linear. Vivem na SESSÃO (módulo): reabrir a janela mantém o que o
 * professor escolheu, mas nada vai para o disco — só `windows/armazenamento.ts` toca o
 * armazenamento do navegador.
 */
class PreferenciasSistemaLinear {
  metodo = $state<MetodoSistema>('gauss');
  formato = $state<ModoNumero>('fracao');
  rotulos = $state(true);
  zoom = $state(ZOOM_DEFAULT);
  /** Giro e inclinação do gráfico 3D. */
  visao = $state<{ az: number; el: number }>({ ...VISAO_INICIAL });

  ajustarZoom(valor: number) {
    this.zoom = clampZoom(valor);
  }
}

export const preferenciasSistema = new PreferenciasSistemaLinear();
