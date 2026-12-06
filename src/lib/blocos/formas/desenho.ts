// Desenho do bloco `formas`: o mesmo renderizador serve slide, estúdio e miniaturas.
import { ALCAS, BASES, N, POR_ALCA, mix, type Ponto } from './geometria.ts';
import {
  ALTURA,
  LARGURA,
  ehLigacao,
  estado,
  fonteDoTexto,
  todos,
  type DadosFormas,
  type Elemento,
  type EstadoForma,
  type EstadoLigacao,
  type Ligacao,
} from './modelo.ts';

export type FotoForma = EstadoForma & { alfa: number; pts: Ponto[]; prog?: undefined };
export type FotoLigacao = EstadoLigacao & { alfa: number; prog: number; pts?: undefined };
export type Foto = FotoForma | FotoLigacao;
export type Quadro = Record<string, Foto>;

export function contorno(s: EstadoForma): Ponto[] {
  const base = s.forma === 'livre' ? s.desenho! : (BASES[s.forma] ?? BASES.circulo!);
  return base.map(([x, y], i): Ponto => {
    const t = (i / N) * 2 * Math.PI;
    const z = s.seed;
    const ruido =
      0.55 * Math.sin(3 * t + z * 7.3) + 0.35 * Math.sin(5 * t + z * 3.1) + 0.25 * Math.sin(2 * t + z * 11.7);
    const f = 1 + 0.32 * s.amorfo * ruido;
    const h = Math.floor(i / POR_ALCA);
    const u = (i % POR_ALCA) / POR_ALCA;
    const w = u * u * (3 - 2 * u);
    const a = s.defs?.[h] ?? [0, 0];
    const b = s.defs?.[(h + 1) % ALCAS] ?? [0, 0];
    return [x * f + mix(a[0], b[0], w), y * f + mix(a[1], b[1], w)];
  });
}

export function foto(e: Elemento, k: number): Foto {
  const s = estado(e, k);
  const alfa = k < e.nasce || s.oculto ? 0 : s.op;
  if (ehLigacao(e)) return { ...(s as EstadoLigacao), alfa, prog: alfa > 0 ? 1 : 0 };
  return { ...(s as EstadoForma), alfa, pts: contorno(s as EstadoForma) };
}
export const fotos = (d: DadosFormas, k: number): Quadro => Object.fromEntries(todos(d).map((e) => [e.id, foto(e, k)]));

const NUMERICAS = ['x', 'y', 'rx', 'ry', 'rot', 'blur', 'lx', 'ly', 'tam', 'alfa', 'esp', 'curva', 'prog'];
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

function entre(a: Foto, b: Foto, t: number): Foto {
  const s = { ...(t < 0.5 ? a : b) } as unknown as Record<string, unknown>;
  const de = a as unknown as Record<string, number>;
  const para = b as unknown as Record<string, number>;
  for (const p of NUMERICAS)
    if (typeof de[p] === 'number' && typeof para[p] === 'number') s[p] = mix(de[p]!, para[p]!, t);
  if (a.pts && b.pts) s.pts = a.pts.map((q, i): Ponto => [mix(q[0], b.pts[i]![0], t), mix(q[1], b.pts[i]![1], t)]);
  // `auto` não tem componentes para interpolar: troca no meio do caminho.
  if (a.cor !== 'auto' && b.cor !== 'auto') {
    const cb = rgb(b.cor);
    s.cor =
      '#' +
      rgb(a.cor)
        .map((v, i) =>
          Math.round(mix(v, cb[i]!, t))
            .toString(16)
            .padStart(2, '0'),
        )
        .join('');
  }
  return s as unknown as Foto;
}

/** Quadro intermediário da transição. Quem está surgindo aparece no lugar; ligação é traçada. */
export function transicao(origem: Quadro, destino: Quadro, t: number): Quadro {
  return Object.fromEntries(
    Object.entries(destino).map(([id, b]) => {
      let a = origem[id];
      if (!a || a.alfa === 0) a = b.pts ? { ...b, alfa: 0, rx: b.rx * 0.6, ry: b.ry * 0.6 } : { ...b, prog: 0 };
      return [id, entre(a, b, t)];
    }),
  );
}
export const suavizar = (u: number) => u * u * (3 - 2 * u);

export function mundo(s: FotoForma) {
  const a = (s.rot * Math.PI) / 180;
  const c = Math.cos(a);
  const n = Math.sin(a);
  return (x: number, y: number): Ponto => [s.x + x * s.rx * c - y * s.ry * n, s.y + x * s.rx * n + y * s.ry * c];
}
export function caminho(s: FotoForma): string {
  const w = mundo(s);
  return 'M' + s.pts.map(([x, y]) => w(x, y).map((v) => v.toFixed(1))).join('L') + 'Z';
}
export const escapar = (t: string) =>
  t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Ponto onde o raio que sai do centro, rumo a (tx,ty), cruza o contorno pela última vez. */
