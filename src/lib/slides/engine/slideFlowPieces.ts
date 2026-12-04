import { prepareSlideFlowLines, clearSlideFlowLines } from './slideFlowLines';

const ROLE_BY_BLOCK_CLASS: Record<string, string> = {
  'd-title': 'title',
  'd-intro': 'desc',
  'd-metric': 'hero',
  'd-photo': 'hero',
  'd-list': 'viz',
  'd-equation': 'theorem',
  'd-quote': 'desc',
};

/**
 * Papel coreográfico de uma peça: o que o elemento É manda — cabeçalho e rodapé
 * primeiro, depois os seletores de conteúdo, na ordem em que a primeira versão
 * aninhava as ternárias. Quando nada casa, o tipo do bloco que o contém decide.
 */
function roleFor(element: HTMLElement, block: HTMLElement | null): string {
  if (element.classList.contains('deck-header')) return 'badge';
  if (element.classList.contains('deck-footer')) return 'action';
  if (element.matches('h1,h2,h3')) return 'title';
  if (element.matches('figure,img,figcaption')) return 'hero';
  if (element.matches('li')) return 'viz';
  if (element.matches('strong,b')) return 'hero';
  if (element.matches('span') && block?.classList.contains('d-equation')) return 'theorem';
  const blockClass = Object.keys(ROLE_BY_BLOCK_CLASS).find((name) => block?.classList.contains(name));
  return ROLE_BY_BLOCK_CLASS[blockClass ?? ''] ?? 'desc';
}

/** Marks fragments, or entire visual blocks when the preset moves their surfaces. */
export function markSlideFlowPieces(
  scene: HTMLElement | null,
  granularity: 'fragments' | 'blocks' = 'fragments',
): HTMLElement[] {
  if (!scene) return [];
  clearSlideFlowPieces(scene);
  const targets = [
    ...scene.querySelectorAll<HTMLElement>(
      granularity === 'blocks'
        ? '.deck-content > [data-block], .deck-area-unificada > [data-block]'
        : '[data-flow-fragment]',
    ),
  ].filter(
    (element) =>
      !element.closest('[hidden]') &&
      !(element.dataset.fragmentState === 'future' && element.closest('[data-presentation-mode="reveal"]')),
  );
  // In item mode the list heading is outside the selected fragments, but must
  // still leave with its slide. Do not stamp nested pieces twice.
  if (granularity === 'fragments')
    scene.querySelectorAll<HTMLElement>('.d-list > h2').forEach((element) => {
      if (
        !element.closest('[hidden]') &&
        !targets.includes(element) &&
        !targets.some((target) => target.contains(element))
      )
        targets.push(element);
    });
  targets.push(...scene.querySelectorAll<HTMLElement>('.deck-header, .deck-footer'));
  for (const element of targets) {
    element.classList.add('piece');
    element.dataset.role = roleFor(element, element.closest<HTMLElement>('[data-block]'));
  }
  if (granularity === 'blocks' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    prepareSlideFlowLines(scene);
  }
  return targets;
}

export function clearSlideFlowPieces(scene: HTMLElement | null): void {
  if (scene) clearSlideFlowLines(scene);
  const blocksToRefit = new Set<HTMLElement>();
  scene?.querySelectorAll<HTMLElement>('.piece').forEach((element) => {
    const block = element.closest<HTMLElement>('[data-block]');
    if (block) blocksToRefit.add(block);
    element.classList.remove('piece');
    delete element.dataset.role;
    element.style.removeProperty('transform');
    element.style.removeProperty('filter');
    element.style.removeProperty('clip-path');
    element.style.removeProperty('opacity');
    element.style.removeProperty('transform-origin');
  });
  for (const block of blocksToRefit) {
    block.dispatchEvent(new Event('contentgeometrychange'));
  }
}
