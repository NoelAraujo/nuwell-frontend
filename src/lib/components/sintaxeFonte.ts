/**
 * Highlighters leves e puros para os editores de código-fonte do nuwell:
 * - LaTeX / Beamer (`.tex`, `.sty`, `.cls`)
 * - BibTeX (`.bib`)
 * - Markdown estendido do nuwell (diretivas `:::timeline`, `:::caixa`, `:::slide`,
 *   metadados chave: valor, blocos JSON, matemática `$$`/`$`, separadores `---`).
 *
 * Mantém exatamente os mesmos caracteres do texto original (sem alterar larguras),
 * garantindo alinhamento pixel-a-pixel com o `<textarea>` transparente por cima.
 */

export function escaparHtml(texto: string): string {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const COMANDOS_ESTRUTURA_TEX = new Set([
  'documentclass',
  'usepackage',
  'usetheme',
  'usecolortheme',
  'usefonttheme',
  'begin',
  'end',
  'section',
  'subsection',
  'subsubsection',
  'frametitle',
  'framesubtitle',
  'title',
  'subtitle',
  'author',
  'date',
  'institute',
  'input',
  'include',
  'includegraphics',
  'bibliography',
  'bibliographystyle',
  'cite',
  'citep',
  'citet',
  'parencite',
  'textcite',
  'ref',
  'label',
  'newcommand',
  'renewcommand',
  'definecolor',
  'setbeamercolor',
  'setbeamertemplate',
]);

function destacarLinhaLatex(linha: string, emMathBloco: boolean): { html: string; emMathBloco: boolean } {
  let out = '';
  let i = 0;
  const n = linha.length;
  let math = emMathBloco;

  const emitir = (cls: string, trecho: string) => {
    out += `<span class="${cls}">${escaparHtml(trecho)}</span>`;
  };

  while (i < n) {
    const ch = linha[i]!;

    // Comentário % (não escapado)
    if (ch === '%') {
      emitir('syn-comment', linha.slice(i));
      break;
    }

    // Delimitadores de bloco matemático $$ ou \[ / \]
    if (ch === '$' && linha[i + 1] === '$') {
      emitir('syn-math', '$$');
      math = !math;
      i += 2;
      continue;
    }
    if (ch === '\\' && (linha[i + 1] === '[' || linha[i + 1] === ']')) {
      emitir('syn-math', linha.slice(i, i + 2));
      math = linha[i + 1] === '[';
      i += 2;
      continue;
    }

    // Dentro de bloco matemático (\[...\] ou $$...$$)
    if (math) {
      let j = i;
      while (j < n) {
        if (linha[j] === '%') break;
        if (linha[j] === '$' && linha[j + 1] === '$') break;
        if (linha[j] === '\\' && linha[j + 1] === ']') break;
        j += 1;
      }
      if (j > i) {
        emitir('syn-math', linha.slice(i, j));
        i = j;
        continue;
      }
    }

    // Matemática inline $...$
    if (ch === '$') {
      let j = i + 1;
      while (j < n) {
        if (linha[j] === '\\' && j + 1 < n) {
          j += 2;
          continue;
        }
        if (linha[j] === '$') {
          j += 1;
          break;
        }
        j += 1;
      }
      emitir('syn-math', linha.slice(i, j));
      i = j;
      continue;
    }

    // Comandos \foo ou \\ ou \%
    if (ch === '\\') {
      const mCmd = /^\\([a-zA-Z@]+\*?)/.exec(linha.slice(i));
      if (mCmd) {
        const nome = mCmd[1]!.replace(/\*$/, '');
        const token = mCmd[0];
        const ehEnv = nome === 'begin' || nome === 'end';
        const ehEstrutura = COMANDOS_ESTRUTURA_TEX.has(nome);
        emitir(ehEstrutura ? 'syn-keyword' : 'syn-cmd', token);
        i += token.length;
        if (ehEnv) {
          const mEnv = /^(\{)([^}\s]+)(\})/.exec(linha.slice(i));
          if (mEnv) {
            emitir('syn-punct', mEnv[1]!);
            emitir('syn-env', mEnv[2]!);
            emitir('syn-punct', mEnv[3]!);
            i += mEnv[0].length;
          }
        }
        continue;
      }
      // Escape de 1 caractere (\%, \_, \\, \{, \})
      const esc = linha.slice(i, Math.min(n, i + 2));
      emitir('syn-cmd', esc);
      i += esc.length;
      continue;
    }

    // Pontuação estrutural
    if (ch === '{' || ch === '}' || ch === '[' || ch === ']') {
      emitir('syn-punct', ch);
      i += 1;
      continue;
    }

    // Texto comum até o próximo marcador
    let j = i + 1;
    while (j < n && !'%$\\{}[]'.includes(linha[j]!)) j += 1;
    out += escaparHtml(linha.slice(i, j));
    i = j;
  }

  return { html: out, emMathBloco: math };
}

