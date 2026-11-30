import type { Vetor3 } from './modelo.ts';
import type { PontoNucleo, ComandoNucleo } from './nucleo.ts';
/** Pontos tipográficos (unidade do núcleo) por centímetro (unidade do modelo). */
export const PT_POR_CM = 28.4527559055;
const AMOSTRAS_CURVA = 18;
type Caminho = { pontos: Vetor3[]; fechado: boolean };

export function ponto3(a: PontoNucleo, b: PontoNucleo): Vetor3 {
  return [a.x / PT_POR_CM, a.y / PT_POR_CM, (b.y - a.y) / PT_POR_CM];
}

function bezier(p0: Vetor3, p1: Vetor3, p2: Vetor3, p3: Vetor3, saida: Vetor3[]): void {
  for (let i = 1; i <= AMOSTRAS_CURVA; i += 1) {
    const t = i / AMOSTRAS_CURVA;
    const u = 1 - t;
    const k0 = u * u * u,
      k1 = 3 * u * u * t,
      k2 = 3 * u * t * t,
      k3 = t * t * t;
    saida.push([0, 1, 2].map((c) => k0 * p0[c] + k1 * p1[c] + k2 * p2[c] + k3 * p3[c]) as Vetor3);
  }
}

// Arco no formato SVG (extremos + raios) → pontos. Os arcos do TikZ ficam no
// plano xy, então a conversão é feita em 2D e z é interpolado entre os extremos.
function arco(de: Vetor3, cmd: ComandoNucleo, ate: Vetor3, saida: Vetor3[]): void {
  let rx = Math.abs(cmd.rx ?? 0) / PT_POR_CM;
  let ry = Math.abs(cmd.ry ?? 0) / PT_POR_CM;
  if (rx < 1e-9 || ry < 1e-9) {
    saida.push(ate);
    return;
  }
  const phi = ((cmd.xAxisRotation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(phi),
    sin = Math.sin(phi);
  const dx = (de[0] - ate[0]) / 2,
    dy = (de[1] - ate[1]) / 2;
  const x1 = cos * dx + sin * dy,
    y1 = -sin * dx + cos * dy;
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  let fator = Math.sqrt(Math.max(0, num / den));
  if (Boolean(cmd.largeArc) === Boolean(cmd.sweep)) fator = -fator;
  const cxl = (fator * rx * y1) / ry,
    cyl = (-fator * ry * x1) / rx;
  const cx = cos * cxl - sin * cyl + (de[0] + ate[0]) / 2;
  const cy = sin * cxl + cos * cyl + (de[1] + ate[1]) / 2;
  const a0 = Math.atan2((y1 - cyl) / ry, (x1 - cxl) / rx);
  let da = Math.atan2((-y1 - cyl) / ry, (-x1 - cxl) / rx) - a0;
  if (cmd.sweep && da < 0) da += 2 * Math.PI;
  if (!cmd.sweep && da > 0) da -= 2 * Math.PI;
  const passos = Math.max(6, Math.ceil(Math.abs(da) / (Math.PI / 36)));
  for (let i = 1; i <= passos; i += 1) {
    const t = i / passos;
    const a = a0 + da * t;
    const ex = rx * Math.cos(a),
      ey = ry * Math.sin(a);
    saida.push([cx + cos * ex - sin * ey, cy + sin * ex + cos * ey, de[2] + (ate[2] - de[2]) * t] as Vetor3);
  }
}

export function trechosDe(comandosA: ComandoNucleo[], comandosB: ComandoNucleo[], preenchido: boolean): Caminho[] {
  const trechos: Caminho[] = [];
  let atual: Caminho | null = null;
  const fechar = () => {
    if (atual && atual.pontos.length >= 2) trechos.push(atual);
    atual = null;
  };
  comandosA.forEach((cmd, i) => {
    const b = comandosB[i];
    if (!b) return;
    if (cmd.kind === 'M') {
      // Em área preenchida, `-- plot …` chega como um novo "mover": é continuação
      // do mesmo contorno, não um trecho solto.
      if (preenchido && atual && atual.pontos.length >= 2) {
        atual.pontos.push(ponto3(cmd.to, b.to));
        return;
      }
      fechar();
      atual = { pontos: [ponto3(cmd.to, b.to)], fechado: false };
      return;
    }
    if (!atual) return;
    const de = atual.pontos[atual.pontos.length - 1];
    if (cmd.kind === 'L') atual.pontos.push(ponto3(cmd.to, b.to));
    else if (cmd.kind === 'C') {
      if (cmd.c1 && cmd.c2 && b.c1 && b.c2)
        bezier(de, ponto3(cmd.c1, b.c1), ponto3(cmd.c2, b.c2), ponto3(cmd.to, b.to), atual.pontos);
    } else if (cmd.kind === 'A') arco(de, cmd, ponto3(cmd.to, b.to), atual.pontos);
    else if (cmd.kind === 'Z') {
      atual.fechado = true;
      const inicio = atual.pontos[0];
      const fim = atual.pontos[atual.pontos.length - 1];
      if (Math.hypot(inicio[0] - fim[0], inicio[1] - fim[1], inicio[2] - fim[2]) < 1e-6) atual.pontos.pop();
      const retomada = atual.pontos[0];
      fechar();
      atual = { pontos: [retomada], fechado: false };
    }
  });
  fechar();
  return trechos.map((t) => ({ ...t, pontos: semRepetidos(t.pontos) })).filter((t) => t.pontos.length >= 2);
}

export function semRepetidos(pontos: Vetor3[]): Vetor3[] {
  return pontos.filter(
    (p, i) => i === 0 || Math.hypot(p[0] - pontos[i - 1][0], p[1] - pontos[i - 1][1], p[2] - pontos[i - 1][2]) > 1e-7,
  );
}

export function elipse(centro: Vetor3, rx: number, ry: number, rotacaoGraus = 0): Caminho[] {
  const pontos: Vetor3[] = [];
  const phi = (rotacaoGraus * Math.PI) / 180;
  for (let i = 0; i < 72; i += 1) {
    const a = (i / 72) * 2 * Math.PI;
    const ex = rx * Math.cos(a),
      ey = ry * Math.sin(a);
    pontos.push([
      centro[0] + Math.cos(phi) * ex - Math.sin(phi) * ey,
      centro[1] + Math.sin(phi) * ex + Math.cos(phi) * ey,
      centro[2],
    ]);
  }
  return [{ pontos, fechado: true }];
}
