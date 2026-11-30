import { CacheLru, chaveImagemFigura } from '../cache.ts';
import { limitesDaFigura, precisaIntercalarCamadas } from './compilador.ts';
import { criarCenaFigura } from './cena.ts';
import { desenharCanvasGeometria } from './renderizador.ts';
import {
  prepararRotulosCanvas,
  rasterizarRotulosPreparados,
  selecionarRotulosPreparados,
  type RotulosPreparados,
} from './rotulos-canvas.ts';
import { validarFiguraModelo, type Camera, type Figura, type Vetor3 } from './modelo.ts';
import type { IdentidadeFigura } from './identidade.ts';

export const PX_POR_CM = 96 / 2.54;
const MARGEM = 16;
export const MAX_LADO = 4096;
const cache = new CacheLru<ImagemFiguraTikz>(8);
const emAndamento = new Map<string, Promise<ImagemFiguraTikz>>();

export interface QuadroImagemFigura {
  larguraBase: number;
  alturaBase: number;
  centro: Vetor3;
  deslocX: number;
  deslocY: number;
  largura: number;
  altura: number;
}

export interface ImagemFiguraTikz {
  quadro: QuadroImagemFigura;
  png: string;
  largura: number;
  altura: number;
  larguraPt: number;
  alturaPt: number;
  resolucao: number;
  camera: Camera;
  rotulos: Array<{ id: string; x: number; y: number; largura: number; altura: number }>;
}
export interface OpcoesImagemFigura {
  camera?: Camera;
  resolucao?: number;
  signal?: AbortSignal;
  quadro?: QuadroImagemFigura;
  /** Apara a moldura ao que foi desenhado (exibição no slide). O estúdio não usa:
   * lá a moldura natural é o referencial do arraste. Ignorado quando há `quadro`. */
  aparar?: boolean;
}

function conferirSinal(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Desenho cancelado.', 'AbortError');
}

export function tamanhoNaturalFigura(figura: Figura): { largura: number; altura: number } {
  const limites = limitesDaFigura(figura);
  const largura = Math.ceil(Math.max(0.5, limites.max[0] - limites.min[0]) * PX_POR_CM + 2 * MARGEM);
  const altura = Math.ceil(Math.max(0.5, limites.max[1] - limites.min[1]) * PX_POR_CM + 2 * MARGEM);
  return { largura, altura };
}

function conferirDimensoes(largura: number, altura: number, resolucao: number) {
  if (
    ![largura, altura, resolucao].every((v) => Number.isFinite(v) && v > 0) ||
    largura * resolucao > MAX_LADO ||
    altura * resolucao > MAX_LADO
  ) {
    throw new Error('A figura excede o limite de 4096 pixels por lado. Reduza as dimensões ou a resolução.');
  }
}

function aparenciaDaChave(identidade: IdentidadeFigura): Record<string, string | number> {
  return {
    tinta: identidade.tinta,
    texto: identidade.texto,
    secundaria: identidade.secundaria,
    familia: identidade.familiaTexto,
    tamanho: identidade.tamanhoTextoPx,
    peso: identidade.pesoTexto,
    pesos: identidade.pesosTraco.join(','),
    pontos: identidade.tamanhosPonto.join(','),
    ...Object.fromEntries(Object.entries(identidade.coresPorPapel).map(([k, v]) => [`cor:${k}`, v])),
  };
}

