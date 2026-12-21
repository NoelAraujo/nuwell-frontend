import { contornoDoItem } from '../../../cenas3d/desenho.js';
import type { ItemDesenho } from '../../../cenas3d/tipos.ts';

// Geometria do desenho 2D de uma camada, sem DOM. Tudo em unidades da folha (400 × 400, y para baixo).

export type Ponto = { x: number; y: number };
export type Alca = 'no' | 'ne' | 'so' | 'se';
export type FormaDeArrasto = 'retangulo' | 'elipse' | 'triangulo';

export const LADO = 400;
export const MAXIMO_DE_ITENS = 80;
export const MAXIMO_DE_PONTOS_DO_TRACO = 400;
export const ALTURA_DO_TEXTO = 28;
const TAMANHO_MINIMO = 4;
const TAMANHO_AO_CLICAR = 80;
const TOLERANCIA_DO_TRACO = 1.5;
const FOLGA_DO_TOQUE = 6;
const LARGURA_DO_TEXTO_POR_ALTURA = 0.55;
const LIMITE_X = [-400, 800] as const;
const LIMITE_LADO = [1, 800] as const;
const CORES_VALIDAS = /^#(?:[a-fA-F0-9]{3}|[a-fA-F0-9]{6})$/;

export const COR_PADRAO = '#6842e9';
export const PALETA = ['#293146', '#6842e9', '#1385da', '#13ad82', '#ff5927', '#ffcb35', '#ffffff'];

const entre = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);
const arredondar = (v: number, casas = 2) => Math.round(v * 10 ** casas) / 10 ** casas;

type Caixa = Pick<ItemDesenho, 'x' | 'y' | 'w' | 'h'>;
const alcas: Record<Alca, (c: Caixa) => Ponto> = {
  no: (c) => ({ x: c.x, y: c.y }),
  ne: (c) => ({ x: c.x + c.w, y: c.y }),
  so: (c) => ({ x: c.x, y: c.y + c.h }),
  se: (c) => ({ x: c.x + c.w, y: c.y + c.h }),
};
export const ALCAS = Object.keys(alcas) as Alca[];
export const pontoDaAlca = (item: Caixa, alca: Alca): Ponto => alcas[alca](item);
const oposta: Record<Alca, Alca> = { no: 'se', ne: 'so', so: 'ne', se: 'no' };

/** Deixa o item dentro do que o esquema do bloco aceita; é a última palavra antes de gravar. */
export function limitarItem(item: ItemDesenho): ItemDesenho {
  const limpo: ItemDesenho = {
    ...item,
    x: arredondar(entre(item.x, ...LIMITE_X)),
    y: arredondar(entre(item.y, ...LIMITE_X)),
    w: arredondar(entre(item.w, ...LIMITE_LADO)),
    h: arredondar(entre(item.h, ...LIMITE_LADO)),
    cor: CORES_VALIDAS.test(item.cor) ? item.cor : COR_PADRAO,
  };
  if (item.texto !== undefined) limpo.texto = item.texto.slice(0, 120);
  if (item.pontos)
    limpo.pontos = item.pontos.slice(0, 2 * MAXIMO_DE_PONTOS_DO_TRACO).map((p) => arredondar(entre(p, -1, 2), 3));
  for (const [campo, max] of [
    ['opacidade', 100],
    ['organico', 100],
    ['suave', 20],
  ] as const) {
    if (item[campo] !== undefined) limpo[campo] = arredondar(entre(item[campo], 0, max), 1);
  }
  return Object.fromEntries(Object.entries(limpo).filter(([, v]) => v !== undefined)) as unknown as ItemDesenho;
}

