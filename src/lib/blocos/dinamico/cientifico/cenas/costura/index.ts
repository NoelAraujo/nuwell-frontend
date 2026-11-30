import type { DesenharCena } from '../../contrato';
import { pontosCostura } from './pontos-costura';
import { tramaTecido } from './trama-tecido';
import { moldesCostura } from './moldes-costura';
import { linhasAgulhas } from './linhas-agulhas';
import { bordado } from './bordado';

/*
 * Fundos animados do grupo "costura". Espaço lógico 1000 × 600, funções puras
 * de t (sem aleatoriedade nem estado entre quadros). Os objetos ficam nas
 * bordas; a faixa central (20–80 % × 30–70 %) recebe só traços leves.
 */

export const cenas: Record<string, DesenharCena> = {
  'pontos-costura': pontosCostura,
  'trama-tecido': tramaTecido,
  'moldes-costura': moldesCostura,
  'linhas-agulhas': linhasAgulhas,
  bordado,
};
