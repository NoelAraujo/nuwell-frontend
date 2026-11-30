// Adaptado de nuwell-frontend/src/lib/image-perspective/perspectiveCore.ts (núcleo puro existente).
// Transpilação para o laboratório estático; sem alteração da matemática.
/* =======================================================================
   perspectiveCore.ts — matemática do corretor de perspectiva
   -----------------------------------------------------------------------
   PORTADO de mockup/corretor-perspectiva/js/perspective-core.js. Arquivo
   puro (sem DOM, sem React), tipado, sem nenhuma reescrita da matemática.

   O que ele sabe fazer:
     1. solveLinear      — sistema n×n por eliminação de Gauss c/ pivô parcial
     2. homographyTo     — H que leva coordenadas DE A PARA B (4 pontos)
     3. applyHomography  — aplica H a um ponto
     4. quadArea         — área sinalizada (fórmula do sapateiro)
     5. isQuadValid      — convexidade, finitude, auto-interseção, ângulos
     6. centroid          — ponto médio
     7. orderCorners     — 4 pontos arbitrários -> TL,TR,BR,BL (invariante à ordem)
     8. outputSize       — dimensões do resultado (distorção mínima)
     9. warpImageData    — remapeamento com interpolação bilinear (clamp-to-edge)
    10. correctedQuad    — H saída->entrada para um quadrilátero e tamanho
    11. autoDetectQuad   — desativada (ver seção 6)

   ======================================================================= */
const EPS = 1e-12;
/* ── 1. Álgebra linear ─────────────────────────────────────────────────── */
/**
 * Resolve A·x = b por eliminação de Gauss com pivotamento parcial.
 * @returns solução, ou null se a matriz for singular (pontos colineares /
 *   quadrilátero degenerado).
 */
export function solveLinear(A, b) {
  const n = b.length;
  const m = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(m[row][col]) > Math.abs(m[pivot][col])) pivot = row;
    }
    if (Math.abs(m[pivot][col]) < 1e-10) return null;
    if (pivot !== col) {
      const tmp = m[col];
      m[col] = m[pivot];
      m[pivot] = tmp;
    }
    const d = m[col][col];
    for (let j = col; j <= n; j++) m[col][j] /= d;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = m[row][col];
      if (factor === 0) continue;
      for (let j = col; j <= n; j++) m[row][j] -= factor * m[col][j];
    }
  }
  return m.map((row) => row[n]);
}
/* ── 2. Homografia ─────────────────────────────────────────────────── */
/**
 * Homografia 3×3 (8 primeiros termos de h; h33 implícito = 1) que leva cada
 * ponto de `from` no ponto correspondente de `to`.
 *
 * @returns [h1..h8], aplicada como
 *   X = (h1·x + h2·y + h3) / (h7·x + h8·y + 1)
 *   Y = (h4·x + h5·y + h6) / (h7·x + h8·y + 1)
 */
export function homographyTo(from, to) {
  if (from.length !== 4 || to.length !== 4) return null;
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = from[i];
    const X = to[i].x;
    const Y = to[i].y;
    A.push([x, y, 1, 0, 0, 0, -X * x, -X * y]);
    b.push(X);
    A.push([0, 0, 0, x, y, 1, -Y * x, -Y * y]);
    b.push(Y);
  }
  return solveLinear(A, b);
}
/** Aplica uma homografia a um ponto. */
export function applyHomography(H, x, y) {
  const den = H[6] * x + H[7] * y + 1;
  if (Math.abs(den) < EPS) return null;
  return {
    x: (H[0] * x + H[1] * y + H[2]) / den,
    y: (H[3] * x + H[4] * y + H[5]) / den,
  };
}
/** Área do quadrilátero (fórmula do sapateiro). Sinal indica orientação. */
export function quadArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}
/**
 * Verdade quando o quadrilátero é geometricamente válido para o warp:
 * convexo, com área suficiente e sem três pontos quase colineares.
 * Sem essa checagem, um canto arrastado para dentro produz um resultado
 * esparramado silenciosamente — o pior tipo de bug num professor.
 */
