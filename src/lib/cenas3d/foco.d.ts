import type { Object3D } from 'three';

/** `ids` vazio ou null desfaz o foco. */
export function aplicarFoco(solids: Map<string, Object3D>, ids: readonly string[] | null | undefined): void;
