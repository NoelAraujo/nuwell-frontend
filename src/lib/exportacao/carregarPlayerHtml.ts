/**
 * Carregador sob demanda dos micro-bundles Vanilla JS do player HTML.
 * Importado dinamicamente apenas quando o usuário dispara a exportação HTML,
 * mantendo zero bytes no carregamento inicial do editor.
 */

import nucleo from './player/nucleo.js?raw';
import flow from './player/flow.js?raw';
import morph from './player/morph.js?raw';
import midia from './player/midia.js?raw';
import etapas from './player/etapas.js?raw';
import miniaturas from './player/miniaturas.js?raw';
import nucleoEncaixe from '../actions/encaixe/nucleo.js?raw';
import { comoScriptDeEncaixe } from './gerarHtmlApresentacao';

export const SCRIPTS_PLAYER_HTML = {
  nucleo,
  flow,
  morph,
  etapas,
  miniaturas,
  encaixe: comoScriptDeEncaixe(nucleoEncaixe),
} as const;

export const SCRIPT_MIDIA_HTML = midia;
export const carregarPlayer3d = async () => (await import('virtual:nuwell-player-3d')).default;
