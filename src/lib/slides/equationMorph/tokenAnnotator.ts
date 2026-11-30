/**
 * KaTeX Token Semantic Annotator
 *
 * KaTeX gera duas representações em paralelo:
 *   1. HTML visual — `<span>` aninhados com classes tipográficas (mord,
 *      mrel, mbin, etc.).
 *   2. MathML semântico — tags padrão (`<mn>`, `<mi>`, `<mo>`, `<mtext>`,
 *      `<ms>`) descrevendo a sintaxe matemática.
 *
 * Este módulo atravessa a AST MathML em ordem de documento para identificar
 * átomos lógicos, casando cada átomo com seu nó folha HTML correspondente e
 * atribuindo um identificador único `data-tok="N"`. Isso fornece identidade
 * estável de token entre renders KaTeX distintos.
 *
 * Portado de `mockup/slides_transitions/src/morph/tokenAnnotator.ts`.
 */

const ATOM_TAGS = new Set(['mi', 'mn', 'mo', 'mtext', 'ms']);

const HTML_CLASS_CANDIDATES = ['mord', 'mop', 'mbin', 'mrel', 'mopen', 'mclose', 'mpunct', 'minner'];

export interface Token {
  /** Unique sequential token index within the expression. */
  id: number;
  /** Semantic classification or MathML tag name (e.g. 'mi', 'mn', 'mo'). */
  kind: string;
  /** Rendered textual content without implicit sign. */
  text: string;
  /** Textual content including preceding unary/binary sign (+/-) for matching. */
  matchText: string;
  /** The corresponding physical HTML span element in the DOM. */
  el: HTMLElement;
}

export interface TokenSignature {
  tag: string;
  text: string;
}

/**
 * Traverses rendered KaTeX DOM and annotates every leaf atom with a sequential
 * `data-tok` attribute.
 *
 * @param htmlRoot - The root `.katex` or `.katex-display` container produced
 *   by `katex.render()`.
 * @returns An array of annotated tokens in document order.
 * @throws Error if `.katex-mathml` output is missing.
 */
export function annotateTokens(htmlRoot: HTMLElement): Token[] {
  const mathml = htmlRoot.querySelector('.katex-mathml');
  if (!mathml) {
    throw new Error(
      '[tex-morph] KaTeX output is missing .katex-mathml. ' +
        'Ensure katex.render(tex, el) is used (not katex.renderToString) to preserve MathML semantics.',
    );
  }

  const math = (mathml.querySelector('math') as Element | null) ?? mathml;
  const htmlCandidates = collectHtmlAtomSpans(htmlRoot);

  const tokens: Token[] = [];
  let counter = 0;

  walkMathmlAtoms(math, (mathmlNode: Element, overrideText?: string) => {
    const sig = signatureOf(mathmlNode);
    const text = overrideText !== undefined ? overrideText : sig.text;
    const span = consumeNextMatchingHtmlSpan(htmlCandidates, mathmlNode.tagName.toLowerCase(), text);
    if (!span) {
      // Graceful degradation when special constructs (like \not=) omit direct leaf spans
      return;
    }

    span.dataset.tok = String(counter);
    tokens.push({
      id: counter,
      kind: mathmlNode.tagName.toLowerCase(),
      text,
      matchText: overrideText !== undefined ? overrideText : matchSignatureOf(mathmlNode).text,
      el: span,
    });
    counter += 1;
  });

  return tokens;
}

/**
 * Collects all KaTeX HTML spans that represent a single leaf atom.
 * Spans that contain other atom spans as descendants (e.g. mfrac, msqrt)
 * are excluded so that only actual terminal leaves are annotated.
 */
function collectHtmlAtomSpans(htmlRoot: HTMLElement): HTMLElement[] {
  const katexHtml = htmlRoot.querySelector('.katex-html');
  if (!katexHtml) return [];

  const isAtomClass = (c: string) => HTML_CLASS_CANDIDATES.includes(c);
  const isLayoutPlaceholder = (cls: string[]) => cls.includes('mspace') || cls.includes('nulldelimiter');

  const atoms: HTMLElement[] = [];
  const all = katexHtml.querySelectorAll('span');

  for (const span of Array.from(all)) {
    const cls = span.className.split(/\s+/).filter(Boolean);
    if (!cls.some(isAtomClass)) continue;

    // Skip KaTeX layout placeholders
    if (isLayoutPlaceholder(cls)) continue;

    // Keep only true leaf elements (no child element also carries an atom class)
    const hasAtomDescendant = Array.from(span.querySelectorAll('span')).some((child) => {
      const childClasses = child.className.split(/\s+/).filter(Boolean);
      return childClasses.some(isAtomClass) && !isLayoutPlaceholder(childClasses);
    });

    if (hasAtomDescendant) continue;
    atoms.push(span);
  }

  return atoms;
}

