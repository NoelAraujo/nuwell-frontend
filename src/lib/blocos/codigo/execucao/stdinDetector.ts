/**
 * Detecção de leitura da entrada padrão.
 *
 * Os slides são autocontidos: código que lê do teclado é recusado antes de
 * chegar a qualquer runtime. Não basta um booleano — queremos apontar a LINHA
 * exata, então o código é varrido ignorando comentários e strings, onde a
 * palavra "scanf" não significa uma chamada de função.
 *
 * As linguagens caem em famílias com sintaxes diferentes:
 *   • função global      C, Python, Ruby, PHP, Julia, Fortran, MATLAB
 *   • método de objeto   Java (Scanner), C# (Console.ReadLine)
 *   • pacote/namespace   Go (fmt.Scan), Rust (io::stdin)
 *   • OPERADOR           C++ (cin >>) — não casa com "nome seguido de ("
 * Por isso cada linguagem declara seus próprios padrões, e não só nomes.
 */
import type { RunLanguage } from './runCodeLanguages';

export interface StdinRead {
  /** 1-based, como um compilador reporta. */
  line: number;
  /** 0-based, somado a 1 só na hora de formatar o diagnóstico. */
  column: number;
  /** O trecho que o caret destaca (ex.: `scanf`, `std::cin`). */
  fn: string;
  /** A linha inteira, já sem indentação, para ecoar no diagnóstico. */
  text: string;
  /** Rótulo do porquê: quase sempre "lê da entrada padrão". */
  reason: string;
}

interface LanguageSyntax {
  line: string[];
  block: [string, string][];
  strings: string[];
}

/** Sintaxe de comentário e string por linguagem, usada para mascarar trechos. */
const SYNTAX: Record<RunLanguage, LanguageSyntax> = {
  c: { line: ['//'], block: [['/*', '*/']], strings: ['"', "'"] },
  cpp: { line: ['//'], block: [['/*', '*/']], strings: ['"', "'"] },
  java: { line: ['//'], block: [['/*', '*/']], strings: ['"', "'"] },
  csharp: { line: ['//'], block: [['/*', '*/']], strings: ['"', "'"] },
  javascript: { line: ['//'], block: [['/*', '*/']], strings: ['"', "'", '`'] },
  go: { line: ['//'], block: [['/*', '*/']], strings: ['"', '`'] },
  rust: { line: ['//'], block: [['/*', '*/']], strings: ['"'] },
  php: { line: ['//', '#'], block: [['/*', '*/']], strings: ['"', "'"] },
  python: {
    line: ['#'],
    block: [
      ['"""', '"""'],
      ["'''", "'''"],
    ],
    strings: ['"', "'"],
  },
  ruby: { line: ['#'], block: [['=begin', '=end']], strings: ['"', "'"] },
  r: { line: ['#'], block: [], strings: ['"', "'"] },
  fortran: { line: ['!'], block: [], strings: ['"', "'"] },
  matlab: { line: ['%'], block: [['%{', '%}']], strings: ["'", '"'] },
  julia: { line: ['#'], block: [['#=', '=#']], strings: ['"', "'"] },
  shell: { line: ['#'], block: [], strings: ['"', "'"] },
};

const READS_STDIN = 'lê da entrada padrão';
const WAITS_FOR_USER = 'espera interação do usuário';

/**
 * Padrões de leitura por linguagem. O grupo 1 de cada regex é o trecho que o
 * caret destaca; a flag /g é obrigatória (o laço usa `exec` repetidamente).
 */
