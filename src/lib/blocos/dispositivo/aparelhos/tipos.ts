import type * as THREE from 'three';
import type { CorDispositivo } from '../modelo.ts';
import type { Recursos } from './recursos.ts';

export type LadoTela = 'principal' | 'secundaria';

export interface TelaAparelho {
  lado: LadoTela;
  malha: THREE.Mesh;
  /** Dimensões físicas da malha da tela, no plano local (NÃO giradas). */
  largura: number;
  altura: number;
  /** true: aparelho em paisagem. A textura precisa ter a proporção `altura/largura`
   * (use `proporcaoTextura`); o builder já aplica `center` e `rotation` à textura. */
  girar: boolean;
}

export interface MateriaisAparelho {
  corpo: THREE.MeshPhysicalMaterial;
  vidro: THREE.MeshPhysicalMaterial;
  escuro: THREE.MeshStandardMaterial;
  reflexo: THREE.MeshPhysicalMaterial;
}

export interface ContextoAparelho {
  mats: MateriaisAparelho;
  recursos: Recursos;
  cor: CorDispositivo;
  /** Opacidade do vidro refletor; 0 esconde a camada. */
  reflexo: number;
  texturas: Partial<Record<LadoTela, THREE.Texture>>;
}