async function desenhar(
  figura: Figura,
  identidade: IdentidadeFigura,
  resolucao: number,
  quadro?: QuadroImagemFigura,
  aparar = false,
): Promise<ImagemFiguraTikz> {
  const tamanho = quadro ? { largura: quadro.larguraBase, altura: quadro.alturaBase } : tamanhoNaturalFigura(figura);
  const { largura, altura } = tamanho;
  conferirDimensoes(largura, altura, resolucao);
  const cena = criarCenaFigura(figura, identidade, { largura, altura, pixelsPorCm: PX_POR_CM, centro: quadro?.centro });
  const intercalar = precisaIntercalarCamadas(figura);
  let geometria: HTMLCanvasElement | undefined;
  try {
    if (!intercalar) geometria = desenharCanvasGeometria(cena.cena, cena.camera, largura, altura, resolucao);
    const rotulos = cena.rotulos.flatMap((r) => {
      const pos = cena.projetar(r.pos as Vetor3);
      return pos.visivel ? [{ ...r, x: pos.x, y: pos.y }] : [];
    });
    cena.descartar();
    const preparados = await prepararRotulosCanvas(rotulos, identidade, resolucao);
    const deslocX = quadro?.deslocX ?? Math.ceil(rotulos.length ? Math.max(0, MARGEM - preparados.limites.minX) : 0);
    const deslocY = quadro?.deslocY ?? Math.ceil(rotulos.length ? Math.max(0, MARGEM - preparados.limites.minY) : 0);
    const finalW =
      quadro?.largura ?? Math.ceil(Math.max(largura + deslocX, preparados.limites.maxX + deslocX + MARGEM));
    const finalH = quadro?.altura ?? Math.ceil(Math.max(altura + deslocY, preparados.limites.maxY + deslocY + MARGEM));
    conferirDimensoes(finalW, finalH, resolucao);
    let canvas = document.createElement('canvas');
    canvas.width = Math.ceil(finalW * resolucao);
    canvas.height = Math.ceil(finalH * resolucao);
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Não foi possível compor a imagem da figura.');
      if (intercalar) {
        await comporCamadas2D(ctx, figura, identidade, preparados, {
          largura,
          altura,
          resolucao,
          deslocX,
          deslocY,
          quadro,
        });
      } else {
        ctx.drawImage(geometria!, deslocX * resolucao, deslocY * resolucao);
        await rasterizarRotulosPreparados(ctx, preparados, { resolucao, deslocX, deslocY });
      }
      // Quadro novo com `aparar`: apara a moldura ao que foi desenhado. A moldura vinha das
      // extensões x/y dos pontos mais uma margem fixa; na 3D a projeção deixava o
      // desenho pequeno e descentrado dentro dela, e o slide perdia essa área.
      // Com `quadro` recebido (giro, arraste no estúdio) a moldura fica estável.
      let saidaX = deslocX,
        saidaY = deslocY,
        saidaW = finalW,
        saidaH = finalH;
      const recorte = quadro || !aparar ? null : limitesDaTinta(canvas, resolucao);
      if (recorte) {
        const x0 = Math.max(0, Math.floor(recorte.minX - FOLGA_RECORTE)),
          y0 = Math.max(0, Math.floor(recorte.minY - FOLGA_RECORTE));
        const x1 = Math.min(finalW, Math.ceil(recorte.maxX + FOLGA_RECORTE)),
          y1 = Math.min(finalH, Math.ceil(recorte.maxY + FOLGA_RECORTE));
        if (x1 - x0 >= 1 && y1 - y0 >= 1 && (x1 - x0 < finalW || y1 - y0 < finalH)) {
          const aparado = document.createElement('canvas');
          aparado.width = Math.ceil((x1 - x0) * resolucao);
          aparado.height = Math.ceil((y1 - y0) * resolucao);
          const ctxAparado = aparado.getContext('2d');
          if (!ctxAparado) throw new Error('Não foi possível compor a imagem da figura.');
          ctxAparado.drawImage(canvas, -x0 * resolucao, -y0 * resolucao);
          canvas.width = canvas.height = 0;
          canvas = aparado;
          saidaX = deslocX - x0;
          saidaY = deslocY - y0;
          saidaW = x1 - x0;
          saidaH = y1 - y0;
        }
      }
      return {
        png: canvas.toDataURL('image/png'),
        largura: saidaW,
        altura: saidaH,
        quadro: {
          larguraBase: largura,
          alturaBase: altura,
          centro: quadro?.centro ?? (limitesDaFigura(figura).centro as Vetor3),
          deslocX: saidaX,
          deslocY: saidaY,
          largura: saidaW,
          altura: saidaH,
        },
        larguraPt: (saidaW * 72) / 96,
        alturaPt: (saidaH * 72) / 96,
        resolucao,
        camera: structuredClone(figura.camera),
        rotulos: preparados.rotulos.map((r) => ({ ...r, x: r.x + saidaX, y: r.y + saidaY })),
      };
    } finally {
      canvas.width = canvas.height = 0;
    }
  } finally {
    cena.descartar();
    if (geometria) geometria.width = geometria.height = 0;
  }
}

/** Folga, em px do quadro, entre o desenho e a borda aparada (serrilhado, sombra do traço). */
const FOLGA_RECORTE = 4;
const LADO_AMOSTRA = 512;