export interface FaixaLinhasAtiva {
  inicio: number;
  fim: number;
}

export interface FaixaSlideMarkdown extends FaixaLinhasAtiva {
  /** Faixa completa do slide entre separadores `---`, incluindo linhas em branco. */
  brutoInicio: number;
  brutoFim: number;
}

export interface InfoBlocoLinha {
  tipo: string;
  rotulo: string;
  inicio: boolean;
  fim: boolean;
}

function aplicarFocoLinhas(linhasHtml: string[], faixaAtiva?: FaixaLinhasAtiva | null): string {
  if (!faixaAtiva) return `${linhasHtml.join('\n')}\n`;
  const comFoco = linhasHtml.map((html, idx) => {
    const num = idx + 1;
    const noFoco = num >= faixaAtiva.inicio && num <= faixaAtiva.fim;
    if (noFoco || html.includes('class="syn-sep"')) return html;
    return `<span class="syn-line-dim">${html}</span>`;
  });
  return `${comFoco.join('\n')}\n`;
}

export function destacarLatex(texto: string, faixaAtiva?: FaixaLinhasAtiva | null): string {
  const linhas = texto.split('\n');
  let emMath = false;
  const saida = linhas.map((linha) => {
    const res = destacarLinhaLatex(linha, emMath);
    emMath = res.emMathBloco;
    return res.html;
  });
  return aplicarFocoLinhas(saida, faixaAtiva);
}

export function destacarBibtex(texto: string, faixaAtiva?: FaixaLinhasAtiva | null): string {
  const linhas = texto.split('\n').map((linha) => {
    const t = linha.trimStart();
    if (t.startsWith('%')) return `<span class="syn-comment">${escaparHtml(linha)}</span>`;
    const mEntry = /^(\s*)(@[a-zA-Z]+)(\s*\{)([^,\s}]+)(.*)$/.exec(linha);
    if (mEntry) {
      return `${escaparHtml(mEntry[1]!)}<span class="syn-keyword">${escaparHtml(mEntry[2]!)}</span><span class="syn-punct">${escaparHtml(mEntry[3]!)}</span><span class="syn-env">${escaparHtml(mEntry[4]!)}</span>${escaparHtml(mEntry[5]!)}`;
    }
    const mField = /^(\s*)([a-zA-Z0-9_-]+)(\s*=\s*)(.*)$/.exec(linha);
    if (mField) {
      return `${escaparHtml(mField[1]!)}<span class="syn-key">${escaparHtml(mField[2]!)}</span><span class="syn-punct">${escaparHtml(mField[3]!)}</span><span class="syn-str">${escaparHtml(mField[4]!)}</span>`;
    }
    if (/^\s*\}\s*$/.test(linha)) {
      return `<span class="syn-punct">${escaparHtml(linha)}</span>`;
    }
    return escaparHtml(linha);
  });
  return aplicarFocoLinhas(linhas, faixaAtiva);
}

function destacarJsonLinha(linha: string): string {
  let out = '';
  let i = 0;
  const n = linha.length;
  while (i < n) {
    const resto = linha.slice(i);
    const mKey = /^("(?:\\.|[^"\\])*")(\s*:)/.exec(resto);
    if (mKey) {
      out += `<span class="syn-key">${escaparHtml(mKey[1]!)}</span><span class="syn-punct">${escaparHtml(mKey[2]!)}</span>`;
      i += mKey[0].length;
      continue;
    }
    const mStr = /^"(?:\\.|[^"\\])*"/.exec(resto);
    if (mStr) {
      out += `<span class="syn-str">${escaparHtml(mStr[0])}</span>`;
      i += mStr[0].length;
      continue;
    }
    const mNum = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/.exec(resto);
    if (mNum) {
      out += `<span class="syn-env">${escaparHtml(mNum[0])}</span>`;
      i += mNum[0].length;
      continue;
    }
    const mBool = /^(?:true|false|null)\b/.exec(resto);
    if (mBool) {
      out += `<span class="syn-keyword">${escaparHtml(mBool[0])}</span>`;
      i += mBool[0].length;
      continue;
    }
    const ch = linha[i]!;
    if ('{}[],'.includes(ch)) {
      out += `<span class="syn-punct">${escaparHtml(ch)}</span>`;
      i += 1;
      continue;
    }
    out += escaparHtml(ch);
    i += 1;
  }
  return out;
}