function borda(s: FotoForma, tx: number, ty: number): Ponto {
  const w = mundo(s);
  const p = s.pts.map(([x, y]) => w(x, y));
  const dx = tx - s.x;
  const dy = ty - s.y;
  const d = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / d, dy / d];
  let longe = 0;
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length]!;
    const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
    const den = ux * ey - uy * ex;
    if (Math.abs(den) < 1e-9) return;
    const r = ((a[0] - s.x) * ey - (a[1] - s.y) * ex) / den;
    const u = ((a[0] - s.x) * uy - (a[1] - s.y) * ux) / den;
    if (r > longe && u >= 0 && u <= 1) longe = r;
  });
  return [s.x + ux * (longe + 6), s.y + uy * (longe + 6)];
}

export function trajeto(l: { curva: number }, a: FotoForma, b: FotoForma) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 1;
  const n: Ponto = [-dy / d, dx / d];
  const c: Ponto = [(a.x + b.x) / 2 + n[0] * l.curva * 2, (a.y + b.y) / 2 + n[1] * l.curva * 2];
  const p0 = borda(a, ...c);
  const p1 = borda(b, ...c);
  const em = (t: number) =>
    [0, 1].map((e) => (1 - t) ** 2 * p0[e]! + 2 * (1 - t) * t * c[e]! + t * t * p1[e]!) as Ponto;
  return { em, n, centro: [(a.x + b.x) / 2, (a.y + b.y) / 2] as Ponto };
}
const reta = (pts: Ponto[]) => 'M' + pts.map((p) => p.map((v) => v.toFixed(1))).join('L');

export interface OpcoesDeCena {
  /** Prefixo dos ids de filtro: precisa ser único no documento. */
  uid: string;
  /** No estúdio, o que está escondido aparece fraco e os elementos recebem o ponteiro. */
  editor?: boolean;
  passo?: number;
  selecionados?: ReadonlySet<string>;
}

const tinta = (cor: string) => (cor === 'auto' ? 'var(--formas-tinta)' : cor);
const linhasSvg = (texto: string, x: number, y: number, tam: number) =>
  texto
    .split('\n')
    .map((t, i, l) => `<tspan x="${x}" y="${y + (i - (l.length - 1) / 2) * tam * 1.25}">${escapar(t) || ' '}</tspan>`)
    .join('');

function desenharLigacao(l: Ligacao, quadro: Quadro, o: OpcoesDeCena): string {
  const s = quadro[l.id] as FotoLigacao | undefined;
  const a = quadro[l.de] as FotoForma | undefined;
  const b = quadro[l.para] as FotoForma | undefined;
  if (!s || !a || !b) return '';
  const editor = Boolean(o.editor) && l.nasce <= (o.passo ?? 0);
  let alfa = s.alfa * Math.min(1, a.alfa * 3) * Math.min(1, b.alfa * 3);
  const fantasma = editor && s.oculto;
  if (!fantasma && (alfa < 0.005 || s.prog < 0.01)) return '';
  if (fantasma) alfa = 0.15;
  const prog = fantasma ? 1 : s.prog;
  const t = trajeto(s, a, b);
  const pts = Array.from({ length: 41 }, (_, i) => t.em((i / 40) * prog));
  const cabeca = 9 + s.esp * 2.2;
  const cor = tinta(s.cor);
  // Encurta o traço onde há ponta, para a linha não aparecer além do bico.
  const aparar = (lista: Ponto[]): [Ponto[], string] => {
    const bico = lista.at(-1)!;
    let i = lista.length - 1;
    while (i > 0 && Math.hypot(lista[i]![0] - bico[0], lista[i]![1] - bico[1]) < cabeca * 0.8) i--;
    const q = lista[i]!;
    const dist = Math.hypot(bico[0] - q[0], bico[1] - q[1]) || 1;
    const u = [(bico[0] - q[0]) / dist, (bico[1] - q[1]) / dist] as const;
    const pe: Ponto = [bico[0] - u[0] * cabeca, bico[1] - u[1] * cabeca];
    const asa = cabeca * 0.55;
    const triangulo = `<path d="${reta([bico, [pe[0] - u[1] * asa, pe[1] + u[0] * asa], [pe[0] + u[1] * asa, pe[1] - u[0] * asa]])}Z" style="fill:${cor}"/>`;
    return [[...lista.slice(0, i + 1), [bico[0] - u[0] * cabeca * 0.8, bico[1] - u[1] * cabeca * 0.8]], triangulo];
  };
  let linha = pts;
  let pontas = '';
  if (s.ponta !== 'nenhuma') {
    const [curta, triangulo] = aparar(linha);
    linha = curta;
    pontas += triangulo;
  }
  if (s.ponta === 'dupla') {
    const [curta, triangulo] = aparar([...linha].reverse());
    linha = curta.reverse();
    pontas += triangulo;
  }
  let h = '';
  if (editor && o.selecionados?.has(l.id))
    h += `<path d="${reta(pts)}" fill="none" stroke="#356fd1" stroke-opacity=".35" stroke-width="${s.esp + 8}" stroke-linecap="round"/>`;
  h += `<g opacity="${alfa}"><path d="${reta(linha)}" fill="none" style="stroke:${cor}" stroke-width="${s.esp}" stroke-linejoin="round" ${s.tracejado ? `stroke-dasharray="${s.esp * 2.5} ${s.esp * 2}"` : 'stroke-linecap="round"'}/>${pontas}`;
  if (s.rotulo && prog > 0.5) {
    const m = t.em(0.5);
    const emPe = Math.abs(t.n[1]) < 0.5;
    h += `<text x="${m[0] + (emPe ? 14 : 0)}" y="${m[1] - (emPe ? 0 : 16)}" text-anchor="${emPe ? 'start' : 'middle'}" dominant-baseline="middle" stroke-width="5" paint-order="stroke" ${editor ? `data-lig="${l.id}"` : ''} style="fill:var(--formas-tinta);stroke:var(--formas-papel);font:700 20px Heros,Arial,sans-serif">${escapar(s.rotulo)}</text>`;
  }
  h += '</g>';
  if (editor)
    h += `<path data-lig="${l.id}" d="${reta(pts)}" fill="none" stroke="transparent" stroke-width="18" style="cursor:pointer"/>`;
  return h;
}

