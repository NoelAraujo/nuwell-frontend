export interface DisplayLinePlanRow {
  displayLine: number;
  typingLine: number;
  canType: boolean;
  order: number | null;
  displayText: string;
}

interface TypingExecutionLine {
  lineIndex: number;
  start: number;
  end: number;
  canType: boolean;
}

export interface TypingSessionModel {
  displayText: string;
  typingText: string;
  displayToTypingMap: number[];
  typingToDisplayMap: Array<number | undefined>;
  displayLinePlan: DisplayLinePlanRow[];
  executionPlan: TypingExecutionLine[];
}

export interface TypingAutocompleteState {
  matches: string[];
  currentIndex: number;
  wordStart: number;
  previousWord: string;
}

export interface TypingAutocompleteResult {
  value: string;
  cursor: number;
  state: TypingAutocompleteState;
}

const EMPTY_AUTOCOMPLETE_STATE: TypingAutocompleteState = {
  matches: [],
  currentIndex: 0,
  wordStart: 0,
  previousWord: '',
};

const COMMENT_RULES = {
  plain: {
    lineTokens: [] as string[],
    blockTokens: [] as Array<{ start: string; end: string }>,
    stringQuotes: [] as string[],
  },
  'c-family': {
    lineTokens: ['//'],
    blockTokens: [{ start: '/*', end: '*/' }],
    stringQuotes: ["'", '"', '`'],
  },
  php: {
    lineTokens: ['//', '#'],
    blockTokens: [{ start: '/*', end: '*/' }],
    stringQuotes: ["'", '"'],
  },
  python: {
    lineTokens: ['#'],
    blockTokens: [] as Array<{ start: string; end: string }>,
    stringQuotes: ['"""', "'''", "'", '"'],
  },
  'hash-line': { lineTokens: ['#'], blockTokens: [], stringQuotes: ["'", '"'] },
  julia: { lineTokens: ['#'], blockTokens: [{ start: '#=', end: '=#' }], stringQuotes: ['"'] },
  r: { lineTokens: ['#'], blockTokens: [], stringQuotes: ['"', "'"] },
  powershell: {
    lineTokens: ['#'],
    blockTokens: [{ start: '<#', end: '#>' }],
    stringQuotes: ["'", '"'],
  },
  lua: {
    lineTokens: ['--'],
    blockTokens: [{ start: '--[[', end: ']]' }],
    stringQuotes: ["'", '"'],
  },
  haskell: { lineTokens: ['--'], blockTokens: [{ start: '{-', end: '-}' }], stringQuotes: ['"'] },
  'double-dash': { lineTokens: ['--'], blockTokens: [], stringQuotes: ["'", '"'] },
  sql: { lineTokens: ['--'], blockTokens: [{ start: '/*', end: '*/' }], stringQuotes: ["'"] },
  fortran: { lineTokens: ['!'], blockTokens: [], stringQuotes: ["'", '"'] },
  matlab: { lineTokens: ['%'], blockTokens: [{ start: '%{', end: '%}' }], stringQuotes: ['"'] },
  pascal: {
    lineTokens: ['//'],
    blockTokens: [
      { start: '{', end: '}' },
      { start: '(*', end: '*)' },
    ],
    stringQuotes: ["'"],
  },
  ocaml: { lineTokens: [], blockTokens: [{ start: '(*', end: '*)' }], stringQuotes: ['"'] },
  fsharp: { lineTokens: ['//'], blockTokens: [{ start: '(*', end: '*)' }], stringQuotes: ['"'] },
  lisp: { lineTokens: [';'], blockTokens: [{ start: '#|', end: '|#' }], stringQuotes: ['"'] },
  'percent-line': { lineTokens: ['%'], blockTokens: [], stringQuotes: ['"'] },
  prolog: {
    lineTokens: ['%'],
    blockTokens: [{ start: '/*', end: '*/' }],
    stringQuotes: ["'", '"'],
  },
  'semicolon-line': { lineTokens: [';'], blockTokens: [], stringQuotes: ["'", '"'] },
  css: { lineTokens: [], blockTokens: [{ start: '/*', end: '*/' }], stringQuotes: ["'", '"'] },
  scss: { lineTokens: ['//'], blockTokens: [{ start: '/*', end: '*/' }], stringQuotes: ["'", '"'] },
  html: { lineTokens: [], blockTokens: [{ start: '<!--', end: '-->' }], stringQuotes: ["'", '"'] },
};

