/** Pedaço da fórmula que se move inteiro de uma linha para a outra. */
export interface Peca {
  tex: string;
  /** O que identifica o pedaço: o LaTeX sem cor nem espaços. */
  sinal: string;
  /** Índice do `\alvo{…}` que contém o pedaço; -1 fora de alvo. */
  alvo: number;
  /** Espaços e mudanças de tamanho: valem para a fórmula, mas não se movem. */
  solta: boolean;
}

const SOLTOS =
  /^\\(?:[,;:!> ]|quad|qquad|displaystyle|textstyle|scriptstyle|tiny|small|footnotesize|normalsize|large|Large)(?![a-zA-Z])/;
const ARGUMENTOS: Record<string, number> = {
  frac: 2, dfrac: 2, tfrac: 2, binom: 2, textcolor: 2, colorbox: 2, stackrel: 2, overset: 2, underset: 2,
  sqrt: 1, vec: 1, hat: 1, bar: 1, dot: 1, ddot: 1, tilde: 1, widehat: 1, overline: 1, underline: 1, boxed: 1,
  overrightarrow: 1, mathrm: 1, mathbf: 1, mathcal: 1, mathbb: 1, mathit: 1, text: 1, textbf: 1, textsf: 1,
  operatorname: 1, underbrace: 1, overbrace: 1, cancel: 1, boldsymbol: 1,
}; // prettier-ignore
const FUNCAO =
  /^\\(?:sin|cos|tan|cot|sec|csc|sen|tg|ln|log|exp|sinh|cosh|tanh|arcsin|arccos|arctan|operatorname\{\w+\})(?![a-zA-Z])/;

const pularEspaco = (s: string, i: number) => {
  while (/\s/.test(s[i] ?? '')) i++;
  return i;
};

/** Posição depois do fechamento que casa com o abre em `i`. Sem par, vai até o fim. */
function fimDoPar(s: string, i: number, abre: string, fecha: string): number {
  let fundo = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '\\') j++;
    else if (s[j] === abre) fundo++;
    else if (s[j] === fecha && --fundo === 0) return j + 1;
  }
  return s.length;
}

function fimDoComando(s: string, i: number): number {
  const nome = /^\\(?:[a-zA-Z]+\*?|[\s\S])/.exec(s.slice(i));
  return nome ? i + nome[0].length : i + 1;
}

/** Um argumento: grupo, comando com os argumentos dele, ou um caractere. */
function fimDoArgumento(s: string, inicio: number): number {
  const i = pularEspaco(s, inicio);
  if (i >= s.length) return i;
  if (s[i] === '{') return fimDoPar(s, i, '{', '}');
  return s[i] === '\\' ? fimDoNucleo(s, i) : i + String.fromCodePoint(s.codePointAt(i)!).length;
}

function fimDoAmbiente(s: string, i: number, abre: RegExp, fecha: RegExp): number {
  let fundo = 0;
  for (let j = i; j < s.length; j = s[j] === '\\' ? fimDoComando(s, j) : j + 1) {
    const resto = s.slice(j);
    if (abre.test(resto)) fundo++;
    else if (fecha.test(resto) && --fundo === 0) return fimDoArgumento(s, fimDoComando(s, j));
  }
  return s.length;
}