export function caixaDosPontos(pontos: Ponto[]): Caixa {
  const xs = pontos.map((p) => p.x);
  const ys = pontos.map((p) => p.y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Pontos de um canto ao outro em uma caixa normalizada (a pessoa pode arrastar para qualquer lado). */
export function caixaDeArrasto(a: Ponto, b: Ponto, proporcional = false): Caixa {
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  if (proporcional) {
    const lado = Math.max(Math.abs(dx), Math.abs(dy));
    dx = Math.sign(dx || 1) * lado;
    dy = Math.sign(dy || 1) * lado;
  }
  return { x: Math.min(a.x, a.x + dx), y: Math.min(a.y, a.y + dy), w: Math.abs(dx), h: Math.abs(dy) };
}

/** Forma criada arrastando. Um clique sem arrasto vira uma forma de tamanho padrão centrada no ponto. */
export function formaDeArrasto(
  tipo: FormaDeArrasto,
  a: Ponto,
  b: Ponto,
  cor: string,
  proporcional = false,
): ItemDesenho {
  const arrastou = Math.hypot(b.x - a.x, b.y - a.y) >= TAMANHO_MINIMO;
  const caixa = arrastou
    ? caixaDeArrasto(a, b, proporcional)
    : { x: a.x - TAMANHO_AO_CLICAR / 2, y: a.y - TAMANHO_AO_CLICAR / 2, w: TAMANHO_AO_CLICAR, h: TAMANHO_AO_CLICAR };
  return limitarItem({
    tipo,
    ...caixa,
    w: Math.max(caixa.w, TAMANHO_MINIMO),
    h: Math.max(caixa.h, TAMANHO_MINIMO),
    cor,
  });
}

function distanciaAoSegmento(p: Ponto, a: Ponto, b: Ponto): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const comprimento = dx * dx + dy * dy;
  const t = comprimento ? entre(((p.x - a.x) * dx + (p.y - a.y) * dy) / comprimento, 0, 1) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Ramer–Douglas–Peucker: tira os pontos que ficam a menos de `tolerancia` da reta entre os vizinhos mantidos. */
export function simplificarTraco(pontos: Ponto[], tolerancia: number): Ponto[] {
  if (pontos.length < 3) return pontos;
  const manter = new Set([0, pontos.length - 1]);
  const pilha: [number, number][] = [[0, pontos.length - 1]];
  while (pilha.length) {
    const [ini, fim] = pilha.pop()!;
    let [longe, indice] = [0, -1];
    for (let i = ini + 1; i < fim; i++) {
      const d = distanciaAoSegmento(pontos[i]!, pontos[ini]!, pontos[fim]!);
      if (d > longe) [longe, indice] = [d, i];
    }
    if (indice < 0 || longe <= tolerancia) continue;
    manter.add(indice);
    pilha.push([ini, indice], [indice, fim]);
  }
  return pontos.filter((_, i) => manter.has(i));
}

/** Traço à mão livre: simplificado até caber no limite, com os pontos em fração da caixa (3 casas). */
export function tracoDeMao(pontos: Ponto[], cor: string): ItemDesenho | null {
  if (!pontos.length) return null;
  let tolerancia = TOLERANCIA_DO_TRACO;
  let enxutos = simplificarTraco(pontos, tolerancia);
  while (enxutos.length > MAXIMO_DE_PONTOS_DO_TRACO) enxutos = simplificarTraco(pontos, (tolerancia *= 1.5));
  if (enxutos.length === 1) enxutos = [enxutos[0]!, { x: enxutos[0]!.x + 0.5, y: enxutos[0]!.y }];
  const { x, y, w, h } = caixaDosPontos(enxutos);
  const [largura, altura] = [Math.max(w, 1), Math.max(h, 1)];
  const fracoes = enxutos.flatMap((p) => [(p.x - x) / largura, (p.y - y) / altura]);
  return limitarItem({ tipo: 'traco', x, y, w: largura, h: altura, cor, pontos: fracoes });
}

export const larguraDoTexto = (texto: string, altura = ALTURA_DO_TEXTO) =>
  Math.max(altura, Math.ceil(texto.length * altura * LARGURA_DO_TEXTO_POR_ALTURA));

export const itemDeTexto = (no: Ponto, texto: string, cor: string): ItemDesenho =>
  limitarItem({
    tipo: 'texto',
    x: no.x,
    y: no.y - ALTURA_DO_TEXTO / 2,
    w: larguraDoTexto(texto),
    h: ALTURA_DO_TEXTO,
    cor,
    texto,
  });

/** Move sem deixar o item sair da folha (itens maiores que a folha ficam alinhados à borda de cima/esquerda). */
export function moverItem(item: ItemDesenho, dx: number, dy: number): ItemDesenho {
  const dentro = (v: number, tamanho: number) => entre(v, 0, Math.max(0, LADO - tamanho));
  return limitarItem({ ...item, x: dentro(item.x + dx, item.w), y: dentro(item.y + dy, item.h) });
}

/**
 * Arrasta uma alça: o canto oposto fica parado. Com `proporcional` (Shift) a caixa mantém a razão original.
 * A caixa nunca inverte: o mínimo é {@link TAMANHO_MINIMO} e ela para ali.
 */
export function redimensionarItem(item: ItemDesenho, alca: Alca, ponto: Ponto, proporcional = false): ItemDesenho {
  const fixo = alcas[oposta[alca]](item);
  const sentidoX = alca === 'no' || alca === 'so' ? -1 : 1;
  const sentidoY = alca === 'no' || alca === 'ne' ? -1 : 1;
  let w = Math.max(TAMANHO_MINIMO, (ponto.x - fixo.x) * sentidoX);
  let h = Math.max(TAMANHO_MINIMO, (ponto.y - fixo.y) * sentidoY);
  if (proporcional) {
    const razao = item.w / item.h;
    const escala = Math.max(w / item.w, h / item.h);
    [w, h] = [Math.max(TAMANHO_MINIMO, item.w * escala), Math.max(TAMANHO_MINIMO, (item.w * escala) / razao)];
  }
  return limitarItem({
    ...item,
    x: sentidoX < 0 ? fixo.x - w : fixo.x,
    y: sentidoY < 0 ? fixo.y - h : fixo.y,
    w,
    h,
  });
}

function dentroDoTriangulo(p: Ponto, [a, b, c]: Ponto[]): boolean {
  const lado = (u: Ponto, v: Ponto) => (p.x - v.x) * (u.y - v.y) - (u.x - v.x) * (p.y - v.y);
  const [d1, d2, d3] = [lado(a!, b!), lado(b!, c!), lado(c!, a!)];
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

/** O ponto toca o item? Formas cheias pelo contorno, traços pela distância à linha (com folga para o dedo). */
export function itemAcertado(item: ItemDesenho, p: Ponto, folga = FOLGA_DO_TOQUE): boolean {
  const caixa = { x: item.x - folga, y: item.y - folga, w: item.w + 2 * folga, h: item.h + 2 * folga };
  if (p.x < caixa.x || p.y < caixa.y || p.x > caixa.x + caixa.w || p.y > caixa.y + caixa.h) return false;
  if (item.tipo === 'retangulo' || item.tipo === 'texto') return true;
  if (item.tipo === 'elipse') {
    const [rx, ry] = [item.w / 2 + folga, item.h / 2 + folga];
    return ((p.x - item.x - item.w / 2) / rx) ** 2 + ((p.y - item.y - item.h / 2) / ry) ** 2 <= 1;
  }
  const contorno = contornoDoItem(item)?.pontos.map(([x, y]) => ({ x: x!, y: y! })) ?? [];
  if (item.tipo === 'triangulo') return dentroDoTriangulo(p, contorno);
  return contorno.some((a, i) => i > 0 && distanciaAoSegmento(p, contorno[i - 1]!, a) <= folga + 2);
}

/** Índice do item mais à frente sob o ponto, ou -1. */
export function itemSob(itens: ItemDesenho[], p: Ponto, folga = FOLGA_DO_TOQUE): number {
  for (let i = itens.length - 1; i >= 0; i--) if (itemAcertado(itens[i]!, p, folga)) return i;
  return -1;
}

export function alcaSob(item: ItemDesenho, p: Ponto, raio: number): Alca | null {
  return ALCAS.find((a) => Math.hypot(p.x - alcas[a](item).x, p.y - alcas[a](item).y) <= raio) ?? null;
}
