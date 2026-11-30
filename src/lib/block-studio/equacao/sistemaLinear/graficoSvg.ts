/**
 * O desenho do método gráfico em SVG (texto). Funções puras: recebem o estado do passo e devolvem a
 * marcação. As classes `slg-*` são estilizadas em `sistema-linear.css`.
 *
 *  - 2D: eixos com grade, uma reta por equação (a atual em destaque), onde ela cruza os eixos e,
 *    no fim, o ponto da solução com guias até os eixos.
 *  - 3D: cubo e eixos, um plano por equação (o que acabou de entrar em destaque, os outros leves),
 *    a reta em que os planos 1 e 2 se cortam e, no fim, o caminho pontilhado origem → x → y → z.
 */
import { formatarNumero, quaseZero, type ModoNumero } from './formatacao.ts';
import {
  arestasDoCubo,
  NOMES_EIXOS,
  passoDaGrade,
  poligonoDoPlano,
  projetar,
  retaDeInterseccao,
  type PassoGrafico,
  type ResultadoGrafico,
  type Vetor3,
} from './grafico.ts';

export interface OpcoesSvg {
  formato: ModoNumero;
  /** Mostrar os números dos eixos, as coordenadas e os rótulos. */
  rotulos: boolean;
  /** Giro e inclinação do 3D, em graus. */
  visao: { az: number; el: number };
}

export const VISAO_INICIAL = { az: 35, el: 22 } as const;

const cor = (i: number): string => `var(--sl-eq${i % 6})`;
const f1 = (n: number): string => n.toFixed(1);

/** Posição para o número da reta: dentro dos eixos e longe do que já está desenhado. */
function pontoDoNumero(
  a: number,
  b: number,
  c: number,
  R: number,
  i: number,
  evitar: number[][],
): [number, number] | null {
  const longe = (p: [number, number]): boolean => evitar.every((q) => Math.hypot(p[0] - q[0]!, p[1] - q[1]!) > R * 0.3);
  const candidatos: Array<[number, number]> = [];
  if (!quaseZero(b)) {
    for (const f of [0.78, -0.78, 0.55, -0.55, 0.3, -0.3, 0.9, -0.9]) {
      const x = R * f;
      const y = (c - a * x) / b;
      if (Math.abs(y) <= R * 0.88) candidatos.push([x, y]);
    }
  } else for (const f of [0.75, -0.75, 0.45, -0.45, 0.15, -0.15]) candidatos.push([c / a, R * f]);
  if (!candidatos.length) return null;
  const k = candidatos.findIndex(longe);
  return candidatos[k >= 0 ? k : i % candidatos.length]!;
}

