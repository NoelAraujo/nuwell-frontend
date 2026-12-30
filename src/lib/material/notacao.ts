/**
 * A escrita do Material do aluno: Markdown e LaTeX no mesmo texto.
 *
 * O LaTeX sai do caminho ANTES do Markdown (cada fórmula vira um marcador de uso privado),
 * senão `x_1 + y_1` viraria itálico e `\\` perderia uma barra. Depois o `marked` lê o resto
 * e os marcadores voltam a ser fórmulas na hora de desenhar. Nada aqui gera HTML.
 */
import { Lexer, marked, type Token } from 'marked';
import { parseRichText } from '../math/mathText.ts';
import { linhasDeFigura } from './figuras.ts';

export interface DocumentoMaterial {
  tokens: Token[];
  /** Trechos LaTeX na ordem dos marcadores. */
  formulas: string[];
}
export type PedacoTexto = { texto: string } | { latex: string };

const ABRE = '\uE000';
const FECHA = '\uE001';
const MARCADOR = /\uE000(\d+)\uE001/g;
const CODIGO = /(```[^`\n]+```|^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\2[ \t]*$|$(?![\s\S]))|`[^`\n]+`)/gm;
/** Ambientes que só existem em matemática: valem mesmo sem `$$` em volta. */
const AMBIENTE_SOLTO = /\\begin\{(cases|[pbvBV]?matrix|array|split)\}[\s\S]*?\\end\{\1\}/g;
/** `R$ 50` e `US$50` são dinheiro, não o começo de uma fórmula. */
const MOEDA = /(^|[^A-Za-z\\])(R|US)\$(?=\s?\d)/g;

/** Listas e títulos do LaTeX viram os do Markdown. As fórmulas já saíram do texto. */
function estruturaLatexParaMarkdown(texto: string): string {
  const pilha: Array<{ ordenada: boolean; n: number }> = [];
  const saida: string[] = [];
  const linhas = texto
    .replace(/\\(section|subsection|subsubsection)\*?\{([^{}\n]*)\}/g, (_, nivel: string, titulo: string) => {
      const cerquilhas = { section: '#', subsection: '##', subsubsection: '###' }[nivel];
      return `\n${cerquilhas} ${titulo}\n`;
    })
    .replace(/\\(begin|end)\{(itemize|enumerate)\}/g, '\n$&\n')
    .replace(/\\item\b[ \t]*/g, '\n\\item ')
    .split('\n');
  for (const linha of linhas) {
    const ambiente = /^\\(begin|end)\{(itemize|enumerate)\}$/.exec(linha.trim());
    if (ambiente) {
      if (ambiente[1] === 'begin') {
        if (!pilha.length) saida.push('');
        pilha.push({ ordenada: ambiente[2] === 'enumerate', n: 0 });
      } else {
        pilha.pop();
        if (!pilha.length) saida.push('');
      }
      continue;
    }
    const lista = pilha.at(-1);
    if (!lista) {
      saida.push(linha);
      continue;
    }
    if (!linha.trim()) continue;
    const recuo = '   '.repeat(pilha.length - 1);
    const item = /^\\item (.*)$/.exec(linha.trim());
    if (item) saida.push(`${recuo}${lista.ordenada ? `${++lista.n}.` : '- '} ${item[1]}`);
    else saida.push(`${recuo}   ${linha.trim()}`);
  }
  return saida.join('\n');
}

export function lerMaterial(fonte: string, emLinha = false): DocumentoMaterial {
  const formulas: string[] = [];
  const guardar = (latex: string) => `${ABRE}${formulas.push(latex) - 1}${FECHA}`;
  // Os marcadores são nossos: se o texto colado já trouxer esses caracteres, eles saem.
  const limpo = fonte.replace(/[\uE000-\uE002]/g, '').replace(/\r\n?/g, '\n');

  let texto = '';
  let fim = 0;
  const semCodigo = (trecho: string) => {
    const semMoeda = trecho.replace(MOEDA, '$1$2\uE002');
    const mascarado = parseRichText(semMoeda)
      .map((parte) =>
        'formato' in parte || parte.latex !== undefined
          ? guardar(parte.text.replaceAll('\uE002', '\\$'))
          : parte.text.replace(AMBIENTE_SOLTO, (ambiente) => guardar(`$$${ambiente}$$`)),
      )
      .join('');
    // A figura é um bloco, mesmo sem linha em branco em volta.
    return estruturaLatexParaMarkdown(mascarado.replace(linhasDeFigura(), '\n\n$&\n\n')).replaceAll('\uE002', '$');
  };
  for (const codigo of limpo.matchAll(CODIGO)) {
    texto += semCodigo(limpo.slice(fim, codigo.index)) + codigo[0];
    fim = codigo.index + codigo[0].length;
  }
  texto += semCodigo(limpo.slice(fim));
  return {
    tokens: emLinha ? Lexer.lexInline(texto, { gfm: true, breaks: true }) : marked.lexer(texto, { gfm: true, breaks: true }),
    formulas,
  };
}

/** Separa o texto de um token em pedaços comuns e fórmulas. */
export function pedacos(texto: string, formulas: readonly string[]): PedacoTexto[] {
  const saida: PedacoTexto[] = [];
  let fim = 0;
  for (const m of texto.matchAll(MARCADOR)) {
    if (m.index > fim) saida.push({ texto: texto.slice(fim, m.index) });
    saida.push({ latex: formulas[Number(m[1])] ?? '' });
    fim = m.index + m[0].length;
  }
  if (fim < texto.length) saida.push({ texto: texto.slice(fim) });
  return saida;
}

/** Só endereços de página: `javascript:` e companhia ficam como texto. */
export function linkSeguro(href: string): string | null {
  return /^(https?:|mailto:)/i.test(href.trim()) ? href.trim() : null;
}

const NOTACAO =
  /[$`*~]|==|@fig:|\\[a-zA-Z([]|(^|\W)_\S|^[ \t]*(#{1,6}[ \t]|[-+][ \t]|\d+[.)][ \t]|>|-{3,}[ \t]*$|\|)|\]\(|https?:\/\//m;
/** O texto tem algo que se desenha diferente do que foi digitado? */
export const temNotacao = (texto: string): boolean => NOTACAO.test(texto);

/** Nos blocos do slide só vale o que o slide desenha: fórmulas e comandos de texto do LaTeX. */
export const temNotacaoDeSlide = (texto: string): boolean =>
  parseRichText(texto).some((parte) => 'formato' in parte || parte.latex !== undefined);

/** Uma fórmula começou e não terminou. Dinheiro e código não contam. */
export function formulaAberta(texto: string): boolean {
  const limpo = texto.replace(CODIGO, '').replace(MOEDA, '$1').replace(/\\\$/g, '');
  const semCompletas = parseRichText(limpo)
    .map((parte) => ('formato' in parte || parte.latex !== undefined ? '' : parte.text))
    .join('');
  return /\$\S|\$\$|\\\(|\\\[|\\begin\{/.test(
    semCompletas.replace(AMBIENTE_SOLTO, '').replace(/\\begin\{(itemize|enumerate)\}/g, ''),
  );
}
