/**
 * equation-validator-core.js
 *
 * Módulo puro responsável pela validação sintática e semântica de equações LaTeX / texto,
 * verificação de completude, variáveis independentes/dependentes e geração de sugestões
 * de correção didáticas para o usuário.
 *
 * Princípio Clean Code: Funções especializadas, semânticas e puras (SRP).
 */

import { requireMath } from './runtime.js';
import { splitTopLevel } from './parsing.js';
import {
  detectLinearConstraintFromLatex,
  detectParametricFromLatex,
  detectParametricSurfaceFromLatex,
  detectParametricVectorLineFromLatex
} from '../parse/patterns';
import { tryResolveImplicit3DQuadric, tryResolveImplicit2DConic } from './implicit-quadric-solver.js';
import { tryResolveParametricSurface3D } from './solvers/parametric-surface-solver.js';
import { tryResolveParametricVectorLine } from './solvers/parametric-line-solver.js';
import { tryResolveLinearConstraint } from './solvers/linear-constraint-solver.js';
import { isArbitraryConstant, inferFreeVariables } from './variable-analyzer.js';
import { unwrapRedundantOuterParens } from '../parse/latex-format.ts';
import { extractStructuredInput, normalizeNumericBoundExpression } from './domain-parser.js';

function evaluateScoped(compiled, scope) {
  return compiled.evaluate(scope);
}

const FUNCS = new Set([
  'sin', 'cos', 'tan', 'log', 'exp', 'sqrt', 'abs', 'ln', 'sec', 'csc', 'cot',
  'asin', 'acos', 'atan', 'pi', 'e', 'i'
]);

export function expandVars(expr) {
  const tokens = expr.match(/[a-zA-Z][a-zA-Z0-9_]*/g) || [];
  const vars = new Set();
  for (const tok of tokens) {
    if (FUNCS.has(tok.toLowerCase())) continue;
    if (tok.length === 1) {
      vars.add(tok);
      continue;
    }
    const after = expr.slice(expr.indexOf(tok) + tok.length).trimStart();
    if (after.startsWith('(')) continue;
    // Nomes de variáveis multicaracteres são mantidos inteiros (ex.: 'theta')
    if (/^[a-zA-Z_]\w*$/.test(tok)) {
      vars.add(tok);
    }
  }
  return [...vars];
}

export function isNonTrivialMathExpression(expr) {
  return /[\(\)\+\-\*\/\^]/.test(expr) || /\b(?:sin|cos|tan|log|exp|sqrt|abs)\b/i.test(expr);
}

