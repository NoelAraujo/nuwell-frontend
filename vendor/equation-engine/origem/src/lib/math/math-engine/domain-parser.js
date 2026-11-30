/**
 * domain-parser.js
 *
 * Módulo puro responsável por extrair e validar domínios e intervalos explícitos
 * (ex.: x in [0, 1], t in [-pi, pi]), fatiar linhas e anexar domínios a candidatos.
 *
 * Princípio Clean Code: SRP (Single Responsibility Principle) e funções puras.
 *
 * CONVERSÃO ESTRUTURADA (F4.5) — a linha é convertida pela costura
 * (`toMathJsExpressionMigrating`), que PREFERE o parser estruturado e cai no
 * fallback POR LINHA. Isso só foi possível depois de fechar os dois bloqueios que
 * a primeira tentativa (medida, F3.1d) tinha encontrado:
 *
 *   1. `normalizeExplicitDomainSource` trocava `\theta` pelo NOME `theta` e o
 *      parser de LaTeX lia as letras `t*h*e*t*a` (correto em LaTeX, errado nesse
 *      texto híbrido) — a rosa polar deixava de ser classificada. Hoje a
 *      normalização converte unicode para COMANDO (`θ` → `\theta`) e o parser
 *      aceita comando.
 *   2. o printer estruturado escreve a derivada como `diff(y,t,1)` enquanto os
 *      consumidores esperavam `dy/dt` — os extratores de EDO, de condição
 *      inicial e o validador passaram a ler a ESTRUTURA (F3.2d/F4.5).
 *
 * EXTRAÇÃO DE DOMÍNIO NA AST (F3.3) — as três notações de faixa saem da
 * ESTRUTURA, não de regex sobre o texto: `x \in [0, 1]` / `x in (0, 2\pi]`
 * (`detectIntervalDomains`), `0 <= x <= 2` (`detectInlineDomains`) e o
 * pertencimento SEM faixa (`t \in \mathbb{R}`, que não é domínio mas precisa sair
 * da linha — `\in` não tem forma mathjs e derrubava a conversão da linha toda).
 * Quem VALIDA os limites continua sendo o `parseExplicitDomain` (mathjs), com as
 * mesmas mensagens.
 *
 * O `legacy` do consumidor é passado EXPLICITAMENTE: o fallback é a linha CRUA
 * (`legacy: (raw) => raw`, a tolerância medida no F4.5).
 */

import { splitTopLevel } from './parsing.js';
import { toMathJsExpressionMigrating } from '../equationPipeline';
import { requireMath } from './runtime.js';
import { inferFreeVariables } from './variable-analyzer.js';
import {
  detectInlineDomainsFromLatex,
  detectIntervalDomainsFromLatex,
  detectUnboundedMembershipsFromLatex
} from '../parse/patterns.ts';

/**
 * Converte um trecho para o texto que os consumidores leem, sem passar pelo
 * `parseLatex`: a costura prefere o parser estruturado, cai na notação de
 * consumidor para o que o mathjs não tem e, se o PARSER não entender, devolve a
 * linha COMO VEIO (`legacy: (raw) => raw`).
 *
 * Medido para as duas classes que ainda chegam aqui (texto não matemático e
 * LaTeX incompleto): o desfecho é o mesmo de antes — nenhum candidato e a
 * validação continua dando a mensagem dela —, sem depender do módulo legado.
 */
export function convertToConsumerText(raw) {
  return String(
    toMathJsExpressionMigrating(String(raw ?? ''), {
      prefer: 'structured',
      legacy: (value) => String(value ?? '')
    }).expression || ''
  );
}

export function normalizeNumericBoundExpression(expr) {
  return String(expr || '').replace(/\b((?:\d+(?:\.\d+)?)|(?:\.\d+))\s*\*\s*e([+-]?\d+)\b/gi, '$1e$2');
}

export function domainsAreEquivalent(left, right) {
  if (!left || !right) return false;
  return left.variable === right.variable
    && left.lower === right.lower
    && left.upper === right.upper
    && left.lowerInclusive === right.lowerInclusive
    && left.upperInclusive === right.upperInclusive
    && left.lowerExpr === right.lowerExpr
    && left.upperExpr === right.upperExpr;
}