function fimDoNucleo(s: string, i: number): number {
  const resto = s.slice(i);
  if (s[i] === '{') return fimDoPar(s, i, '{', '}');
  const numero = /^\d+(?:[.,]\d+)?/.exec(resto);
  if (numero) return i + numero[0].length;
  if (s[i] !== '\\') return i + String.fromCodePoint(s.codePointAt(i)!).length;
  if (/^\\left(?![a-zA-Z])/.test(resto)) return fimDoAmbiente(s, i, /^\\left(?![a-zA-Z])/, /^\\right(?![a-zA-Z])/);
  if (resto.startsWith('\\begin{')) return fimDoAmbiente(s, i, /^\\begin\{/, /^\\end\{/);
  let fim = fimDoComando(s, i);
  const nome = s.slice(i + 1, fim);
  if (/^[bB]igg?[lrm]?$/.test(nome)) return fimDoArgumento(s, fim);
  if (nome === 'sqrt' && s[fim] === '[') fim = fimDoPar(s, fim, '[', ']');
  let faltam = ARGUMENTOS[nome] ?? 0;
  while (faltam-- > 0) fim = fimDoArgumento(s, fim);
  // Comando desconhecido leva os grupos colados nele.
  while (/^[a-zA-Z]/.test(nome) && !(nome in ARGUMENTOS) && s[fim] === '{') fim = fimDoPar(s, fim, '{', '}');
  return fim;
}

function fimDosIndices(s: string, i: number): number {
  for (;;) {
    const j = pularEspaco(s, i);
    const limites = /^\\(?:no)?limits(?![a-zA-Z])/.exec(s.slice(j));
    if (limites) i = j + limites[0].length;
    else if (s[j] === "'") i = j + 1;
    else if (s[j] === '_' || s[j] === '^') i = fimDoArgumento(s, j + 1);
    else return i;
  }
}

function sinalDe(tex: string): string {
  const cor = /^\\textcolor\s*\{[^}]*\}\s*\{([\s\S]*)\}$/.exec(tex);
  return (cor ? cor[1]! : tex)
    .replace(/\s+/g, '')
    .replace(/_\{(.)\}/g, '_$1')
    .replace(/\^\{(.)\}/g, '^$1');
}

/** Divide a linha em pedaços que podem se mover sozinhos. */
export function fatiar(latex: string): Peca[] {
  const pecas: Peca[] = [];
  let alvos = 0;
  const ler = (s: string, alvo: number) => {
    let i = 0;
    while ((i = pularEspaco(s, i)) < s.length) {
      const resto = s.slice(i);
      const solto = SOLTOS.exec(resto);
      if (solto) {
        pecas.push({ tex: solto[0], sinal: '', alvo, solta: true });
        i += solto[0].length;
        continue;
      }
      if (s[i] === '&' || s[i] === '~') {
        i++;
        continue;
      }
      if (/^\\alvo(?![a-zA-Z])/.test(resto)) {
        const a = pularEspaco(s, i + 5);
        const fim = fimDoArgumento(s, a);
        ler(s[a] === '{' ? s.slice(a + 1, fim - 1) : s.slice(a, fim), alvo >= 0 ? alvo : alvos++);
        i = fim;
        continue;
      }
      let fim = fimDosIndices(s, fimDoNucleo(s, i));
      // f(t), \cos(\omega t): a função e o argumento andam juntos.
      const p = pularEspaco(s, fim);
      if (s[p] === '(') {
        const fecha = fimDoPar(s, p, '(', ')');
        const simples = /^\(\s*(?:\w'*|\\[a-zA-Z]+)\s*\)$/.test(s.slice(p, fecha)) && /^[a-zA-Z\\]/.test(resto);
        if (s[fecha - 1] === ')' && (FUNCAO.test(resto) || simples)) fim = fimDosIndices(s, fecha);
      }
      // `\alvo` no meio de uma peça que não se divide, como \sin(\alvo{x}): a peça toda vira o alvo.
      const bruto = s.slice(i, fim);
      const tex = bruto.replace(/\\alvo(?![a-zA-Z])/g, '');
      const marcada = tex !== bruto && alvo < 0;
      pecas.push({ tex, sinal: sinalDe(tex), alvo: marcada ? alvos++ : alvo, solta: false });
      i = Math.max(fim, i + 1);
    }
  };
  ler(latex, -1);
  return pecas;
}

/** Refaz o LaTeX, com `\alvo{…}` em volta de cada sequência marcada. */
export function juntar(pecas: readonly Peca[]): string {
  let saida = '';
  let aberto = -1;
  for (const { tex, alvo } of pecas) {
    if (alvo !== aberto) {
      if (aberto >= 0) saida = saida.trimEnd() + '} ';
      if (alvo >= 0) saida += '\\alvo{';
      aberto = alvo;
    }
    saida += tex + ' ';
  }
  return saida.trimEnd() + (aberto >= 0 ? '}' : '');
}

export const semAlvo = (latex: string) =>
  latex.includes('\\alvo')
    ? fatiar(latex)
        .map((p) => p.tex)
        .join(' ')
    : latex;

const LIGACAO = /^[=+\-,.()[\]|]$|^\\(?:cdot|times|pm|to|Rightarrow|Leftrightarrow|approx|[bB]igg?[lrm]?.*)$/;

export interface Casamento {
  /** Para cada peça nova, a antiga que vira ela. */
  de: (number | undefined)[];
  /** Trechos entre peças que ficaram: o conteúdo antigo se dissolve no novo. */
  trocas: { sai: number[]; entra: number[] }[];
}

/** Maior sequência comum e, depois, os termos repetidos que mudaram de lugar. */
export function casar(antes: readonly Peca[], depois: readonly Peca[]): Casamento {
  const A = antes.flatMap((p, i) => (p.solta ? [] : [i]));
  const B = depois.flatMap((p, i) => (p.solta ? [] : [i]));
  const igual = (a: number, b: number) => antes[A[a]!]!.sinal === depois[B[b]!]!.sinal;
  const tamanho = Array.from({ length: A.length + 1 }, () => new Array<number>(B.length + 1).fill(0));
  for (let a = A.length - 1; a >= 0; a--)
    for (let b = B.length - 1; b >= 0; b--)
      tamanho[a]![b] = igual(a, b) ? tamanho[a + 1]![b + 1]! + 1 : Math.max(tamanho[a + 1]![b]!, tamanho[a]![b + 1]!);
  const de: (number | undefined)[] = depois.map(() => undefined);
  const usadas = new Set<number>();
  const trocas: Casamento['trocas'] = [{ sai: [], entra: [] }];
  let [a, b] = [0, 0];
  while (a < A.length || b < B.length) {
    if (a < A.length && b < B.length && igual(a, b)) {
      de[B[b]!] = A[a]!;
      usadas.add(A[a]!);
      trocas.push({ sai: [], entra: [] });
      a++;
      b++;
    } else if (b >= B.length || (a < A.length && tamanho[a + 1]![b]! >= tamanho[a]![b + 1]!))
      trocas.at(-1)!.sai.push(A[a++]!);
    else trocas.at(-1)!.entra.push(B[b++]!);
  }
  for (const troca of trocas)
    troca.entra = troca.entra.filter((j) => {
      const { sinal } = depois[j]!;
      const i = LIGACAO.test(sinal) ? -1 : (A.find((k) => !usadas.has(k) && antes[k]!.sinal === sinal) ?? -1);
      if (i < 0) return true;
      de[j] = i;
      usadas.add(i);
      return false;
    });
  for (const troca of trocas) troca.sai = troca.sai.filter((i) => !usadas.has(i));
  return { de, trocas: trocas.filter((t) => t.sai.length || t.entra.length) };
}
