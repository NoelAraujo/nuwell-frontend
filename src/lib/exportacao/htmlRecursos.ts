/**
 * Detecção pura de recursos usados por um deck para a exportação HTML enxuta.
 * Sem DOM nem Svelte: garante que o HTML gerado inclua apenas CSS/JS necessários.
 */

import type { Slide } from '../types.ts';
import type { SlideAnimationSettings, SlideTransition } from '../slides/presentationMotionConfig.ts';

export const TRANSICOES_FLOW = new Set<SlideTransition>(['editorial', 'morph', 'proof-scroll', 'parallax', 'burn']);

/** Acima de 15 MB de mídia estimada, a UI recomenda o pacote `.zip` (`index.html` + `assets/`). */
export const LIMITE_RECOMENDADO_HTML_UNICO_BYTES = 15 * 1024 * 1024;

export interface RecursosHtmlDeck {
  temMatematica: boolean;
  temCodigo: boolean;
  temNotas: boolean;
  temSubslides2D: boolean;
  temFragmentos: boolean;
  transicoesUsadas: SlideTransition[];
  usaMotorFlow: boolean;
  usaEquationMorph: boolean;
  temTimelineEtapas: boolean;
  temFormasEtapas: boolean;
  temImagens: boolean;
  /** Fontes `Nw …` usadas por blocos vazados; só elas entram no HTML exportado. */
  fontesVazado?: string[];
  /** Entornos fotográficos usados por blocos artigo; só eles entram no HTML exportado. */
  entornosArtigo?: string[];
}

export interface EntradaInspecaoHtml {
  slides: readonly Slide[];
  transicaoGlobal: SlideTransition;
  animacaoGlobal: SlideAnimationSettings;
  /** Sinais opcionais observados no DOM já renderizado (ex.: `.katex` gerado em Markdown/títulos). */
  sinaisDom?: {
    temKatex?: boolean;
    temFragmentos?: boolean;
    temEquationMorph?: boolean;
  };
}

function textoTemMatematica(texto: unknown): boolean {
  if (typeof texto !== 'string' || !texto) return false;
  return /\$[^$\n]+\$|\\\(|\\\[/.test(texto);
}

/** Inspeciona os slides visíveis e as preferências de movimento para decidir o mínimo necessário no HTML. */
export function detectarRecursosHtml(entrada: EntradaInspecaoHtml): RecursosHtmlDeck {
  const visiveis = entrada.slides.filter((s) => !s.hidden);
  let temMatematica = Boolean(entrada.sinaisDom?.temKatex);
  let temCodigo = false;
  let temNotas = false;
  let temSubslides2D = false;
  let temTimelineEtapas = false;
  let temFormasEtapas = false;
  let temImagens = false;
  const fontesVazado = new Set<string>();
  const entornosArtigo = new Set<string>();
  let usaEquationMorph = Boolean(entrada.sinaisDom?.temEquationMorph);

  const transicoes = new Set<SlideTransition>([entrada.transicaoGlobal]);
  let algumModoAnimado = entrada.animacaoGlobal.mode !== 'static';

  for (const slide of visiveis) {
    if (slide.notes?.trim()) temNotas = true;
    if (slide.subslide) temSubslides2D = true;
    if (slide.fundo?.tipo === 'imagem' && slide.fundo.imagem?.trim()) temImagens = true;

    const transSlide = slide.motion?.transition?.transition;
    if (transSlide) transicoes.add(transSlide);
    const animSlide = slide.motion?.animation;
    if (animSlide?.mode && animSlide.mode !== 'static') algumModoAnimado = true;

    const morphAtivoNoSlide =
      (animSlide?.equationMorph ?? entrada.animacaoGlobal.equationMorph) &&
      (animSlide?.mode ?? entrada.animacaoGlobal.mode) !== 'static';

    for (const bloco of slide.blocks) {
      if (bloco.type === 'vazado') fontesVazado.add(`Nw ${bloco.data.visual.familia}`);
      if (bloco.type === 'artigo') {
        if (bloco.data.paginas.some((p) => p.imagem?.trim())) temImagens = true;
        if (bloco.data.entorno && bloco.data.entorno !== 'transparente') entornosArtigo.add(bloco.data.entorno);
      }
      if (bloco.type === 'equacao') {
        temMatematica = true;
        if (morphAtivoNoSlide && /\\\\/.test(bloco.data.latex ?? '')) {
          usaEquationMorph = true;
        }
      } else if (bloco.type === 'codigo') {
        temCodigo = true;
      } else if (bloco.type === 'figura') {
        if (bloco.data.imagem?.trim()) temImagens = true;
        if (textoTemMatematica(bloco.data.legenda)) temMatematica = true;
      } else if (bloco.type === 'timeline') {
        if (bloco.data.eventos.length > 1) temTimelineEtapas = true;
        if (bloco.data.eventos.some((e) => textoTemMatematica(e.titulo) || textoTemMatematica(e.texto))) {
          temMatematica = true;
        }
      } else if (bloco.type === 'formas') {
        if (bloco.data.passos > 1 || bloco.data.formas.some((f) => f.nasce > 0)) temFormasEtapas = true;
      } else if (bloco.type === 'texto') {
        if (textoTemMatematica(bloco.data.texto)) temMatematica = true;
      } else if (bloco.type === 'titulo') {
        if (textoTemMatematica(bloco.data.titulo) || textoTemMatematica(bloco.data.subtitulo)) temMatematica = true;
      } else if (bloco.type === 'lista') {
        if (textoTemMatematica(bloco.data.titulo) || bloco.data.itens.some(textoTemMatematica)) temMatematica = true;
      } else if (bloco.type === 'caixa') {
        if (textoTemMatematica(bloco.data.titulo) || textoTemMatematica(bloco.data.texto)) temMatematica = true;
      } else if (bloco.type === 'citacao') {
        if (textoTemMatematica(bloco.data.texto) || textoTemMatematica(bloco.data.fonte)) temMatematica = true;
      } else if (bloco.type === 'tabela') {
        if (
          bloco.data.cabecalhos.some(textoTemMatematica) ||
          bloco.data.linhas.some((l) => l.some(textoTemMatematica))
        ) {
          temMatematica = true;
        }
      }
    }
  }

  const transicoesUsadas = [...transicoes];
  const usaMotorFlow = transicoesUsadas.some((t) => TRANSICOES_FLOW.has(t));
  const temFragmentos = Boolean(entrada.sinaisDom?.temFragmentos ?? algumModoAnimado);

  return {
    temMatematica,
    temCodigo,
    temNotas,
    temSubslides2D,
    temFragmentos,
    transicoesUsadas,
    usaMotorFlow,
    usaEquationMorph,
    temTimelineEtapas,
    temFormasEtapas,
    temImagens,
    fontesVazado: [...fontesVazado],
    entornosArtigo: [...entornosArtigo],
  };
}