export function normalizeInputLine(line) {
  return String(line || '')
    .trim()
    // Aceita marcadores comuns de lista em slides (bullet, dash, star, lista numerada)
    .replace(/^(?:[-*\u2022]\s+|\d+[.)]\s+)/, '');
}

export function isConstraintOnlyLine(line) {
  const value = String(line || '').trim();
  if (!value) return false;
  if (/(^|[^!<>])=(?![=])/.test(value)) return false;
  return /(?:!=|<=|>=|<|>)/.test(value);
}

export function splitColonMathClauses(line) {
  if (!line || !line.includes(':')) return [line];
  const parts = line.split(':').map((p) => p.trim()).filter(Boolean);
  const result = [];
  for (const part of parts) {
    if (/=|'|\b(?:sin|cos|tan|exp|log|ln|sqrt)\b|[+\-*/^]/.test(part)) {
      result.push(part);
    }
  }
  return result.length > 0 ? result : [line];
}

export function expandParsedInputLines(rawInput) {
  const normalized = String(rawInput || '')
    .split(/\r?\n/)
    .map((line) => normalizeInputLine(line))
    .filter((line) => line.length > 0);

  const parsed = normalized.flatMap((line) => convertToConsumerText(line)
    .split(/\r?\n/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0));

  const hasAssignment = parsed.some((line) => /(^|[^!<>])=(?![=])/.test(line));
  if (!hasAssignment) return parsed;

  return parsed.filter((line) => !isConstraintOnlyLine(line));
}

export function normalizeDomainVariableName(value) {
  const raw = String(value || '').trim();
  // Já é um NOME simples (`x`, `theta`, `x_1`): a AST entrega o nome RESOLVIDO e
  // passá-lo de novo pelo conversor QUEBRARIA `theta` em `t*h*e*t*a` (o parser
  // desmembra letras). Comando (`\theta`) e unicode ainda passam pelo conversor.
  if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(raw)) return raw;

  const normalized = convertToConsumerText(raw).replace(/\s+/g, '').trim();
  if (normalized === 'theta') return 'theta';
  return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(normalized) ? normalized : null;
}

export function normalizeExplicitDomainSource(rawInput) {
  return String(rawInput || '')
    .replace(/\\left/g, '')
    .replace(/\\right/g, '')
    // Comando grego colado a uma função/letra (`\cos\theta`, `2\sin\varphi`)
    // PRECISA de separador antes de virar nome: sem ele o `\theta` funde no
    // token anterior (`\cos\theta` → `costheta`) e nenhum parse posterior
    // reconhece o símbolo — a esfera paramétrica virava `sinvarphicostheta` e o
    // renderizador não achava nenhum ponto real no domínio. O espaço entra ANTES
    // do backslash para não quebrar subscritos (`\theta_1` segue `theta_1`).
    // Unicode NÃO é convertido aqui: o TOKENIZER já o traduz para o comando (e
    // para o par `^`/`_` dos sobrescritos), com o span do caractere original.
    // Converter aqui era pior de duas formas: o comando colado ao vizinho virava
    // comando inexistente (`2πx` -> `2\pix`) e os spans deste texto deixariam de
    // casar com a linha de origem.
    .replace(/([a-zA-Z])\\(?=[a-zA-Z])/g, '$1 \\');
}