/**
 * Finds and consumes the HTML span matching a MathML atom node.
 * Prioritizes matching by rendered text content first, falling back to class
 * compatibility.
 */
function consumeNextMatchingHtmlSpan(candidates: HTMLElement[], mathmlTag: string, text: string): HTMLElement | null {
  if (candidates.length === 0) return null;

  // 1. Exact text match with compatible class
  for (let i = 0; i < candidates.length; i++) {
    const span = candidates[i];
    if (matchesAtom(span, mathmlTag) && span.textContent?.trim() === text) {
      candidates.splice(i, 1);
      return span;
    }
  }

  // 2. Class-compatible candidate in document order
  for (let i = 0; i < candidates.length; i++) {
    const span = candidates[i];
    if (matchesAtom(span, mathmlTag)) {
      candidates.splice(i, 1);
      return span;
    }
  }

  // 3. Fallback: take next candidate
  return candidates.shift() ?? null;
}

/**
 * Verifies whether a given HTML span class matches a MathML tag family.
 */
function matchesAtom(span: HTMLElement, mathmlTag: string): boolean {
  const cls = span.className.split(/\s+/);
  if (mathmlTag === 'mi' || mathmlTag === 'mn' || mathmlTag === 'mtext' || mathmlTag === 'ms') {
    return cls.includes('mord');
  }
  if (mathmlTag === 'mo') {
    return cls.some(
      (c) =>
        c === 'mrel' ||
        c === 'mbin' ||
        c === 'mpunct' ||
        c === 'mopen' ||
        c === 'mclose' ||
        c === 'minner' ||
        c === 'mord',
    );
  }
  return true;
}

const PRIME_CHAR = '′';

function isPrimeMo(node: Element): boolean {
  return node.tagName.toLowerCase() === 'mo' && (node.textContent || '').trim() === PRIME_CHAR;
}

/**
 * Traverses MathML atoms using TreeWalker.
 * Combines consecutive prime marks (e.g. f'') into a single token to match
 * KaTeX's HTML consolidation.
 */
function walkMathmlAtoms(mathRoot: Element, visit: (node: Element, overrideText?: string) => void): void {
  const tw = document.createTreeWalker(mathRoot, NodeFilter.SHOW_ELEMENT, {
    acceptNode(node) {
      const tag = (node as Element).tagName.toLowerCase();
      return ATOM_TAGS.has(tag) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    },
  });

  const nodes: Element[] = [];
  let n: Node | null = tw.nextNode();
  while (n) {
    nodes.push(n as Element);
    n = tw.nextNode();
  }

  let i = 0;
  while (i < nodes.length) {
    const current = nodes[i];
    if (isPrimeMo(current)) {
      let j = i + 1;
      let combined = PRIME_CHAR;
      while (j < nodes.length && isPrimeMo(nodes[j])) {
        combined += PRIME_CHAR;
        j += 1;
      }
      visit(current, combined);
      i = j;
      continue;
    }
    visit(current);
    i += 1;
  }
}

/**
 * Produces canonical tag and text signature for a MathML element.
 */
export function signatureOf(node: Element): TokenSignature {
  return {
    tag: node.tagName.toLowerCase(),
    text: (node.textContent || '').trim(),
  };
}

const MINUS_CHARS = new Set(['-', '−']);

function signOf(node: Element): '+' | '-' {
  const prev = node.previousElementSibling;
  if (prev && prev.tagName.toLowerCase() === 'mo') {
    const prevText = (prev.textContent || '').trim();
    if (prevText === '+') return '+';
    if (MINUS_CHARS.has(prevText)) return '-';
  }
  return '+';
}

/**
 * Produces an enhanced matching signature including the implicit mathematical
 * sign (e.g. distinguishing "+6" from "-6").
 */
export function matchSignatureOf(node: Element): TokenSignature {
  const baseSig = signatureOf(node);
  return { tag: baseSig.tag, text: signOf(node) + baseSig.text };
}

/**
 * Checks whether two token signatures match both in tag kind and text.
 */
export function sameSignature(a: TokenSignature, b: TokenSignature): boolean {
  return a.tag === b.tag && a.text === b.text;
}
