import { criarCenaFigura } from './cena.ts';
import { desenharCanvasGeometria } from './renderizador.ts';
import { prepararRotulosCanvas } from './rotulos-canvas.ts';
import { renderizarRotulo } from './rotulos.ts';
import { comporCamadas2D, MAX_LADO, PX_POR_CM, type QuadroImagemFigura } from './imagem.ts';
import { precisaIntercalarCamadas } from './compilador.ts';
import type { Camera, Figura, Vetor3 } from './modelo.ts';
import type { IdentidadeFigura } from './identidade.ts';

/**
 * Exibição AO VIVO da figura no slide, como no mockup `mockups/figuras-tikz`:
 * a geometria é desenhada no tamanho real da tela (× densidade do monitor) e os
 * rótulos voltam a ser HTML/KaTeX por cima — texto de verdade, nítido em
 * qualquer zoom.
 *
 * O que NÃO muda em relação ao plano original (etapa 3):
 * existe um único contexto WebGL. Cada figura tem só um canvas 2D, que recebe a
 * cópia do desenho. O PNG de `imagem.ts` continua sendo a saída de exportação,
 * a reserva quando o WebGL falha e a origem do QUADRO (tamanho e deslocamentos),
 * para que o vivo e o PNG ocupem exatamente a mesma caixa.
 */

/** Centro do rótulo em pixels do quadro (os mesmos pixels de `ImagemFiguraTikz`). */
export interface RotuloVivo {
  id: string;
  html: string;
  x: number;
  y: number;
  tamanhoPx: number;
  cor: string;
}

export interface OpcoesAoVivo {
  camera?: Camera;
  /** Pixels do canvas por pixel do quadro: escala na tela × devicePixelRatio. */
  resolucao: number;
  /** Consultado logo antes de tocar no canvas: um desenho velho não pisa no novo. */
  vigente?: () => boolean;
}

const htmlDosRotulos = new Map<string, string>();
const LIMITE_HTML = 400;

async function htmlDoRotulo(tex: string): Promise<string> {
  const salvo = htmlDosRotulos.get(tex);
  if (salvo !== undefined) return salvo;
  const html = await renderizarRotulo(tex);
  if (htmlDosRotulos.size >= LIMITE_HTML) htmlDosRotulos.delete(htmlDosRotulos.keys().next().value!);
  htmlDosRotulos.set(tex, html);
  return html;
}

/** Mantém o canvas dentro do limite por lado, sem deixar a resolução zerar. */
export function resolucaoAoVivo(pedida: number, quadro: QuadroImagemFigura): number {
  const teto = MAX_LADO / Math.max(quadro.largura, quadro.altura, 1);
  return Math.max(0.25, Math.min(Number.isFinite(pedida) && pedida > 0 ? pedida : 1, teto));
}

/**
 * Desenha a figura em `alvo` e devolve os rótulos para a camada HTML.
 *
 * Devolve lista VAZIA quando os rótulos já foram fundidos no canvas: numa figura
 * 2D em que uma forma vem depois de um texto na fonte, a forma tem de passar por
 * cima do texto, e uma camada HTML única ficaria sempre na frente. Nesse caso os
 * rótulos são rasterizados na mesma resolução da tela, na ordem da fonte.
 *
 * Devolve `null` se o desenho foi superado (`vigente()` falso) e nada foi tocado.
 */
export async function desenharFiguraAoVivo(
  alvo: HTMLCanvasElement,
  figura: Figura,
  identidade: IdentidadeFigura,
  quadro: QuadroImagemFigura,
  opcoes: OpcoesAoVivo,
): Promise<RotuloVivo[] | null> {
  const vigente = opcoes.vigente ?? (() => true);
  const modelo = opcoes.camera ? { ...figura, camera: opcoes.camera } : figura;
  const resolucao = resolucaoAoVivo(opcoes.resolucao, quadro);
  const { larguraBase: largura, alturaBase: altura, deslocX, deslocY } = quadro;
  const larguraPx = Math.max(1, Math.ceil(quadro.largura * resolucao));
  const alturaPx = Math.max(1, Math.ceil(quadro.altura * resolucao));

  const intercalar = precisaIntercalarCamadas(modelo);

  const cena = criarCenaFigura(modelo, identidade, { largura, altura, pixelsPorCm: PX_POR_CM, centro: quadro.centro });
  let geometria: HTMLCanvasElement | undefined;
  let projetados: Array<{ id: string; tex: string; x: number; y: number; escala: number; cor: string }>;
  try {
    // A cópia sai do renderizador compartilhado ANTES de qualquer espera.
    if (!intercalar) geometria = desenharCanvasGeometria(cena.cena, cena.camera, largura, altura, resolucao);
    projetados = cena.rotulos.flatMap((r) => {
      const pos = cena.projetar(r.pos as Vetor3);
      return pos.visivel ? [{ ...r, x: pos.x, y: pos.y }] : [];
    });
  } finally {
    cena.descartar();
  }

  try {
    if (intercalar) {
      const preparados = await prepararRotulosCanvas(projetados, identidade, resolucao);
      const composto = document.createElement('canvas');
      composto.width = larguraPx;
      composto.height = alturaPx;
      try {
        const ctxComposto = composto.getContext('2d');
        if (!ctxComposto) throw new Error('Não foi possível compor a figura.');
        await comporCamadas2D(ctxComposto, modelo, identidade, preparados, {
          largura,
          altura,
          resolucao,
          deslocX,
          deslocY,
          quadro,
        });
        if (!vigente()) return null;
        copiar(alvo, composto, larguraPx, alturaPx, 0, 0);
      } finally {
        composto.width = composto.height = 0;
      }
      return [];
    }
    const rotulos: RotuloVivo[] = [];
    for (const r of projetados) {
      rotulos.push({
        id: r.id,
        html: await htmlDoRotulo(r.tex),
        x: r.x + deslocX,
        y: r.y + deslocY,
        tamanhoPx: identidade.tamanhoTextoPx * r.escala,
        cor: r.cor,
      });
    }
    if (!vigente()) return null;
    copiar(alvo, geometria!, larguraPx, alturaPx, deslocX * resolucao, deslocY * resolucao);
    return rotulos;
  } finally {
    if (geometria) geometria.width = geometria.height = 0;
  }
}

/** Redimensionar limpa o canvas; limpar e desenhar acontecem na mesma tarefa, sem piscar. */
function copiar(
  alvo: HTMLCanvasElement,
  origem: HTMLCanvasElement,
  largura: number,
  altura: number,
  x: number,
  y: number,
): void {
  if (alvo.width !== largura) alvo.width = largura;
  if (alvo.height !== altura) alvo.height = altura;
  const ctx = alvo.getContext('2d');
  if (!ctx) throw new Error('Não foi possível exibir a figura.');
  ctx.clearRect(0, 0, largura, altura);
  ctx.drawImage(origem, x, y);
}
