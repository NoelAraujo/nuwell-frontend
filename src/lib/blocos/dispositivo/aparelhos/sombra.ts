import * as THREE from 'three';
import { FOLGA_SOMBRA, medidasSombra } from '../geometria.ts';
import type { CaixaAparelho } from '../geometria.ts';
import type { Recursos } from './recursos.ts';

/**
 * Sombra no chão PRESA ao aparelho: deve ser filha do mesmo grupo que gira, rente à
 * base e do tamanho da base. Parada no mundo, a frente do notebook afundaria abaixo
 * do plano com a inclinação e a sombra passaria por cima do corpo.
 * Textura e material são do builder (descartados com ele).
 */
export function criarSombra(caixa: CaixaAparelho, visivel: boolean, recursos: Recursos): THREE.Mesh {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const c = cv.getContext('2d');
  if (c) {
    const g = c.createRadialGradient(128, 128, 4, 128, 128, 126);
    g.addColorStop(0, 'rgba(0,0,0,.78)');
    g.addColorStop(0.45, 'rgba(0,0,0,.38)');
    g.addColorStop(0.75, 'rgba(0,0,0,.1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
  }
  const textura = recursos.adotar(new THREE.CanvasTexture(cv));
  const material = recursos.adotar(
    new THREE.MeshBasicMaterial({ map: textura, transparent: true, depthWrite: false, toneMapped: false }),
  );
  const sombra = new THREE.Mesh(recursos.adotar(new THREE.PlaneGeometry(1, 1)), material);
  const medidas = medidasSombra(caixa);
  sombra.name = 'sombra';
  sombra.rotation.x = -Math.PI / 2;
  sombra.scale.set(medidas.largura, medidas.profundidade, 1);
  sombra.position.y = -caixa.altura / 2 - FOLGA_SOMBRA;
  sombra.renderOrder = -1;
  sombra.visible = visivel;
  sombra.userData.sombra = true;
  return sombra;
}
