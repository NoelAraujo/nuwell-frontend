/**
 * Nível de alerta de cada slide do deck, recalculando só o que mudou desde a última chamada.
 * O vocabulário dos slides anteriores é somado em uma única passada.
 */
import type { Slide } from '../../types.ts';
import { avaliarEntropiaSlide, coletarTermosSlide, type OpcoesAvaliacaoEntropia } from './index.ts';
import { normalizarPalavraLexical } from './lexicoFrequencia.ts';
import type { NivelAlertaEntropia } from './modelo.ts';

interface Lembrado {
  conteudo: string;
  chave: string;
  palavras: string[];
  nivel: NivelAlertaEntropia;
}

/** Só o código (familiaridade) e a frase isolada (diagnóstico) olham o que veio antes. */
const dependeDoVocabulario = (slide: Slide) =>
  slide.blocks.some((b) => b.type === 'codigo') || slide.blocks.filter((b) => b.type !== 'titulo').length === 1;

/** Palavras do slide, separando `camelCase` como a análise de código faz. */
function palavrasDe(conteudo: string): string[] {
  const texto = conteudo.replace(/\\[nrt]/g, ' ').replace(/([a-zà-öø-ÿ])([A-ZÀ-ÖØ-Þ])/g, '$1 $2');
  return [...new Set((texto.match(/[\p{L}\p{N}]+/gu) ?? []).map(normalizarPalavraLexical))];
}

export function criarAvaliadorDeNiveis() {
  let memoria = new Map<number, Lembrado>();
  return (
    slides: readonly Slide[],
    { idioma, escalaConteudo }: Pick<OpcoesAvaliacaoEntropia, 'idioma' | 'escalaConteudo'>,
  ): Map<number, NivelAlertaEntropia> => {
    const niveis = new Map<number, NivelAlertaEntropia>();
    const proxima = new Map<number, Lembrado>();
    const anteriores = new Map<string, number>();
    slides.forEach((slide, indice) => {
      const conteudo = JSON.stringify(slide);
      const antigo = memoria.get(slide.id);
      const mesmoConteudo = antigo?.conteudo === conteudo;
      const depende = indice > 0 && dependeDoVocabulario(slide);
      const palavras = !depende ? [] : mesmoConteudo && antigo.palavras.length ? antigo.palavras : palavrasDe(conteudo);
      const chave = `${idioma} ${escalaConteudo} ${indice > 0} ${palavras.filter((p) => anteriores.has(p)).join(' ')}`;
      const nivel =
        mesmoConteudo && antigo.chave === chave
          ? antigo.nivel
          : avaliarEntropiaSlide(slide, {
              idioma,
              escalaConteudo,
              vocabularioAnterior: indice > 0 ? anteriores : undefined,
            }).nivel;
      proxima.set(slide.id, { conteudo, chave, palavras, nivel });
      if (nivel !== 'ok') niveis.set(slide.id, nivel);
      for (const [palavra, quantas] of coletarTermosSlide(slide)) {
        anteriores.set(palavra, (anteriores.get(palavra) ?? 0) + quantas);
      }
    });
    memoria = proxima;
    return niveis;
  };
}

/**
 * Avalia o S-Score da mesa de forma incremental (1 slide por passo em background),
 * reaproveitando resultados em cache para nunca travar decks grandes (200+ slides).
 */
export function criarAvaliadorIncrementalDeNiveis() {
  let memoria = new Map<number, Lembrado>();
  let slidesAtuais: readonly Slide[] = [];
  let opcoesAtuais: Pick<OpcoesAvaliacaoEntropia, 'idioma' | 'escalaConteudo'> = {
    idioma: 'pt-BR',
    escalaConteudo: 1,
  };
  let cursor = 0;
  let anteriores = new Map<string, number>();
  let proxima = new Map<number, Lembrado>();
  let niveis = new Map<number, NivelAlertaEntropia>();

  function preparar(
    slides: readonly Slide[],
    opcoes: Pick<OpcoesAvaliacaoEntropia, 'idioma' | 'escalaConteudo'>,
  ): Map<number, NivelAlertaEntropia> {
    slidesAtuais = slides;
    opcoesAtuais = opcoes;
    cursor = 0;
    anteriores = new Map<string, number>();
    proxima = new Map<number, Lembrado>();
    // Preserva na hora os alertas já conhecidos dos slides que continuam no deck.
    const existentes = new Map<number, NivelAlertaEntropia>();
    for (const s of slides) {
      const salvo = memoria.get(s.id);
      if (salvo && salvo.nivel !== 'ok') existentes.set(s.id, salvo.nivel);
    }
    niveis = existentes;
    return new Map(niveis);
  }

  /** Processa até 1 slide novo (ou até 12 já em cache) e devolve o mapa atualizado. */
  function avancarUm(): { mudou: boolean; terminou: boolean; niveis: Map<number, NivelAlertaEntropia> } {
    let mudou = false;
    let puladosEmCache = 0;
    while (cursor < slidesAtuais.length) {
      const indice = cursor++;
      const slide = slidesAtuais[indice]!;
      const conteudo = JSON.stringify(slide);
      const antigo = memoria.get(slide.id);
      const mesmoConteudo = antigo?.conteudo === conteudo;
      const depende = indice > 0 && dependeDoVocabulario(slide);
      const palavras = !depende ? [] : mesmoConteudo && antigo.palavras.length ? antigo.palavras : palavrasDe(conteudo);
      const chave = `${opcoesAtuais.idioma} ${opcoesAtuais.escalaConteudo} ${indice > 0} ${palavras.filter((p) => anteriores.has(p)).join(' ')}`;
      const emCache = mesmoConteudo && antigo.chave === chave;
      const nivel = emCache
        ? antigo.nivel
        : avaliarEntropiaSlide(slide, {
            idioma: opcoesAtuais.idioma,
            escalaConteudo: opcoesAtuais.escalaConteudo,
            vocabularioAnterior: indice > 0 ? anteriores : undefined,
          }).nivel;
      proxima.set(slide.id, { conteudo, chave, palavras, nivel });
      const antes = niveis.get(slide.id);
      if (nivel === 'ok') {
        if (antes !== undefined) {
          niveis.delete(slide.id);
          mudou = true;
        }
      } else if (antes !== nivel) {
        niveis.set(slide.id, nivel);
        mudou = true;
      }
      for (const [palavra, quantas] of coletarTermosSlide(slide)) {
        anteriores.set(palavra, (anteriores.get(palavra) ?? 0) + quantas);
      }
      if (!emCache) break;
      if (++puladosEmCache >= 12) break;
    }
    const terminou = cursor >= slidesAtuais.length;
    if (terminou) memoria = proxima;
    return { mudou, terminou, niveis: mudou ? new Map(niveis) : niveis };
  }

  return { preparar, avancarUm };
}
