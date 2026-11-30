import * as THREE from 'three';
import { CORES_CORPO } from '../geometria.ts';
import type { CorDispositivo } from '../modelo.ts';
import type { Recursos } from './recursos.ts';
import type { MateriaisAparelho } from './tipos.ts';

/** Materiais compartilhados por todos os aparelhos de uma montagem (descartados uma vez só). */
export function criarMateriais(cor: CorDispositivo, reflexo: number, recursos: Recursos): MateriaisAparelho {
  const c = CORES_CORPO[cor];
  return {
    corpo: recursos.adotar(
      new THREE.MeshPhysicalMaterial({
        color: c.cor,
        metalness: c.metalico,
        roughness: c.rugosidade,
        clearcoat: 0.25,
        envMapIntensity: 1,
      }),
    ),
    vidro: recursos.adotar(
      new THREE.MeshPhysicalMaterial({
        color: 0x040406,
        roughness: 0.1,
        metalness: 0,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
      }),
    ),
    escuro: recursos.adotar(new THREE.MeshStandardMaterial({ color: 0x0a0b0d, roughness: 0.5, metalness: 0.3 })),
    // Reflexo de vidro: opacidade baixa (~5%); acima disso lava as cores da tela.
    reflexo: recursos.adotar(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        metalness: 1,
        roughness: 0.04,
        transparent: true,
        opacity: reflexo,
        envMapIntensity: 1,
        depthWrite: false,
      }),
    ),
  };
}