export function parseExplicitDomain(variable, openChar, closeChar, boundsText) {
  const math = requireMath();
  const normalizedVariable = normalizeDomainVariableName(variable);
  if (!normalizedVariable) {
    return {
      error: {
        reason: `Variavel de intervalo invalida em <b>${variable}</b>.`,
        suggestions: [
          { label: 'Variavel simples', code: 'y(x) = x, x in [0, 1]', desc: 'Use variaveis como x, y, t ou theta.' }
        ]
      }
    };
  }

  const bounds = splitTopLevel(boundsText, ',').map((part) => part.trim()).filter(Boolean);
  if (bounds.length !== 2) {
    return {
      error: {
        reason: `Intervalo explicito invalido para <b>${normalizedVariable}</b>. Use algo como <code>${normalizedVariable} in [0, 1]</code>.`,
        suggestions: [
          { label: 'Intervalo fechado', code: `${normalizedVariable} in [0, 1]`, desc: 'Informe limite inferior e superior separados por virgula.' },
          { label: 'Intervalo semiaberto', code: `${normalizedVariable} in (0, 2*pi]`, desc: 'Tambem aceitamos parenteses para extremos abertos.' }
        ]
      }
    };
  }

  const lowerExpr = normalizeNumericBoundExpression(convertToConsumerText(bounds[0]).trim());
  const upperExpr = normalizeNumericBoundExpression(convertToConsumerText(bounds[1]).trim());

  if (!lowerExpr || !upperExpr) {
    return {
      error: {
        reason: `Intervalo explicito invalido para <b>${normalizedVariable}</b>. Ambos os limites precisam estar preenchidos.`,
        suggestions: [
          { label: 'Exemplo valido', code: `${normalizedVariable} in [0, 2*pi]`, desc: 'Preencha os dois extremos do intervalo.' }
        ]
      }
    };
  }

  const lowerVars = inferFreeVariables(lowerExpr);
  const upperVars = inferFreeVariables(upperExpr);
  if (lowerVars.length > 0 || upperVars.length > 0) {
    return {
      error: {
        reason: `Os limites do intervalo de <b>${normalizedVariable}</b> precisam ser numericos.`,
        suggestions: [
          { label: 'Usar constantes conhecidas', code: `${normalizedVariable} in [0, 2*pi]`, desc: 'Use numeros ou constantes como pi.' }
        ]
      }
    };
  }

  let lowerValue;
  let upperValue;
  try {
    lowerValue = Number(math.evaluate(lowerExpr));
    upperValue = Number(math.evaluate(upperExpr));
  } catch {
    return {
      error: {
        reason: `Nao foi possivel avaliar numericamente o intervalo de <b>${normalizedVariable}</b>.`,
        suggestions: [
          { label: 'Intervalo simples', code: `${normalizedVariable} in [0, 1]`, desc: 'Use numeros ou constantes suportadas pelo parser.' }
        ]
      }
    };
  }

  if (!Number.isFinite(lowerValue) || !Number.isFinite(upperValue)) {
    return {
      error: {
        reason: `Os limites do intervalo de <b>${normalizedVariable}</b> precisam ser finitos.`,
        suggestions: [
          { label: 'Usar limites finitos', code: `${normalizedVariable} in [-5, 5]`, desc: 'Evite infinito ou expressoes nao numericas.' }
        ]
      }
    };
  }

  if (!(upperValue > lowerValue)) {
    return {
      error: {
        reason: `O intervalo de <b>${normalizedVariable}</b> precisa ser crescente.`,
        suggestions: [
          { label: 'Trocar extremos', code: `${normalizedVariable} in [${upperExpr}, ${lowerExpr}]`, desc: 'Inverta os limites para um intervalo crescente.' }
        ]
      }
    };
  }

  return {
    domain: {
      variable: normalizedVariable,
      lower: lowerValue,
      upper: upperValue,
      lowerExpr,
      upperExpr,
      lowerInclusive: openChar === '[',
      upperInclusive: closeChar === ']'
    }
  };
}

/**
 * Anda para trás a partir de `index` engolindo ESPAÇO e comandos de espaçamento
 * do LaTeX (`\ `, `\,`, `\;`, `\quad`, …).
 *
 * Sem isto o separador ficava pela metade quando a linha usava espaço de LaTeX:
 * `…\cos \varphi),\ 0\le \varphi \le \pi` removia a cláusula mas deixava o `,\`
 * (vírgula + barra) na linha — o `\` não é `,` nem espaço, então a caminhada
 * parava ali. O `,\` sozinho derrubava o parse estruturado e a linha caía no
 * legado (a esfera paramétrica era um dos casos medidos).
 */