function destacarInlineMarkdown(texto: string): string {
  let out = '';
  let i = 0;
  const n = texto.length;
  while (i < n) {
    const ch = texto[i]!;
    // Inline code `...`
    if (ch === '`') {
      const fim = texto.indexOf('`', i + 1);
      if (fim > i) {
        out += `<span class="syn-code">${escaparHtml(texto.slice(i, fim + 1))}</span>`;
        i = fim + 1;
        continue;
      }
    }
    // Inline math $...$
    if (ch === '$' && texto[i + 1] !== '$') {
      let j = i + 1;
      while (j < n) {
        if (texto[j] === '\\' && j + 1 < n) {
          j += 2;
          continue;
        }
        if (texto[j] === '$') {
          j += 1;
          break;
        }
        j += 1;
      }
      if (j > i + 1 && texto[j - 1] === '$') {
        out += `<span class="syn-math">${escaparHtml(texto.slice(i, j))}</span>`;
        i = j;
        continue;
      }
    }
    // Comandos inline de cor: \textcolor{cor}{...} e \colorbox{cor}{...}
    if (ch === '\\') {
      const mCor = /^(\\(?:textcolor|colorbox))(\{)([^{}\n]+)(\})(\{)/.exec(texto.slice(i));
      if (mCor) {
        out +=
          `<span class="syn-cmd">${escaparHtml(mCor[1]!)}</span>` +
          `<span class="syn-punct">${escaparHtml(mCor[2]!)}</span>` +
          `<span class="syn-str">${escaparHtml(mCor[3]!)}</span>` +
          `<span class="syn-punct">${escaparHtml(mCor[4]! + mCor[5]!)}</span>`;
        i += mCor[0].length;
        continue;
      }
    }
    // Imagem ![alt](url) ou link [texto](url)
    if (ch === '!' || ch === '[') {
      const mLink = /^(!?\[[^\]\n]*\])(\([^)\n]*\))/.exec(texto.slice(i));
      if (mLink) {
        out += `<span class="syn-link">${escaparHtml(mLink[1]!)}</span><span class="syn-str">${escaparHtml(mLink[2]!)}</span>`;
        i += mLink[0].length;
        continue;
      }
    }
    // Negrito **...**
    if (ch === '*' && texto[i + 1] === '*') {
      const fim = texto.indexOf('**', i + 2);
      if (fim > i + 1) {
        out += `<span class="syn-strong">${escaparHtml(texto.slice(i, fim + 2))}</span>`;
        i = fim + 2;
        continue;
      }
    }
    // Itálico *...*
    if (ch === '*' && texto[i + 1] !== ' ' && texto[i + 1] !== '*') {
      const fim = texto.indexOf('*', i + 1);
      if (fim > i + 1) {
        out += `<span class="syn-em">${escaparHtml(texto.slice(i, fim + 1))}</span>`;
        i = fim + 1;
        continue;
      }
    }
    out += escaparHtml(ch);
    i += 1;
  }
  return out;
}

interface CacheLinhaMarkdown {
  html: string;
  diretiva: string | null;
  cerca: { marca: string; lang: string } | null;
  math: boolean;
}

const LIMITE_CACHE_LINHA_MD = 4000;
const cacheLinhaMarkdown = new Map<string, CacheLinhaMarkdown>();

