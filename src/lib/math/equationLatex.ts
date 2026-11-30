import type { BlockData } from '../types';

const ALIGNED_ENV_RE =
  /\\begin\{(aligned|align\*?|gather\*?|multline\*?|flalign\*?|alignat\*?)\}([\s\S]*?)\\end\{\1\}/g;
const TALL_MATH_RE = /\\(?:d?frac|cfrac|binom|sum|prod|int|oint|iint|iiint|lim)\b/;

function spaceAlignedRows(body: string): string {
  const parts: string[] = [];
  let depth = 0;
  let last = 0;
  for (let i = 0; i < body.length; i++) {
    if (body.startsWith('\\begin{', i)) {
      depth++;
      i += 6;
    } else if (body.startsWith('\\end{', i)) {
      depth = Math.max(0, depth - 1);
      i += 4;
    } else if (depth === 0 && body[i] === '\\' && body[i + 1] === '\\') {
      parts.push(body.slice(last, i));
      last = i + 2;
      i += 1;
    }
  }
  parts.push(body.slice(last));
  if (parts.length <= 1) return body;

  let out = parts[0]!;
  for (let i = 1; i < parts.length; i++) {
    const prev = parts[i - 1]!;
    const next = parts[i]!;
    if (/^\s*\[/.test(next)) {
      out += `\\\\${next}`;
      continue;
    }
    const tall = TALL_MATH_RE.test(prev) || TALL_MATH_RE.test(next);
    out += `\\\\[${tall ? '0.95em' : '0.45em'}]${next}`;
  }
  return out;
}

/** TeX's dots alias is not recognized by MathLive's static parser, and aligned fractions need extra row spacing. */
export function mathLiveLatex(value: string): string {
  return value
    .replace(/\\dots\b/g, '\\ldots')
    .replace(
      ALIGNED_ENV_RE,
      (_match, env: string, body: string) => `\\begin{${env}}${spaceAlignedRows(body)}\\end{${env}}`,
    );
}

/** Accept bare LaTeX and the common display/inline delimiters. */
export function stripMathDelimiters(value: string): string {
  const text = value.trim();
  for (const [open, close] of [
    ['$$', '$$'],
    ['\\[', '\\]'],
    ['\\(', '\\)'],
    ['$', '$'],
  ]) {
    if (text.startsWith(open!) && text.endsWith(close!) && text.length >= open!.length + close!.length) {
      return text.slice(open!.length, -close!.length).trim();
    }
  }
  return text;
}

/** Legacy demo equations were stored with Unicode superscripts and subscripts. */
export function legacyLatex(value: string): string {
  const superChars = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ᐟ';
  const subChars = '₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎';
  return stripMathDelimiters(value)
    .replace(
      /[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ᐟ]+/g,
      (text) => `^{${[...text].map((c) => '0123456789+-=()/'[superChars.indexOf(c)]).join('')}}`,
    )
    .replace(
      /[₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎]+/g,
      (text) => `_{${[...text].map((c) => '0123456789+-=()'[subChars.indexOf(c)]).join('')}}`,
    );
}

export function equationLatex(data: BlockData['equacao']): string {
  if (data.latex !== undefined) return stripMathDelimiters(data.latex);
  const numerator = legacyLatex(data.numerador ?? '');
  const denominator = legacyLatex(data.denominador ?? '');
  return `\\frac{${numerator}}{${denominator}}${legacyLatex(data.resultado ?? '')}`;
}