export function svgGrafico2D(res: ResultadoGrafico, passo: PassoGrafico, S: number, op: OpcoesSvg): string {
  const { aumentada: aug, limite: R, info } = res;
  const margem = 30;
  const sc = (S / 2 - margem) / R;
  const interno = S - 2 * margem;
  const X = (x: number): number => S / 2 + x * sc;
  const Y = (y: number): number => S / 2 - y * sc;
  const fm = (v: number): string => formatarNumero(v, op.formato);
  const passoGrade = passoDaGrade(R / 3);
  const nT = Math.floor(R / passoGrade + 1e-9);

  let o = `<svg class="slg slg--2d" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}" style="width:${S}px;height:${S}px" role="img" aria-label="Gráfico das equações no plano">`;
  o += `<defs><clipPath id="slg-recorte"><rect x="${margem}" y="${margem}" width="${interno}" height="${interno}"/></clipPath></defs>`;
  o += `<rect class="slg-fundo" x="${margem}" y="${margem}" width="${interno}" height="${interno}"/>`;
  for (let k = -nT; k <= nT; k += 1) {
    if (k === 0) continue;
    const v = k * passoGrade;
    o += `<line class="slg-grade" x1="${f1(X(v))}" y1="${margem}" x2="${f1(X(v))}" y2="${S - margem}"/><line class="slg-grade" x1="${margem}" y1="${f1(Y(v))}" x2="${S - margem}" y2="${f1(Y(v))}"/>`;
    if (op.rotulos)
      o += `<text class="slg-tick" x="${f1(X(v))}" y="${f1(Y(0) + 13)}" text-anchor="middle">${fm(v)}</text><text class="slg-tick" x="${f1(X(0) - 6)}" y="${f1(Y(v) + 3.5)}" text-anchor="end">${fm(v)}</text>`;
  }
  o += `<line class="slg-eixo" x1="${margem}" y1="${f1(Y(0))}" x2="${S - margem}" y2="${f1(Y(0))}"/><line class="slg-eixo" x1="${f1(X(0))}" y1="${margem}" x2="${f1(X(0))}" y2="${S - margem}"/>`;
  o += `<text class="slg-eixo-nome" x="${S - margem - 4}" y="${f1(Y(0) - 8)}" text-anchor="end">x</text><text class="slg-eixo-nome" x="${f1(X(0) + 8)}" y="${margem + 12}">y</text>`;

  o += '<g clip-path="url(#slg-recorte)">';
  let numeros = '';
  const usados: number[][] = passo.tipo === 'intersecao' && info?.classe === 'unica' && info.ponto ? [info.ponto] : [];
  for (let i = 0; i < passo.k; i += 1) {
    const [a, b, c] = aug[i] as [number, number, number];
    if (quaseZero(a) && quaseZero(b)) continue;
    const vertical = quaseZero(b);
    const x1 = vertical ? c / a : -R * 4;
    const x2 = vertical ? c / a : R * 4;
    const y1 = vertical ? -R * 4 : (c - a * x1) / b;
    const y2 = vertical ? R * 4 : (c - a * x2) / b;
    const atual = i === passo.atual;
    o += `<line class="slg-reta${atual ? ' slg-reta--atual' : ''}" data-eq="${i}" style="stroke:${cor(i)}" stroke-width="${atual ? 3.8 : 2.4}" x1="${f1(X(x1))}" y1="${f1(Y(y1))}" x2="${f1(X(x2))}" y2="${f1(Y(y2))}"/>`;
    const r = pontoDoNumero(a, b, c, R, i, usados);
    if (r) {
      usados.push(r);
      numeros += `<g class="slg-num" transform="translate(${f1(X(r[0]))} ${f1(Y(r[1]))})"><circle r="10" style="fill:${cor(i)}"/><text y="4" text-anchor="middle">${i + 1}</text></g>`;
    }
  }
  o += `${numeros}</g>`;

  if (passo.atual >= 0) {
    const [a, b, c] = aug[passo.atual] as [number, number, number];
    const cortes: Array<[number, number]> = [];
    if (!quaseZero(a)) cortes.push([c / a, 0]);
    if (!quaseZero(b)) cortes.push([0, c / b]);
    for (const [px, py] of cortes) {
      o += `<circle class="slg-eixo-ponto" cx="${f1(X(px))}" cy="${f1(Y(py))}" r="4.5" style="stroke:${cor(passo.atual)}"/>`;
      if (op.rotulos && !(quaseZero(px) && quaseZero(py)))
        o += `<text class="slg-rot" x="${f1(X(px) + (px === 0 ? 9 : 0))}" y="${f1(Y(py) + (py === 0 ? 20 : -2))}" text-anchor="${px === 0 ? 'start' : 'middle'}">(${fm(px)}, ${fm(py)})</text>`;
    }
  }
  if (passo.tipo === 'intersecao' && info?.classe === 'unica' && info.ponto) {
    const [px, py] = info.ponto as [number, number];
    o += `<line class="slg-guia" x1="${f1(X(px))}" y1="${f1(Y(py))}" x2="${f1(X(px))}" y2="${f1(Y(0))}"/><line class="slg-guia" x1="${f1(X(px))}" y1="${f1(Y(py))}" x2="${f1(X(0))}" y2="${f1(Y(py))}"/>`;
    o += `<circle class="slg-halo" cx="${f1(X(px))}" cy="${f1(Y(py))}" r="15"/><circle class="slg-ponto" cx="${f1(X(px))}" cy="${f1(Y(py))}" r="6.5"/>`;
    if (op.rotulos)
      o += `<text class="slg-rot slg-rot--forte" x="${f1(X(px) + 11)}" y="${f1(Y(py) - 11)}">(${fm(px)}, ${fm(py)})</text>`;
  }
  return `${o}</svg>`;
}

