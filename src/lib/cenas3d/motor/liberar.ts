import type { Object3D } from 'three';

interface Descartavel {
  dispose?: () => void;
  isTexture?: boolean;
  isInstancedMesh?: boolean;
  geometry?: Descartavel;
  material?: Descartavel | Descartavel[];
  uniforms?: Record<string, { value?: Descartavel }>;
}

function liberarMaterial(material: Descartavel) {
  for (const valor of Object.values(material) as (Descartavel | undefined)[]) {
    if (valor?.isTexture) valor.dispose?.();
  }
  for (const { value } of Object.values(material.uniforms ?? {})) if (value?.isTexture) value.dispose?.();
  material.dispose?.();
}

/** Libera geometrias, materiais e texturas de uma árvore. A árvore em si fica intacta. */
export function liberarArvore(raiz: Object3D) {
  raiz.traverse((no) => {
    const { geometry, material, isInstancedMesh } = no as Descartavel & Object3D;
    geometry?.dispose?.();
    if (isInstancedMesh) (no as Descartavel).dispose?.();
    for (const m of [material ?? []].flat()) liberarMaterial(m);
  });
}