const INPUT_PATTERNS: Record<RunLanguage, [RegExp, string][]> = {
  c: [[/\b(scanf|fscanf|sscanf|getchar|gets|fgets|getline|getc|fgetc)\s*\(/g, READS_STDIN]],
  cpp: [
    // cin é operador, não chamada: casamos o identificador seguido de >>
    [/\b((?:std::)?cin)\s*>>/g, READS_STDIN],
    [/\b(getline)\s*\(\s*(?:std::)?cin/g, READS_STDIN],
    [/\b(scanf|getchar|fgets)\s*\(/g, READS_STDIN],
  ],
  python: [
    [/\b(input|raw_input)\s*\(/g, READS_STDIN],
    [/\b(sys\.stdin)\b/g, READS_STDIN],
  ],
  java: [
    [/\bnew\s+(Scanner)\s*\(\s*System\.in/g, READS_STDIN],
    [/\b(System\.in)\b/g, READS_STDIN],
    [/\bnew\s+(BufferedReader)\s*\(/g, READS_STDIN],
  ],
  csharp: [[/\b(Console\.ReadLine|Console\.Read|Console\.ReadKey)\s*\(/g, READS_STDIN]],
  javascript: [
    [/\b(prompt)\s*\(/g, READS_STDIN],
    [/\b(readline)\s*\(/g, READS_STDIN],
    [/\b(process\.stdin)\b/g, READS_STDIN],
  ],
  go: [
    [/\b(fmt\.Scan|fmt\.Scanln|fmt\.Scanf|fmt\.Fscan)\w*\s*\(/g, READS_STDIN],
    [/\b(bufio\.NewScanner|bufio\.NewReader)\s*\(\s*os\.Stdin/g, READS_STDIN],
    [/\b(os\.Stdin)\b/g, READS_STDIN],
  ],
  rust: [
    [/\b((?:std::)?io::stdin)\s*\(/g, READS_STDIN],
    [/\b(read_line)\s*\(/g, READS_STDIN],
  ],
  ruby: [
    [/\b(gets|readline|readlines)\b/g, READS_STDIN],
    [/\b(STDIN|\$stdin)\b/g, READS_STDIN],
  ],
  php: [
    [/\b(readline)\s*\(/g, READS_STDIN],
    [/\b(fgets|fscanf|stream_get_line)\s*\(\s*STDIN/g, READS_STDIN],
    [/(php:\/\/stdin)/g, READS_STDIN],
  ],
  r: [
    [/\b(readLines|readline|scan)\s*\(/g, READS_STDIN],
    [/\b(stdin)\s*\(/g, READS_STDIN],
  ],
  fortran: [
    // READ(*,*) x  |  READ *, x  |  READ(UNIT=5,...)
    [/\b(read)\s*\(\s*\*/gi, READS_STDIN],
    [/\b(read)\s*\*\s*,/gi, READS_STDIN],
    [/\b(read)\s*\(\s*unit\s*=\s*5/gi, READS_STDIN],
  ],
  matlab: [
    // input() e keyboard param esperando o usuário; uigetfile abre diálogo
    [/\b(input|keyboard)\s*\(/g, READS_STDIN],
    [/\b(keyboard)\b(?!\s*=)/g, READS_STDIN],
    [/\b(uigetfile|uiopen|inputdlg|questdlg|menu)\s*\(/g, WAITS_FOR_USER],
  ],
  julia: [
    [/\b(readline|readlines)\s*\(/g, READS_STDIN],
    [/\b(stdin)\b/g, READS_STDIN],
  ],
  shell: [[/(?:^|[;&|]\s*)(read)\b/gm, READS_STDIN]],
};

/**
 * Substitui comentários e strings por espaços, preservando quebras de linha e o
 * comprimento do trecho removido — assim os índices continuam válidos e a
 * contagem de linhas não muda. Sem isso, `// pede com scanf` viraria um falso
 * positivo.
 *
 * Exportada porque é a peça que sustenta os casos difíceis (a transposta do
 * MATLAB, o backtick do Go) e merece teste próprio.
 */
export function maskCode(code: string, lang: RunLanguage): string {
  const sx = SYNTAX[lang] ?? SYNTAX.c;
  const total = code.length;
  const blank = (chunk: string) => chunk.replace(/[^\n]/g, ' ');

  let out = '';
  let i = 0;

  outer: while (i < total) {
    for (const [open, close] of sx.block) {
      if (code.startsWith(open, i)) {
        const end = code.indexOf(close, i + open.length);
        const chunk = code.slice(i, end === -1 ? total : end + close.length);
        out += blank(chunk);
        i += chunk.length;
        continue outer;
      }
    }

    for (const marker of sx.line) {
      if (code.startsWith(marker, i)) {
        const end = code.indexOf('\n', i);
        const chunk = code.slice(i, end === -1 ? total : end);
        out += blank(chunk);
        i += chunk.length;
        continue outer;
      }
    }

    const quote = sx.strings.find((q) => code.startsWith(q, i));
    if (quote) {
      // No MATLAB a aspa simples é string OU transposta (`B = A'`). Se o
      // caractere anterior fecha um valor, é transposta: tratamos como código
      // comum, senão a "string" engoliria o resto da linha e esconderia um
      // input() logo abaixo.
      if (quote === "'" && lang === 'matlab') {
        const previous = out.replace(/[ \t]+$/, '').slice(-1);
        if (/[A-Za-z0-9_)\]}'.]/.test(previous)) {
          out += code[i];
          i += 1;
          continue;
        }
      }

      let j = i + quote.length;
      while (j < total && !code.startsWith(quote, j)) {
        if (code[j] === '\\') j += 1; // escapes
        j += 1;
      }
      const chunk = code.slice(i, Math.min(j + quote.length, total));
      out += blank(chunk);
      i += chunk.length;
      continue;
    }

    out += code[i];
    i += 1;
  }

  return out;
}

/**
 * Localiza as chamadas que leem da entrada padrão.
 * Devolve lista vazia quando o código é autocontido — ou quando a linguagem não
 * tem regras, caso em que nunca bloqueamos.
 */
export function detectStdinReads(code: string, lang: RunLanguage): StdinRead[] {
  const patterns = INPUT_PATTERNS[lang];
  if (!patterns) return [];

  const masked = maskCode(code, lang);
  const lines = code.split('\n');
  const found: StdinRead[] = [];
  const seen = new Set<number>();

  for (const [pattern, reason] of patterns) {
    pattern.lastIndex = 0; // regex /g guarda estado entre chamadas
    let match: RegExpExecArray | null;

    while ((match = pattern.exec(masked)) !== null) {
      const target = match[1];
      const position = match.index + match[0].indexOf(target);
      if (seen.has(position)) continue; // dois padrões podem casar no mesmo ponto
      seen.add(position);

      const before = masked.slice(0, position);
      const line = before.split('\n').length;
      const column = position - (before.lastIndexOf('\n') + 1);
      found.push({
        line,
        column,
        fn: target,
        text: (lines[line - 1] ?? '').trim(),
        reason,
      });
    }
  }

  found.sort((a, b) => a.line - b.line || a.column - b.column);

  // Uma leitura só costuma casar com vários padrões em pontos diferentes:
  // `new Scanner(System.in)` casa em `Scanner` e em `System.in`, e
  // `io::stdin().read_line(..)` casa nos dois nomes. É a MESMA leitura — o
  // professor deve ver um diagnóstico, não dois. Ficamos com o primeiro de
  // cada linha, que é também o mais à esquerda depois da ordenação.
  return found.filter((read, index) => index === 0 || read.line !== found[index - 1].line);
}

/**
 * Diagnóstico no formato de compilador, com o caret sob a chamada:
 *
 *   linha 6:5  scanf("%d", &idade);
 *              ^^^^^ scanf lê da entrada padrão
 */
export function formatStdinDiagnostic(reads: StdinRead[]): string {
  return reads
    .map((read) => {
      const head = `linha ${read.line}:${read.column + 1}  `;
      const caret = ' '.repeat(head.length) + '^'.repeat(read.fn.length);
      return `${head}${read.text}\n${caret} ${read.fn} ${read.reason}`;
    })
    .join('\n\n');
}

/** Tipos que o scanf entende, mapeados para a declaração equivalente em C. */
const TYPE_BY_FORMAT: Record<string, [string, string]> = {
  d: ['int', '7'],
  i: ['int', '7'],
  u: ['unsigned', '7'],
  ld: ['long', '7'],
  f: ['float', '1.5'],
  lf: ['double', '1.5'],
  c: ['char', "'A'"],
  s: ['char', '"texto"'],
};

/**
 * Extrai `scanf("%d", &idade)` → `int idade = 7;`.
 * Devolve null quando o formato não é reconhecível (ex.: `fgets` com buffer, ou
 * um destino que não é identificador simples), e aí o chamador usa o par
 * genérico da linguagem.
 */
export function exampleFromLine(read: StdinRead): { before: string; after: string } | null {
  const match = read.text.match(/\b(?:f?scanf)\s*\(\s*"([^"]*)"\s*,\s*([^)]+)\)/);
  if (!match) return null;

  const formats = match[1].match(/%l?[a-zA-Z]/g);
  const names = match[2].split(',').map((value) => value.trim().replace(/^&/, ''));
  if (!formats || names.length === 0) return null;

  const declarations: string[] = [];
  for (let i = 0; i < Math.min(formats.length, names.length); i += 1) {
    const key = formats[i].slice(1);
    const type = TYPE_BY_FORMAT[key];
    if (!type || !/^[A-Za-z_]\w*$/.test(names[i])) return null;
    // char com %s vira vetor; os demais são declarações simples
    declarations.push(key === 's' ? `char ${names[i]}[] = ${type[1]};` : `${type[0]} ${names[i]} = ${type[1]};`);
  }
  if (declarations.length === 0) return null;

  return { before: `${match[0].trim()};`, after: declarations.join(' ') };
}

export interface SuggestionStrings {
  /** Cabeçalho explicando por que o código foi recusado. */
  header: string;
  /** Rótulo da linha original (ex.: "em vez de:"). */
  before: string;
  /** Rótulo da linha corrigida (ex.: "use:"). */
  after: string;
}
