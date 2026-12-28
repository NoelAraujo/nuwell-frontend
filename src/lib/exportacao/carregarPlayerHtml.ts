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
import type { IdDisciplina } from '../cenas3d/tipos';
import { comoScriptDeEncaixe, type ScriptsPlayerHtml } from './gerarHtmlApresentacao';

export const SCRIPTS_PLAYER_HTML = {
  nucleo,
  flow,
  morph,
  etapas,
  miniaturas,
  encaixe: comoScriptDeEncaixe(nucleoEncaixe),
} as const;

export const SCRIPT_MIDIA_HTML = midia;

/**
 * Player dos blocos 3D do deck: só as partes usadas, com uma única cópia do Three.js. O pacote inteiro só é carregado
 * aqui, na exportação.
 */
export async function carregarPlayer3d({
  modelos,
  disciplinas,
  palco = false,
}: {
  modelos: boolean;
  disciplinas: readonly IdDisciplina[];
  /** Alguma cena é mostrada pelo mockup de formas 3D, que então vai junto. */
  palco?: boolean;
}): Promise<Pick<ScriptsPlayerHtml, 'objeto3d' | 'cena3d' | 'css3d' | 'modulos3d'>> {
  const cenas = disciplinas.length > 0 || palco;
  const palcoHtml = palco ? await (await import('../blocos/cena3d/palcoHtml.ts')).montarPalcoHtml() : '';
  if (!modelos && !cenas) return {};
  const { default: pacote } = await import('virtual:nuwell-player-3d');
  const entradas = [
    ...(modelos ? (['objeto3d'] as const) : []),
    ...(cenas ? (['motor', ...disciplinas] as const) : []),
  ];
  const nomes = new Set(entradas.flatMap((entrada) => pacote.dependencias[entrada]));
  return {
    ...(modelos && { objeto3d: pacote.inicioObjeto }),
    ...(cenas && { cena3d: pacote.inicioCena, css3d: pacote.css }),
    modulos3d: {
      ...Object.fromEntries([...nomes].map((nome) => [nome, pacote.arquivos[nome]!])),
      // Em JSON e sem "<": nada ali fecha o <script> que o carrega.
      ...(palcoHtml && { 'palco.json': JSON.stringify(palcoHtml).replace(/</g, '\\u003c') }),
    },
  };
}
