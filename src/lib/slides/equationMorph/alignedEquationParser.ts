/**
 * Parser/divisor de equações alinhadas LaTeX em linhas independentes.
 * Portado de `mockup/slides_transitions/src/utils/alignedParser.ts` para o
 * V2 — sem dependências externas.
 *
 * Estratégia: parsear o LaTeX **source** ANTES da renderização pelo KaTeX,
 * dividir em linhas, e renderizar cada linha como um bloco KaTeX separado.
 * Cada bloco vira 1 fragmento individual no `useSlideFragments` (porque cada
 * `.katex-display` é candidato a auto-fragment).
 *
 * Esta abordagem preserva o layout de tabela do KaTeX (não mexe no DOM
 * renderizado) e dá controle direto sobre quantas linhas a equação tem.
 */

const ALIGNED_ENV_PATTERN = /\\begin\{(aligned|align\*?)\}\s*([\s\S]*?)\\end\{\1\}/;
/**
 * Linhas de continuação: começam com `&` seguido de espaçamento puro e depois
 * conteúdo (ex: `&\quad \text{ou}`) — pertencem visualmente à linha anterior.
 *
 * `\text` NÃO entra nesta lista. Uma linha como `&\text{Sujeito a:}` é um
 * rótulo de linha próprio, não uma continuação. Tratá-la como continuação
 * mesclava-a na linha anterior e produzia um span com dois `&` fora de
 * `aligned`, que o KaTeX rejeita com "Expected 'EOF', got '&'".
 * Ver o slide "Sintaxe 8" de exemplo_sintaxes_simplex.tex, onde isso
 * derrubava a equação inteira e o LaTeX cru aparecia em vermelho.
 */
const CONTINUATION_PATTERN = /^&[ \t]*(?:\\(?:;|:|,|quad|qquad|hspace|kern))/;

/**
 * Argumento opcional de espaçamento vertical que segue um `\\`, ex:
 * `\\[4pt]`, `\\[1em]`, `\\[\\jot]`. É o parâmetro do comando de quebra de
 * linha — não é conteúdo da equação. Ao dividir o corpo nos `\\`, esse
 * argumento fica grudado no início da linha seguinte e vazava como texto
 * (aparecia um `[4pt]` colado ao LHS de "sujeito a:").
 *
 * Aceita uma unidade TeX de comprimento OU um comando (`\\jot`,
 * `\\baselineskip`, `\\smallskipamount`, ...).
 */
const LINE_BREAK_OPTIONAL_ARG_PATTERN =
  /^\[[+-]?(?:\d+\.?\d*|\.\d+)\s*(?:pt|em|ex|cm|mm|in|mu|sp|px|bp|pc|dd|cc)\s*\]|^\[\\[A-Za-z@]+\]/;

/** Pula o nome de um ambiente `\begin{nome}` ou `\end{nome}` e devolve o índice após o `}`. */
function skipBeginEnv(s: string, from: number): number {
  const open = s.indexOf('{', from);
  if (open < 0) return s.length;
  const close = s.indexOf('}', open);
  return close < 0 ? s.length : close + 1;
}

/**
 * Se há um `\begin{..}` / `\end{..}` em `i`, devolve o índice logo após o
 * `}` e a variação de profundidade (+1 abre, -1 fecha); senão `null`.
 */
function envBoundaryAt(s: string, i: number): { next: number; delta: 1 | -1 } | null {
  if (s.startsWith('\\begin', i)) return { next: skipBeginEnv(s, i), delta: 1 };
  if (s.startsWith('\\end', i)) return { next: skipBeginEnv(s, i), delta: -1 };
  return null;
}

/**
 * Encontra o índice do próximo `\\` (line break) no nível top-level
 * (fora de qualquer `\begin{...}...\end{...}` aninhado). Devolve -1
 * se não houver.
 *
 * Importante: `\\` DENTRO de `\begin{cases} ... \\ ... \end{cases}` é
 * separador de linha do `cases`, não do alinhamento externo — esse caso
 * ocorre no slide "O problema" da aula Partícula em uma Caixa.
 */
function findTopLevelLineBreak(s: string, from = 0): number {
  let depth = 0;
  for (let i = from; i < s.length - 1; i += 1) {
    const ch = s[i];
    if (ch !== '\\') continue;
    const boundary = envBoundaryAt(s, i);
    if (boundary) {
      depth = Math.max(0, depth + boundary.delta);
      i = boundary.next - 1;
      continue;
    }
    if (depth === 0 && s[i + 1] === '\\') return i;
    i += 1; // pula o próximo char de qualquer outro comando escapado
  }
  return -1;
}

/**
 * Procura o primeiro `&` de alinhamento no nível top-level (fora de
 * `\begin{cases}...\end{cases}` ou outros ambientes aninhados). Devolve -1
 * se não houver.
 *
 * O `&` interno de `cases` (e similares: `matrix`, `array`, `aligned`, etc.)
 * é separador de coluna do sub-ambiente — não deve ser tratado como split
 * LHS/RHS do alinhamento externo.
 *
 * Também respeita escapes: `\&` não conta como `&`.
 */