export function isQuadValid(pts) {
  // coordenadas finitas: linhas quase paralelas podem produzir um canto em
  // Infinity — entra aqui, não no warp
  for (const p of pts)
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
  if (Math.abs(quadArea(pts)) < 16) return false;
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = pts[(i + 3) % 4];
    const b = pts[i];
    const c = pts[(i + 1) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    const ab = Math.hypot(b.x - a.x, b.y - a.y);
    const bc = Math.hypot(c.x - b.x, c.y - b.y);
    if (ab < 4 || bc < 4) return false;
    // ângulo quase raso => três pontos alinhados
    if (Math.abs(cross) / (ab * bc) < 0.02) return false;
    // CONVEXIDADE: todos os giros no mesmo sentido. Sem isso, um quad côncavo
    // (canto arrastado para dentro) passa e o warp esparrama silenciosamente.
    const s2 = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s2;
    else if (s2 !== sign) return false;
  }
  // auto-interseção de lados opostos (ordem errada dos vértices)
  const segIntersect = (p1, p2, p3, p4) => {
    const d = (a, b, c) =>
      (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const d1 = d(p3, p4, p1);
    const d2 = d(p3, p4, p2);
    const d3 = d(p1, p2, p3);
    const d4 = d(p1, p2, p4);
    return (
      ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
      ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
    );
  };
  if (segIntersect(pts[0], pts[1], pts[2], pts[3])) return false;
  if (segIntersect(pts[1], pts[2], pts[3], pts[0])) return false;
  return true;
}
/* ── 3. Ordenação dos cantos ──────────────────────────────────────────── */
/** Ponto médio. */
export function centroid(pts) {
  const s = pts.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), {
    x: 0,
    y: 0,
  });
  return { x: s.x / pts.length, y: s.y / pts.length };
}
/**
 * Reordena 4 pontos arbitrários para TL, TR, BR, BL — o professor pode clicar
 * os cantos em QUALQUER ordem.
 *
 *   1. ordena em sentido horário de leitura em torno do centroide (y↓ na tela);
 *   2. a base é a aresta mais longa ENTRE as mais alinhadas com o eixo
 *      HORIZONTAL da imagem;
 *   3. TL = extremidade esquerda da base.
 *
 * O critério do passo 2 mudou por medição: escolher simplesmente "a aresta mais
 * longa" acerta o slide deitado (onde os lados longos já são os horizontais),
 * mas GIRA 90° uma página em pé — um retrato de 800×1200 saía 1190×610. Usar a
 * direção na imagem respeita a orientação do professor nos dois casos.
 *
 * Limite que sobra: um plano girado de propósito (~45°) e um quadrado perfeito
 * não têm "base" geométrica — a escolha é determinística e há o botão
 * "Girar 90°" no editor como escape explícito.
 */
export function orderCorners(pts) {
  if (pts.length !== 4) return pts.slice();
  const c = centroid(pts);
  // y cresce para BAIXO na tela: ângulo crescente em torno do centro já vem em
  // sentido horário de leitura — a ordem natural TL -> TR -> BR -> BL.
  const ring = [...pts].sort(
    (a, b) =>
      Math.atan2(a.y - c.y, a.x - c.x) - Math.atan2(b.y - c.y, b.x - c.x),
  );
  const edgeLength = (i) =>
    Math.hypot(
      ring[(i + 1) % 4].x - ring[i].x,
      ring[(i + 1) % 4].y - ring[i].y,
    );
  /** `true` quando a aresta é mais horizontal que vertical NA IMAGEM. */
  const isHorizontalEdge = (i) =>
    Math.abs(ring[(i + 1) % 4].x - ring[i].x) >=
    Math.abs(ring[(i + 1) % 4].y - ring[i].y);
  // base = a mais longa entre as horizontais; sem nenhuma horizontal (plano
  // girado), vale a mais longa de todas
  const horizontals = [0, 1, 2, 3].filter(isHorizontalEdge);
  const candidates = horizontals.length > 0 ? horizontals : [0, 1, 2, 3];
  let longest = candidates[0];
  for (const i of candidates) {
    if (edgeLength(i) > edgeLength(longest)) longest = i;
  }
  let [tl, tr, br, bl] = [
    ring[longest],
    ring[(longest + 1) % 4],
    ring[(longest + 2) % 4],
    ring[(longest + 3) % 4],
  ];
  if (tl.x > tr.x) {
    [tl, tr, br, bl] = [tr, tl, bl, br];
  }
  // o "topo" escolhido pode ter saído como a base do plano: roda 180°
  if ((tl.y + tr.y) / 2 > (bl.y + br.y) / 2) {
    [tl, tr, br, bl] = [bl, br, tr, tl];
  }
  return [tl, tr, br, bl];
}
/**
 * Gira o quadrilátero em passos de 90° (sentido horário na tela).
 *
 * Escape para a ambiguidade que a geometria não resolve: um quadrado perfeito,
 * ou uma foto que o professor tirou girada. Quatro passos voltam ao original.
 */
export function rotateQuad(quad, quarters) {
  if (quad.length !== 4) return quad.slice();
  const steps = ((Math.round(quarters) % 4) + 4) % 4;
  if (steps === 0) return quad.slice();
  const rotated = quad.slice();
  for (let i = 0; i < 4; i++) rotated[(i + steps) % 4] = quad[i];
  return rotated;
}
/* ── 4. Dimensão do resultado ──────────────────────────────────────────── */
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/**
 * Largura/altura que introduzem MENOS distorção de aspecto. Usar só a média
 * dos lados opostos achata o plano quando a foto tem forte encurtamento:
 * pegamos o máximo entre a média e a menor diagonal × fator de abertura, que
 * converge à média em planos quase frontais e cresce conforme o trapézio fecha.
 */
