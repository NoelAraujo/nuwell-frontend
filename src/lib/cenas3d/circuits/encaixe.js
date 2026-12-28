// Encaixe na protoboard: procura o deslocamento que leva todos os terminais de uma peça a furos.
// Puro (sem DOM, sem Three.js): o editor e os testes usam este arquivo.

/** Metade do passo de 6,25 das coordenadas dos fios: chave de um ponto na grade. */
const CELL = 6.25;

/**
 * Deslocamento `[dx, dy, dz]` que põe cada ponto em um furo, o menor possível até `reach` mm (padrão: 50 mm mais a largura em y da peça), ou null.
 * `points`: posições atuais dos terminais. `holes`: [{ point: [x, y, z], strip }]. Dois pontos nunca caem na
 * mesma tira (seria um curto). `taken(furo)` diz se o furo já está ocupado; com `free`, a tira inteira
 * precisa estar livre.
 */
export function fit(points, holes, { reach, taken = () => false, free } = {}) {
  if (!points.length || !holes.length) return null;
  // Peça de duas fileiras (DIP) só cabe no canal: procura mais longe.
  const ys = points.map((p) => p[1]);
  reach ??= 50 + Math.max(...ys) - Math.min(...ys);
  const [x0, y0] = holes[0].point;
  const cell = (x, y) => `${Math.round((x - x0) / CELL)},${Math.round((y - y0) / CELL)}`;
  const grid = new Map(holes.map((h) => [cell(h.point[0], h.point[1]), h]));
  const holeAt = (x, y) => {
    const h = grid.get(cell(x, y));
    return h && Math.hypot(h.point[0] - x, h.point[1] - y) < 1 ? h : null;
  };
  const [first] = points;
  const near = holes
    .map((h) => [Math.hypot(h.point[0] - first[0], h.point[1] - first[1]), h])
    .filter(([d]) => d <= reach)
    .sort((a, b) => a[0] - b[0]);
  let best = null;
  for (const [distance, hole] of near) {
    if (best && distance >= best.cost) break;
    const by = [0, 1, 2].map((i) => hole.point[i] - first[i]);
    const strips = new Set();
    let cost = distance;
    for (const p of points) {
      const h = holeAt(p[0] + by[0], p[1] + by[1]);
      if (!h || strips.has(h.strip) || Math.abs(h.point[2] - p[2] - by[2]) > 1 || (free && !free(h))) {
        cost = Infinity;
        break;
      }
      strips.add(h.strip);
      // Dois pinos não cabem no mesmo furo: o ocupado só serve se não houver outro por perto.
      if (taken(h)) cost += 1000;
    }
    if (cost < (best?.cost ?? Infinity)) best = { cost, by };
  }
  return best?.by ?? null;
}
