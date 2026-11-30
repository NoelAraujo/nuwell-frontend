/**
 * parsing.js — utilitários de ESTRUTURA do texto LaTeX (parênteses e separação
 * de nível superior).
 *
 * Aqui morava o `parseLatex` — o pipeline legado de normalização + conversão por
 * regex (451 linhas), com os ajudantes que só ele usava. Ele foi APAGADO no
 * fecho do F4.5: a produção passou a converter pelo parser estruturado
 * (`src/lib/math/parse/`) através da costura (`toMathJsExpressionMigrating`), e o
 * que restava de `parseLatex` era alcançável apenas por testes.
 *
 * O que ficou são os três utilitários que o classificador, o validador e os
 * extratores já usavam — nada aqui é legado.
 */
export function isEnclosedInParens(str) {
  if (!str || typeof str !== 'string') return false;
  const s = str.trim();
  if (!s.startsWith('(') || !s.endsWith(')')) return false;
  let depth = 0;
  for (let i = 0; i < s.length; i += 1) {
    if (s[i] === '(') depth += 1;
    else if (s[i] === ')') {
      depth -= 1;
      if (depth === 0) return i === s.length - 1;
    }
  }
  return false;
}

export function readBalancedParens(source, startIndex = 0) {
  if (!source || typeof source !== 'string') return null;
  const openIdx = source.indexOf('(', startIndex);
  if (openIdx === -1) return null;

  let depth = 0;
  let content = '';
  for (let index = openIdx; index < source.length; index += 1) {
    const ch = source[index];
    if (ch === '(') {
      depth += 1;
      if (depth > 1) content += ch;
      continue;
    }
    if (ch === ')') {
      depth -= 1;
      if (depth === 0) return { content, startIndex: openIdx, endIndex: index };
      content += ch;
      continue;
    }
    content += ch;
  }
  return null;
}

export function splitTopLevel(s, char = ',') {
  const parts = [];
  let depth = 0;
  let current = [];
  for (const c of String(s || '')) {
    if (c === '(') depth += 1;
    else if (c === ')') depth -= 1;
    if (c === char && depth === 0) {
      parts.push(current.join(''));
      current = [];
    } else {
      current.push(c);
    }
  }
  parts.push(current.join(''));
  return parts.map((part) => part.trim());
}
