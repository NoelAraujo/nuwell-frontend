import { editor } from '../core/state.js';

// Alvo: { kind, layer, id } como em core/selection.js.
const sameTarget = (a, b) => a === b || (!!a && !!b && a.kind === b.kind && a.layer === b.layer && a.id === b.id);
function nameOf({ kind, layer, id }) {
  const l = editor.layers[layer];
  if (kind === 'solid') return l.objects?.find((o) => o.id === id)?.name || 'Objeto';
  if (kind === 'mark') {
    const m = l.marks?.find((m) => m.id === id);
    return m?.type === 'pin' ? m.text || 'Anotação' : 'Feixe';
  }
  return { scene: 'Câmera e vista', motion: 'Trajetória', plot: 'Gráfico 3D', flow: 'Fluxo' }[kind] || l.name;
}
function iconOf({ kind, layer, id }) {
  if (kind !== 'mark') return kind;
  return editor.layers[layer].marks?.find((m) => m.id === id)?.type === 'pin' ? 'pin' : 'beam';
}
/** Aceita também o id de um objeto ou de uma marcação. */
function findTarget(ref) {
  if (!ref || typeof ref === 'object') return ref || null;
  for (const [layer, l] of editor.layers.entries()) {
    if (l.objects?.some((o) => o.id === ref)) return { kind: 'solid', layer, id: ref };
    if (l.marks?.some((m) => m.id === ref)) return { kind: 'mark', layer, id: ref };
  }
  return null;
}

export { findTarget, iconOf, nameOf, sameTarget };
