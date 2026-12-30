/** A fonte do campo cortada em trechos, na mesma ordem e sem perder nenhum caractere. */
import { parseRichText, type RichTextPart } from '../math/mathText.ts';
import { lerFigura, linhasDeFigura, referencias, type FiguraMaterial } from './figuras.ts';

export interface Segmento {
  fonte: string;
  inicio: number;
  fim: number;
  classes: string[];
  codigo?: boolean;
  /** Fórmula pronta para desenhar; `abre` é o tamanho do delimitador. */
  formula?: { latex: string; display: boolean; abre: number };
  figura?: FiguraMaterial;
}
interface Faixa {
  inicio: number;
  fim: number;
  classe: string;
}
const CODIGO = /(```[^`\n]+```|^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\2[ \t]*$|$(?![\s\S]))|`[^`\n]+`)/gm;
const AMBIENTE_SOLTO = /\\begin\{(cases|[pbvBV]?matrix|array|split)\}[\s\S]*?\\end\{\1\}/g;
const MOEDA = /(^|[^A-Za-z\\])(R|US)\$(?=\s?\d)/g;
const MARCAS: Array<[RegExp, string, number]> = [
  [/\*\*(?=\S)[^\n]*?\S\*\*/g, 'negrito', 2],
  [/(?<![*\\])\*(?=[^\s*])[^*\n]*?(?<=[^\s*])\*(?!\*)/g, 'italico', 1],
  [/==(?=\S)[^\n]*?\S==/g, 'realce', 2],
  [/~~(?=\S)[^\n]*?\S~~/g, 'riscado', 2],
];

export function segmentar(texto: string, markdown = true): Segmento[] {
  const formulas: Segmento[] = [];
  const faixas: Faixa[] = [];
  const faixa = (inicio: number, fim: number, classe: string) => fim > inicio && faixas.push({ inicio, fim, classe });
  // Mesmo tamanho da fonte: código, dinheiro e fórmulas viram caracteres neutros.
  let mascara = texto;
  const tapar = (i: number, f: number) => {
    mascara = mascara.slice(0, i) + '\uE002'.repeat(f - i) + mascara.slice(f);
  };
  if (markdown)
    for (const m of texto.matchAll(CODIGO)) {
      const fonte = m[0];
      if (/^ {0,3}(`{3,})(?:[^`\n]*\n(?:[\s\S]*?\n)? {0,3}\1[ \t]*|[^`\n]+\1)$/.test(fonte)) {
        formulas.push({ inicio: m.index, fim: m.index + fonte.length, fonte, classes: [], codigo: true });
      } else faixa(m.index, m.index + fonte.length, 'codigo');
      tapar(m.index, m.index + m[0].length);
    }
  if (markdown)
    for (const m of mascara.matchAll(linhasDeFigura())) {
      const figura = lerFigura(m[0]);
      if (!figura) continue;
      formulas.push({ fonte: m[0], inicio: m.index, fim: m.index + m[0].length, classes: [], figura });
      tapar(m.index, m.index + m[0].length);
    }
  mascara = mascara.replace(MOEDA, '$1$2\uE002');

  const formula = (inicio: number, fonte: string, latex: string, display: boolean) => {
    formulas.push({
      fonte,
      inicio,
      fim: inicio + fonte.length,
      classes: [],
      formula: { latex, display, abre: Math.max(0, fonte.indexOf(latex)) },
    });
    tapar(inicio, inicio + fonte.length);
  };
  const andar = (partes: readonly RichTextPart[], inicio: number) => {
    let i = inicio;
    for (const parte of partes) {
      if ('formato' in parte) {
        const miolo = parte.partes.reduce((n, p) => n + p.text.length, 0);
        const abre = parte.text.length - miolo - 1;
        faixa(i, i + abre, 'marca');
        faixa(i + abre, i + abre + miolo, parte.formato);
        faixa(i + parte.text.length - 1, i + parte.text.length, 'marca');
        andar(parte.partes, i + abre);
      } else if (parte.latex !== undefined) formula(i, parte.text, parte.latex, Boolean(parte.display));
      else for (const m of parte.text.matchAll(AMBIENTE_SOLTO)) formula(i + m.index, m[0], m[0], true);
      i += parte.text.length;
    }
  };
  andar(parseRichText(mascara), 0);

  if (markdown) {
    for (const [padrao, classe, n] of MARCAS)
      for (const m of mascara.matchAll(padrao)) {
        const fim = m.index + m[0].length;
        faixa(m.index, m.index + n, 'delimitador-inline');
        faixa(m.index + n, fim - n, classe);
        faixa(fim - n, fim, 'delimitador-inline');
      }
    for (const m of mascara.matchAll(referencias())) faixa(m.index, m.index + m[0].length, 'referencia');
    for (const m of mascara.matchAll(/^(#{1,6}[ \t]+)(.*)$/gm)) {
      const nivel = Math.min(3, m[1]!.trim().length);
      faixa(m.index, m.index + m[1]!.length, 'prefixo-titulo');
      faixa(m.index, m.index + m[0].length, `titulo-${nivel}`);
    }
    for (const m of mascara.matchAll(/^[ \t]*(?:[-+*]|\d+[.)]|>)[ \t]|^-{3,}[ \t]*$/gm))
      faixa(m.index, m.index + m[0].length, 'marca');
  }

  const cortes = new Set([0, texto.length]);
  for (const f of [...faixas, ...formulas]) cortes.add(f.inicio).add(f.fim);
  const pontos = [...cortes].sort((a, b) => a - b);
  const saida: Segmento[] = [];
  for (let k = 0; k + 1 < pontos.length; k++) {
    const inicio = pontos[k]!;
    const inteira = formulas.find((f) => f.inicio <= inicio && inicio < f.fim);
    if (inteira && inteira.inicio !== inicio) continue;
    const fim = inteira?.fim ?? pontos[k + 1]!;
    const classes = [...new Set(faixas.filter((f) => f.inicio <= inicio && f.fim >= fim).map((f) => f.classe))];
    saida.push({ ...inteira, fonte: texto.slice(inicio, fim), inicio, fim, classes });
  }
  return saida;
}