export function isReservedMatrixOperatorExpression(rawInput, parsedInput = '') {
  const raw = String(rawInput || '');
  const parsed = String(parsedInput || raw).trim();
  if (!parsed) return false;

  const hasExplicitMatrix = /\\begin\{(?:bmatrix|pmatrix|matrix|Bmatrix|vmatrix|Vmatrix|array)\}/.test(raw);
  if (hasExplicitMatrix) return false;

  return /(?:\\det\b|\bdet\s*\()/.test(raw) || /\bdet\s*\(/.test(parsed);
}

/**
 * O texto usa a notação do pipeline LEGADO (`int(...)`, `sum_(...)`,
 * `lim_(...)`)? Essas formas o mathjs não lê por construção, então uma falha de
 * `math.parse` nelas não significa entrada inválida.
 */
const LEGACY_NOTATION = /(?:^|[^a-zA-Z_])(?:int|integral)\s*\(|(?:sum|prod|lim)_/;

/**
 * Texto com LISTA/tupla/conjunto (vírgula, ponto e vírgula, chaves) ou quebra de
 * linha: o mathjs não lê isso como uma expressão só, mas essas formas têm
 * detector próprio aqui no pipeline (vetor, restrição, paramétrica, ambientes).
 */
const STRUCTURED_TEXT = /[,;{}]|\\\\/;

/**
 * A expressão é legível pelo mathjs (ou usa a notação do legado)?
 *
 * Existe para pegar OPERADOR ÓRFÃO: `y = \cdot x` vira `y=*x` no pipeline
 * legado, o mathjs responde "Value expected" e, sem esta checagem, o validador
 * deixava passar (o atalho de função explícita só olhava quantas variáveis o
 * lado direito tinha) — o overlay tentava plotar `*x` e saía vazio.
 */
function isReadableExpression(expr, math) {
  const text = String(expr || '').trim();
  if (!text) return true;
  if (LEGACY_NOTATION.test(text) || STRUCTURED_TEXT.test(text)) return true;
  try {
    math.parse(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Rejeição padrão de lado inválido — a mesma mensagem que o validador já usava
 * nas checagens de lado.
 */
function invalidSide(combined, side) {
  const where = side === 'left' ? 'Lado esquerdo' : side === 'right' ? 'Lado direito' : 'Entrada';
  return {
    reason: `${where} invalido em <b>${combined}</b>.`,
    suggestions: [
      { label: 'Exemplo valido', code: 'y = sin(x)*cos(y)', desc: 'Use uma expressao matematica bem formada.' }
    ]
  };
}

export function validateEquation(rawInput) {
  const math = requireMath();
  const structuredInput = extractStructuredInput(rawInput);
  if (structuredInput.error) return structuredInput.error;

  // A paramétrica por vírgulas (`x = \cos(t), y = \sin(t)`) é reconhecida na
  // AST. Sem esta guarda o validador a rejeita como "equação implícita" (vê
  // variáveis nos dois lados) e o classificador nunca chega a vê-la.
  if (detectParametricFromLatex(String(rawInput || ''))) return null;
  const lines = structuredInput.lines;
  if (lines.length === 0) return null;
  const parsed = lines;
  let combined = parsed[0];
  if (!combined) return null;
  combined = unwrapRedundantOuterParens(combined);

  // Operador órfão (F0.5): `y = \cdot x` → `y = * x`. Vale para os dois lados e
  // roda ANTES dos atalhos, porque um deles (`lhs` de uma letra + um lado direito
  // com 1 variável) aceitava a entrada sem nunca validar a expressão.
  // Notação do legado (`sum_{k=1}^(4)…`): o `=` DENTRO do subscrito quebraria o
  // split em lados, e essas entradas têm detector próprio. Fora desse caso, os
  // dois lados têm de ser expressões que o mathjs lê.
  if (!LEGACY_NOTATION.test(combined)) {
    // `<=`/`>=`/`==`/`!=` não são a relação da equação: sem os lookarounds,
    // `2*x_1+x_2<= 40` virava os lados `2*x_1+x_2<` e ` 40`.
    const sides = combined.split(/(?<![<>!=])=(?!=)/);
    if (sides.length === 2) {
      const [lhsSide, rhsSide] = sides.map((value) => value.trim());
      if (!isReadableExpression(lhsSide, math)) return invalidSide(combined, 'left');
      if (!isReadableExpression(rhsSide, math)) return invalidSide(combined, 'right');
    } else if (!isReadableExpression(combined, math)) {
      return invalidSide(combined, null);
    }
  }

  const integralRaw = combined.match(/^(?:int|integral|∫)\s*\((.+)\)$/i);
  if (integralRaw) {
    const parts = splitTopLevel(integralRaw[1], ',');
    if (parts.length !== 2 && parts.length !== 4) {
      return {
        reason: `Integral <b>${combined}</b> com formato invalido. Use <code>int(expr, var)</code> ou <code>int(expr, var, a, b)</code>.`,
        suggestions: [
          { label: 'Integral indefinida', code: 'int(sin(x), x)', desc: 'Informe apenas integrando e variavel.' },
          { label: 'Integral definida', code: 'int(sin(x), x, 0, pi)', desc: 'Informe integrando, variavel e limites numericos.' }
        ]
      };
    }

    const expr = parts[0].trim();
    const indepVar = parts[1].trim();
    if (!expr) {
      return {
        reason: `Integral <b>${combined}</b> sem integrando valido.`,
        suggestions: [
          { label: 'Integral valida', code: 'int(sin(x), x, 0, pi)', desc: 'Forneca uma expressao antes da variavel de integracao.' }
        ]
      };
    }

    try {
      math.parse(expr);
    } catch {
      return {
        reason: `Integrando invalido em <b>${combined}</b>.`,
        suggestions: [
          { label: 'Integral valida', code: 'int(sin(x), x, 0, pi)', desc: 'Use uma expressao matematica bem formada.' }
        ]
      };
    }

    const exprVars = inferFreeVariables(expr);
    const invalidExprVars = exprVars.filter((value) => value !== indepVar);
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(indepVar)) {
      return {
        reason: `Variavel de integracao invalida em <b>${combined}</b>.`,
        suggestions: [
          { label: 'Usar variavel simples', code: 'int(sin(x), x, 0, pi)', desc: 'Prefira x, t, y ou nome simples.' }
        ]
      };
    }

    if (invalidExprVars.length > 0) {
      return {
        reason: `O integrando <b>${expr}</b> depende de <b>${invalidExprVars.join(', ')}</b>, mas a integral foi declarada em <b>${indepVar}</b>.`,
        suggestions: [
          { label: 'Trocar variavel de integracao', code: `int(${expr}, ${invalidExprVars[0]})`, desc: 'Use a variavel realmente presente no integrando.' },
          { label: 'Integral definida correta', code: `int(${expr}, ${invalidExprVars[0]}, 0, 1)`, desc: 'Se quiser area definida, mantenha a mesma variavel do integrando.' }
        ]
      };
    }

    if (parts.length === 4) {
      const lowerExpr = normalizeNumericBoundExpression(parts[2].trim());
      const upperExpr = normalizeNumericBoundExpression(parts[3].trim());
      const lowerVars = inferFreeVariables(lowerExpr);
      const upperVars = inferFreeVariables(upperExpr);
      if (lowerVars.length > 0 || upperVars.length > 0) {
        return {
          reason: `Os limites da integral definida <b>${combined}</b> precisam ser numericos.`,
          suggestions: [
            { label: 'Usar limites numericos', code: `int(${expr}, ${indepVar}, 0, 1)`, desc: 'Substitua os limites simbolicos por numeros.' }
          ]
        };
      }

      let lowerVal;
      let upperVal;
      try {
        lowerVal = Number(math.evaluate(lowerExpr));
        upperVal = Number(math.evaluate(upperExpr));
      } catch {
        return {
          reason: `Os limites da integral definida <b>${combined}</b> nao puderam ser avaliados numericamente.`,
          suggestions: [
            { label: 'Usar limites simples', code: `int(${expr}, ${indepVar}, 0, 1)`, desc: 'Use numeros ou constantes reconhecidas.' }
          ]
        };
      }

      if (upperVal < lowerVal) {
        return {
          reason: `O limite inferior nao pode ser maior que o superior em <b>${combined}</b>.`,
          suggestions: [
            { label: 'Trocar limites', code: `int(${expr}, ${indepVar}, ${upperExpr}, ${lowerExpr})`, desc: 'Inverta os limites para um intervalo crescente.' }
          ]
        };
      }
    }

    return null;
  }

  if (combined.includes('=')) {
    // Split CRU (o `=` de `<=` também separa aqui). Não vale usar os lookarounds
    // da checagem de operador órfão: numa INEQUAÇÃO (`2*x_1+x_2<= 40`) eles
    // devolveriam um lado só e a entrada viraria "Equacao incompleta". A
    // assinatura estruturada (`PI*(x_1, x_2)=…<=40`) é resolvida pelos
    // detectores da AST, que rodam antes destas checagens.
    const [lhsCheck, rhsCheck] = combined.split('=', 2).map((value) => value.trim());
    if (!lhsCheck || !rhsCheck) {
      return {
        reason: `Equacao incompleta: <b>${combined}</b>.`,
        suggestions: [
          { label: 'Funcao 2D', code: 'y(x) = sin(x)', desc: 'Declare os dois lados da equacao.' },
          { label: 'EDO 1a ordem', code: 'dy/dx = x - y', desc: 'Forneca um lado direito valido.' }
        ]
      };
    }

    // A notação ESTRUTURADA de derivada (`diff(x,t,2) + …`) tem parênteses e não
    // é assinatura de função: o terceiro argumento é a ORDEM. Esta checagem roda
    // ANTES do atalho de EDO, então a isenção precisa estar aqui.
    const hasDerivativeCall = /(?:^|[^a-zA-Z_])diff\s*\(/.test(lhsCheck);

    // Uma EDO não-linear tem derivada (notação `y'`/`y''`) E uma função comum
    // no MESMO lado (`\sin(y)`, `(1-y^2)y'`) — isso também tem parênteses e
    // reprovava aqui ANTES da isenção de EDO lá embaixo (linha ~294) rodar,
    // então o pêndulo/Van der Pol nunca chegavam a ser classificados como EDO.
    const isOdeNotation = /[a-zA-Z_]+'/.test(combined) || /\\frac\s*\{d/.test(lines[0]);

    // O `*` opcional cobre a assinatura na forma ESTRUTURADA do prefixo
    // funcional: `\pi(x_1, x_2) = …` chega como `PI*(x_1, x_2)` (pi é CONSTANTE
    // para o parser, então `pi(...)` é PRODUTO). Sem ele a restrição nomeada era
    // recusada com "Assinatura de funcao invalida" na virada do F4.5.
    if (
      !hasDerivativeCall &&
      !isOdeNotation &&
      (lhsCheck.includes('(') || lhsCheck.includes(')')) &&
      !/^[a-zA-Z_][a-zA-Z0-9_]*\s*\*?\s*\([^()]+\)$/.test(lhsCheck)
    ) {
      if (!tryResolveImplicit3DQuadric(combined) && !tryResolveImplicit2DConic(combined)) {
        return {
          reason: `Assinatura de funcao invalida em <b>${lhsCheck}</b>.`,
          suggestions: [
            { label: 'Funcao 2D valida', code: 'f(x) = x^2', desc: 'Use nome e parametros sem parenteses vazios.' },
            { label: 'Superficie valida', code: 'z(x,y) = x^2 + y^2', desc: 'Declare variaveis separadas por virgula.' }
          ]
        };
      }
    }
  }

  if (/\\frac\s*\{d/.test(lines[0])) return null;
  if (/[a-zA-Z_]+'/.test(combined)) return null;
  if (/\bd[a-zA-Z]\s*\/\s*d[a-zA-Z]/.test(combined)) return null;
  if (/d\^?2\*?\s*[a-zA-Z_][a-zA-Z0-9_]*\s*\/\s*d[a-zA-Z_][a-zA-Z0-9_]*\^?2/i.test(combined)) return null;
  // Mesma decisão para a notação ESTRUTURADA da derivada (`diff(y,t,1)`,
  // `diff(y,t,2)`), que é como o parser novo imprime `\frac{dy}{dt}`.
  if (/(?:^|[^a-zA-Z_])diff\s*\(/.test(combined)) return null;
  if (/\(\s*\(\s*d[a-zA-Z]\s*\)\s*\/\s*\(\s*d[a-zA-Z]/.test(combined)) return null;

  const pdeMatch = combined.match(/^([a-zA-Z]+)_t\s*=\s*(.+)$/);
  if (pdeMatch && !/^[a-zA-Z]+_tt\s*=/.test(combined)) {
    const depVar = pdeMatch[1];
    const rhs = pdeMatch[2].trim();
    const coeffPatterns = [
      new RegExp(`^(.+)\\*\\s*${depVar}_xx$`),
      new RegExp(`^${depVar}_xx\\s*\\*\\s*(.+)$`),
      new RegExp(`^${depVar}_xx$`)
    ];

    let alphaExpr = null;
    for (const pattern of coeffPatterns) {
      const match = rhs.match(pattern);
      if (match) {
        alphaExpr = match[1] ? match[1].trim() : '1';
        break;
      }
    }

    if (alphaExpr === null) {
      return {
        reason: `A EDP <b>${combined}</b> precisa estar no formato <code>${depVar}_t = α*${depVar}_xx</code>, sem termos extras.`,
        suggestions: [
          { label: 'Difusao simples', code: `${depVar}_t = 1*${depVar}_xx`, desc: 'Use apenas coeficiente vezes derivada segunda espacial.' }
        ]
      };
    }

    const alphaVars = inferFreeVariables(alphaExpr);
    const invalidAlphaVars = alphaVars.filter((value) => value !== 'x' && value !== 't');
    if (invalidAlphaVars.length > 0) {
      return {
        reason: `O coeficiente de difusao <b>${alphaExpr}</b> usa variaveis nao suportadas: <b>${invalidAlphaVars.join(', ')}</b>.`,
        suggestions: [
          { label: 'Usar x e t', code: `${depVar}_t = (1+t)*${depVar}_xx`, desc: 'Coeficientes variaveis podem depender apenas de x e/ou t.' },
          { label: 'Usar constante', code: `${depVar}_t = 1*${depVar}_xx`, desc: 'Se nao precisar variar no espaco/tempo, use coeficiente numerico.' }
        ]
      };
    }

    try {
      const compiledAlpha = math.parse(alphaExpr).compile();
      const samplePoints = [
        { x: 0, t: 0 },
        { x: 1, t: 0 },
        { x: 1, t: 1 },
        { x: 2, t: 1 }
      ];
      let maxAlpha = -Infinity;
      for (const point of samplePoints) {
        const value = Number(evaluateScoped(compiledAlpha, point));
        if (!Number.isFinite(value)) throw new Error('coeficiente nao numerico');
        if (value < 0) {
          return {
            reason: `O coeficiente de difusao <b>${alphaExpr}</b> produz valor negativo. O solver aceita apenas difusao nao negativa.`,
            suggestions: [
              { label: 'Coeficiente positivo', code: `${depVar}_t = abs(${alphaExpr})*${depVar}_xx`, desc: 'Garanta difusividade nao negativa.' },
              { label: 'Coeficiente constante', code: `${depVar}_t = 1*${depVar}_xx`, desc: 'Use um valor fixo positivo.' }
            ]
          };
        }
        maxAlpha = Math.max(maxAlpha, value);
      }
      if (!(maxAlpha > 0)) {
        return {
          reason: `O coeficiente de difusao <b>${alphaExpr}</b> precisa ser positivo em pelo menos parte do dominio.`,
          suggestions: [
            { label: 'Coeficiente positivo', code: `${depVar}_t = (1+x)*${depVar}_xx`, desc: 'Use um coeficiente estritamente positivo.' }
          ]
        };
      }
    } catch {
      return {
        reason: `Nao foi possivel avaliar o coeficiente de difusao <b>${alphaExpr}</b>.`,
        suggestions: [
          { label: 'Coeficiente explicito', code: `${depVar}_t = (1+t)*${depVar}_xx`, desc: 'Use expressao numerica dependente apenas de x e t.' },
          { label: 'Coeficiente constante', code: `${depVar}_t = 1*${depVar}_xx`, desc: 'Use um numero se nao precisar de variacao.' }
        ]
      };
    }

    return null;
  }

  if (lines.length >= 2) {
    const equations = parsed.map((line) => line.split('=', 2).map((part) => part.trim()));

    const signatures = equations.map(([lhs]) => lhs.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\(([a-zA-Z_][a-zA-Z0-9_]*)\)$/));
    const hasAllParametricSignatures = signatures.every((sig) => !!sig);

    if (hasAllParametricSignatures) {
      const indepVars = [...new Set(signatures.map((sig) => sig[2]))];
      if (indepVars.length === 1 && (signatures.length === 2 || signatures.length === 3)) {
        return null;
      }
    }

    // Se não for um sistema paramétrico estrito, aceitar se pelo menos uma linha individual for válida
    const hasAnyValidLine = parsed.some((line) => {
      if (!line.includes('=')) return false;
      const subRes = validateEquation(line);
      return subRes === null;
    });
    if (hasAnyValidLine) return null;

    if (signatures.some(Boolean)) {
      return {
        reason: 'Assinatura parametrica invalida. Use algo como <code>x(t)</code>, <code>y(t)</code>, <code>z(t)</code>.',
        suggestions: [
          { label: 'Parametrica 2D', code: 'x(t)=cos(t)\ny(t)=sin(t)', desc: 'Todas as linhas devem usar a mesma variavel.' }
        ]
      };
    }

    return null;
  }

  if (/^[a-zA-Z_]+\s*\([^)]+\)\s*=\s*\(/.test(combined)) return null;

  if (/[a-zA-Z]+_tt\s*=/.test(combined)) {
    const match = combined.match(/([a-zA-Z]+)_tt\s*=\s*(.+)/);
    const dep = match ? match[1] : 'u';
    return {
      reason: `Equacao de onda <b>${combined}</b> — derivada temporal de 2a ordem (<code>_tt</code>) nao suportada. O engine suporta apenas EDPs do tipo difusao (<code>u_t = α·u_xx</code>).`,
      suggestions: [
        { label: 'Equacao do calor', code: `${dep}_t = 1 * ${dep}_xx`, desc: 'Difusao 1D — plota evolucao temporal.' },
        { label: 'Modo normal (curva 2D)', code: 'y(x) = sin(x)', desc: 'Perfil espacial de um modo normal.' }
      ]
    };
  }

  if (/[a-zA-Z]+_xx/.test(combined) && /[a-zA-Z]+_yy/.test(combined)) {
    return {
      reason: `Equacao de Laplace/Poisson <b>${combined}</b> — solver 2D em malha espacial nao suportado.`,
      suggestions: [
        { label: 'Equacao do calor 1D', code: 'u_t = 1 * u_xx', desc: 'Difusao 1D suportada.' },
        { label: 'Curva 2D', code: 'y(x) = sin(x)', desc: 'Plota perfil espacial.' }
      ]
    };
  }

  if (!combined.includes('=')) {
    try {
      math.parse(combined);
    } catch {
      return {
        reason: `Entrada <b>${combined}</b> nao forma uma expressao matematica plotavel.`,
        suggestions: [
          { label: 'Funcao 2D', code: 'y(x) = sin(x)', desc: 'Declare explicitamente a variavel dependente.' }
        ]
      };
    }

    const freeVars = inferFreeVariables(combined);
    if (freeVars.length === 1 && isNonTrivialMathExpression(combined)) return null;

    return {
      reason: `Entrada <b>${combined}</b> e ambigua para plot automatico.`,
      suggestions: [
        { label: 'Funcao 2D', code: 'y(x) = sin(x)', desc: 'Use assinatura explicita.' },
        { label: 'Integral', code: 'int(sin(x), x, 0, pi)', desc: 'Para integrais, declare a variavel de integracao.' }
      ]
    };
  }

  const [lhsRaw, rhsRaw] = combined.split('=', 2).map((value) => value.trim());
  if (lhsRaw === 'z') {
    if (!rhsRaw) {
      return {
        reason: 'Definicao de superficie incompleta. Use <code>z = f(x, y)</code>.',
        suggestions: [
          { label: 'Paraboloide', code: 'z = x^2 + y^2', desc: 'Superficie explicita em 3D.' }
        ]
      };
    }

    const plusMinusSurface = rhsRaw.match(/^\+\-\s*(.+)$/);
    if (plusMinusSurface) {
      const baseExpr = plusMinusSurface[1].trim();
      try {
        math.parse(baseExpr);
      } catch {
        return {
          reason: `Lado direito invalido em <b>${combined}</b>.`,
          suggestions: [
            { label: 'Exemplo valido', code: 'z = \\pm sqrt(x^2 + y^2)', desc: 'Use uma expressao matematica bem formada apos o \\pm.' }
          ]
        };
      }

      const rhsVarsPm = expandVars(baseExpr);
      if (rhsVarsPm.length <= 2) return null;

      return {
        reason: `Superficie <b>${combined}</b> usa ${rhsVarsPm.length} variaveis independentes (${rhsVarsPm.join(', ')}). O engine suporta no maximo 2 para z = f(x,y).`,
        suggestions: [
          { label: 'Reduzir para 2 variaveis', code: `z = \\pm ${baseExpr.replace(new RegExp(`\\b${rhsVarsPm[2]}\\b`, 'g'), '1')}`, desc: `Fixe ${rhsVarsPm[2]} = 1 para projetar a superficie.` }
        ]
      };
    }

    try {
      math.parse(rhsRaw);
    } catch {
      return {
        reason: `Lado direito invalido em <b>${combined}</b>.`,
        suggestions: [
          { label: 'Exemplo valido', code: 'z = sin(x)*cos(y)', desc: 'Use uma expressao matematica bem formada.' }
        ]
      };
    }

    const rhsVars = expandVars(rhsRaw);
    if (rhsVars.length <= 2) return null;

    return {
      reason: `Superficie <b>${combined}</b> usa ${rhsVars.length} variaveis independentes (${rhsVars.join(', ')}). O engine suporta no maximo 2 para z = f(x,y).`,
      suggestions: [
        { label: 'Reduzir para 2 variaveis', code: `z = ${rhsRaw.replace(new RegExp(`\\b${rhsVars[2]}\\b`, 'g'), '1')}`, desc: `Fixe ${rhsVars[2]} = 1 para projetar a superficie.` }
      ]
    };
  }

  const explicitFunc = lhsRaw.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]+)\)$/);
  if (explicitFunc) {
    const varsList = splitTopLevel(explicitFunc[2], ',').map((value) => value.trim()).filter(Boolean);
    const rhsTuple = rhsRaw.startsWith('(') && rhsRaw.endsWith(')') ? splitTopLevel(rhsRaw.slice(1, -1), ',') : null;
    if (varsList.length === 0 || varsList.some((value) => !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(value))) {
      return {
        reason: `Assinatura de funcao invalida em <b>${lhsRaw}</b>.`,
        suggestions: [
          { label: 'Funcao valida', code: 'f(x) = x^2', desc: 'Use parametros nao vazios.' }
        ]
      };
    }
    if (rhsTuple) {
      if ((rhsTuple.length === 2 && varsList.length === 2) || (rhsTuple.length === 3 && varsList.length === 3)) return null;
      // Curva paramétrica 2D ou 3D
      if (varsList.length === 1 && (rhsTuple.length === 2 || rhsTuple.length === 3)) return null;
      // Superfície paramétrica 3D UV
      if (varsList.length === 2 && rhsTuple.length === 3) return null;
      return {
        reason: `Campo vetorial ou superfície <b>${combined}</b> com dimensão incompatível entre variáveis e componentes.`,
        suggestions: [
          { label: 'Curva paramétrica 3D', code: 'r(t) = (cos(t), sin(t), t)', desc: 'Uma variável e três componentes.' },
          { label: 'Superfície paramétrica 3D', code: 'r(u,v) = (u, v, u^2 + v^2)', desc: 'Duas variáveis e três componentes.' }
        ]
      };
    }
    if (varsList.length <= 2) return null;
    if (tryResolveImplicit3DQuadric(combined)) return null;
    return {
      reason: `Funcao escalar <b>${combined}</b> tem ${varsList.length} variaveis independentes, mas o engine suporta no maximo 2 para superficies.`,
      suggestions: [
        { label: 'Superficie 3D', code: `z(${varsList[0]},${varsList[1]}) = ${rhsRaw}`, desc: 'Reduza para duas variaveis independentes.' }
      ]
    };
  }

  // ── Solvers especializados (Quádricas implícitas, cônicas, superfícies paramétricas, retas e inequações) ──
  if (tryResolveImplicit3DQuadric(combined) || tryResolveImplicit2DConic(combined)) {
    return null;
  }
  // Os detectores ESTRUTURADOS entram primeiro: os solvers legados leem o TEXTO,
  // e a forma estruturada escreve a assinatura de outro jeito (`PI*(x_1, x_2)`
  // para `\pi(x_1,x_2) =`, `r(u,v)` sem os `\big`). Sem eles a equação certa era
  // recusada como "implicita" ou "assinatura invalida" na virada do F4.5.
  if (
    detectParametricSurfaceFromLatex(rawInput) ||
    tryResolveParametricSurface3D(combined) ||
    detectParametricVectorLineFromLatex(rawInput) ||
    tryResolveParametricVectorLine(combined)
  ) {
    return null;
  }
  if (detectLinearConstraintFromLatex(rawInput) || tryResolveLinearConstraint(combined)) {
    return null;
  }

  // Atribuição de tupla vetorial (ex.: F = (2x, 2y, 2z) ou grad_f = (2xy, x^2+z^3, 3yz^2))
  let isVectorTuple = false;
  if (rhsRaw.startsWith('(') && rhsRaw.endsWith(')')) {
    const tupleComps = splitTopLevel(rhsRaw.slice(1, -1), ',');
    if (tupleComps.length === 2 || tupleComps.length === 3) {
      isVectorTuple = true;
    }
  }
  if (isVectorTuple) {
    return null;
  }

  if (/^[a-z][a-z0-9_]*$/.test(lhsRaw)) {
    const rhsVarsSimple = expandVars(rhsRaw);
    if (rhsVarsSimple.length === 1) return null;
  }

  const lhsVars = expandVars(lhsRaw);
  const rhsVars = expandVars(rhsRaw);
  const allVars = [...new Set([...lhsVars, ...rhsVars])];

  if (lhsVars.length > 0 && rhsVars.length > 0) {
    if (tryResolveImplicit3DQuadric(combined) || tryResolveImplicit2DConic(combined)) {
      return null;
    }
    const suggestions = [];
    if (allVars.includes('x') && allVars.includes('y')) {
      suggestions.push(
        {
          label: 'Curva parametrica 2D',
          code: 'x(t) = cos(t)\ny(t) = sin(t)',
          desc: 'Para conicas, use forma parametrica. Ajuste raio/centro.'
        },
        {
          label: 'Isolar y explicitamente',
          code: 'y(x) = <expressao isolada>',
          desc: 'Resolva para y e declare como y(x) = ...'
        }
      );
    } else {
      suggestions.push({
        label: 'Declarar variavel dependente explicitamente',
        code: `${lhsVars[0] || 'y'}(${rhsVars[0] || 'x'}) = ${rhsRaw}`,
        desc: 'Use notacao f(var) = expressao para deixar claro quem depende de quem.'
      });
    }
    return {
      reason: `Equacao implicita — <b>${lhsRaw}</b> = <b>${rhsRaw}</b> tem variaveis em ambos os lados. O engine precisa saber explicitamente qual e a variavel dependente.`,
      suggestions
    };
  }

  const foreignVars = rhsVars.filter((v) => !isArbitraryConstant(v));
  if (foreignVars.length > 2) {
    if (tryResolveImplicit3DQuadric(combined)) return null;
    const v0 = foreignVars[0];
    const v1 = foreignVars[1];
    const fixed = foreignVars.slice(2);
    const fixedRhs = fixed.reduce((source, value) => source.replace(new RegExp(`\\b${value}\\b`, 'g'), '1'), rhsRaw);
    return {
      reason: `<b>${foreignVars.length} variaveis independentes</b> detectadas: <b>${foreignVars.join(', ')}</b>. Declare explicitamente quais sao independentes usando notacao f(vars) = ...`,
      suggestions: [
        {
          label: `Superficie 3D — fixar ${fixed.map((value) => value + '=1').join(', ')}`,
          code: `f(${v0}, ${v1}) = ${fixedRhs}`,
          desc: `Plota superficie com ${fixed.join(', ')} fixos em 1.`
        },
        {
          label: `Curva 2D — fixar tudo exceto ${v0}`,
          code: `f(${v0}) = ${foreignVars.slice(1).reduce((source, value) => source.replace(new RegExp(`\\b${value}\\b`, 'g'), '1'), rhsRaw)}`,
          desc: 'Plota curva 2D com as demais variaveis = 1.'
        }
      ]
    };
  }

  if (allVars.length === 0) {
    let lVal;
    let rVal;
    try {
      lVal = math.evaluate(lhsRaw);
      rVal = math.evaluate(rhsRaw);
    } catch {
      lVal = undefined;
    }
    if (lVal !== undefined) {
      const isTrue = Math.abs(lVal - rVal) < 1e-9;
      return {
        reason: isTrue
          ? `Identidade numerica: <b>${lhsRaw} = ${rhsRaw}</b> e sempre verdadeira. Nao ha funcao para plotar.`
          : `Contradicao: <b>${lhsRaw} ≠ ${rhsRaw}</b> (${Number(lVal).toFixed(4)} ≠ ${Number(rVal).toFixed(4)}).`,
        suggestions: [{
          label: 'Usar uma funcao',
          code: 'y(x) = sin(x)',
          desc: 'Declare uma relacao funcional em vez de uma igualdade numerica.'
        }]
      };
    }
  }

  if (!rhsRaw || !isNonTrivialMathExpression(rhsRaw)) {
    return {
      reason: `O lado direito <b>${rhsRaw || '(vazio)'}</b> nao parece uma expressao matematica interessante para plot.`,
      suggestions: [
        { label: 'Funcao 2D', code: 'y(x) = sin(x)', desc: 'Use uma expressao com variavel independente.' }
      ]
    };
  }

  const inferredVar = rhsVars[0] || 'x';
  return {
    reason: `Nao foi possivel identificar a variavel dependente em <b>${lhsRaw}</b>. Use notacao explicita <code>f(${inferredVar}) = ...</code> para declarar quem e a funcao.`,
    suggestions: [
      {
        label: 'Adicionar declaracao explicita',
        code: `${lhsRaw.replace(/[^a-zA-Z]/g, '') || 'y'}(${inferredVar}) = ${rhsRaw}`,
        desc: `Declare ${lhsRaw} como funcao de ${inferredVar}.`
      },
      {
        label: 'Forma mais simples',
        code: `y(${inferredVar}) = ${rhsRaw}`,
        desc: 'Renomeie a variavel dependente para y.'
      }
    ]
  };
}
