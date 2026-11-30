import type { DadosObjeto3d, VetorObjeto3d } from './modelo.ts';

export const limitar = (valor: number, minimo: number, maximo: number) => Math.min(maximo, Math.max(minimo, valor));
const emRadianos = (graus: number) => (graus * Math.PI) / 180;

/** Centro e fator que levam a caixa do modelo ao cubo de maior lado 1, centrado na origem. */
export function normalizacao(minimo: VetorObjeto3d, maximo: VetorObjeto3d) {
  const lado = Math.max(maximo.x - minimo.x, maximo.y - minimo.y, maximo.z - minimo.z);
  if (!Number.isFinite(lado) || lado <= 0) throw new Error('O modelo não contém geometria visível.');
  const centro = { x: (minimo.x + maximo.x) / 2, y: (minimo.y + maximo.y) / 2, z: (minimo.z + maximo.z) / 2 };
  return { centro, fator: 1 / lado };
}

/** Posição da câmera na esfera em volta do alvo: azimute em torno do eixo y, elevação acima do plano xz. */
export function posicaoOrbital(camera: DadosObjeto3d['camera']): VetorObjeto3d {
  const azimute = emRadianos(camera.azimute),
    elevacao = emRadianos(camera.elevacao);
  const { alvo, distancia } = camera;
  return {
    x: alvo.x + Math.sin(azimute) * Math.cos(elevacao) * distancia,
    y: alvo.y + Math.sin(elevacao) * distancia,
    z: alvo.z + Math.cos(azimute) * Math.cos(elevacao) * distancia,
  };
}

/** Posição do ponteiro como fração (0 a 1) do retângulo. */
export function pontoDoPonteiro(
  x: number,
  y: number,
  retangulo: { left: number; top: number; width: number; height: number },
) {
  return {
    x: limitar((x - retangulo.left) / Math.max(1, retangulo.width), 0, 1),
    y: limitar((y - retangulo.top) / Math.max(1, retangulo.height), 0, 1),
  };
}

/** Ponto em coordenadas normalizadas da câmera (-1 a 1) para fração do quadro (y para baixo) e se está à vista. */
export function projecaoNoQuadro(ponto: VetorObjeto3d) {
  const dentroDoCubo = Math.abs(ponto.x) <= 1 && Math.abs(ponto.y) <= 1 && ponto.z >= -1 && ponto.z <= 1;
  return { x: (ponto.x + 1) / 2, y: (1 - ponto.y) / 2, visivel: dentroDoCubo };
}

/** Distância é relativa ao modelo normalizado. O trilho usa escala logarítmica,
 * com a mesma precisão proporcional perto e longe, respeitando os limites do bloco. */
function limitesDaDistancia(minimo: number, maximo: number) {
  const min = Number.isFinite(minimo) && minimo > 0 ? minimo : 0.5;
  const max = Number.isFinite(maximo) && maximo >= min ? maximo : min;
  return { min, max };
}
export function distanciaParaSlider(distancia: number, minimo: number, maximo: number): number {
  const { min, max } = limitesDaDistancia(minimo, maximo);
  if (min === max) return 0;
  const valor = Number.isFinite(distancia) ? limitar(distancia, min, max) : min;
  return limitar(((Math.log(valor) - Math.log(min)) / (Math.log(max) - Math.log(min))) * 100, 0, 100);
}
export function sliderParaDistancia(posicao: number, minimo: number, maximo: number): number {
  const { min, max } = limitesDaDistancia(minimo, maximo);
  const t = limitar(Number.isFinite(posicao) ? posicao : 0, 0, 100) / 100;
  if (t === 0 || min === max) return min;
  if (t === 1) return max;
  return limitar(Number(Math.exp(Math.log(min) + t * (Math.log(max) - Math.log(min))).toPrecision(12)), min, max);
}
