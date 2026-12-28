import { apararPonta, limitesDaFigura, mover, setasDoElemento, tamanhoDaPonta } from './compilador.ts';
import { corDoPapelFigura, type IdentidadeFigura } from './identidade.ts';
import { PX_POR_CM, type QuadroImagemFigura } from './imagem.ts';
import { renderizarRotulo } from './rotulos.ts';
import type { TemaGrafo } from '../../blocos/grafos/tema.ts';
import type { Figura, Vetor3 } from './modelo.ts';

export interface RotuloSvg2d {
  id: string;
  tex: string;
  html: string;
  x: number;
  y: number;
  tamanhoPx: number;
  cor: string;
}

export interface ResultadoSvg2d {
  viewBox: string;
  largura: number;
  altura: number;
  markup: string;
  rotulos: Array<{ id: string; tex: string; x: number; y: number; tamanhoPx: number; cor: string }>;
}

const htmlCache = new Map<string, string>();
const LIMITE_CACHE = 400;

export async function renderizarRotulosSvg2d(rotulos: ResultadoSvg2d['rotulos']): Promise<RotuloSvg2d[]> {
  return Promise.all(
    rotulos.map(async (r) => {
      let html = htmlCache.get(r.tex);
      if (html === undefined) {
        html = await renderizarRotulo(r.tex);
        if (htmlCache.size >= LIMITE_CACHE) {
          htmlCache.delete(htmlCache.keys().next().value!);
        }
        htmlCache.set(r.tex, html);
      }
      return { ...r, html };
    }),
  );
}

const fmt = (n: number) => Number(n.toFixed(2));
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Converte qualquer figura 2D do motor próprio (`dimensao === 2`) em geometria SVG
 * puramente vetorial no mesmo sistema de coordenadas de `quadro`, eliminando
 * serrilhado e borramento de PNG/canvas em qualquer nível de zoom ou tela cheia.
 */
export function construirSvg2dFigura(
  figura: Figura,
  identidade: IdentidadeFigura,
  quadro: QuadroImagemFigura,
  rede?: { quantidade: number; cores: TemaGrafo },
): ResultadoSvg2d {
  const limites = limitesDaFigura(figura);
  const centro = quadro.centro;
  const origemX = quadro.larguraBase / 2 + quadro.deslocX;
  const origemY = quadro.alturaBase / 2 + quadro.deslocY;
  const pixelsPorUnidade = PX_POR_CM;

  const proj = (p: Vetor3): [number, number] => [
    (p[0] - centro[0]) * pixelsPorUnidade + origemX,
    -(p[1] - centro[1]) * pixelsPorUnidade + origemY,
  ];

  const partes: string[] = [];
  const rotulos: ResultadoSvg2d['rotulos'] = [];
  const pesos = identidade.pesosTraco;
  let contornos = 0;

  for (const el of figura.elementos) {
    if (el.oculto) continue;
    const d = el.desloc ?? [0, 0, 0];
    const cor = esc(corDoPapelFigura(el.papel, identidade, el.cor));

    if (el.tipo === 'texto') {
      const [x, y] = proj(mover(el.pos, d));
      rotulos.push({
        id: el.id,
        tex: el.tex,
        x,
        y,
        tamanhoPx: identidade.tamanhoTextoPx * el.escala,
        cor: rede ? (rotulos.length < rede.quantidade ? rede.cores.letra : rede.cores.texto) : corDoPapelFigura(el.papel, identidade, el.cor),
      });
      continue;
    }

    if (el.tipo === 'ponto') {
      const [cx, cy] = proj(mover(el.pos, d));
      const r = 3 + el.tamanho * 1.5;
      partes.push(`<circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(r)}" fill="${cor}" />`);
      continue;
    }

    if (el.tipo !== 'traco') continue;

    const alfa = el.opacidade;
    const corFill = el.preenchimento
      ? esc(corDoPapelFigura(el.preenchimento.papel, identidade, el.preenchimento.cor))
      : null;

    if (corFill) {
      const fillOpacity = fmt(0.18 * alfa);
      for (const t of el.trechos) {
        if (t.pontos.length < 3) continue;
        const pts = t.pontos
          .map((p) => proj(mover(p, d)))
          .map(([x, y]) => `${fmt(x)},${fmt(y)}`)
          .join(' ');
        partes.push(`<polygon points="${pts}" fill="${corFill}" fill-opacity="${fillOpacity}" />`);
      }
    }

    if (!el.traco) continue;

    const peso = pesos[el.peso];
    const head = tamanhoDaPonta(el, limites.diagonal, pixelsPorUnidade);
    const abertos = el.trechos.filter((t) => !t.fechado);
    const dashAttr =
      el.tracejado === 'solido'
        ? ''
        : el.tracejado === 'pontilhado'
          ? ` stroke-dasharray="${fmt(peso * 1.2)} ${fmt(peso * 2.6)}"`
          : ` stroke-dasharray="${fmt(peso * 4.2)} ${fmt(peso * 3)}"`;
    const opAttr = alfa < 0.999 ? ` stroke-opacity="${fmt(alfa)}"` : '';

    for (const t of el.trechos) {
      let pontos = t.pontos.map((p) => mover(p, d));
      if (!t.fechado) {
        if (el.setaFim && t === abertos.at(-1)) pontos = apararPonta(pontos, false, head * 0.7);
        if (el.setaInicio && t === abertos[0]) pontos = apararPonta(pontos, true, head * 0.7);
      }
      const coords = pontos.map(proj);
      if (coords.length < 2) continue;
      let pathD = `M ${fmt(coords[0]![0])} ${fmt(coords[0]![1])}`;
      for (let k = 1; k < coords.length; k++) {
        pathD += ` L ${fmt(coords[k]![0])} ${fmt(coords[k]![1])}`;
      }
      if (t.fechado) pathD += ' Z';
      const vertice = rede && contornos++ < rede.quantidade;
      const preenchimento = vertice ? rede.cores.vertice : 'none';
      const linha = rede ? (vertice ? rede.cores.vertice : rede.cores.aresta) : cor;
      partes.push(
        `<path d="${pathD}" fill="${preenchimento}" stroke="${linha}" stroke-width="${fmt(peso)}" stroke-linecap="round" stroke-linejoin="round"${dashAttr}${opAttr} />`,
      );
    }

    for (const seta of setasDoElemento(el)) {
      const len = Math.hypot(seta.direcao[0], seta.direcao[1]);
      if (len < 1e-8) continue;
      const ux = seta.direcao[0] / len;
      const uy = seta.direcao[1] / len;
      const px = -uy;
      const py = ux;
      const baseX = seta.ponta[0] - ux * head;
      const baseY = seta.ponta[1] - uy * head;
      const meiaLargura = head * 0.36;

      const [tipX, tipY] = proj(seta.ponta);
      const [lX, lY] = proj([baseX + px * meiaLargura, baseY + py * meiaLargura, 0]);
      const [rX, rY] = proj([baseX - px * meiaLargura, baseY - py * meiaLargura, 0]);
      const fillOp = alfa < 0.999 ? ` fill-opacity="${fmt(alfa)}"` : '';
      partes.push(
        `<polygon points="${fmt(tipX)},${fmt(tipY)} ${fmt(lX)},${fmt(lY)} ${fmt(rX)},${fmt(rY)}" fill="${cor}"${fillOp} />`,
      );
    }
  }

  return {
    viewBox: `0 0 ${fmt(quadro.largura)} ${fmt(quadro.altura)}`,
    largura: quadro.largura,
    altura: quadro.altura,
    markup: partes.join(''),
    rotulos,
  };
}