function destacarLinhaMarkdownNuwell(
  linha: string,
  diretivaAtiva: string | null,
  cercaAtiva: { marca: string; lang: string } | null,
  mathAtiva: boolean,
): CacheLinhaMarkdown {
  const t = linha.trim();

  // 1. Dentro de bloco cercado ``` ou ~~~
  if (cercaAtiva) {
    if (t.startsWith(cercaAtiva.marca) && t.replace(new RegExp(`^${cercaAtiva.marca[0]}+`), '').trim() === '') {
      return {
        html: `<span class="syn-fence">${escaparHtml(linha)}</span>`,
        diretiva: diretivaAtiva,
        cerca: null,
        math: mathAtiva,
      };
    }
    const html =
      cercaAtiva.lang === 'json' || cercaAtiva.lang === 'ndjson'
        ? destacarJsonLinha(linha)
        : `<span class="syn-code">${escaparHtml(linha)}</span>`;
    return { html, diretiva: diretivaAtiva, cerca: cercaAtiva, math: mathAtiva };
  }

  // Abertura de bloco cercado ```lang
  const mCerca = /^(\s*)(`{3,}|~{3,})(.*)$/.exec(linha);
  if (mCerca) {
    const lang = mCerca[3]!.trim().toLowerCase().split(/\s+/)[0] ?? '';
    return {
      html: `${escaparHtml(mCerca[1]!)}<span class="syn-fence">${escaparHtml(mCerca[2]!)}${escaparHtml(mCerca[3]!)}</span>`,
      diretiva: diretivaAtiva,
      cerca: { marca: mCerca[2]!, lang },
      math: mathAtiva,
    };
  }

  // 2. Bloco matemático $$
  if (mathAtiva) {
    return {
      html: `<span class="syn-math">${escaparHtml(linha)}</span>`,
      diretiva: diretivaAtiva,
      cerca: null,
      math: !t.endsWith('$$'),
    };
  }
  if (t.startsWith('$$')) {
    return {
      html: `<span class="syn-math">${escaparHtml(linha)}</span>`,
      diretiva: diretivaAtiva,
      cerca: null,
      math: !(t.length >= 4 && t.endsWith('$$')),
    };
  }

  // 3. Fechamento de diretiva nuwell :::
  if (/^:::\s*(?:end)?\s*$/i.test(t)) {
    return {
      html: `<span class="syn-directive">${escaparHtml(linha)}</span>`,
      diretiva: null,
      cerca: null,
      math: false,
    };
  }

  // 4. Abertura de diretiva nuwell :::tipo #id resto
  const mDir = /^(\s*)(:::\s*(?:(?:bloco|block)\s+)?[a-zA-ZÀ-ÿ0-9_-]+)(.*)$/i.exec(linha);
  if (mDir) {
    const nome = mDir[2]!.replace(/^:::\s*(?:(?:bloco|block)\s+)?/i, '').toLowerCase();
    const resto = mDir[3]!;
    let restoHtml = '';
    let last = 0;
    const reId = /(#[a-z][a-z0-9-]*|\bs\d{7}\b)/gi;
    let match: RegExpExecArray | null;
    while ((match = reId.exec(resto)) !== null) {
      if (match.index > last)
        restoHtml += `<span class="syn-env">${escaparHtml(resto.slice(last, match.index))}</span>`;
      restoHtml += `<span class="syn-id">${escaparHtml(match[0])}</span>`;
      last = match.index + match[0].length;
    }
    if (last < resto.length) restoHtml += `<span class="syn-env">${escaparHtml(resto.slice(last))}</span>`;
    return {
      html: `${escaparHtml(mDir[1]!)}<span class="syn-directive">${escaparHtml(mDir[2]!)}</span>${restoHtml}`,
      diretiva: nome,
      cerca: null,
      math: false,
    };
  }

  // 5. Dentro de diretiva nuwell
  if (diretivaAtiva) {
    // Eventos da timeline: `- 1961 | Título | Texto`
    if (diretivaAtiva === 'timeline' || diretivaAtiva === 'linha-do-tempo') {
      const mTl = /^(\s*)([-*]\s+)(.+)$/.exec(linha);
      if (mTl && mTl[3]!.includes('|')) {
        const partes = mTl[3]!.split('|');
        const formatadas = partes.map((parte, idx) => {
          if (idx === 0) return `<span class="syn-env">${escaparHtml(parte)}</span>`;
          if (idx === 1) return `<span class="syn-heading">${destacarInlineMarkdown(parte)}</span>`;
          return destacarInlineMarkdown(parte);
        });
        return {
          html: `${escaparHtml(mTl[1]!)}<span class="syn-punct">${escaparHtml(mTl[2]!)}</span>${formatadas.join('<span class="syn-directive">|</span>')}`,
          diretiva: diretivaAtiva,
          cerca: null,
          math: false,
        };
      }
    }
    // Linhas chave: valor dentro de diretivas (layout:, categoria:, estilo:, corFundo:, etc.)
    const mKv = /^(\s*)([a-zA-ZÀ-ÿ][a-zA-ZÀ-ÿ0-9_-]{0,36})(:)(\s*)(.*)$/.exec(linha);
    if (mKv) {
      return {
        html: `${escaparHtml(mKv[1]!)}<span class="syn-key">${escaparHtml(mKv[2]!)}</span><span class="syn-punct">${escaparHtml(mKv[3]!)}</span>${escaparHtml(mKv[4]!)}<span class="syn-str">${escaparHtml(mKv[5]!)}</span>`,
        diretiva: diretivaAtiva,
        cerca: null,
        math: false,
      };
    }
    return { html: destacarInlineMarkdown(linha), diretiva: diretivaAtiva, cerca: null, math: false };
  }

  // 6. Separador de slides --- ou --
  if (/^(?:---|--)\s*$/.test(t)) {
    return { html: `<span class="syn-sep">${escaparHtml(linha)}</span>`, diretiva: null, cerca: null, math: false };
  }

  // 7. Títulos Markdown # / ## / ###
  const mHead = /^(\s*)(#{1,6}\s+)(.*)$/.exec(linha);
  if (mHead) {
    return {
      html: `${escaparHtml(mHead[1]!)}<span class="syn-directive">${escaparHtml(mHead[2]!)}</span><span class="syn-heading">${destacarInlineMarkdown(mHead[3]!)}</span>`,
      diretiva: null,
      cerca: null,
      math: false,
    };
  }

  // 8. Citação >
  const mQuote = /^(\s*)(>\s?)(.*)$/.exec(linha);
  if (mQuote) {
    return {
      html: `${escaparHtml(mQuote[1]!)}<span class="syn-punct">${escaparHtml(mQuote[2]!)}</span><span class="syn-quote">${destacarInlineMarkdown(mQuote[3]!)}</span>`,
      diretiva: null,
      cerca: null,
      math: false,
    };
  }

  // 9. Tabela Markdown | a | b |
  if (t.startsWith('|') && t.includes('|', 1)) {
    return {
      html: linha
        .split('|')
        .map((c) => destacarInlineMarkdown(c))
        .join('<span class="syn-directive">|</span>'),
      diretiva: null,
      cerca: null,
      math: false,
    };
  }

  // 10. Itens de lista
  const mList = /^(\s*)([-*+]|\d+\.)(\s+)(.*)$/.exec(linha);
  if (mList) {
    return {
      html: `${escaparHtml(mList[1]!)}<span class="syn-punct">${escaparHtml(mList[2]!)}</span>${escaparHtml(mList[3]!)}${destacarInlineMarkdown(mList[4]!)}`,
      diretiva: null,
      cerca: null,
      math: false,
    };
  }

  return { html: destacarInlineMarkdown(linha), diretiva: null, cerca: null, math: false };
}

export function destacarMarkdownNuwell(texto: string, faixaAtiva?: FaixaLinhasAtiva | null): string {
  const linhas = texto.split('\n');
  let diretivaAtiva: string | null = null;
  let cercaAtiva: { marca: string; lang: string } | null = null;
  let mathAtiva = false;

  const saida = new Array<string>(linhas.length);
  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i]!;
    const chave = `${diretivaAtiva ?? ''}\0${cercaAtiva?.marca ?? ''}\0${cercaAtiva?.lang ?? ''}\0${mathAtiva ? 1 : 0}\0${linha}`;
    let resultado = cacheLinhaMarkdown.get(chave);
    if (!resultado) {
      resultado = destacarLinhaMarkdownNuwell(linha, diretivaAtiva, cercaAtiva, mathAtiva);
      if (cacheLinhaMarkdown.size >= LIMITE_CACHE_LINHA_MD) {
        const maisAntiga = cacheLinhaMarkdown.keys().next().value;
        if (maisAntiga !== undefined) cacheLinhaMarkdown.delete(maisAntiga);
      }
      cacheLinhaMarkdown.set(chave, resultado);
    }
    diretivaAtiva = resultado.diretiva;
    cercaAtiva = resultado.cerca;
    mathAtiva = resultado.math;
    saida[i] = resultado.html;
  }

  return aplicarFocoLinhas(saida, faixaAtiva);
}

export function destacarPorCaminho(caminho: string, texto: string, faixaAtiva?: FaixaLinhasAtiva | null): string {
  if (/\.bib$/i.test(caminho)) return destacarBibtex(texto, faixaAtiva);
  if (/\.(?:md|markdown)$/i.test(caminho)) return destacarMarkdownNuwell(texto, faixaAtiva);
  if (/\.(?:tex|sty|cls)$/i.test(caminho)) return destacarLatex(texto, faixaAtiva);
  return aplicarFocoLinhas(texto.split('\n').map(escaparHtml), faixaAtiva);
}

const ROTULOS_DIRETIVA: Record<string, { tipo: string; rotulo: string }> = {
  timeline: { tipo: 'timeline', rotulo: 'Timeline' },
  'linha-do-tempo': { tipo: 'timeline', rotulo: 'Timeline' },
  caixa: { tipo: 'caixa', rotulo: 'Caixa' },
  box: { tipo: 'caixa', rotulo: 'Caixa' },
  equacao: { tipo: 'equacao', rotulo: 'Equação' },
  equação: { tipo: 'equacao', rotulo: 'Equação' },
  equation: { tipo: 'equacao', rotulo: 'Equação' },
  indicador: { tipo: 'indicador', rotulo: 'Indicador' },
  metric: { tipo: 'indicador', rotulo: 'Indicador' },
  figura: { tipo: 'figura', rotulo: 'Figura' },
  figure: { tipo: 'figura', rotulo: 'Figura' },
  codigo: { tipo: 'codigo', rotulo: 'Código' },
  código: { tipo: 'codigo', rotulo: 'Código' },
  code: { tipo: 'codigo', rotulo: 'Código' },
  tabela: { tipo: 'tabela', rotulo: 'Tabela' },
  table: { tipo: 'tabela', rotulo: 'Tabela' },
  comparacao: { tipo: 'comparacao', rotulo: 'Comparação' },
  comparação: { tipo: 'comparacao', rotulo: 'Comparação' },
  comparison: { tipo: 'comparacao', rotulo: 'Comparação' },
  citacao: { tipo: 'citacao', rotulo: 'Citação' },
  citação: { tipo: 'citacao', rotulo: 'Citação' },
  quote: { tipo: 'citacao', rotulo: 'Citação' },
  lista: { tipo: 'lista', rotulo: 'Lista' },
  list: { tipo: 'lista', rotulo: 'Lista' },
  titulo: { tipo: 'titulo', rotulo: 'Título' },
  title: { tipo: 'titulo', rotulo: 'Título' },
  dinamico: { tipo: 'caixa', rotulo: 'Dinâmico' },
  dispositivo: { tipo: 'figura', rotulo: 'Dispositivo' },
  vazado: { tipo: 'titulo', rotulo: 'Vazado' },
  objeto3d: { tipo: 'figura', rotulo: 'Objeto 3D' },
  atividade: { tipo: 'indicador', rotulo: 'Atividade' },
  video: { tipo: 'figura', rotulo: 'Vídeo' },
  relogio: { tipo: 'indicador', rotulo: 'Relógio' },
  slide: { tipo: 'slide', rotulo: 'Slide' },
  header: { tipo: 'slide', rotulo: 'Cabeçalho' },
  deck: { tipo: 'slide', rotulo: 'Deck' },
};

function marcarFaixa(mapa: Map<number, InfoBlocoLinha>, inicio: number, fim: number, tipo: string, rotulo: string) {
  for (let l = inicio; l <= fim; l += 1) {
    mapa.set(l, { tipo, rotulo, inicio: l === inicio, fim: l === fim });
  }
}

/** Mapeia cada linha (1-based) ao seu tipo de bloco para o destaque suave de fundo e etiqueta à direita. */
export function classificarBlocosPorLinha(texto: string, formato: 'markdown' | 'latex'): Map<number, InfoBlocoLinha> {
  const mapa = new Map<number, InfoBlocoLinha>();
  const linhas = texto.split('\n');

  if (formato === 'latex') {
    let i = 0;
    while (i < linhas.length) {
      const t = linhas[i]!.trim();
      const lNum = i + 1;

      if (t.startsWith('\\begin{frame}') || t.startsWith('\\frametitle{')) {
        marcarFaixa(mapa, lNum, lNum, 'titulo', 'Frame');
        i += 1;
        continue;
      }

      if (t.startsWith('\\[') || t.startsWith('$$')) {
        const inicio = lNum;
        const fecha = t.startsWith('\\[') ? '\\]' : '$$';
        if (t.length > 2 && t.endsWith(fecha)) {
          marcarFaixa(mapa, inicio, inicio, 'equacao', 'Equação');
          i += 1;
          continue;
        }
        i += 1;
        while (i < linhas.length && !linhas[i]!.trim().includes(fecha)) i += 1;
        marcarFaixa(mapa, inicio, Math.min(linhas.length, i + 1), 'equacao', 'Equação');
        i += 1;
        continue;
      }

      const mEnv =
        /^\\begin\{(block|alertblock|exampleblock|itemize|enumerate|columns|equation\*?|align\*?|gather\*?|figure|lstlisting|minted|verbatim|tabular|table)\}/.exec(
          t,
        );
      if (mEnv) {
        const env = mEnv[1]!;
        const inicio = lNum;
        const fimToken = `\\end{${env}}`;
        let j = i;
        if (!t.includes(fimToken)) {
          j += 1;
          while (j < linhas.length && !linhas[j]!.includes(fimToken)) j += 1;
        }
        const fim = Math.min(linhas.length, j + 1);
        const info =
          env === 'block' || env === 'alertblock' || env === 'exampleblock'
            ? { tipo: 'caixa', rotulo: 'Bloco Beamer' }
            : env === 'itemize' || env === 'enumerate'
              ? { tipo: 'lista', rotulo: 'Lista' }
              : env === 'columns'
                ? { tipo: 'colunas', rotulo: 'Colunas' }
                : env === 'figure'
                  ? { tipo: 'figura', rotulo: 'Figura' }
                  : env === 'lstlisting' || env === 'minted' || env === 'verbatim'
                    ? { tipo: 'codigo', rotulo: 'Código' }
                    : env === 'tabular' || env === 'table'
                      ? { tipo: 'tabela', rotulo: 'Tabela' }
                      : { tipo: 'equacao', rotulo: 'Equação' };
        marcarFaixa(mapa, inicio, fim, info.tipo, info.rotulo);
        i = j + 1;
        continue;
      }

      if (t.includes('\\includegraphics')) {
        marcarFaixa(mapa, lNum, lNum, 'figura', 'Figura');
      }
      i += 1;
    }
    return mapa;
  }

  // Markdown nuwell
  let i = 0;
  while (i < linhas.length) {
    const t = linhas[i]!.trim();
    const lNum = i + 1;

    // Diretiva :::tipo ... :::
    const mDir = /^:::\s*(?:(?:bloco|block)\s+)?([a-zA-ZÀ-ÿ0-9_-]+)/i.exec(t);
    if (mDir && !/^:::\s*(?:end)?\s*$/i.test(t)) {
      const nome = mDir[1]!.toLowerCase();
      const info = ROTULOS_DIRETIVA[nome] ?? { tipo: 'caixa', rotulo: nome };
      const inicio = lNum;
      let cercaInterna: string | null = null;
      let j = i + 1;
      while (j < linhas.length) {
        const lt = linhas[j]!.trim();
        const mf = /^(`{3,}|~{3,})/.exec(lt);
        if (cercaInterna) {
          if (lt.startsWith(cercaInterna)) cercaInterna = null;
        } else if (mf) {
          cercaInterna = mf[1]!;
        } else if (/^:::\s*(?:end)?\s*$/i.test(lt)) {
          break;
        }
        j += 1;
      }
      marcarFaixa(mapa, inicio, Math.min(linhas.length, j + 1), info.tipo, info.rotulo);
      i = j + 1;
      continue;
    }

    // Bloco cercado ``` ... ```
    const mCerca = /^(`{3,}|~{3,})(.*)$/.exec(t);
    if (mCerca) {
      const marca = mCerca[1]!;
      const lang = mCerca[2]!.trim().split(/\s+/)[0] || '';
      const inicio = lNum;
      let j = i + 1;
      while (j < linhas.length && !linhas[j]!.trim().startsWith(marca)) j += 1;
      marcarFaixa(mapa, inicio, Math.min(linhas.length, j + 1), 'codigo', lang ? `Código · ${lang}` : 'Código');
      i = j + 1;
      continue;
    }

    // Bloco matemático $$ ... $$
    if (t.startsWith('$$')) {
      const inicio = lNum;
      if (t.length >= 4 && t.endsWith('$$')) {
        marcarFaixa(mapa, inicio, inicio, 'equacao', 'Equação');
        i += 1;
        continue;
      }
      let j = i + 1;
      while (j < linhas.length && !linhas[j]!.trim().endsWith('$$')) j += 1;
      marcarFaixa(mapa, inicio, Math.min(linhas.length, j + 1), 'equacao', 'Equação');
      i = j + 1;
      continue;
    }

    // Títulos # / ##
    if (/^#{1,6}\s+/.test(t)) {
      const inicio = lNum;
      let j = i;
      while (j + 1 < linhas.length && /^#{2,6}\s+/.test(linhas[j + 1]!.trim())) j += 1;
      marcarFaixa(mapa, inicio, j + 1, 'titulo', 'Título');
      i = j + 1;
      continue;
    }

    // Citação >
    if (/^>\s?/.test(t)) {
      const inicio = lNum;
      let j = i;
      while (j + 1 < linhas.length && /^>\s?/.test(linhas[j + 1]!.trim())) j += 1;
      marcarFaixa(mapa, inicio, j + 1, 'citacao', 'Citação');
      i = j + 1;
      continue;
    }

    // Tabela Markdown | ... |
    if (t.startsWith('|') && t.includes('|', 1)) {
      const inicio = lNum;
      let j = i;
      while (j + 1 < linhas.length && linhas[j + 1]!.trim().startsWith('|')) j += 1;
      marcarFaixa(mapa, inicio, j + 1, 'tabela', 'Tabela');
      i = j + 1;
      continue;
    }

    // Lista - / * / 1.
    if (/^(?:[-*+]|\d+\.)\s+/.test(t)) {
      const inicio = lNum;
      let j = i;
      while (j + 1 < linhas.length && /^(?:[-*+]|\d+\.)\s+/.test(linhas[j + 1]!.trim())) j += 1;
      marcarFaixa(mapa, inicio, j + 1, 'lista', 'Lista');
      i = j + 1;
      continue;
    }

    // Imagem nativa ![alt](url)
    if (/^!\[[^\]]*\]\([^)]+\)/.test(t)) {
      marcarFaixa(mapa, lNum, lNum, 'figura', 'Figura');
      i += 1;
      continue;
    }

    // Separador de slide ou linha em branco não são blocos
    if (!t || /^(?:---|--)\s*$/.test(t)) {
      i += 1;
      continue;
    }

    // Parágrafo de texto comum (bloco `texto`)
    const ehEspecial = (lt: string) =>
      !lt ||
      /^(?:---|--)\s*$/.test(lt) ||
      lt.startsWith(':::') ||
      /^(`{3,}|~{3,})/.test(lt) ||
      lt.startsWith('$$') ||
      /^#{1,6}\s+/.test(lt) ||
      /^>\s?/.test(lt) ||
      (lt.startsWith('|') && lt.includes('|', 1)) ||
      /^(?:[-*+]|\d+\.)\s+/.test(lt) ||
      /^!\[[^\]]*\]\([^)]+\)/.test(lt);

    const inicio = lNum;
    let j = i;
    while (j + 1 < linhas.length && !ehEspecial(linhas[j + 1]!.trim())) j += 1;
    marcarFaixa(mapa, inicio, j + 1, 'texto', 'Texto');
    i = j + 1;
  }

  return mapa;
}