function skipSpacingBackward(source, index) {
  let cursor = index;
  for (;;) {
    if (cursor > 0 && /\s/.test(source[cursor - 1])) {
      cursor -= 1;
      continue;
    }
    const quad = /\\(?:qquad|quad)$/.exec(source.slice(Math.max(0, cursor - 6), cursor));
    if (quad) {
      cursor -= quad[0].length;
      continue;
    }
    // `\,` / `\;` / `\:` / `\!` inteiros (dois caracteres).
    if (/^\\[,;:!]$/.test(source.slice(Math.max(0, cursor - 2), cursor))) {
      cursor -= 2;
      continue;
    }
    // A barra de `\ ` quando o espaço dela já foi consumido no passo anterior:
    // só vale se o que vem ANTES é separador/abertura/espaço (senão seria a
    // barra de um comando de verdade, como `\pi`).
    if (
      source[cursor - 1] === '\\' &&
      (cursor - 2 < 0 || /[,;(\[\s]/.test(source[cursor - 2]))
    ) {
      cursor -= 1;
      continue;
    }
    return cursor;
  }
}

/** Mesma ideia para a frente: espaço e comandos de espaçamento do LaTeX. */
function skipSpacingForward(source, index) {
  let cursor = index;
  for (;;) {
    if (cursor < source.length && /\s/.test(source[cursor])) {
      cursor += 1;
      continue;
    }
    const spacing = /^\\[,;:! ]|^\\(?:qquad|quad)\b/.exec(source.slice(cursor));
    if (spacing) {
      cursor += spacing[0].length;
      continue;
    }
    return cursor;
  }
}

/**
 * Alarga o span de uma cláusula de domínio para engolir o separador vizinho
 * (`y = x^2, 0 <= x <= 2` → remove `, 0 <= x <= 2`), incluindo o espaço de LaTeX
 * que venha junto (`,\ `). Devolve o par `{ start, end }` já ajustado.
 */
function expandClauseSpan(source, span) {
  let start = skipSpacingBackward(source, span.start);
  if (start > 0 && /[,;]/.test(source[start - 1])) {
    start = skipSpacingBackward(source, start - 1);
  }

  let end = skipSpacingForward(source, span.end);
  if (end < source.length && /[,;]/.test(source[end])) {
    end = skipSpacingForward(source, end + 1);
  }

  return { start, end };
}

/**
 * Converte uma faixa lida da AST (`0 <= x <= 2`) no objeto de domínio que o
 * resto do pipeline usa. Devolve `null` quando NÃO é domínio numérico — limites
 * com variável (`0 <= x <= y`), não numéricos ou não crescentes: nesses casos a
 * cláusula continua na linha, como sempre esteve.
 */
function numericComparisonDomain(inline) {
  const math = requireMath();
  const lowerExpr = normalizeNumericBoundExpression(inline.lowerExpr);
  const upperExpr = normalizeNumericBoundExpression(inline.upperExpr);

  if (inferFreeVariables(lowerExpr).length > 0 || inferFreeVariables(upperExpr).length > 0) {
    return null;
  }

  let lower;
  let upper;
  try {
    lower = Number(math.evaluate(lowerExpr));
    upper = Number(math.evaluate(upperExpr));
  } catch {
    return null;
  }

  if (!Number.isFinite(lower) || !Number.isFinite(upper) || !(upper > lower)) return null;

  return {
    variable: inline.variable,
    lower,
    upper,
    lowerExpr,
    upperExpr,
    lowerInclusive: true,
    upperInclusive: true
  };
}

export function extractExplicitDomainsFromLine(line) {
  const source = normalizeExplicitDomainSource(line);
  const spans = [];
  const domains = {};

  for (const interval of detectIntervalDomainsFromLatex(source)) {
    const parsedDomain = parseExplicitDomain(
      interval.variable,
      interval.openChar,
      interval.closeChar,
      `${interval.lowerExpr}, ${interval.upperExpr}`
    );
    if (parsedDomain.error) return parsedDomain;
    const existingInLine = domains[parsedDomain.domain.variable];
    if (existingInLine && !domainsAreEquivalent(existingInLine, parsedDomain.domain)) {
      return {
        error: {
          reason: `Foram informados dominios conflitantes para <b>${parsedDomain.domain.variable}</b>.`,
          suggestions: [
            { label: 'Manter um unico dominio', code: `${parsedDomain.domain.variable} in [0, 1]`, desc: 'Remova o intervalo duplicado ou unifique os limites.' }
          ]
        }
      };
    }
    domains[parsedDomain.domain.variable] = parsedDomain.domain;

    // O separador vizinho (`, `, `,\ `, `; `) sai junto — a MESMA regra da
    // cláusula por comparação (`expandClauseSpan`): deixar a vírgula para trás
    // (`y = x^2,`) obrigava o legado a tolerar lixo.
    spans.push(expandClauseSpan(source, interval.span));
  }

  // ── Pertencimento SEM FAIXA: `t \in \mathbb{R}` ──
  //
  // Não vira domínio (não tem limites), mas a cláusula sai da linha: o printer
  // não representa `\in` como expressão mathjs, e deixá-la ali derrubava a
  // conversão da linha inteira (o validador recusava `\mathbf{r}(t)` como
  // "assinatura de função inválida" e a reta 3D deixava de ser plotável).
  for (const span of detectUnboundedMembershipsFromLatex(source)) {
    spans.push(expandClauseSpan(source, span));
  }

  // ── Faixa em NOTAÇÃO DE COMPARAÇÃO: `y = x^2, 0 <= x <= 2` ──
  //
  // O legado DESCARTava essa cláusula (o `parseLatex` a jogava fora) e o solver
  // da superfície nunca via a faixa: o domínio informado era silenciosamente
  // trocado pelo range automático. Depois da virada a cláusula colada ainda
  // custava o CANDIDATO (`z = x^2+y^2, 0 <= x <= 1, 0 <= y <= 2` deixava de ser
  // superfície). A leitura vem da AST (`detectInlineDomains`), então a faixa é
  // respeitada E o trecho é removido da linha antes da conversão.
  for (const inline of detectInlineDomainsFromLatex(source)) {
    const domain = numericComparisonDomain(inline);
    if (!domain) continue;

    const existingInLine = domains[domain.variable];
    if (existingInLine && !domainsAreEquivalent(existingInLine, domain)) {
      return {
        error: {
          reason: `Foram informados dominios conflitantes para <b>${domain.variable}</b>.`,
          suggestions: [
            { label: 'Manter um unico dominio', code: `${domain.variable} in [0, 1]`, desc: 'Remova o intervalo duplicado ou unifique os limites.' }
          ]
        }
      };
    }
    domains[domain.variable] = domain;

    for (const inlineSpan of inline.spans) spans.push(expandClauseSpan(source, inlineSpan));
  }

  if (spans.length === 0) {
    return { expressionLine: source.trim(), domains };
  }

  const orderedSpans = spans.sort((left, right) => left.start - right.start);
  let cursor = 0;
  let expressionLine = '';
  for (const span of orderedSpans) {
    expressionLine += source.slice(cursor, span.start);
    cursor = span.end;
  }
  expressionLine += source.slice(cursor);
  expressionLine = expressionLine
    .replace(/\s{2,}/g, ' ')
    .replace(/^\s*[,;]\s*/, '')
    .replace(/\s*[,;]\s*$/, '')
    .trim();

  return { expressionLine, domains };
}

/**
 * Separa LINHAS de uma linha de slide. São separadores:
 *
 *   - `\\` (quebra de linha do LaTeX);
 *   - `, \quad` / `; \qquad` — como o pipeline legado (`parseLatex`), que assim
 *     separava a equação da definição de apoio (`z = \frac{\sin(r)}{r},
 *     \quad r = \sqrt{x^2+y^2}`) e as condições iniciais.
 *
 * Só valem em NÍVEL DE TOPO: um `\\` dentro de `\begin{pmatrix}` é separador de
 * LINHA DA MATRIZ e um `, \quad` dentro de `\begin{cases}` é separador de
 * célula — quebrar a linha ali destruía o ambiente (a matriz virava
 * `begin(pmatrix)1&2` + `3&4end(pmatrix)`).
 */
export function splitStatementLines(line) {
  const parts = [];
  let current = '';
  let depth = 0;
  let environments = 0;
  let index = 0;

  while (index < line.length) {
    const rest = line.slice(index);
    if (rest.startsWith('\\begin{')) environments += 1;
    else if (rest.startsWith('\\end{')) environments = Math.max(0, environments - 1);

    const char = line[index];
    if (char === '(' || char === '[' || char === '{') depth += 1;
    else if (char === ')' || char === ']' || char === '}') depth = Math.max(0, depth - 1);

    const topLevel = depth === 0 && environments === 0;

    if (topLevel && char === '\\' && line[index + 1] === '\\') {
      parts.push(current);
      current = '';
      index += 2;
      continue;
    }

    if (topLevel && (char === ',' || char === ';')) {
      const spacing = rest.slice(1).match(/^\s*\\(?:qquad|quad)\b/);
      if (spacing) {
        parts.push(current);
        current = '';
        index += 1 + spacing[0].length;
        continue;
      }
    }

    current += char;
    index += 1;
  }

  parts.push(current);
  return parts;
}

function toMathJsLineParts(line) {
  return splitStatementLines(String(line || ''))
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

/**
 * Relato de UMA conversão de linha, para medir a cobertura do parser
 * estruturado. Ainda usado pelo portão do F4.5 (ver
 * `__quality__/structured-coverage.test.ts`), mas com outro significado depois do
 * fecho da fatura: o fallback já não é o `parseLatex` (apagado) e sim a decisão de
 * tolerância (linha crua, ou o legado que o consumidor declarar). O relato segue
 * dizendo QUAIS classes de notação não têm conversão estruturada.
 */
export function extractStructuredInput(rawInput, options = {}) {
  const reportConversion =
    typeof options.onConversion === 'function' ? options.onConversion : null;
  const normalized = String(rawInput || '')
    .split(/\r?\n/)
    .map((line) => normalizeInputLine(line))
    .filter((line) => line.length > 0);

  const explicitDomains = {};
  const expressionLines = [];

  for (const line of normalized) {
    const extracted = extractExplicitDomainsFromLine(line);
    if (extracted.error) {
      return { lines: [], domains: {}, error: extracted.error };
    }
    for (const [variable, domain] of Object.entries(extracted.domains)) {
      const existingDomain = explicitDomains[variable];
      if (existingDomain && !domainsAreEquivalent(existingDomain, domain)) {
        return {
          lines: [],
          domains: {},
          error: {
            reason: `Foram informados dominios conflitantes para <b>${variable}</b>.`,
            suggestions: [
              { label: 'Manter um unico dominio', code: `${variable} in [0, 1]`, desc: 'Escolha apenas um intervalo por variavel.' }
            ]
          }
        };
      }
      explicitDomains[variable] = domain;
    }
    if (extracted.expressionLine) expressionLines.push(extracted.expressionLine);
  }

  const parsed = expressionLines
    .flatMap((line) => splitColonMathClauses(line))
    .flatMap((line) =>
      toMathJsLineParts(line)
        .map((part) => {
          const converted = toMathJsExpressionMigrating(part, {
            prefer: 'structured',
            // Tolerância sem legado: se o parser não entende, a linha segue CRUA
            // (mesmo desfecho medido: nenhum candidato, validação com a mensagem
            // dela). Ver a fatura do F4.5 no plano.
            legacy: (raw) => String(raw ?? '')
          });
          if (reportConversion) {
            reportConversion({
              part,
              mode: converted.mode,
              fallbackReason: converted.fallbackReason
            });
          }
          return String(converted.expression || '');
        })
        .flatMap((converted) =>
          converted
            .split(/\r?\n/)
            .flatMap((piece) => splitColonMathClauses(piece.trim()))
            .filter((piece) => piece.length > 0)
        )
    );

  const hasAssignment = parsed.some((line) => /(^|[^!<>])=(?![=])/.test(line));
  const lines = hasAssignment ? parsed.filter((line) => !isConstraintOnlyLine(line)) : parsed;
  return { lines, domains: explicitDomains, error: null };
}

export function attachExplicitDomains(candidates, explicitDomains) {
  if (!Array.isArray(candidates) || candidates.length === 0) return candidates;
  if (!explicitDomains || Object.keys(explicitDomains).length === 0) return candidates;

  return candidates.map((candidate) => {
    if (!candidate || typeof candidate !== 'object') return candidate;
    const nextCandidate = { ...candidate };

    if (candidate.indepVar && explicitDomains[candidate.indepVar]) {
      nextCandidate.domain = explicitDomains[candidate.indepVar];
    }

    if (Array.isArray(candidate.vars)) {
      // O formato do domínio é definido por QUEM CONSOME o candidato, não por
      // este anexador: `surface_3d` lê `domains[var].lower` (objeto) e a
      // superfície paramétrica lê `domains[var][0]` (par `[min, max]`). Quando o
      // candidato já declara a forma em PAR, o domínio explícito é convertido em
      // vez de sobrescrever a forma — antes o objeto entrava no lugar do par e o
      // plot recebia `undefined` nos dois extremos.
      const domains = { ...(candidate.domains ?? {}) };
      for (const variable of candidate.vars) {
        const explicitDomain = explicitDomains[variable];
        if (!explicitDomain) continue;
        domains[variable] = Array.isArray(domains[variable])
          ? [explicitDomain.lower, explicitDomain.upper]
          : explicitDomain;
      }
      if (Object.keys(domains).length > 0) nextCandidate.domains = domains;
    }

    return nextCandidate;
  });
}