export function svgGrafico3D(
  res: ResultadoGrafico,
  passo: PassoGrafico,
  indicePasso: number,
  S: number,
  op: OpcoesSvg,
): string {
  const { aumentada: aug, limite: R, info } = res;
  const { az, el } = op.visao;
  const sc = (S / 2 - 24) / (R * 1.74);
  const cx = S / 2;
  const cy = S / 2 + 4;
  const fm = (v: number): string => formatarNumero(v, op.formato);
  const P = (p: Vetor3): { x: number; y: number; d: number } => {
    const q = projetar(p, az, el);
    return { x: cx + q.sx * sc, y: cy + q.sy * sc, d: q.prof };
  };
  const pt = (p: Vetor3): string => {
    const q = P(p);
    return `${f1(q.x)},${f1(q.y)}`;
  };

  let o = `<svg class="slg slg--3d" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}" style="width:${S}px;height:${S}px" role="img" aria-label="Gráfico das equações no espaço. Arraste para girar.">`;
  for (const [p, q] of arestasDoCubo(R)) {
    const a = P(p);
    const b = P(q);
    o += `<line class="slg-cubo" x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}"/>`;
  }

  // planos, do mais distante ao mais próximo; um pouco menores que o cubo, para sobrar espaço
  const polis: Array<{ i: number; proj: Array<{ x: number; y: number; d: number }>; prof: number }> = [];
  for (let i = 0; i < passo.k; i += 1) {
    const poli = poligonoDoPlano([aug[i]![0]!, aug[i]![1]!, aug[i]![2]!], aug[i]![3]!, R * 0.8);
    if (poli.length < 3) continue;
    const proj = poli.map(P);
    polis.push({ i, proj, prof: proj.reduce((t, q) => t + q.d, 0) / proj.length });
  }
  polis.sort((a, b) => b.prof - a.prof);
  for (const { i, proj } of polis) {
    const atual = i === passo.atual;
    const apagado = passo.atual >= 0 && !atual; // quando um plano novo entra, os outros ficam leves
    o += `<polygon class="slg-plano${atual ? ' slg-plano--atual' : ''}" data-eq="${i}" points="${proj.map((q) => `${f1(q.x)},${f1(q.y)}`).join(' ')}" style="fill:${cor(i)};stroke:${cor(i)}" fill-opacity="${atual ? 0.34 : apagado ? 0.07 : 0.15}" stroke-opacity="${atual ? 1 : apagado ? 0.45 : 0.85}"/>`;
  }

  // eixos e escala (só o lado positivo: menos números, mesma leitura)
  const passoGrade = passoDaGrade(R / 2);
  const nT = Math.floor(R / passoGrade + 1e-9);
  NOMES_EIXOS.forEach((nome, k) => {
    const a: Vetor3 = [0, 0, 0];
    const b: Vetor3 = [0, 0, 0];
    const e: Vetor3 = [0, 0, 0];
    a[k] = -R;
    b[k] = R;
    e[k] = R * 1.12;
    const pa = P(a);
    const pb = P(b);
    const pe = P(e);
    o += `<line class="slg-eixo" x1="${f1(pa.x)}" y1="${f1(pa.y)}" x2="${f1(pb.x)}" y2="${f1(pb.y)}"/><text class="slg-eixo-nome" x="${f1(pe.x)}" y="${f1(pe.y + 4)}" text-anchor="middle">${nome}</text>`;
    if (op.rotulos) {
      for (let t = 1; t <= nT; t += 1) {
        const p: Vetor3 = [0, 0, 0];
        p[k] = t * passoGrade;
        const q = P(p);
        o += `<text class="slg-tick" x="${f1(q.x + 6)}" y="${f1(q.y + 3)}">${fm(t * passoGrade)}</text>`;
      }
    }
  });

  // a reta em que os planos 1 e 2 se cortam
  const i12 = res.passos.findIndex((t) => t.tipo === 'reta12');
  if (i12 >= 0 && indicePasso >= i12) {
    const r = retaDeInterseccao(
      [aug[0]![0]!, aug[0]![1]!, aug[0]![2]!],
      aug[0]![3]!,
      [aug[1]![0]!, aug[1]![1]!, aug[1]![2]!],
      aug[1]![3]!,
      R,
    );
    if (r) o += `<polyline class="slg-reta-int" points="${r.map(pt).join(' ')}"/>`;
  }
  // onde o plano atual corta os eixos
  if (passo.atual >= 0) {
    const linha = aug[passo.atual]!;
    for (let k = 0; k < 3; k += 1) {
      if (quaseZero(linha[k]!)) continue;
      const p: Vetor3 = [0, 0, 0];
      p[k] = linha[3]! / linha[k]!;
      if (Math.abs(p[k]!) > R) continue;
      const q = P(p);
      o += `<circle class="slg-eixo-ponto" cx="${f1(q.x)}" cy="${f1(q.y)}" r="4.5" style="stroke:${cor(passo.atual)}"/>`;
      if (op.rotulos) o += `<text class="slg-rot" x="${f1(q.x + 7)}" y="${f1(q.y - 6)}">${fm(p[k]!)}</text>`;
    }
  }
  // número do plano: num vértice do polígono (um diferente por plano), puxado para dentro dele
  const postos: Array<{ x: number; y: number }> = [];
  for (const { i, proj } of polis) {
    const m = {
      x: proj.reduce((t, q) => t + q.x, 0) / proj.length,
      y: proj.reduce((t, q) => t + q.y, 0) / proj.length,
    };
    const ord = [...proj].sort((p, q) => Math.hypot(q.x - cx, q.y - cy) - Math.hypot(p.x - cx, p.y - cy));
    const lugar = (v: { x: number; y: number }): { x: number; y: number } => {
      const L = Math.hypot(m.x - v.x, m.y - v.y) || 1;
      return { x: v.x + ((m.x - v.x) / L) * 18, y: v.y + ((m.y - v.y) / L) * 18 };
    };
    const livre =
      ord.map(lugar).find((p) => postos.every((q) => Math.hypot(p.x - q.x, p.y - q.y) > 26)) ??
      lugar(ord[i % ord.length]!);
    postos.push(livre);
    o += `<g class="slg-num" transform="translate(${f1(livre.x)} ${f1(livre.y)})"><circle r="10" style="fill:${cor(i)}"/><text y="4" text-anchor="middle">${i + 1}</text></g>`;
  }
  // a solução, com o caminho para ler as coordenadas: da origem andando x, depois y, depois z
  if (passo.tipo === 'intersecao' && info?.classe === 'unica' && info.ponto) {
    const [px, py, pz] = info.ponto as [number, number, number];
    const nos: Vetor3[] = [
      [0, 0, 0],
      [px, 0, 0],
      [px, py, 0],
      [px, py, pz],
    ];
    const T = nos.map(P);
    o += `<polyline class="slg-caminho" points="${nos.map(pt).join(' ')}"/>`;
    const centro = { x: T.reduce((t, q) => t + q.x, 0) / 4, y: T.reduce((t, q) => t + q.y, 0) / 4 };
    (
      [
        ['x', px],
        ['y', py],
        ['z', pz],
      ] as const
    ).forEach(([nome, valor], k) => {
      if (quaseZero(valor)) return;
      const a = T[k]!;
      const b = T[k + 1]!;
      o += `<circle class="slg-caminho-no" cx="${f1(b.x)}" cy="${f1(b.y)}" r="3.5"/>`;
      if (!op.rotulos) return;
      // o rótulo sai para o lado de fora do trajeto, para os três não se atropelarem
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const L = Math.hypot(dx, dy) || 1;
      let nx = -dy / L;
      let ny = dx / L;
      if (nx * (mx - centro.x) + ny * (my - centro.y) < 0) {
        nx = -nx;
        ny = -ny;
      }
      o += `<text class="slg-rot slg-rot--caminho" x="${f1(mx + nx * 16)}" y="${f1(my + ny * 16 + 4)}" text-anchor="middle">${nome} = ${fm(valor)}</text>`;
    });
    const q = P(info.ponto as Vetor3);
    o += `<circle class="slg-halo" cx="${f1(q.x)}" cy="${f1(q.y)}" r="15"/><circle class="slg-ponto" cx="${f1(q.x)}" cy="${f1(q.y)}" r="6.5"/>`;
    // as coordenadas ficam num rótulo fixo no canto, longe do emaranhado de planos e do caminho
    if (op.rotulos)
      o += `<text class="slg-rot slg-rot--forte slg-rot--canto" x="14" y="24">Solução: (${info.ponto.map(fm).join(', ')})</text>`;
  }
  return `${o}</svg>`;
}
