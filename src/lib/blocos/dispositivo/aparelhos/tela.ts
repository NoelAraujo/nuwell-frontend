import * as THREE from 'three';
import { COR_TELA_NEUTRA } from '../geometria.ts';
import { planoArredondado } from './formas.ts';
import type { Recursos } from './recursos.ts';
import type { LadoTela, TelaAparelho } from './tipos.ts';

/**
 * Troca a textura de uma tela SEM refazer o aparelho. A textura anterior e a nova
 * pertencem ao motor: nada é descartado aqui. `null` volta ao quadro neutro.
 * Em paisagem o conteúdo precisa ficar em pé: gira a TEXTURA (não só o aparelho).
 */
export function aplicarTextura(tela: TelaAparelho, textura: THREE.Texture | null | undefined): void {
  const material = tela.malha.material as THREE.MeshBasicMaterial;
  if (textura) {
    if (tela.girar) {
      textura.center.set(0.5, 0.5);
      textura.rotation = -Math.PI / 2;
    }
    material.map = textura;
    material.color.set(0xffffff);
  } else {
    material.map = null;
    material.color.set(COR_TELA_NEUTRA);
  }
  material.needsUpdate = true;
}

/** Tela como plano arredondado, sem tone mapping (a imagem mostra as cores originais). */
export function criarTela(
  lado: LadoTela,
  largura: number,
  altura: number,
  raio: number,
  z: number,
  girar: boolean,
  textura: THREE.Texture | undefined,
  recursos: Recursos,
): TelaAparelho {
  const material = recursos.adotar(new THREE.MeshBasicMaterial({ color: COR_TELA_NEUTRA, toneMapped: false }));
  const malha = new THREE.Mesh(recursos.adotar(planoArredondado(largura, altura, raio)), material);
  malha.position.z = z;
  malha.name = `tela-${lado}`;
  const tela: TelaAparelho = { lado, malha, largura, altura, girar };
  aplicarTextura(tela, textura);
  return tela;
}
