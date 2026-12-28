import type { SlideFragment } from './slideFragments';

export interface ScheduledFragment extends SlideFragment {
  step: number;
}

/** Passos internos (animação, marco, solução, linha do morph): continuam um por clique mesmo em grupo. */
const PASSO_INTERNO = /^(?:passo|evento|solution|equation|text-equation)\b/;

/**
 * Um clique por fragmento, na ordem recebida. Blocos do mesmo `grupo` entram juntos no clique do
 * primeiro deles; os passos internos de cada um vêm logo depois, bloco a bloco.
 */
export function scheduleFragments(fragments: SlideFragment[]): ScheduledFragment[] {
  const saida: ScheduledFragment[] = [];
  const feitos = new Set<number>();
  let step = 0;
  for (const fragment of fragments) {
    const { grupo } = fragment;
    if (grupo === undefined) {
      saida.push({ ...fragment, step: step++ });
      continue;
    }
    if (feitos.has(grupo)) continue;
    feitos.add(grupo);
    const entrada = step++;
    const vistos = new Set<string>();
    const depois: SlideFragment[] = [];
    for (const membro of fragments) {
      if (membro.grupo !== grupo) continue;
      if (vistos.has(membro.blockId) && PASSO_INTERNO.test(membro.part)) depois.push(membro);
      else saida.push({ ...membro, step: entrada });
      vistos.add(membro.blockId);
    }
    for (const membro of depois) saida.push({ ...membro, step: step++ });
  }
  return saida;
}

export function fragmentStepCount(fragments: ScheduledFragment[]): number {
  return fragments.reduce((count, fragment) => Math.max(count, fragment.step + 1), 0);
}
