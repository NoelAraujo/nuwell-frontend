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