function findTopLevelAmpersand(s: string): number {
  let depth = 0;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (ch === '\\') {
      const boundary = envBoundaryAt(s, i);
      if (boundary) {
        depth = Math.max(0, depth + boundary.delta);
        i = boundary.next - 1;
        continue;
      }
      // Escape genérico (\&, \\foo, etc.): pula o próximo char.
      i += 1;
      continue;
    }
    if (ch === '&' && depth === 0) return i;
  }
  return -1;
}

/** Resultado do split. */
export interface AlignedParseResult {
  /** Nome do ambiente (`aligned`, `align`, `align*`); null se não casou. */
  env: string | null;
  /** Linhas como serão renderizadas (sem `\\` separador). */
  lines: string[];
}

/**
 * Tenta parsear uma string LaTeX como equação alinhada. Se não tiver
 * `\begin{aligned}` etc., devolve `{ env: null, lines: [] }`.
 *
 * Linhas de continuação (que começam com `&` seguido de espaçamento ou
 * formatação) são mescladas à linha anterior.
 */
export function parseAlignedLatex(latex: string): AlignedParseResult {
  const match = latex.match(ALIGNED_ENV_PATTERN);
  if (!match) return { env: null, lines: [] };

  const env = match[1];
  const body = match[2].trim();
  if (!body) return { env, lines: [] };

  // Split por `\\` respeitando a profundidade de `\begin{...}` aninhados,
  // para que `\\` dentro de `\begin{cases} ... \\ ... \end{cases}` não
  // quebre o alinhamento externo (caso real do slide "O problema").
  const raw: string[] = [];
  let cursor = 0;
  while (cursor <= body.length) {
    const next = findTopLevelLineBreak(body, cursor);
    if (next < 0) {
      raw.push(body.slice(cursor).trim());
      break;
    }
    raw.push(body.slice(cursor, next).trim());
    cursor = next + 2; // pula o `\\`
  }

  const lines: string[] = [];
  for (let index = 0; index < raw.length; index += 1) {
    const piece = raw[index];
    if (!piece) continue;
    if (piece === '\\hline' || piece === '\\hdashline') continue;
    // Remove o argumento opcional de espaçamento do `\\` ANTERIOR
    // (ex: `[4pt]`), que ficou grudado no início desta peça. Só vale a
    // partir da segunda peça — a primeira nunca segue uma quebra, então um
    // `[` no início dela é conteúdo legítimo (ex: intervalo `[a]`).
    const content = index > 0 ? piece.trimStart().replace(LINE_BREAK_OPTIONAL_ARG_PATTERN, '').trim() : piece;
    if (!content) continue;
    if (CONTINUATION_PATTERN.test(content) && lines.length > 0) {
      lines[lines.length - 1] += ' \\\\ ' + content;
    } else {
      lines.push(content);
    }
  }

  return { env, lines };
}

/** Empacota uma linha em `\begin{aligned}...\end{aligned}` para render isolado. */
export function wrapLineForDisplay(line: string): string {
  const trimmed = line.trim();
  if (!trimmed) return '';
  if (trimmed.includes('&')) {
    return `\\begin{aligned}${trimmed}\\end{aligned}`;
  }
  return trimmed;
}

/** Lado esquerdo / direito de uma linha, separados pelo primeiro `&` não-escapado. */
export interface AlignedLineHalves {
  left: string;
  right: string;
}

/**
 * Divide uma linha de `\begin{aligned}` no primeiro `&` não-escapado
 * (ignora `\&` e `\\`) e que NÃO esteja dentro de um ambiente LaTeX
 * aninhado (ex: `\begin{cases} ... & ... \end{cases}`).
 *
 * Devolve `null` se a linha não tem `&` no nível top-level.
 *
 * Espelha a função `splitAlignmentPoint` do mockup
 * `slides_transitions/src/utils/alignedParser.ts` — usado para renderizar
 * cada linha em um grid 2-colunas (LHS/RHS) onde todas as linhas ficam
 * alinhadas pelo operador de alinhamento.
 *
 * Importante: o alinhamento interno de `cases` (e similares: `matrix`,
 * `array`, `aligned`, etc.) usa `&` para separar colunas — esses `&` NÃO
 * devem ser tratados como separador LHS/RHS do alinhamento externo.
 */
export function splitAlignedLine(line: string): AlignedLineHalves | null {
  const trimmed = line.trim();
  const idx = findTopLevelAmpersand(trimmed);
  if (idx < 0) return null;
  return {
    left: trimmed.slice(0, idx).trim(),
    right: trimmed.slice(idx + 1).trim(),
  };
}

/**
 * Remove os delimitadores de math em display (`$$…$$`, `\[…\]`) que envolvem
 * o bloco.
 *
 * É o formato em que o KaTeX expõe o source na `<annotation>` — e é o que os
 * reconhecedores de simplex/região factível esperam receber.
 */
export function stripMathDelimiters(latex: string): string {
  const trimmed = latex.trim();
  if (trimmed.startsWith('$$') && trimmed.endsWith('$$')) {
    return trimmed.slice(2, -2).trim();
  }
  if (trimmed.startsWith('\\[') && trimmed.endsWith('\\]')) {
    return trimmed.slice(2, -2).trim();
  }
  return trimmed;
}
