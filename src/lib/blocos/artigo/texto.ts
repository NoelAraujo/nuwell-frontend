import { LIMITES_ARTIGO } from './constantes.ts';
import type { LinhaArtigo } from './modelo.ts';

/** Um trecho de texto como o pdf.js devolve em `getTextContent`. */
export interface ItemTextoPdf {
  str?: string;
  transform?: number[];
  width?: number;
}

/** Visão da página na escala 1: tamanho e matriz que leva do PDF para a tela. */
export interface VisaoPaginaPdf {
  width: number;
  height: number;
  transform: number[];
}

interface Trecho {
  t: string;
  x: number;
  fim: number;
  base: number;
  h: number;
}

const limitar = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 10000) / 10000;

/**
 * Junta os trechos em linhas, sem mudar a ordem em que o PDF os entrega (que é a de leitura,
 * inclusive em duas colunas). Um vão maior que o de um espaço largo começa outra linha.
 */
export function linhasDoTexto(itens: readonly ItemTextoPdf[], visao: VisaoPaginaPdf): LinhaArtigo[] {
  const [a, b, c, d, e, f] = visao.transform as [number, number, number, number, number, number];
  const trechos: Trecho[] = [];
  for (const item of itens) {
    if (!item.str?.trim() || !item.transform) continue;
    const [ia, ib, ic, id, ix, iy] = item.transform as [number, number, number, number, number, number];
    const dirX = a * ia + c * ib;
    const dirY = b * ia + d * ib;
    // Texto girado (carimbo lateral, rótulo de eixo) não entra: o retângulo não o cobriria.
    if (dirX <= 0 || Math.abs(dirY) > dirX * 0.1) continue;
    const x = a * ix + c * iy + e;
    const base = b * ix + d * iy + f;
    const h = Math.hypot(a * ic + c * id, b * ic + d * id);
    if (!(h > 0)) continue;
    const anterior = trechos.at(-1);
    const vao = anterior ? x - anterior.fim : 0;
    const altura = anterior ? Math.max(h, anterior.h) : h;
    if (anterior && Math.abs(base - anterior.base) < altura * 0.5 && vao > -altura && vao < altura * 1.5) {
      anterior.t += (vao > altura * 0.15 && !/\s$/.test(anterior.t) ? ' ' : '') + item.str;
      anterior.fim = Math.max(anterior.fim, x + (item.width ?? 0));
      anterior.h = altura;
    } else {
      trechos.push({ t: item.str, x, fim: x + (item.width ?? 0), base, h });
    }
  }
  return trechos.slice(0, LIMITES_ARTIGO.linhasPorPagina).map((trecho) => {
    const x = limitar(trecho.x / visao.width);
    const y = limitar((trecho.base - trecho.h * 0.85) / visao.height);
    return {
      t: [...trecho.t.replace(/\s+/g, ' ').trim()].slice(0, LIMITES_ARTIGO.textoLinha).join(''),
      x,
      y,
      l: limitar(Math.min(1 - x, (trecho.fim - trecho.x) / visao.width)),
      a: limitar(Math.min(1 - y, (trecho.h * 1.1) / visao.height)),
    };
  });
}
