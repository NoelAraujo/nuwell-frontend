import { referenciaCorHarmonica, TIPOS_PALETA_HARMONICA } from '../coresHarmonicas.ts';

/**
 * Cores do tema dentro de fórmulas: `\textcolor{destaque2}{x}`. KaTeX e MathLive só aceitam nome ou HEX, então a cor entra
 * como um HEX reservado (#01fe + tipo + índice) e sai do HTML como `var(--harmonia-…)`, que acompanha o destaque.
 */
const ARGUMENTO =
  /(\\(?:textcolor|colorbox|color)\s*\{)\s*(?:destaque([1-4])|var\(--harmonia-([a-z]+)-([0-3])\))\s*(?=\})/g;
const RESERVADO = /#01fe([0-3])([0-3])|rgb\(1, 254, (\d+)\)/gi;
const RODA = TIPOS_PALETA_HARMONICA.indexOf('wheel');

const variavel = (tipo: number, indice: number) => referenciaCorHarmonica(TIPOS_PALETA_HARMONICA[tipo]!, indice);

export function coresDoTemaNoLatex(latex: string): string {
  if (!latex.includes('destaque') && !latex.includes('--harmonia-')) return latex;
  return latex.replace(ARGUMENTO, (tudo, abre: string, destaque?: string, nome?: string, indice?: string) => {
    const tipo = destaque ? RODA : (TIPOS_PALETA_HARMONICA as readonly string[]).indexOf(nome!);
    return tipo < 0 ? tudo : `${abre}#01fe${tipo}${destaque ? Number(destaque) - 1 : indice}`;
  });
}

export const coresDoTemaNoHtml = (html: string): string =>
  html.replace(RESERVADO, (tudo, tipo?: string, indice?: string, azul?: string) => {
    if (azul === undefined) return variavel(Number(tipo), Number(indice));
    const [t, i] = [Number(azul) >> 4, Number(azul) & 15];
    return t < TIPOS_PALETA_HARMONICA.length && i < 4 ? variavel(t, i) : tudo;
  });

/** Para quem desenha direto no DOM (a transição entre equações). */
export function coresDoTemaNoDom(raiz: Element): void {
  for (const no of raiz.querySelectorAll('[style*="rgb(1, 254"], [style*="#01fe"]'))
    no.setAttribute('style', coresDoTemaNoHtml(no.getAttribute('style')!));
  // O atributo do MathML não aceita `var()`; o estilo aceita.
  for (const no of raiz.querySelectorAll<MathMLElement>('[mathcolor^="#01fe"]')) {
    no.style.color = coresDoTemaNoHtml(no.getAttribute('mathcolor')!);
    no.removeAttribute('mathcolor');
  }
}

/** `destaque1` a `destaque4` como cor CSS, para o campo de edição do MathLive. */
export const corDaRoda = (nome: string): string | undefined => {
  const n = /^destaque([1-4])$/.exec(nome.trim())?.[1];
  return n && variavel(RODA, Number(n) - 1);
};

/** `destaque2` → `01fe31`: o HEX que uma ferramenta externa desenha e `coresDoTemaNoHtml` troca pela cor do tema. */
export const hexReservado = (nome: string): string => `01fe${RODA}${Number(nome.slice(-1)) - 1}`;