/** Conteúdo do `<svg viewBox="0 0 960 540">`. As cores do tema vêm de `--formas-tinta` e `--formas-papel`. */
export function cena(d: DadosFormas, quadro: Quadro, o: OpcoesDeCena): string {
  let filtros = '';
  let corpo = '';
  let textos = '';
  const mistura = d.misturar ? (d.fundo === 'escuro' ? 'screen' : 'multiply') : 'normal';
  for (const f of d.formas) {
    const s = quadro[f.id] as FotoForma | undefined;
    if (!s) continue;
    // Escondido continua selecionável no estúdio.
    const fantasma = Boolean(o.editor) && s.oculto && f.nasce <= (o.passo ?? 0);
    if (s.alfa < 0.005 && !fantasma) continue;
    const idFiltro = `${o.uid}-${f.id}`;
    if (s.blur > 0.3)
      filtros += `<filter id="${idFiltro}" filterUnits="userSpaceOnUse" x="-600" y="-600" width="2160" height="1740"><feGaussianBlur stdDeviation="${s.blur}"/></filter>`;
    const filtro = s.blur > 0.3 ? `filter="url(#${idFiltro})"` : '';
    const alvo = o.editor ? `data-id="${f.id}"` : '';
    if (s.forma === 'texto') {
      if (!s.rotulo && !o.editor) continue;
      const opacidade = fantasma ? 0.2 : s.rotulo ? s.alfa : 0.35;
      textos += `<g transform="rotate(${s.rot} ${s.x} ${s.y})">${o.editor ? `<path ${alvo} d="${caminho({ ...s, rot: 0 })}" fill="transparent" style="cursor:move"/>` : ''}<text opacity="${opacidade}" text-anchor="middle" dominant-baseline="middle" pointer-events="none" ${filtro} style="fill:${tinta(s.cor)};font:${fonteDoTexto(s)};white-space:pre">${linhasSvg(s.rotulo || 'Texto vazio', s.x, s.y, s.tam ?? 32)}</text></g>`;
      continue;
    }
    corpo += `<g style="mix-blend-mode:${mistura}"><path ${alvo} d="${caminho(s)}" fill-opacity="${fantasma ? 0.07 : s.alfa}" ${filtro} style="fill:${tinta(s.cor)}${o.editor ? ';cursor:move' : ''}"/></g>`;
    if (s.rotulo) {
      // Sobre a forma preenchida o rótulo contrasta com o papel claro das cores, não com o tema.
      const claro = d.fundo === 'escuro' ? '#fff' : d.fundo === 'claro' ? '#16181d' : 'var(--formas-tinta)';
      textos += `<text ${alvo} ${o.editor ? 'data-rotulo="1"' : ''} opacity="${fantasma ? 0.2 : Math.min(1, s.alfa * 1.5)}" text-anchor="middle" dominant-baseline="middle" stroke-width="4" paint-order="stroke" style="fill:${claro};stroke:var(--formas-papel);stroke-opacity:.55;font:700 25px Heros,Arial,sans-serif${o.editor ? ';cursor:grab' : ''}">${linhasSvg(s.rotulo, s.x + s.lx, s.y + s.ly, 25)}</text>`;
    }
  }
  for (const l of d.ligacoes) corpo += desenharLigacao(l, quadro, o);
  const papel =
    d.fundo === 'transparente' ? '' : `<rect width="${LARGURA}" height="${ALTURA}" style="fill:var(--formas-papel)"/>`;
  return `<defs>${filtros}<clipPath id="${o.uid}-recorte"><rect width="${LARGURA}" height="${ALTURA}"/></clipPath></defs><g style="isolation:isolate" clip-path="url(#${o.uid}-recorte)">${papel}${corpo}${textos}</g>`;
}
