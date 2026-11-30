/**
 * scene-aspect.js
 *
 * Política de aspecto das cenas 3D (Plotly `scene`).
 *
 * PROBLEMA QUE ESTE MÓDULO RESOLVE
 * --------------------------------
 * Uma esfera precisa parecer esfera. O código usava `aspectmode: 'cube'`, que
 * só entrega escala igual quando os RANGES dos três eixos são iguais — e o eixo
 * Z era fixado em [-15, 15] enquanto x/y iam de -5 a 5. Com isso 1 unidade de Z
 * media ~3x menos pixels que 1 unidade de X e a esfera saía como elipsoide
 * achatado.
 *
 * `aspectmode: 'data'` é o 1:1:1 de verdade: ele escala cada eixo pela própria
 * faixa de dados, então 1 unidade de X, Y e Z ocupam o mesmo comprimento na
 * tela. É o que o usuário chama de "aspect ratio 1:1:1".
 *
 * O range de Z também não deve ser um número mágico: ele sai dos DADOS (com uma
 * folga), senão a cena fica minúscula dentro de uma caixa quase vazia.
 */

/**
 * Aspecto da cena 3D — os DOIS modos que o usuário realmente vê:
 *
 *   ligado    → `'data'`: cada eixo é escalado pela própria faixa, então 1
 *               unidade de X, Y e Z mede o mesmo. É o 1:1:1 que mantém a esfera
 *               redonda e a sela com a curvatura certa.
 *   desligado → `'manual'` com a proporção do PAINEL: a caixa assume o formato
 *               do quadro (largo e baixo, num painel 16:9) e o dado é esticado
 *               para preenchê-lo. Distorção proposital — e a única que APARECE
 *               numa esfera, cujas faixas são iguais.
 *
 * Duas armadilhas que já custaram tempo aqui:
 *
 *   1. `'auto'` NÃO serve de "desligado". O Plotly o define como "bem
 *      proporcionado, usando `'data'` como padrão" — são o MESMO modo em cena
 *      3D, e a opção parecia não fazer nada.
 *   2. `'cube'` também não serve. Ele dá a mesma aresta aos três eixos, o que só
 *      distorce quando as FAIXAS diferem (toro, sela). Numa esfera (faixas
 *      iguais) o resultado é idêntico ao 1:1:1 — foi o que o professor viu ao
 *      ligar/desligar e concluir que "não estica".
 *
 * @param {boolean} enforceEqualScale escala igual entre os eixos (1:1:1)
 * @param {{panelAspect?: number|null}} [options] largura/altura do painel
 * @returns {{aspectmode: 'data'|'manual', aspectratio?: {x: number, y: number, z: number}}}
 */
export function resolveSceneAspect(enforceEqualScale, options = {}) {
  if (enforceEqualScale) return { aspectmode: 'data' };

  const panelAspect = Number(options?.panelAspect);
  if (!Number.isFinite(panelAspect) || panelAspect <= 0) {
    // Sem medida do painel (container ainda não montado): cai no cubo, que ao
    // menos respeita a proporção dos eixos entre si.
    return { aspectmode: 'cube' };
  }

  const ratio = Math.min(4, Math.max(0.5, panelAspect));
  return { aspectmode: 'manual', aspectratio: { x: ratio, y: ratio, z: 1 } };
}

/** Proporção do painel (largura/altura) para o modo `'manual'`. */
export function resolvePanelAspect(container) {
  const rect = container?.getBoundingClientRect?.();
  if (!rect || !rect.width || !rect.height) return null;
  return rect.width / rect.height;
}

/**
 * Faixa de Z a partir dos dados desenhados (grades 1D ou 2D).
 *
 * @param {Array<Array<number|null>>} zGrids grades de Z (uma por superfície)
 * @param {{fallback?: number, paddingRatio?: number, minSpan?: number}} [options]
 * @returns {[number, number]}
 */
export function resolveZRange(zGrids, options = {}) {
  const { fallback = 15, paddingRatio = 0.06, minSpan = 1e-9 } = options;

  let min = Infinity;
  let max = -Infinity;

  const visit = (value) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (typeof value !== 'number' || !Number.isFinite(value)) return;
    if (value < min) min = value;
    if (value > max) max = value;
  };

  (Array.isArray(zGrids) ? zGrids : []).forEach(visit);

  if (!Number.isFinite(min) || !Number.isFinite(max)) return [-fallback, fallback];

  // Dado constante (plano z = c): sem folga a câmera olha para um plano de
  // espessura zero e o Plotly escolhe uma faixa arbitrária.
  if (max - min < minSpan) {
    const center = (min + max) / 2;
    const half = fallback / 2;
    return [center - half, center + half];
  }

  const padding = (max - min) * paddingRatio;
  return [min - padding, max + padding];
}
