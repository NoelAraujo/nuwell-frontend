/**
 * Agrupa linhas de código para a granularidade de blocos. Comentários e
 * docstrings ficam no mesmo passo que o código que apresentam. Linhas vazias
 * não são passos.
 */
export interface CodeBlockLine {
  text: string;
  html?: string;
}

export const NOT_A_STEP = -1;

const BLOCK_TOKEN_CLASS_RE = /\bhljs-(?:comment|string|doctag|meta|symbol)\b/;

function removeBlockTokens(html: string): string {
  let out = '';
  let index = 0;
  const openRe = /<span\b[^>]*>/g;
  let match: RegExpExecArray | null;
  while ((match = openRe.exec(html)) !== null) {
    const isBlockToken = BLOCK_TOKEN_CLASS_RE.test(match[0]);
    out += html.slice(index, match.index);
    const closeIndex = html.indexOf('</span>', openRe.lastIndex);
    const inner = html.slice(openRe.lastIndex, closeIndex === -1 ? undefined : closeIndex);
    if (!isBlockToken) out += inner;
    index = closeIndex === -1 ? html.length : closeIndex + '</span>'.length;
    openRe.lastIndex = index;
  }
  return out + html.slice(index);
}

function stripTags(html: string): string {
  return html.replace(/<[^>]*>/g, '');
}

const PLAIN_COMMENT_LINE_RE = /^\s*(?:\/\/|#|\/\*|\*|--|%|"""|'''|#=|=#)/;
const PLAIN_BLOCK_DELIMITERS = [
  { open: /\/\*/, close: /\*\// },
  { open: /#=/, close: /=#/ },
  { open: /"""/, close: /"""/ },
  { open: /'''/, close: /'''/ },
];
interface BlockScanState {
  insideBlockText: boolean;
  closing?: RegExp;
}

export function isBlockTextLine(line: CodeBlockLine, state?: BlockScanState): boolean {
  if (!line.text.trim()) return false;
  if (line.html && /<span\b/.test(line.html)) {
    const outside = stripTags(removeBlockTokens(line.html)).trim();
    return BLOCK_TOKEN_CLASS_RE.test(line.html) && outside.length === 0;
  }
  if (state?.insideBlockText) {
    if (state.closing?.test(line.text)) {
      state.insideBlockText = false;
      state.closing = undefined;
    }
    return true;
  }
  if (PLAIN_COMMENT_LINE_RE.test(line.text)) {
    const delimiter = PLAIN_BLOCK_DELIMITERS.find(({ open }) => open.test(line.text));
    if (delimiter && state) {
      const match = delimiter.open.exec(line.text)!;
      if (!delimiter.close.test(line.text.slice(match.index + match[0].length))) {
        state.insideBlockText = true;
        state.closing = delimiter.close;
      }
    }
    return true;
  }
  return false;
}

/** Group index per source line, or NOT_A_STEP for blank lines. */
export function groupCodeLinesIntoBlocks(lines: CodeBlockLine[]): number[] {
  const groups = new Array<number>(lines.length).fill(NOT_A_STEP);
  const state: BlockScanState = { insideBlockText: false };
  // Classifica uma única vez: consultar novamente uma linha não pode abrir
  // ou fechar o estado de um comentário multilinha uma segunda vez.
  const blockText = lines.map((line) => isBlockTextLine(line, state));
  let groupId = 0;
  let i = 0;
  while (i < lines.length) {
    if (!lines[i].text.trim()) {
      i += 1;
      continue;
    }
    if (blockText[i]) {
      const start = i;
      while (i < lines.length && blockText[i]) i += 1;
      while (i < lines.length && lines[i].text.trim() && !blockText[i]) i += 1;
      for (let k = start; k < i; k += 1) groups[k] = groupId;
      groupId += 1;
      continue;
    }
    groups[i] = groupId++;
    i += 1;
  }
  return groups;
}
