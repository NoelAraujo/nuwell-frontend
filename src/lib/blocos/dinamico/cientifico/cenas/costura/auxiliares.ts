/*
 * Primitivas compartilhadas pelas cenas de costura: espaço lógico 1000 × 600,
 * tipos de contexto/paleta e traços básicos (onda, agulha, fio curvo).
 */

export const L = 1000;
export const A = 600;
export const TAU = Math.PI * 2;
export type Ctx = CanvasRenderingContext2D;
export type Paleta = readonly string[];

export function onda(t: number, periodo: number, fase = 0): number {
  return Math.sin((t / periodo) * TAU + fase);
}

export function iniciar(ctx: Ctx, largura: number, altura: number): void {
  ctx.save();
  ctx.scale(largura / L, altura / A);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

/** Agulha no eixo +x local: olho alongado perto da origem, ponta em x = comp. */
export function agulha(
  ctx: Ctx,
  x: number,
  y: number,
  ang: number,
  comp: number,
  cor: string,
  fundo: string,
  alfa: number,
): void {
  const w = comp * 0.04;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.beginPath();
  ctx.moveTo(0, -w * 0.8);
  ctx.arc(0, 0, w * 0.8, -Math.PI / 2, Math.PI / 2, true);
  ctx.lineTo(comp * 0.2, w);
  ctx.lineTo(comp * 0.8, w * 0.8);
  ctx.quadraticCurveTo(comp * 0.95, w * 0.35, comp, 0);
  ctx.quadraticCurveTo(comp * 0.95, -w * 0.35, comp * 0.8, -w * 0.8);
  ctx.lineTo(comp * 0.2, -w);
  ctx.closePath();
  ctx.fillStyle = cor;
  ctx.strokeStyle = cor;
  ctx.globalAlpha = alfa * 0.3;
  ctx.fill();
  ctx.globalAlpha = alfa;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(comp * 0.1, 0, comp * 0.06, w * 0.45, 0, 0, TAU);
  ctx.fillStyle = fundo;
  ctx.fill();
  ctx.lineWidth = 0.9;
  ctx.stroke();
  // Sulco abaixo do olho e brilho do corpo.
  ctx.beginPath();
  ctx.moveTo(comp * 0.18, 0);
  ctx.lineTo(comp * 0.3, 0);
  ctx.moveTo(comp * 0.32, -w * 0.45);
  ctx.lineTo(comp * 0.76, -w * 0.35);
  ctx.globalAlpha = alfa * 0.45;
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();
}

/** Fio em S suave entre dois pontos; b1/b2 afastam os controles na normal. */
export function fioCurvo(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, b1: number, b2: number): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const d = Math.hypot(dx, dy) || 1;
  const nx = -dy / d;
  const ny = dx / d;
  ctx.moveTo(x1, y1);
  ctx.bezierCurveTo(
    x1 + dx * 0.3 + nx * b1,
    y1 + dy * 0.3 + ny * b1,
    x1 + dx * 0.7 + nx * b2,
    y1 + dy * 0.7 + ny * b2,
    x2,
    y2,
  );
}
