// Destaque da etapa: quem está fora do foco fica translúcido e sem sombra. Quem está nele não muda de cor, porque
// a cor informa (faixas de resistor, polos de ímã, vetores).
const SEMPRE_VISIVEIS = new Set(['opt-mesa', 'opt-destaque']);
const OPACIDADE_FORA = 0.16;

/** Aparência original do material, guardada na primeira vez para o foco ser reversível. */
function original(material) {
  return (material.userData.semFoco ??= {
    opacity: material.opacity ?? 1,
    transparent: !!material.transparent,
    depthWrite: material.depthWrite ?? true,
  });
}
function ajustarMaterial(material, esmaecido) {
  const base = original(material);
  material.opacity = esmaecido ? Math.min(base.opacity, OPACIDADE_FORA) : base.opacity;
  material.transparent = esmaecido || base.transparent;
  material.depthWrite = !esmaecido && base.depthWrite;
  material.needsUpdate = true;
}
/** `solids`: Map id → grupo da peça, com `userData.pick.o`. `ids` vazio ou null desfaz o foco. */
function aplicarFoco(solids, ids) {
  const foco = ids?.length ? new Set(ids) : null;
  for (const [id, holder] of solids) {
    const esmaecido = !!foco && !foco.has(id) && !SEMPRE_VISIVEIS.has(holder.userData.pick?.o.fixture);
    holder.traverse((node) => {
      if (!node.isMesh || !node.material) return;
      node.userData.sombraOriginal ??= node.castShadow;
      node.castShadow = !esmaecido && node.userData.sombraOriginal;
      for (const material of [].concat(node.material)) ajustarMaterial(material, esmaecido);
    });
  }
}

export { aplicarFoco };