type CommentRuleName = keyof typeof COMMENT_RULES;

// Triple-quoted strings in statement position are docstrings (treated as comments);
// anywhere else (e.g. `print("""...""")`, `x = """..."""`) they are real strings to type.
const DOCSTRING_TOKENS: Partial<Record<CommentRuleName, string[]>> = {
  python: ['"""', "'''"],
};

function isStatementPosition(output: string) {
  const lineStart = output.lastIndexOf('\n') + 1;
  if (output.slice(lineStart).trim()) return false;
  const previousCode = output.slice(0, lineStart).trimEnd();
  return !/[([{,=\\+%]$/.test(previousCode);
}

function normalizeLineEndings(value: string) {
  return String(value || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
}

function normalizeTypingContent(content: string) {
  const lines = normalizeLineEndings(content)
    .replace(/^\uFEFF/, '')
    .split('\n');

  while (lines.length && !String(lines[0]).trim()) lines.shift();
  while (lines.length && !String(lines[lines.length - 1]).trim()) lines.pop();

  const result: string[] = [];
  let previousBlank = false;
  for (const line of lines) {
    const isBlank = !line.trim();
    if (isBlank && previousBlank) continue;
    result.push(line);
    previousBlank = isBlank;
  }

  return result.join('\n');
}

function detectTypingLanguage(filenameOrLanguage: string): CommentRuleName {
  const raw = String(filenameOrLanguage || '')
    .trim()
    .toLowerCase();
  if (!raw) return 'plain';

  const aliases: Record<string, string> = {
    javascript: 'js',
    typescript: 'ts',
    python: 'py',
    shell: 'sh',
    powershell: 'ps1',
    csharp: 'cs',
    cxx: 'cpp',
    golang: 'go',
    julia: 'jl',
    r: 'r',
    markdown: 'md',
  };
  const normalizedPath = raw.replace(/\\/g, '/');
  const lastSegment = normalizedPath.split('/').pop() || normalizedPath;
  const isExtensionOnly = lastSegment.startsWith('.') && lastSegment.indexOf('.', 1) === -1;
  const dotIndex = lastSegment.lastIndexOf('.');
  const pathExt = dotIndex > 0 && dotIndex < lastSegment.length - 1 ? lastSegment.slice(dotIndex + 1) : '';
  const ext = pathExt || (isExtensionOnly ? lastSegment.slice(1) : aliases[raw] || raw);

  if (
    [
      'js',
      'ts',
      'jsx',
      'tsx',
      'java',
      'c',
      'cpp',
      'h',
      'hpp',
      'cs',
      'go',
      'swift',
      'kt',
      'kts',
      'rs',
      'scala',
      'dart',
      'groovy',
      'v',
      'hx',
      'd',
      'mm',
      'sv',
      'zig',
    ].includes(ext)
  )
    return 'c-family';
  if (ext === 'php') return 'php';
  if (
    [
      'r',
      'rb',
      'sh',
      'bash',
      'zsh',
      'yaml',
      'yml',
      'toml',
      'ini',
      'cfg',
      'pl',
      'pm',
      'ex',
      'exs',
      'cr',
      'tcl',
      'cmake',
      'gd',
    ].includes(ext)
  )
    return 'hash-line';
  if (['py', 'pyi'].includes(ext)) return 'python';
  if (ext === 'jl') return 'julia';
  if (['ps1', 'psm1', 'psd1'].includes(ext)) return 'powershell';
  if (ext === 'lua') return 'lua';
  if (['hs', 'lhs'].includes(ext)) return 'haskell';
  if (['ada', 'adb', 'ads', 'vhd', 'vhdl'].includes(ext)) return 'double-dash';
  if (ext === 'sql') return 'sql';
  if (['f', 'f90', 'f95', 'f03', 'f08', 'for'].includes(ext)) return 'fortran';
  if (['m', 'matlab', 'octave'].includes(ext)) return 'matlab';
  if (['pas', 'pp', 'dpr', 'lpr'].includes(ext)) return 'pascal';
  if (['ml', 'mli'].includes(ext)) return 'ocaml';
  if (['fs', 'fsi', 'fsx'].includes(ext)) return 'fsharp';
  if (['lisp', 'lsp', 'cl', 'scm', 'ss', 'clj', 'cljs', 'cljc', 'rkt'].includes(ext)) return 'lisp';
  if (['erl', 'hrl', 'tex', 'sty', 'cls'].includes(ext)) return 'percent-line';
  if (ext === 'pro') return 'prolog';
  if (['asm', 's', 'nasm'].includes(ext)) return 'semicolon-line';
  if (ext === 'css') return 'css';
  if (['scss', 'sass', 'less'].includes(ext)) return 'scss';
  if (['html', 'htm', 'xml', 'svg'].includes(ext)) return 'html';

  return 'plain';
}

function stripCommentsWithRules(sourceText: string, ruleName: CommentRuleName) {
  const source = normalizeLineEndings(sourceText);
  const rules = COMMENT_RULES[ruleName] || COMMENT_RULES.plain;
  let index = 0;
  let inString = false;
  let stringQuote = '';
  let escaped = false;
  let inLineComment = false;
  let inBlockComment: { start: string; end: string } | null = null;
  let output = '';

  while (index < source.length) {
    const current = source[index];

    if (inLineComment) {
      if (current === '\n') {
        output += '\n';
        inLineComment = false;
      }
      index += 1;
      continue;
    }

    if (inBlockComment) {
      if (source.startsWith(inBlockComment.end, index)) {
        index += inBlockComment.end.length;
        inBlockComment = null;
      } else {
        index += 1;
      }
      continue;
    }

    if (inString) {
      if (escaped) escaped = false;
      else if (current === '\\') escaped = true;
      else if (source.startsWith(stringQuote, index)) {
        output += stringQuote;
        index += stringQuote.length;
        inString = false;
        stringQuote = '';
        continue;
      }
      output += current;
      index += 1;
      continue;
    }

    const docstringToken = DOCSTRING_TOKENS[ruleName]?.find((token) => source.startsWith(token, index));
    if (docstringToken && isStatementPosition(output)) {
      inBlockComment = { start: docstringToken, end: docstringToken };
      index += docstringToken.length;
      continue;
    }

    const blockToken = rules.blockTokens.find((token) => source.startsWith(token.start, index));
    if (blockToken) {
      inBlockComment = blockToken;
      index += blockToken.start.length;
      continue;
    }

    const quoteToken = rules.stringQuotes.find((quote) => source.startsWith(quote, index));
    if (quoteToken) {
      inString = true;
      stringQuote = quoteToken;
      output += quoteToken;
      index += quoteToken.length;
      continue;
    }

    const lineToken = rules.lineTokens.find((token) => source.startsWith(token, index));
    if (lineToken) {
      inLineComment = true;
      index += lineToken.length;
      continue;
    }

    output += current;
    index += 1;
  }

  return output
    .split('\n')
    .map((line) => line.replace(/[\t ]+$/g, ''))
    .join('\n');
}

export function stripCommentsForTyping(sourceText: string, filenameOrLanguage: string) {
  const language = detectTypingLanguage(filenameOrLanguage);
  if (language === 'plain') return normalizeTypingContent(sourceText);
  return normalizeTypingContent(stripCommentsWithRules(sourceText, language));
}

function linesCanMatch(displayLine: string, typingLine: string) {
  if (displayLine === typingLine) return true;
  if (!typingLine.length && !displayLine.trim().length) return true;
  return typingLine.length > 0 && displayLine.startsWith(typingLine);
}

export function computeDisplayLinePlan(displayText: string, typingText: string): DisplayLinePlanRow[] {
  const displayLines = normalizeLineEndings(displayText).split('\n');
  const typingLines = normalizeLineEndings(typingText).split('\n');
  const displayCount = displayLines.length;
  const typingCount = typingLines.length;
  const dp = Array.from({ length: displayCount + 1 }, () => new Uint16Array(typingCount + 1));

  for (let displayIndex = 1; displayIndex <= displayCount; displayIndex += 1) {
    for (let typingIndex = 1; typingIndex <= typingCount; typingIndex += 1) {
      if (linesCanMatch(displayLines[displayIndex - 1], typingLines[typingIndex - 1])) {
        dp[displayIndex][typingIndex] = dp[displayIndex - 1][typingIndex - 1] + 1;
      } else {
        dp[displayIndex][typingIndex] = Math.max(dp[displayIndex - 1][typingIndex], dp[displayIndex][typingIndex - 1]);
      }
    }
  }

  const pairByDisplayLine = new Array(displayCount).fill(-1);
  let displayIndex = displayCount;
  let typingIndex = typingCount;
  while (displayIndex > 0 && typingIndex > 0) {
    const displayLine = displayLines[displayIndex - 1];
    const typingLine = typingLines[typingIndex - 1];
    if (
      linesCanMatch(displayLine, typingLine) &&
      dp[displayIndex][typingIndex] === dp[displayIndex - 1][typingIndex - 1] + 1
    ) {
      pairByDisplayLine[displayIndex - 1] = typingIndex - 1;
      displayIndex -= 1;
      typingIndex -= 1;
    } else if (dp[displayIndex - 1][typingIndex] >= dp[displayIndex][typingIndex - 1]) {
      displayIndex -= 1;
    } else {
      typingIndex -= 1;
    }
  }

  const plan: DisplayLinePlanRow[] = [];
  let executionOrder = 1;
  for (let index = 0; index < displayCount; index += 1) {
    const pairedTypingLine = pairByDisplayLine[index];
    const canType = pairedTypingLine !== -1 && typingLines[pairedTypingLine].trim().length > 0;
    plan.push({
      displayLine: index,
      typingLine: pairedTypingLine,
      canType,
      order: canType ? executionOrder++ : null,
      displayText: displayLines[index],
    });
  }

  return plan;
}

function buildTypingExecutionPlan(typingText: string): TypingExecutionLine[] {
  const lines = typingText.split('\n');
  const plan: TypingExecutionLine[] = [];
  let offset = 0;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    const start = offset;
    const end = offset + line.length;
    plan.push({ lineIndex, start, end, canType: line.trim().length > 0 });
    offset = end + (lineIndex < lines.length - 1 ? 1 : 0);
  }

  return plan;
}

export function createTypingSessionModel(displayText: string, typingText: string): TypingSessionModel {
  const display = normalizeLineEndings(displayText);
  const typing = normalizeLineEndings(typingText);
  const displayLines = display.split('\n');
  const typingLines = typing.split('\n');
  const displayLinePlan = computeDisplayLinePlan(display, typing);
  const displayToTypingMap = new Array(display.length).fill(-1);
  const typingToDisplayMap: Array<number | undefined> = [];
  const displayLineStarts: number[] = [];
  const typingLineStarts: number[] = [];
  let displayOffset = 0;
  let typingOffset = 0;

  for (let index = 0; index < displayLines.length; index += 1) {
    displayLineStarts.push(displayOffset);
    displayOffset += displayLines[index].length + (index < displayLines.length - 1 ? 1 : 0);
  }

  for (let index = 0; index < typingLines.length; index += 1) {
    typingLineStarts.push(typingOffset);
    typingOffset += typingLines[index].length + (index < typingLines.length - 1 ? 1 : 0);
  }

  for (const row of displayLinePlan) {
    if (row.typingLine === -1) continue;
    const displayLine = displayLines[row.displayLine] || '';
    const typingLine = typingLines[row.typingLine] || '';
    const displayStart = displayLineStarts[row.displayLine] || 0;
    const typingStart = typingLineStarts[row.typingLine] || 0;
    const maxChars = Math.min(displayLine.length, typingLine.length);

    for (let index = 0; index < maxChars; index += 1) {
      const displayCharIndex = displayStart + index;
      const typingCharIndex = typingStart + index;
      displayToTypingMap[displayCharIndex] = typingCharIndex;
      typingToDisplayMap[typingCharIndex] = displayCharIndex;
    }

    const hasDisplayNewline = row.displayLine < displayLines.length - 1;
    const hasTypingNewline = row.typingLine < typingLines.length - 1;
    if (hasDisplayNewline && hasTypingNewline) {
      const displayNewlineIndex = displayStart + displayLine.length;
      const typingNewlineIndex = typingStart + typingLine.length;
      displayToTypingMap[displayNewlineIndex] = typingNewlineIndex;
      typingToDisplayMap[typingNewlineIndex] = displayNewlineIndex;
    }
  }

  return {
    displayText: display,
    typingText: typing,
    displayToTypingMap,
    typingToDisplayMap,
    displayLinePlan,
    executionPlan: buildTypingExecutionPlan(typing),
  };
}

function getPlanLineAtPos(model: TypingSessionModel, pos: number) {
  const safePos = Math.max(0, Math.min(pos, model.typingText.length));

  for (let index = 0; index < model.executionPlan.length; index += 1) {
    const line = model.executionPlan[index];
    const lineEndWithBreak = line.end + (index < model.executionPlan.length - 1 ? 1 : 0);
    if (safePos <= lineEndWithBreak) return line;
  }

  return model.executionPlan[model.executionPlan.length - 1] || null;
}

function nextTypableLineStart(model: TypingSessionModel, fromLineIndex: number) {
  for (let index = Math.max(0, fromLineIndex + 1); index < model.executionPlan.length; index += 1) {
    if (model.executionPlan[index].canType) return model.executionPlan[index].start;
  }
  return model.typingText.length;
}

function firstMismatchIndex(model: TypingSessionModel, value: string) {
  const max = Math.min(value.length, model.typingText.length);
  for (let index = 0; index < max; index += 1) {
    if (value[index] !== model.typingText[index]) return index;
  }
  return -1;
}

export function maxAllowedCursorPos(model: TypingSessionModel, value: string) {
  const mismatch = firstMismatchIndex(model, value);
  if (mismatch === -1) return Math.min(value.length, model.typingText.length);
  return Math.min(mismatch + 1, value.length);
}

export function normalizeSequentialInput(model: TypingSessionModel, value: string) {
  let normalized = String(value || '');
  if (normalized.length > model.typingText.length) normalized = normalized.slice(0, model.typingText.length);

  let mismatch = firstMismatchIndex(model, normalized);
  if (mismatch === -1) return normalized;

  let guard = 0;
  while (mismatch !== -1 && guard < 256) {
    const planLine = getPlanLineAtPos(model, mismatch);
    if (planLine && !planLine.canType) {
      const targetStart = nextTypableLineStart(model, planLine.lineIndex);
      normalized =
        normalized.slice(0, mismatch) + model.typingText.slice(mismatch, targetStart) + normalized.slice(mismatch);
      if (normalized.length > model.typingText.length) normalized = normalized.slice(0, model.typingText.length);
      mismatch = firstMismatchIndex(model, normalized);
      if (mismatch === -1) return normalized;
      guard += 1;
      continue;
    }

    const expected = model.typingText[mismatch];
    const isStructural = expected === '\n' || expected === ' ' || expected === '\t';
    if (!isStructural) break;

    normalized = normalized.slice(0, mismatch) + expected + normalized.slice(mismatch);
    if (normalized.length > model.typingText.length) normalized = normalized.slice(0, model.typingText.length);
    mismatch = firstMismatchIndex(model, normalized);
    if (mismatch === -1) return normalized;
    guard += 1;
  }

  return normalized.slice(0, mismatch + 1);
}

export function autoAdvanceLineBreaks(model: TypingSessionModel, value: string) {
  let output = String(value || '');
  let pos = output.length;

  if (firstMismatchIndex(model, output) !== -1) return output;

  while (pos < model.typingText.length && model.typingText[pos] === '\n') {
    output += '\n';
    pos += 1;
    while (pos < model.typingText.length && (model.typingText[pos] === ' ' || model.typingText[pos] === '\t')) {
      output += model.typingText[pos];
      pos += 1;
    }
  }

  return output;
}

function autoSkipIgnoredAfterCursor(model: TypingSessionModel, value: string, startPos: number) {
  let output = String(value || '');
  let pos = Math.max(0, Math.min(Number(startPos) || 0, output.length));

  if (firstMismatchIndex(model, output) !== -1) {
    return { value: output, cursor: Math.min(pos, maxAllowedCursorPos(model, output)) };
  }

  let guard = 0;
  while (pos < model.typingText.length && guard < 512) {
    const planLine = getPlanLineAtPos(model, pos);
    if (planLine && !planLine.canType) {
      const targetStart = nextTypableLineStart(model, planLine.lineIndex);
      if (targetStart > pos) {
        const segment = model.typingText.slice(pos, targetStart);
        if (output.length === pos) output += segment;
        else if (output.slice(pos, targetStart) !== segment) break;
        pos = targetStart;
        guard += 1;
        continue;
      }
    }

    const expected = model.typingText[pos];
    const isStructural = expected === ' ' || expected === '\t' || expected === '\n';
    if (!isStructural) break;

    if (output.length === pos) {
      output += expected;
      pos += 1;
      guard += 1;
      continue;
    }

    if (output[pos] === expected) {
      pos += 1;
      guard += 1;
      continue;
    }

    break;
  }

  return { value: output, cursor: Math.min(pos, maxAllowedCursorPos(model, output)) };
}

function displayLineHasTypableCharsByIndex(model: TypingSessionModel, displayIndex: number) {
  let start = Math.max(0, Math.min(displayIndex, Math.max(0, model.displayText.length - 1)));
  while (start > 0 && model.displayText[start - 1] !== '\n') start -= 1;

  let end = start;
  while (end < model.displayText.length && model.displayText[end] !== '\n') end += 1;

  for (let index = start; index < end; index += 1) {
    if (model.displayToTypingMap[index] !== -1) return true;
  }
  return false;
}

export function mapTypingCursorToDisplay(model: TypingSessionModel, userPos: number) {
  if (!model.displayText.length) return 0;
  const safePos = Math.max(0, Math.min(userPos, model.typingText.length));

  if (safePos >= model.typingText.length) {
    const lastMapped = model.typingToDisplayMap[model.typingText.length - 1];
    return lastMapped === undefined ? model.displayText.length : Math.min(lastMapped + 1, model.displayText.length);
  }

  let displayIndex = model.typingToDisplayMap[safePos];
  if (displayIndex === undefined) {
    for (let index = safePos + 1; index < model.typingToDisplayMap.length; index += 1) {
      if (model.typingToDisplayMap[index] !== undefined) {
        displayIndex = model.typingToDisplayMap[index];
        break;
      }
    }
  }

  if (displayIndex === undefined) return model.displayText.length;

  if (
    (model.displayText[displayIndex] === '\n' || !displayLineHasTypableCharsByIndex(model, displayIndex)) &&
    safePos < model.typingText.length - 1
  ) {
    const next = model.typingToDisplayMap[safePos + 1];
    if (next !== undefined) return next;
  }

  return displayIndex;
}

export function getTypingStats(model: TypingSessionModel, userInput: string) {
  let correctChars = 0;
  const progressPositions = model.executionPlan.flatMap((line) => {
    if (!line.canType) return [];

    const positions: number[] = [];
    for (let index = line.start; index < line.end; index += 1) {
      if (/\S/.test(model.typingText[index])) positions.push(index);
    }
    return positions;
  });

  for (const index of progressPositions) {
    if (userInput[index] === model.typingText[index]) correctChars += 1;
  }
  const totalChars = progressPositions.length;
  const progress = totalChars > 0 ? Math.min(100, Math.round((correctChars / totalChars) * 100)) : 0;

  return {
    correctChars,
    totalChars,
    progress,
    accuracy: progress,
    completed: totalChars > 0 && correctChars >= totalChars,
  };
}

export function isLineComplete(model: TypingSessionModel, userInput: string, lineIndex: number) {
  let start = 0;
  for (let line = 0; line < lineIndex; line += 1) {
    const nextBreak = model.typingText.indexOf('\n', start);
    if (nextBreak === -1) break;
    start = nextBreak + 1;
  }
  const endBreak = model.typingText.indexOf('\n', start);
  const end = endBreak === -1 ? model.typingText.length : endBreak;
  const expected = model.typingText.substring(start, end);
  return (userInput.split('\n')[lineIndex] || '') === expected;
}

function getExpectedTokenAt(model: TypingSessionModel, pos: number) {
  let start = Math.max(0, Math.min(pos, model.typingText.length));
  while (
    start < model.typingText.length &&
    (model.typingText[start] === ' ' || model.typingText[start] === '\t' || model.typingText[start] === '\n')
  )
    start += 1;
  if (start >= model.typingText.length) return null;

  let end = start;
  while (
    end < model.typingText.length &&
    model.typingText[end] !== ' ' &&
    model.typingText[end] !== '\t' &&
    model.typingText[end] !== '\n'
  )
    end += 1;
  return model.typingText.substring(start, end) || null;
}

function findAllMatches(model: TypingSessionModel, typedWord: string, wordStart: number) {
  const remainingText = model.typingText.substring(wordStart);
  const matches: string[] = [];
  const lowerTyped = typedWord.toLowerCase();
  const tokenRegex = /\S+/g;
  let match = tokenRegex.exec(remainingText);

  while (match) {
    const token = match[0];
    if (token.toLowerCase().startsWith(lowerTyped) && token.length > typedWord.length) matches.push(token);
    match = tokenRegex.exec(remainingText);
  }

  return [...new Set(matches)];
}

export interface ApplyTypingAutocompleteOptions {
  model: TypingSessionModel;
  userInput: string;
  cursorPos: number;
  previousState?: TypingAutocompleteState;
  backwards?: boolean;
}

export function applyTypingAutocomplete(options: ApplyTypingAutocompleteOptions): TypingAutocompleteResult | null;
export function applyTypingAutocomplete(
  model: TypingSessionModel,
  userInput: string,
  cursorPos: number,
  previousState?: TypingAutocompleteState,
  backwards?: boolean,
): TypingAutocompleteResult | null;
export function applyTypingAutocomplete(
  optionsOrModel: ApplyTypingAutocompleteOptions | TypingSessionModel,
  userInput?: string,
  cursorPos?: number,
  previousState: TypingAutocompleteState = EMPTY_AUTOCOMPLETE_STATE,
  backwards = false,
): TypingAutocompleteResult | null {
  const options: ApplyTypingAutocompleteOptions =
    typeof userInput === 'string' && typeof cursorPos === 'number'
      ? {
          model: optionsOrModel as TypingSessionModel,
          userInput,
          cursorPos,
          previousState,
          backwards,
        }
      : (optionsOrModel as ApplyTypingAutocompleteOptions);

  const {
    model,
    userInput: currentInput,
    cursorPos: currentCursor,
    previousState: state = EMPTY_AUTOCOMPLETE_STATE,
    backwards: isBackwards = false,
  } = options;

  if (!model.typingText) return null;

  const textBeforeCursor = currentInput.substring(0, currentCursor);
  const wordMatch = textBeforeCursor.match(/\S+$/);
  let typedWord = wordMatch?.[0] || '';

  // If the typed input is correct so far, and the next character in the expected text is a whitespace/newline,
  // we treat the typed word as empty so we can autocomplete the next token on the next line/space.
  if (typedWord && currentInput.substring(0, currentCursor) === model.typingText.substring(0, currentCursor)) {
    const nextChar = model.typingText[currentCursor];
    if (nextChar === ' ' || nextChar === '\t' || nextChar === '\n') {
      typedWord = '';
    }
  }

  const wordStart = typedWord ? textBeforeCursor.length - typedWord.length : currentCursor;
  let matches = state.matches;
  let currentIndex = state.currentIndex;
  let previousWord = state.previousWord;
  let autocompleteWordStart = state.wordStart;

  if (!typedWord) {
    const expectedToken = getExpectedTokenAt(model, currentCursor);
    if (!expectedToken) return null;
    matches = [expectedToken];
    currentIndex = 0;
    previousWord = '';
    autocompleteWordStart = currentCursor;
  } else if (!matches.length || previousWord !== typedWord) {
    matches = findAllMatches(model, typedWord, wordStart);
    if (!matches.length) return null;
    currentIndex = isBackwards ? matches.length - 1 : 0;
    previousWord = typedWord;
    autocompleteWordStart = wordStart;
  } else {
    currentIndex = isBackwards
      ? (currentIndex - 1 + matches.length) % matches.length
      : (currentIndex + 1) % matches.length;
  }

  const completion = matches[currentIndex];
  const textAfterCursor = currentInput.substring(currentCursor);
  const newInput = currentInput.substring(0, autocompleteWordStart) + completion + textAfterCursor;
  const normalizedInput = normalizeSequentialInput(model, newInput);
  const completionIndex = model.typingText.indexOf(completion, autocompleteWordStart);
  const actualEnd =
    completionIndex !== -1 ? completionIndex + completion.length : autocompleteWordStart + completion.length;
  const wordEndPos = Math.max(0, Math.min(actualEnd, normalizedInput.length));
  const skipped = autoSkipIgnoredAfterCursor(model, normalizedInput, wordEndPos);

  return {
    value: skipped.value,
    cursor: skipped.cursor,
    state: {
      matches,
      currentIndex,
      wordStart: autocompleteWordStart,
      previousWord,
    },
  };
}

export function resetTypingAutocompleteState(): TypingAutocompleteState {
  return { ...EMPTY_AUTOCOMPLETE_STATE };
}
