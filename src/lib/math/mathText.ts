export interface MathTextPart {
  text: string;
  latex?: string;
  display?: boolean;
}

/** Parse explicit math delimiters; ordinary text and unmatched delimiters stay literal. */
export function parseMathText(text: string): MathTextPart[] {
  const pattern =
    /\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$(?:\\.|[^$\\\n])+\$|\\begin\{(?<environment>aligned|alignedat|gathered|align\*?|gather\*?|equation\*?)\}[\s\S]*?\\end\{\k<environment>\}/g;
  const parts: MathTextPart[] = [];
  let end = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index!;
    if (barrasAntes(text, start) % 2) continue;
    const raw = match[0];
    const environment = Boolean(match.groups?.environment);
    const display = environment || raw.startsWith('$$') || raw.startsWith('\\[');
    const width = environment ? 0 : raw.startsWith('$') && !display ? 1 : 2;
    const latex = environment ? raw : raw.slice(width, -width);
    if (!latex.trim() || (width === 1 && /^\s|\s$/.test(latex))) continue;
    if (start > end) parts.push({ text: text.slice(end, start) });
    parts.push({ text: raw, latex, display });
    end = start + raw.length;
  }
  if (end < text.length) parts.push({ text: text.slice(end) });
  return parts.length ? parts : [{ text }];
}

/** Comandos de texto do LaTeX que o slide desenha; os outros continuam como texto. */
export const FORMATOS_DE_TEXTO = {
  textbf: 'negrito',
  emph: 'italico',
  textit: 'italico',
  underline: 'sublinhado',
  texttt: 'codigo',
} as const;
export type FormatoDeTexto = (typeof FORMATOS_DE_TEXTO)[keyof typeof FORMATOS_DE_TEXTO] | 'cor' | 'marcador';
export type RichTextPart =
  MathTextPart | { formato: FormatoDeTexto; cor?: string; partes: RichTextPart[]; text: string };

const COMANDO_DE_FORMATO = /^\\(textbf|emph|textit|underline|texttt)\s*\{/;
const COMANDO_DE_COR = /^\\(textcolor|colorbox)\s*\{([^{}\n]+)\}\s*\{/;

function barrasAntes(texto: string, indice: number): number {
  let barras = 0;
  for (let i = indice - 1; i >= 0 && texto[i] === '\\'; i--) barras++;
  return barras;
}

interface Grupo {
  formato: FormatoDeTexto;
  cor?: string;
  partes: RichTextPart[];
  profundidade: number;
  inicio: string;
}

/**
 * Texto com matemática e formatação: `\textbf{…}`, `\emph{…}`, `\textit{…}`,
 * `\underline{…}`, `\texttt{…}`, `\textcolor{cor}{…}` e `\colorbox{cor}{…}`,
 * aninhados e com fórmulas dentro. Fórmulas são reconhecidas antes
 * (chaves dentro de `$…$` não contam). Comando sem a chave de fechamento fica como
 * texto, como antes. O `text` de cada parte é o trecho original: juntos, refazem a fonte.
 */
export function parseRichText(text: string): RichTextPart[] {
  const raiz: RichTextPart[] = [];
  const pilha: Grupo[] = [];
  const destino = () => pilha.at(-1)?.partes ?? raiz;
  let buffer = '';
  const descarregar = () => {
    if (buffer) destino().push({ text: buffer });
    buffer = '';
  };
  for (const parte of parseMathText(text)) {
    if (parte.latex !== undefined) {
      descarregar();
      destino().push(parte);
      continue;
    }
    const trecho = parte.text;
    for (let i = 0; i < trecho.length; i++) {
      const podeComando = trecho[i] === '\\' && barrasAntes(trecho, i) % 2 === 0;
      const resto = podeComando ? trecho.slice(i) : '';
      const comando = podeComando ? COMANDO_DE_FORMATO.exec(resto) : null;
      if (comando) {
        descarregar();
        pilha.push({
          formato: FORMATOS_DE_TEXTO[comando[1] as keyof typeof FORMATOS_DE_TEXTO],
          partes: [],
          profundidade: 0,
          inicio: comando[0],
        });
        i += comando[0].length - 1;
        continue;
      }
      const comandoCor = podeComando ? COMANDO_DE_COR.exec(resto) : null;
      if (comandoCor) {
        descarregar();
        pilha.push({
          formato: comandoCor[1] === 'textcolor' ? 'cor' : 'marcador',
          cor: comandoCor[2]!.trim(),
          partes: [],
          profundidade: 0,
          inicio: comandoCor[0],
        });
        i += comandoCor[0].length - 1;
        continue;
      }
      const escapado = barrasAntes(trecho, i) % 2 === 1;
      const grupo = pilha.at(-1);
      if (grupo && !escapado && trecho[i] === '{') grupo.profundidade++;
      if (grupo && !escapado && trecho[i] === '}') {
        if (grupo.profundidade > 0) grupo.profundidade--;
        else {
          descarregar();
          pilha.pop();
          const fonte = grupo.inicio + grupo.partes.map((p) => p.text).join('') + '}';
          destino().push({
            formato: grupo.formato,
            ...(grupo.cor ? { cor: grupo.cor } : {}),
            partes: grupo.partes,
            text: fonte,
          });
          continue;
        }
      }
      buffer += trecho[i];
    }
  }
  descarregar();
  // Sem a chave de fechamento: o comando volta a ser texto e o conteúdo segue no pai.
  while (pilha.length) {
    const grupo = pilha.pop()!;
    destino().push({ text: grupo.inicio }, ...grupo.partes);
  }
  return raiz;
}

/**
 * Same length as the source, so fragment boundaries can be mapped back exactly.
 * Formulas and formatted groups (`\textbf{…}`) are masked whole: a fragment never
 * starts or ends inside them.
 */
export function maskMathText(text: string): string {
  return parseRichText(text)
    .map((part) => ('formato' in part || part.latex !== undefined ? 'x'.repeat(part.text.length) : part.text))
    .join('');
}
