/** As notas do termômetro de cada slide, do jeito que o harness as recebe. */
import { acumularVocabularioAnterior, avaliarEntropiaSlide, type NivelAlertaEntropia } from '../deck/entropia/index';
import { editor } from '../state/editor.svelte';
import { idioma } from '../state/idioma.svelte';
import { contentScale } from '../zoom/contentScale.svelte';

export interface NotaDoSlide {
  /** 1 é o primeiro. */
  slide: number;
  nivel: NivelAlertaEntropia;
  score: number;
  motivo: string;
}

export function lerTermometro(): NotaDoSlide[] {
  const slides = editor.slides;
  const lingua = idioma.atual;
  return slides.map((slide, indice) => {
    const resultado = avaliarEntropiaSlide(slide, {
      idioma: lingua,
      escalaConteudo: contentScale.value,
      vocabularioAnterior: indice > 0 ? acumularVocabularioAnterior(slides, indice) : undefined,
    });
    const titulo = resultado.sugestoes[0]?.titulo;
    const motivo = titulo ? `${lingua === 'en-US' ? 'Suggestion' : 'Sugestão'}: ${titulo.toLowerCase()}.` : '';
    return { slide: indice + 1, nivel: resultado.nivel, score: Math.round(resultado.score), motivo };
  });
}