export function outputSize(quad, maxSide = 1600) {
  const [tl, tr, br, bl] = quad;
  const wAvg = (dist(tl, tr) + dist(bl, br)) / 2;
  const hAvg = (dist(tl, bl) + dist(tr, br)) / 2;
  const dMin = Math.min(dist(tl, br), dist(tr, bl));
  const openness = Math.max(wAvg, hAvg) / (dMin || 1);
  let w = Math.max(wAvg, dMin * (openness > 1.35 ? 0.9 : 0.82));
  let h = Math.max(hAvg, dMin * (openness > 1.35 ? 0.9 : 0.82));
  // preserva a proporção do quadrilátero em vez de esticar cada eixo solto
  const ratio = wAvg / (hAvg || 1);
  if (ratio >= 1) h = w / ratio;
  else w = h * ratio;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
}
/* ── 5. Remapeamento (warp) ──────────────────────────────────────────── */
function sampleBilinear(srcData, sw, sh, x, y, out, offset) {
  // clamp-to-edge: a borda se estende em vez de virar faixa preta
  const fx = Math.min(Math.max(x, 0), sw - 1);
  const fy = Math.min(Math.max(y, 0), sh - 1);
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const jx = Math.min(ix + 1, sw - 1);
  const jy = Math.min(iy + 1, sh - 1);
  const tx = fx - ix;
  const ty = fy - iy;
  const i00 = (iy * sw + ix) << 2;
  const i10 = (iy * sw + jx) << 2;
  const i01 = (jy * sw + ix) << 2;
  const i11 = (jy * sw + jx) << 2;
  const w00 = (1 - tx) * (1 - ty);
  const w10 = tx * (1 - ty);
  const w01 = (1 - tx) * ty;
  const w11 = tx * ty;
  for (let c = 0; c < 4; c++) {
    out[offset + c] =
      srcData[i00 + c] * w00 +
      srcData[i10 + c] * w10 +
      srcData[i01 + c] * w01 +
      srcData[i11 + c] * w11;
  }
}
/**
 * Faz o warp de `src.data` ({data, width, height}) para uma imagem outW×outH,
 * usando a homografia que leva o retângulo de saída ao quadrilátero de entrada.
 * Interpolação bilinear, clamp-to-edge. Retorna Uint8ClampedArray.
 */
export function warpImageData(src, size, H) {
  const { data: srcData, width: sw, height: sh } = src;
  const { width: ow, height: oh } = size;
  const out = new Uint8ClampedArray(ow * oh * 4);
  const [h1, h2, h3, h4, h5, h6, h7, h8] = H;
  for (let y = 0, p = 0; y < oh; y++) {
    const ay = h2 * y + h3;
    const by = h5 * y + h6;
    const dy = h8 * y + 1;
    for (let x = 0; x < ow; x++, p += 4) {
      const den = h7 * x + dy;
      if (den === 0) continue;
      const sx = (h1 * x + ay) / den;
      const sy = (h4 * x + by) / den;
      if (sx < -1 || sy < -1 || sx > sw || sy > sh) continue;
      sampleBilinear(srcData, sw, sh, sx, sy, out, p);
    }
  }
  return out;
}
/* ── 6. Detecção automática de cantos ───────────────────────────────── */
/**
 * @DESABILITADA — retorna sempre `null`. Mantida como ponto de extensão.
 *
 * A detecção automática foi implementada (Otsu adaptativo por blocos +
 * flood-fill de bordas para preencher buracos + morfologia + casca convexa +
 * mínimo paralelogramo envolvente + suporte de borda no perímetro) e passou
 * por alguns casos controlados, mas:
 *   - depende de heurísticas que falham em slides escuros, fundos claros e
 *     cenas com muita textura (o ambiente real de uma sala de aula);
 *   - sem um score de confiança robusto, inventa um quadrilátero quando o
 *     acerto é < 60% — e um quad ERRADO é pior que nenhum.
 *
 * O produto prioriza o caminho MANUAL (arraste 4 cantos → warp ao vivo), que
 * é determinístico e já verificado. Reativar é só preencher este corpo.
 *
 * @returns null
 */
export function autoDetectQuad(_imgData, _dbg) {
  return null;
}
/* ── conveniência: H saída->entrada para um quadrilátero e tamanho ─── */
export function correctedQuad(quad, size) {
  const dst = [
    { x: 0, y: 0 },
    { x: size.width - 1, y: 0 },
    { x: size.width - 1, y: size.height - 1 },
    { x: 0, y: size.height - 1 },
  ];
  return homographyTo(dst, quad);
}
export default {
  solveLinear,
  homographyTo,
  applyHomography,
  quadArea,
  isQuadValid,
  orderCorners,
  rotateQuad,
  centroid,
  outputSize,
  warpImageData,
  autoDetectQuad,
  correctedQuad,
};