/**
 * Calcula as faixas de linhas (1-based) de cada slide diretamente a partir do
 * texto Markdown atual, respeitando cercas de código, blocos `$$` e diretivas `:::`.
 * Mantém o destaque do slide ativo sempre 100% sincronizado mesmo durante a digitação.
 */
export function faixasDeSlidesMarkdown(texto: string): FaixaSlideMarkdown[] {
  const linhas = texto.split('\n');
  const separadores: number[] = [];
  let cerca: string | null = null;
  let math = false;
  let diretiva = false;
  let fimCabecalho = 0;

  for (let i = 0; i < linhas.length; i += 1) {
    const t = linhas[i]!.trim();
    const num = i + 1;

    if (cerca) {
      if (t.startsWith(cerca) && t.replace(new RegExp(`^${cerca[0]}+`), '').trim() === '') cerca = null;
      continue;
    }
    const mf = /^(`{3,}|~{3,})/.exec(t);
    if (mf) {
      cerca = mf[1]!;
      continue;
    }
    if (math) {
      if (t.endsWith('$$')) math = false;
      continue;
    }
    if (t.startsWith('$$')) {
      if (!(t.length >= 4 && t.endsWith('$$'))) math = true;
      continue;
    }
    if (diretiva) {
      if (/^:::\s*(?:end)?\s*$/i.test(t)) {
        diretiva = false;
        if (fimCabecalho === -1) fimCabecalho = num;
      }
      continue;
    }
    if (t.startsWith(':::') && !/^:::\s*(?:end)?\s*$/i.test(t)) {
      diretiva = true;
      if (separadores.length === 0 && fimCabecalho === 0 && /^:::\s*(?:deck|header|head)\b/i.test(t)) {
        fimCabecalho = -1;
      }
      continue;
    }
    if (/^(?:---|--)\s*$/.test(t)) {
      separadores.push(num);
    }
  }

  const total = Math.max(1, linhas.length);
  const limites: Array<{ brutoInicio: number; brutoFim: number }> = [];
  let cursor = fimCabecalho > 0 ? fimCabecalho + 1 : 1;
  for (const sep of separadores) {
    limites.push({ brutoInicio: cursor, brutoFim: sep - 1 });
    cursor = sep + 1;
  }
  limites.push({ brutoInicio: cursor, brutoFim: total });

  return limites.map(({ brutoInicio, brutoFim }) => {
    const bInicio = Math.max(1, Math.min(brutoInicio, total));
    const bFim = Math.max(bInicio, Math.min(brutoFim, total));
    let inicio = bInicio;
    let fim = bFim;
    while (inicio < fim && !linhas[inicio - 1]?.trim()) inicio += 1;
    while (fim > inicio && !linhas[fim - 1]?.trim()) fim -= 1;
    return { inicio, fim, brutoInicio: bInicio, brutoFim: bFim };
  });
}

export interface MapaLinhasVisuais {
  alturas: number[];
  deslocamentos: number[];
  totalVisuais: number;
}

let canvasMedicaoMono: HTMLCanvasElement | null = null;

function medirLarguraCaractereMono(estilo: CSSStyleDeclaration): number {
  const tamanho = parseFloat(estilo.fontSize) || 12.5;
  if (typeof document === 'undefined') return tamanho * 0.6;
  try {
    canvasMedicaoMono ??= document.createElement('canvas');
    const ctx = canvasMedicaoMono.getContext('2d');
    if (ctx) {
      ctx.font = `${estilo.fontWeight} ${estilo.fontSize} ${estilo.fontFamily}`;
      const w = ctx.measureText('MMMMMMMMMM').width / 10;
      if (w > 2) return w;
    }
  } catch {
    /* fallback aproximado */
  }
  return tamanho * 0.6;
}

function contarLinhasQuebradas(linha: string, colunas: number): number {
  if (!linha || linha.length <= colunas) return 1;
  let linhas = 1;
  let col = 0;
  for (const token of linha.split(/(\s+)/)) {
    if (!token) continue;
    if (col + token.length <= colunas) {
      col += token.length;
    } else if (token.length <= colunas) {
      linhas += 1;
      col = token.length;
    } else {
      let restante = token.length;
      if (col > 0) linhas += 1;
      const inteiras = Math.floor(restante / colunas);
      linhas += Math.max(0, inteiras - 1);
      restante = restante % colunas;
      if (restante > 0) {
        if (inteiras > 0) linhas += 1;
        col = restante;
      } else {
        col = colunas;
      }
    }
  }
  return Math.max(1, linhas);
}

/** Calcula quantas linhas visuais cada linha lógica ocupa quando `wordWrap` está ativo. */
export function medirLinhasVisuais(
  texto: string,
  textarea: HTMLTextAreaElement | undefined,
  wrapped: boolean,
): MapaLinhasVisuais | null {
  if (!wrapped || !textarea || textarea.clientWidth <= 0) return null;
  const estilo = getComputedStyle(textarea);
  const padL = parseFloat(estilo.paddingLeft) || 0;
  const padR = parseFloat(estilo.paddingRight) || 0;
  const larguraUtil = textarea.clientWidth - padL - padR;
  if (larguraUtil <= 16) return null;
  const charW = medirLarguraCaractereMono(estilo);
  const colunas = Math.max(8, Math.floor(larguraUtil / charW));
  const linhas = texto.split('\n');
  const alturas: number[] = [];
  const deslocamentos: number[] = [];
  let acumulado = 0;
  for (const linha of linhas) {
    deslocamentos.push(acumulado);
    const h = contarLinhasQuebradas(linha, colunas);
    alturas.push(h);
    acumulado += h;
  }
  return { alturas, deslocamentos, totalVisuais: Math.max(1, acumulado) };
}
