/**
 * Carregador sob demanda dos micro-bundles Vanilla JS do player HTML.
 * Importado dinamicamente apenas quando o usuário dispara a exportação HTML,
 * mantendo zero bytes no carregamento inicial do editor.
 */

import nucleo from './player/nucleo.js?raw';
import flow from './player/flow.js?raw';
import morph from './player/morph.js?raw';
import etapas from './player/etapas.js?raw';

export const SCRIPTS_PLAYER_HTML = {
  nucleo,
  flow,
  morph,
  etapas,
} as const;
