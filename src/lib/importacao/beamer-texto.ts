/** Conversão de texto LaTeX: comandos conhecidos, literais e URLs protegidos, desembrulho de
 * ênfase com matemática, limpeza de front matter e detecção de linguagem de código. */

import { colcheteOpcional } from './beamer-estrutura.ts';
import { grupo } from './beamer-sintaxe.ts';

const COMANDOS_TEXTO_CONHECIDOS = new Set([
  'LaTeX',
  'TeX',
  'today',
  'tiny',
  'scriptsize',
  'footnotesize',
  'small',
  'normalsize',
  'large',
  'Large',
  'LARGE',
  'huge',
  'Huge',
  'centering',
  'raggedright',
  'raggedleft',
  'justifying',
  'arraybackslash',
  'bfseries',
  'mdseries',
  'itshape',
  'slshape',
  'scshape',
  'upshape',
  'rmfamily',
  'sffamily',
  'ttfamily',
  'normalfont',
  'selectfont',
  'em',
  'vspace',
  'hspace',
  'addvspace',
  'setlength',
  'addtolength',
  'smallskip',
  'medskip',
  'bigskip',
  'vfill',
  'hfill',
  'dotfill',
  'hrulefill',
  'tightlist',
  'itemsep',
  'parskip',
  'parindent',
  'topsep',
  'partopsep',
  'parsep',
  'labelsep',
  'leftmargin',
  'rightmargin',
  'tabcolsep',
  'arraystretch',
  'textwidth',
  'linewidth',
  'columnwidth',
  'textheight',
  'paperwidth',
  'paperheight',
  'hsize',
  'quad',
  'qquad',
  'enspace',
  'thinspace',
  'par',
  'noindent',
  'indent',
  'newline',
  'linebreak',
  'slash',
  'textbf',
  'textit',
  'emph',
  'underline',
  'textrm',
  'textsf',
  'texttt',
  'textsc',
  'textsl',
  'textnormal',
  'textup',
  'textmd',
  'alert',
  'structure',
  'hl',
  'ul',
  'st',
  'textsuperscript',
  'textsubscript',
  'text',
  'mbox',
  'fbox',
  'textcolor',
  'colorbox',
  'fcolorbox',
  'color',
  'rowcolor',
  'cellcolor',
  'columncolor',
  'arrayrulecolor',
  'definecolor',
  'colorlet',
  'resizebox',
  'scalebox',
  'framebox',
  'makebox',
  'parbox',
  'raisebox',
  'makecell',
  'usebeamerfont',
  'usebeamercolor',
  'usebeamertemplate',
  'setbeamerfont',
  'setbeamercolor',
  'setbeamertemplate',
  'href',
  'url',
  'hyperlink',
  'hypertarget',
  'beamergotobutton',
  'beamerreturnbutton',
  'beamerskipbutton',
  'beamerbutton',
  'footnote',
  'note',
  'ref',
  'eqref',
  'autoref',
  'pageref',
  'fonte',
  'source',
  'textbackslash',
  'textbullet',
  'textendash',
  'textemdash',
  'textasciitilde',
  'textasciicircum',
  'textbar',
  'textless',
  'textgreater',
  'textregistered',
  'texttrademark',
  'copyright',
  'textcopyright',
  'degree',
  'textdegree',
  'textellipsis',
  'checkmark',
  'times',
  'cdot',
  'dots',
  'ldots',
  'cdots',
  'label',
  'index',
  'item',
  'nocite',
  // Acentos e letras especiais convertidos para Unicode por `converterAcentosLatex`.
  'c',
  'v',
  'u',
  'H',
  'r',
  'i',
  'j',
  'ss',
  'o',
  'O',
  'ae',
  'AE',
  'oe',
  'OE',
  'l',
  'L',
  'aa',
  'AA',
]);

const MARCAS_ACENTO: Record<string, string> = {
  "'": '\u0301',
  '`': '\u0300',
  '^': '\u0302',
  '"': '\u0308',
  '~': '\u0303',
  c: '\u0327',
  v: '\u030c',
  u: '\u0306',
  H: '\u030b',
  r: '\u030a',
  '.': '\u0307',
  '=': '\u0304',
};

const LETRAS_ESPECIAIS: Record<string, string> = {
  ss: 'ß',
  o: 'ø',
  O: 'Ø',
  ae: 'æ',
  AE: 'Æ',
  oe: 'œ',
  OE: 'Œ',
  l: 'ł',
  L: 'Ł',
  aa: 'å',
  AA: 'Å',
};

/**
 * Converte comandos de acento e letras especiais do LaTeX para Unicode.
 * Pura e sem contexto: recebe apenas prosa já separada de matemática e de
 * ambientes de código, onde `\^` e `\"` têm outro significado.
 */
