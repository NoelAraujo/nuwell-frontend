import { T } from './three.js';

// Vista: [distância, giro, inclinação, zoom, profundidade de cada camada, (opcionais: giro lateral, panX, panY)].
// Cenas antigas guardam só giro e inclinação; os opcionais vêm depois das profundidades.
const GRAUS = Math.PI / 180;

function orientacao(vista, camadas = 1) {
  return new T.Quaternion().setFromEuler(
    new T.Euler(-vista[2] * GRAUS, (vista[4 + camadas] || 0) * GRAUS, -vista[1] * GRAUS),
  );
}
/** Escreve `q` nos ângulos de `vista` (altera e devolve o mesmo array). */
function definirOrientacao(vista, q, camadas = 1) {
  const e = new T.Euler().setFromQuaternion(q);
  vista[1] = -e.z / GRAUS;
  vista[2] = -e.x / GRAUS;
  vista[4 + camadas] = e.y / GRAUS;
  return vista;
}
function interpolarVista(de, para, t, camadas = 1) {
  if (t >= 1) return para.slice();
  const vista = Array.from(
    { length: Math.max(de.length, para.length) },
    (_, i) => (de[i] ?? 0) * (1 - t) + (para[i] ?? 0) * t,
  );
  return definirOrientacao(vista, orientacao(de, camadas).slerp(orientacao(para, camadas), t), camadas);
}
const suavizar = (t) => t * t * (3 - 2 * t);

export { definirOrientacao, interpolarVista, orientacao, suavizar };
