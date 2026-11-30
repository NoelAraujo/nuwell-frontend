/* =======================================================================
   Registry de presets do motor.

   Este é o ÚNICO ponto de acoplamento entre o motor e os efeitos. Para
   portar para o frontend: copie `engine/` inteiro e registre os presets
   aqui — nada mais precisa saber quais efeitos existem.

   Para adicionar um efeito: crie `presets/novo.ts` com
   `export function run(tl, ctx)` e, opcionalmente, `export const timing`
   e `export const mood`; depois acrescente uma linha neste mapa e
   descreva o efeito em ../../catalog.ts.

   Convenção de nomes: o ID é o contrato (estável, em inglês, kebab-case);
   o rótulo em português vive no catálogo.

   O QUE NÃO ESTÁ AQUI
   -------------------
   `cubo` e `moeda` são do Swiper (`../useSwiperDeck.ts`), não têm `run`.
   Os outros 37 efeitos estão em `arquivo/`, fora do catálogo e fora do
   bundle, com as ideias anotadas em `arquivo/LEIA-ME.md`.
   ======================================================================= */

import * as none from './none.ts';
import * as fade from './fade.ts';

import * as editorial from './editorial.ts';
import * as morph from './morph.ts';
import * as proofScroll from './proof-scroll.ts';

import * as parallax from './parallax.ts';
import * as burn from './burn.ts';
import { slideHorizontal, slideVertical } from './slide.ts';

import type { PresetModule } from '../preset-types.ts';

const modules: Record<string, PresetModule> = {
  /* os dois mais simples — vocabulário que o frontend já tem */
  none,
  fade,
  /* deslize contínuo de câmera */
  'slide-x': slideHorizontal,
  'slide-y': slideVertical,
  /* conteúdo didático */
  editorial,
  morph,
  'proof-scroll': proofScroll,
  /* profundidade e cinema */
  parallax,
  /* a página se consome e dá lugar à próxima */
  burn,
};

/** { [id]: { run, timing?, mood?, motif? } } — o que `createFlowEngine` espera. */
export const PRESETS: Record<string, PresetModule> = Object.fromEntries(
  Object.entries(modules).map(([id, mod]) => [
    id,
    { run: mod.run, timing: mod.timing, mood: mod.mood ?? null, motif: mod.motif ?? null },
  ]),
);
