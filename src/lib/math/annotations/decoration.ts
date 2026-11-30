import type { CaixaAnotacao, PosicaoAnotacao } from './layout.ts';

/** Seta com comprimento em pixels, independente da proporção e do zoom do canvas. */
export function projetarSeta(alvo: CaixaAnotacao, largura: number, altura: number) {
  const w = Math.max(1, largura),
    h = Math.max(1, altura);
  const left = alvo.x * w,
    right = (alvo.x + alvo.largura) * w;
  const top = alvo.y * h,
    bottom = (alvo.y + alvo.altura) * h;
  const sides = [
    { space: h - bottom, x: (left + right) / 2, y: bottom, dx: 0, dy: 1 },
    { space: top, x: (left + right) / 2, y: top, dx: 0, dy: -1 },
    { space: w - right, x: right, y: (top + bottom) / 2, dx: 1, dy: 0 },
    { space: left, x: left, y: (top + bottom) / 2, dx: -1, dy: 0 },
  ];
  const side =
    sides.find((item) => item.space >= 44) ?? sides.reduce((best, item) => (item.space > best.space ? item : best));
  const length = Math.max(0, Math.min(38, side.space - 6));
  const gap = Math.min(5, length / 3);
  const point = (distance: number) =>
    `${((side.x + side.dx * distance) / w) * 1000},${((side.y + side.dy * distance) / h) * 1000}`;
  return { caminho: `M${point(length)} L${point(gap)}`, vertical: side.dy !== 0 };
}

/** Orienta a chave para a legenda e devolve sua ponta para o roteador compartilhado. */
export function projetarChave(alvo: CaixaAnotacao, nota: PosicaoAnotacao, largura: number, altura: number) {
  const w = Math.max(1, largura),
    h = Math.max(1, altura);
  const margin = Math.min(3, w / 8, h / 8);
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
  const left = clamp(alvo.x * w, margin, w - margin);
  const right = clamp((alvo.x + alvo.largura) * w, left, w - margin);
  const top = clamp(alvo.y * h, margin, h - margin);
  const bottom = clamp((alvo.y + alvo.altura) * h, top, h - margin);
  const note = {
    left: nota.x * w,
    right: (nota.x + nota.largura) * w,
    top: nota.y * h,
    bottom: (nota.y + nota.altura) * h,
  };
  const faces = [
    { x: (left + right) / 2, y: top, nx: 0, ny: -1, tx: 1, ty: 0, span: right - left, space: top - margin },
    { x: (left + right) / 2, y: bottom, nx: 0, ny: 1, tx: 1, ty: 0, span: right - left, space: h - margin - bottom },
    { x: left, y: (top + bottom) / 2, nx: -1, ny: 0, tx: 0, ty: 1, span: bottom - top, space: left - margin },
    { x: right, y: (top + bottom) / 2, nx: 1, ny: 0, tx: 0, ty: 1, span: bottom - top, space: w - margin - right },
  ];
  const distance = (face: (typeof faces)[number]) => {
    const x = face.x + face.nx * Math.min(18, face.space);
    const y = face.y + face.ny * Math.min(18, face.space);
    return Math.hypot(x - clamp(x, note.left, note.right), y - clamp(y, note.top, note.bottom));
  };
  const available = faces.filter((face) => face.space >= 12);
  const face = (available.length ? available : faces).reduce((best, item) =>
    distance(item) < distance(best) ? item : best,
  );
  const separation =
    face.nx < 0
      ? left - note.right
      : face.nx > 0
        ? note.left - right
        : face.ny < 0
          ? top - note.bottom
          : note.top - bottom;
  const room = Math.min(face.space, separation > 0 ? Math.max(0, separation - 4) : face.space);
  const gap = Math.min(10, room * 0.6),
    cusp = Math.min(8, room - gap);
  const half = Math.max(0, face.span / 2);
  const radius = Math.min(7, half / 2),
    curl = Math.min(6, Math.max(0, gap - 3));
  const point = (t: number, n: number) =>
    `${((face.x + face.tx * t + face.nx * n) / w) * 1000},${((face.y + face.ty * t + face.ny * n) / h) * 1000}`;
  const chave = `M${point(-half, gap - curl)} Q${point(-half, gap)} ${point(-half + radius, gap)} L${point(-radius, gap)} Q${point(0, gap)} ${point(0, gap + cusp)} Q${point(0, gap)} ${point(radius, gap)} L${point(half - radius, gap)} Q${point(half, gap)} ${point(half, gap - curl)}`;
  return { chave, inicio: { x: (face.x + face.nx * (gap + cusp)) / w, y: (face.y + face.ny * (gap + cusp)) / h } };
}