/** Caixa dos pixels não transparentes, em px do quadro; `null` se nada foi desenhado. */
function limitesDaTinta(
  canvas: HTMLCanvasElement,
  resolucao: number,
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  if (!canvas.width || !canvas.height) return null;
  // Amostra reduzida: ler um canvas de 4096 px inteiro custaria dezenas de MB.
  const fator = Math.min(1, LADO_AMOSTRA / Math.max(canvas.width, canvas.height));
  const w = Math.max(1, Math.ceil(canvas.width * fator)),
    h = Math.max(1, Math.ceil(canvas.height * fator));
  const amostra = document.createElement('canvas');
  amostra.width = w;
  amostra.height = h;
  try {
    const ctx = amostra.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(canvas, 0, 0, w, h);
    const dados = ctx.getImageData(0, 0, w, h).data;
    let minX = w,
      minY = h,
      maxX = -1,
      maxY = -1;
    for (let y = 0; y < h; y += 1)
      for (let x = 0; x < w; x += 1) {
        if (dados[(y * w + x) * 4 + 3]! === 0) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    if (maxX < 0) return null;
    // Um pixel da amostra de cada lado cobre o que a redução pode ter apagado.
    const px = 1 / (fator * resolucao);
    return { minX: (minX - 1) * px, minY: (minY - 1) * px, maxX: (maxX + 2) * px, maxY: (maxY + 2) * px };
  } finally {
    amostra.width = amostra.height = 0;
  }
}

/** Alterna blocos de geometria e texto sem manter um canvas por elemento. */
export async function comporCamadas2D(
  ctx: CanvasRenderingContext2D,
  figura: Figura,
  identidade: IdentidadeFigura,
  preparados: RotulosPreparados,
  opcoes: {
    largura: number;
    altura: number;
    resolucao: number;
    deslocX: number;
    deslocY: number;
    quadro?: QuadroImagemFigura;
  },
) {
  const { largura, altura, resolucao, deslocX, deslocY, quadro } = opcoes;
  const cena = criarCenaFigura(figura, identidade, { largura, altura, pixelsPorCm: PX_POR_CM, centro: quadro?.centro });
  const formas = new Set<string>(),
    textos = new Set<string>();
  const desenharFormas = () => {
    if (!formas.size) return;
    for (const filho of cena.cena.children)
      if (typeof filho.userData.id === 'string') filho.visible = formas.has(filho.userData.id);
    const canvas = desenharCanvasGeometria(cena.cena, cena.camera, largura, altura, resolucao);
    try {
      ctx.drawImage(canvas, deslocX * resolucao, deslocY * resolucao);
    } finally {
      canvas.width = canvas.height = 0;
    }
    formas.clear();
  };
  const desenharTextos = async () => {
    if (!textos.size) return;
    await rasterizarRotulosPreparados(ctx, selecionarRotulosPreparados(preparados, textos, resolucao), {
      resolucao,
      deslocX,
      deslocY,
    });
    textos.clear();
  };
  try {
    for (const el of figura.elementos) {
      if (el.oculto) continue;
      if (el.tipo === 'texto') {
        desenharFormas();
        textos.add(el.id);
      } else {
        if (textos.size) await desenharTextos();
        formas.add(el.id);
      }
    }
    desenharFormas();
    await desenharTextos();
  } finally {
    cena.descartar();
  }
}

/** PNG transparente inclui geometria e fórmulas. Objetos DOM/GPU não entram no cache. */
export async function renderizarImagemFigura(
  figura: Figura,
  identidade: IdentidadeFigura,
  opcoes: OpcoesImagemFigura = {},
): Promise<ImagemFiguraTikz> {
  conferirSinal(opcoes.signal);
  const modelo = opcoes.camera ? { ...figura, camera: opcoes.camera } : figura;
  const erro = validarFiguraModelo(modelo);
  if (erro) throw new Error(erro);
  const resolucao = opcoes.resolucao ?? 2;
  const natural = tamanhoNaturalFigura(modelo);
  conferirDimensoes(natural.largura, natural.altura, resolucao);
  const chave = chaveImagemFigura({
    figura: modelo,
    camera: modelo.camera,
    aparencia: aparenciaDaChave(identidade),
    largura: natural.largura,
    altura: natural.altura,
    resolucao,
    versaoDesenho: JSON.stringify(['tikz-5', opcoes.quadro ?? null, Boolean(opcoes.aparar)]),
  });
  const salvo = cache.obter(chave);
  if (salvo) return structuredClone(salvo);
  let tarefa = emAndamento.get(chave);
  if (!tarefa) {
    tarefa = desenhar(
      JSON.parse(JSON.stringify(modelo)) as Figura,
      JSON.parse(JSON.stringify(identidade)) as IdentidadeFigura,
      resolucao,
      opcoes.quadro,
      opcoes.aparar,
    )
      .then((imagem) => {
        cache.guardar(chave, imagem);
        return imagem;
      })
      .finally(() => emAndamento.delete(chave));
    emAndamento.set(chave, tarefa);
  }
  const imagem = await tarefa;
  conferirSinal(opcoes.signal);
  return structuredClone(imagem);
}

export function limparCacheImagensTikz(): void {
  cache.limpar();
}