function converterAcentosLatex(s: string): string {
  return s
    .replace(
      /\\(?:['`^"~.=]|[cvuHr](?![A-Za-z]))[ \t]*(?:\{([^{}]*)\}|(\\[ij](?![A-Za-z])|[^\\{}\s]))/g,
      (todo: string, entreChaves: string | undefined, solto: string | undefined) => {
        const marca = MARCAS_ACENTO[todo[1]!];
        const bruto = (entreChaves ?? solto ?? '').trim();
        const alvo = bruto === '\\i' ? 'i' : bruto === '\\j' ? 'j' : bruto;
        if (!marca || [...alvo].length !== 1) return todo;
        return (alvo + marca).normalize('NFC');
      },
    )
    .replace(/\\(ss|aa|AA|ae|AE|oe|OE|o|O|l|L)(?![A-Za-z])/g, (todo, nome: string) => LETRAS_ESPECIAIS[nome] ?? todo)
    .replace(/\\([ij])(?![A-Za-z])/g, '$1');
}

function removerComandoBalanceado(s: string, padraoPrefixo: RegExp, numGrupos: number): string {
  let out = '';
  let cursor = 0;
  const re = new RegExp(padraoPrefixo.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    let p = m.index + m[0].length;
    const opt = colcheteOpcional(s, p);
    if (opt) p = opt.fim;
    let ok = true;
    for (let i = 0; i < numGrupos; i++) {
      const optInterno = colcheteOpcional(s, p);
      if (optInterno) p = optInterno.fim;
      const g = grupo(s, p);
      if (!g) {
        ok = false;
        break;
      }
      p = g.fim;
    }
    if (!ok) continue;
    out += s.slice(cursor, m.index);
    cursor = p;
    re.lastIndex = p;
  }
  out += s.slice(cursor);
  return out;
}

function protegerLiteraisEUrls(s: string, stash: string[]): string {
  const guardar = (val: string) => `\uE000${stash.push(val) - 1}\uE001`;
  // Spans de código entre crases permanecem literais
  let out = s.replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, (m) => guardar(m));
  // \url{...} mantém caracteres especiais literais
  let cursor = 0;
  let res = '';
  const urlRe = /\\url\s*/g;
  let m: RegExpExecArray | null;
  while ((m = urlRe.exec(out))) {
    const g = grupo(out, m.index + m[0].length);
    if (!g) continue;
    res += out.slice(cursor, m.index) + guardar(g.valor.trim());
    cursor = g.fim;
    urlRe.lastIndex = g.fim;
  }
  out = res + out.slice(cursor);
  out = out
    .replace(/\\textbackslash(?:\{\})?\s+([A-Za-z]+)/g, (_, nome: string) => guardar(`\\${nome}`))
    .replace(/\\textbackslash(?:\{\})?\s*/g, () => guardar('\\'))
    .replace(/\\([{}%&#_$])/g, (_, ch: string) => guardar(ch));
  return out;
}

function restaurarLiterais(s: string, stash: readonly string[]): string {
  return s.replace(/\uE000(\d+)\uE001/g, (_, idx: string) => stash[Number(idx)] ?? '');
}

/** Negrito/itálico que envolve matemática: sem desembrulhar antes, o `\textbf{` fica num trecho e o `}` em outro. */
const ENFASE_COM_GRUPO = /\\(?:textbf|textit|emph|underline|textsc|textsl|textrm|textsf|alert|structure)\s*(?=\{)/g;
function desembrulharEnfaseComMatematica(s: string): string {
  let out = s;
  for (let rodada = 0; rodada < 8; rodada++) {
    let mudou = false;
    ENFASE_COM_GRUPO.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = ENFASE_COM_GRUPO.exec(out))) {
      const g = grupo(out, m.index + m[0].length);
      if (!g || !/\\\(|\\\[|\$/.test(g.valor)) continue;
      out = out.slice(0, m.index) + g.valor + out.slice(g.fim);
      mudou = true;
      break;
    }
    if (!mudou) break;
  }
  return out;
}

function sanitizarFrontMatterInstituto(raw: string): string {
  return raw
    .replace(/\\begin\{figure\*?\}(?:\[[^\]]*\])?[\s\S]*?\\end\{figure\*?\}/g, ' ')
    .replace(/\\begin\{minipage\}(?:\[[^\]]*\])?\{[^}]*\}[\s\S]*?\\end\{minipage\}/g, ' ')
    .replace(/\\includegraphics(?:\[[^\]]*\])?\{[^}]*\}/g, ' ')
    .replace(/\\centering\b/g, ' ')
    .replace(/\\hfill\b/g, ' ')
    .trim();
}

function detectarLinguagemCodigo(codigo: string): string {
  const c = codigo.trim();
  if (!c) return '';
  if (/^\s*def\s+\w+\s*\(|\bimport\s+\w+|\bprint\(/m.test(c)) return 'python';
  if (/\bfunction\s+\w+\s*\(|\bconst\s+\w+\s*=|=>/m.test(c)) return 'javascript';
  if (/\binterface\s+\w+|:\s*(string|number|boolean)\b/m.test(c)) return 'typescript';
  if (/\bpublic\s+class\s+\w+|System\.out\.print/m.test(c)) return 'java';
  if (/^\s*#include\s*<|std::|cout\s*<</m.test(c)) return 'cpp';
  if (/\bfn\s+\w+\s*\(|\blet\s+mut\s+/m.test(c)) return 'rust';
  if (/^\s*SELECT\s+|\bFROM\b|\bWHERE\b/im.test(c)) return 'sql';
  return '';
}

export {
  COMANDOS_TEXTO_CONHECIDOS,
  converterAcentosLatex,
  removerComandoBalanceado,
  protegerLiteraisEUrls,
  restaurarLiterais,
  desembrulharEnfaseComMatematica,
  sanitizarFrontMatterInstituto,
  detectarLinguagemCodigo,
};
