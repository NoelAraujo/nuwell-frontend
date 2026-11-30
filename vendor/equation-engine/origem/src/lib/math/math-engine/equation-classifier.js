/**
 * equation-classifier.js
 *
 * Módulo puro responsável pelo pipeline de classificação de expressões matemáticas,
 * detectando e emitindo candidatos gráficos correspondentes (2D, 3D, polar,
 * paramétrica, campo vetorial, EDO, EDP, integral definida/indefinida, quádricas).
 *
 * Princípio Clean Code: SRP (Single Responsibility Principle) e funções puras.
 */

import { requireMath } from './runtime.js';
import { splitTopLevel, isEnclosedInParens, readBalancedParens } from './parsing.js';
import { unwrapRedundantOuterParens } from '../parse/latex-format.ts';
import { detectParametricFromLatex } from '../parse/patterns';
import {
  tryResolveImplicit3DQuadric,
  tryResolveImplicit2DConic,
  resolveChainedEqualities
} from './implicit-quadric-solver.js';
import { tryResolveParametricSurface3D } from './solvers/parametric-surface-solver.js';
import { tryResolveParametricVectorLine } from './solvers/parametric-line-solver.js';
import { tryResolveLinearConstraint } from './solvers/linear-constraint-solver.js';
import {
  hasNoFreeForeignParameters,
  substituteArbitraryConstants,
  inferFreeVariables,
  injectImplicitVars
} from './variable-analyzer.js';
import { extractStructuredInput, attachExplicitDomains } from './domain-parser.js';
import {
  detectLinearConstraintFromLatex,
  detectParametricSurfaceFromLatex,
  detectParametricVectorLineFromLatex
} from '../parse/patterns.ts';
import {
  parseIC,
  stripTrailingOdeConditionClauses,
  extractImplicitOde1,
  extractImplicitOde2,
  inferOdeIndependentVariable,
  isOdeInitialCondition
} from './ode-pattern-matcher.js';

// Funções matemáticas intrínsecas: LHS como sin(x)=0 não é definição de função
const _BUILTIN_FUNCS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
  'asin', 'acos', 'atan', 'arcsin', 'arccos', 'arctan', 'atan2',
  'sinh', 'cosh', 'tanh', 'csch', 'sech', 'coth', 'asinh', 'acosh', 'atanh',
  'ln', 'log', 'log2', 'log10', 'exp', 'sqrt', 'cbrt', 'abs', 'sign', 'sgn',
  'ceil', 'floor', 'round'
]);

/**
 * Variáveis angulares usuais de uma superfície paramétrica: ganham o domínio
 * padrão `[0, 2pi]` (e `phi`, `[0, pi]`) quando a linha não declara a faixa.
 * Mesma regra do solver legado (`solvers/parametric-surface-solver.js`).
 */
const SURFACE_ANGULAR_VARS = new Set(['theta', 'phi', 'u', 'v']);

function defaultSurfaceRange(variable) {
  if (variable === 'phi') return [0, Math.PI];
  return SURFACE_ANGULAR_VARS.has(variable) ? [0, 2 * Math.PI] : [-5, 5];
}

/**
 * Traduz o candidato da AST (`parse/patterns.ts`) para o candidato que o plot
 * consome: os limites chegam como EXPRESSÃO mathjs (`0`, `2*PI`) e viram
 * `[min, max]` NUMÉRICOS — o formato que `plots/basic-plots.js` lê
 * (`candidate.domains[var][0]`). O núcleo do parser não importa mathjs de
 * propósito, então a avaliação acontece aqui.
 */
function resolveParametricSurfaceBounds(candidate) {
  const math = requireMath();
  const domains = {};

  for (const bound of candidate.domainBounds ?? []) {
    try {
      const lower = Number(math.evaluate(bound.lowerExpr));
      const upper = Number(math.evaluate(bound.upperExpr));
      if (Number.isFinite(lower) && Number.isFinite(upper) && upper > lower) {
        domains[bound.variable] = [lower, upper];
      }
    } catch {
      // Faixa não numérica: cai no padrão da variável, como o solver legado.
    }
  }

  for (const variable of candidate.vars ?? []) {
    if (!domains[variable]) domains[variable] = defaultSurfaceRange(variable);
  }

  return {
    type: candidate.type,
    exprX: candidate.exprX,
    exprY: candidate.exprY,
    exprZ: candidate.exprZ,
    vars: candidate.vars,
    domains,
    _desc: candidate._desc
  };
}

export function classifyAll(rawInput) {
  const math = requireMath();
  const structuredInput = extractStructuredInput(rawInput);
  if (structuredInput.error) return [];
  const parsedLines = structuredInput.lines;
  const explicitDomains = structuredInput.domains;
  const finalizeCandidates = (items) => attachExplicitDomains(items, explicitDomains);
  const candidates = [];

  // ── Paramétrica por vírgulas, reconhecida na AST ──
  // `x = \cos(t), y = \sin(t)` (sem a assinatura `x(t) = …`, que o caminho
  // legado exige). A estrutura vem pronta da árvore; ver parse/patterns.ts.
  const structuredParametric = detectParametricFromLatex(rawInput);
  if (structuredParametric) {
    return finalizeCandidates([structuredParametric]);
  }

  // ── Substituição de variáveis intermediárias ──
  // Se a expressão depende de variável definida em outra linha (ex.: z = sin(r)/r, r = sqrt(x^2+y^2))
  if (parsedLines.length >= 2) {
    const intermediateVars = {};
    for (let i = 1; i < parsedLines.length; i++) {
      const eqParts = parsedLines[i].split('=', 2).map((v) => v.trim());
      if (eqParts.length === 2 && /^[a-z][a-z0-9_]*$/.test(eqParts[0])) {
        intermediateVars[eqParts[0]] = eqParts[1];
      }
    }
    if (Object.keys(intermediateVars).length > 0) {
      const combinedVars = inferFreeVariables(parsedLines[0]);
      const referenced = combinedVars.filter((v) => v in intermediateVars);
      if (referenced.length > 0) {
        let substituted = parsedLines[0];
        for (const [varName, defExpr] of Object.entries(intermediateVars)) {
          substituted = substituted.replace(new RegExp(`\\b${varName}\\b`, 'g'), `(${defExpr})`);
        }
        const subStructured = extractStructuredInput(substituted);
        if (!subStructured.error && subStructured.lines.length > 0) {
          parsedLines[0] = subStructured.lines[0];
        }
      }
    }
  }

  const lines = parsedLines;
  let combined = parsedLines[0] || '';
  combined = unwrapRedundantOuterParens(combined);

  // ── Decomposição de igualdades encadeadas (ex.: f(x) = -2(x-1)(x-5) = -2x^2+12x-10) ──
  const chained = resolveChainedEqualities(combined);
  if (chained.length > 1) {
    const mergedChained = [];
    for (const eq of chained) {
      const subCandidates = classifyAll(eq);
      for (const sc of subCandidates) {
        if (!mergedChained.some((c) => c.type === sc.type && c.expr === sc.expr)) {
          mergedChained.push(sc);
        }
      }
    }
    if (mergedChained.length > 0) {
      return finalizeCandidates(mergedChained);
    }
  }

  const integralRaw = combined.match(/^(?:int|integral|∫)\s*\((.+)\)$/i);
  if (integralRaw) {
    const parts = splitTopLevel(integralRaw[1], ',');
    if (parts.length === 4) {
      const [iExpr, iVar, iLower, iUpper] = parts.map((part) => part.trim());
      candidates.push({
        type: 'definite_integral',
        expr: injectImplicitVars(iExpr, [iVar]),
        indepVar: iVar,
        lowerExpr: iLower,
        upperExpr: iUpper,
        _desc: 'Integral Definida'
      });
      return finalizeCandidates(candidates);
    }
    if (parts.length === 2) {
      const [iExpr, iVar] = parts.map((part) => part.trim());
      candidates.push({
        type: 'indefinite_integral',
        expr: injectImplicitVars(iExpr, [iVar]),
        indepVar: iVar,
        _desc: 'Integral Indefinida'
      });
      return finalizeCandidates(candidates);
    }
  }

  const pdeMatch = combined.match(/^([a-zA-Z]+)_t\s*=\s*(.+)$/);
  if (pdeMatch) {
    const depVar = pdeMatch[1];
    const rhs = pdeMatch[2];
    const xxMatch = rhs.match(/([a-zA-Z]+)_xx/);
    if (xxMatch) {
      const xxVar = xxMatch[1] + '_xx';
      const cleanRhs = rhs.replace(new RegExp(xxVar, 'g'), '1');
      let isAlphaValid = false;
      let isConstant = false;
      let alphaNum = null;

      try {
        alphaNum = math.evaluate(cleanRhs);
        if (math.isNumeric(alphaNum)) {
          isAlphaValid = true;
          isConstant = true;
        }
      } catch {}

      if (!isAlphaValid) {
        try {
          const parsedAlpha = math.parse(cleanRhs);
          const testVal = parsedAlpha.compile().evaluate({ x: 1, t: 1 });
          if (math.isNumeric(testVal) && !Number.isNaN(Number(testVal))) {
            isAlphaValid = true;
            isConstant = false;
          }
        } catch {}
      }

      if (isAlphaValid) {
        candidates.push({
          type: 'pde_heat',
          depVar,
          alphaExpr: cleanRhs,
          isAlphaConstant: isConstant,
          alphaNum,
          _desc: 'EDP — Difusao / Calor'
        });
      }
    }
  }

  const edo2Match1 = combined.match(/^([a-zA-Z_]+)''\s*=\s*(.+)$/);
  const edo2Match2 = combined.match(/^d\^?2\*?\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\/\s*d([a-zA-Z_][a-zA-Z0-9_]*)\^?2\s*=\s*(.+)$/i)
    || combined.match(/^d\^?2([a-zA-Z_][a-zA-Z0-9_]*)\s*\/\s*d([a-zA-Z_][a-zA-Z0-9_]*)\^?2\s*=\s*(.+)$/i);
  if (edo2Match1 || edo2Match2) {
    let depVar;
    let indepVar;
    let rhs;
    if (edo2Match1) {
      depVar = edo2Match1[1];
      rhs = edo2Match1[2];
      rhs = stripTrailingOdeConditionClauses(rhs, depVar);
      const rhsNoPrime = rhs.replace(new RegExp(depVar + "'", 'g'), '');
      indepVar = inferOdeIndependentVariable(rhsNoPrime, depVar, lines, 't');
    } else {
      depVar = edo2Match2[1];
      indepVar = edo2Match2[2];
      rhs = edo2Match2[3];
      rhs = stripTrailingOdeConditionClauses(rhs, depVar);
    }
    const safeRhs = rhs.replace(new RegExp(depVar + "'", 'g'), '__dy__').replace(new RegExp('d' + depVar + '\\s*\\/\\s*d' + indepVar, 'g'), '__dy__');
    const ic = parseIC(lines, depVar);
    candidates.push({
      type: 'ode_2nd_order',
      expr: injectImplicitVars(safeRhs, [indepVar, depVar, '__dy__']),
      depVar,
      indepVar,
      vars: [indepVar, depVar],
      ic,
      _desc: 'EDO de 2a Ordem'
    });
  }

  const edoMatch1 = combined.match(/^([a-zA-Z_]+)'\s*=\s*(.+)$/);
  const edoMatch2 = combined.match(/^d([a-zA-Z_]+)\s*\/\s*d([a-zA-Z_]+)\s*=\s*(.+)$/);
  if (edoMatch1 || edoMatch2) {
    let depVar;
    let indepVar;
    let rhs;
    if (edoMatch1) {
      depVar = edoMatch1[1];
      rhs = edoMatch1[2];
      rhs = stripTrailingOdeConditionClauses(rhs, depVar);
      indepVar = inferOdeIndependentVariable(rhs, depVar, lines);
    } else {
      depVar = edoMatch2[1];
      indepVar = edoMatch2[2];
      rhs = edoMatch2[3];
      rhs = stripTrailingOdeConditionClauses(rhs, depVar);
    }
    const ic = parseIC(lines, depVar);
    candidates.push({
      type: 'ode_1st_order',
      expr: injectImplicitVars(rhs, [indepVar, depVar]),
      depVar,
      indepVar,
      vars: [indepVar, depVar],
      ic,
      _desc: 'EDO de 1a Ordem'
    });
  }

  if (!edo2Match1 && !edo2Match2) {
    // A AST do LaTeX ORIGINAL decide ordem/incógnita/variável quando o parser
    // entende a equação; a regex segue como fallback (F3.2d).
    const implicitOde2 = extractImplicitOde2(combined, lines, rawInput);
    if (implicitOde2) candidates.push(implicitOde2);
  }

  if (!edoMatch1 && !edoMatch2 && candidates.every((candidate) => candidate.type !== 'ode_2nd_order')) {
    const implicitOde1 = extractImplicitOde1(combined, lines, rawInput);
    if (implicitOde1) candidates.push(implicitOde1);
  }

  if (candidates.length > 0) {
    const hasPde = candidates.some((candidate) => candidate.type === 'pde_heat');
    const hasOdeOnly = candidates.every((candidate) => candidate.type === 'ode_1st_order' || candidate.type === 'ode_2nd_order');
    if (hasPde && !hasOdeOnly && combined.includes('=')) {
      const rhsGeneric = combined.split('=', 2)[1].trim();
      let freeVars = inferFreeVariables(rhsGeneric);
      freeVars = freeVars.filter((value) => !value.includes('_'));
      if (freeVars.length === 1) {
        const value = freeVars[0];
        const expr = injectImplicitVars(rhsGeneric, [value]);
        candidates.push({ type: 'line_2d', expr, indepVar: value, _desc: `Grafico 2D — interpretar como f(${value})` });
      } else if (freeVars.length === 2) {
        const expr = injectImplicitVars(rhsGeneric, freeVars);
        candidates.push({ type: 'surface_3d', expr, vars: freeVars, _desc: `Superficie 3D — interpretar como f(${freeVars.join(',')})` });
      }
    }

    if (parsedLines.length > 1) {
      const odeCandidates = candidates.filter((c) => c.type === 'ode_1st_order' || c.type === 'ode_2nd_order');
      for (let i = 1; i < parsedLines.length; i++) {
        const subLine = parsedLines[i];
        if (isOdeInitialCondition(subLine, odeCandidates)) continue;
        const subCandidates = classifyAll(subLine);
        for (const sc of subCandidates) {
          if (!candidates.some((c) => c.type === sc.type && (c.expr === sc.expr || c.exprX === sc.exprX))) {
            candidates.push(sc);
          }
        }
      }
    }

    return finalizeCandidates(candidates);
  }

  if (parsedLines.length >= 2) {
    const equations = [];
    for (const line of parsedLines) {
      if (!line.includes('=')) continue;
      const [lhs, rhs] = line.split('=', 2).map((value) => value.trim());
      const lhsMatch = lhs.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\(([a-zA-Z_][a-zA-Z0-9_]*)\)$/);
      if (lhsMatch) equations.push({ func: lhsMatch[1], var: lhsMatch[2], expr: rhs });
    }
    if (equations.length >= 3 && equations[0].var === equations[1].var && equations[1].var === equations[2].var) {
      const vList = [equations[0].var];
      const comps3 = [equations[0].expr, equations[1].expr, equations[2].expr];
      if (hasNoFreeForeignParameters(vList, comps3)) {
        return [{
          type: 'parametric_3d',
          exprX: injectImplicitVars(equations[0].expr, vList),
          exprY: injectImplicitVars(equations[1].expr, vList),
          exprZ: injectImplicitVars(equations[2].expr, vList),
          indepVar: equations[0].var,
          _desc: 'Curva Parametrica 3D'
        }].map((candidate) => attachExplicitDomains([candidate], explicitDomains)[0]);
      }
    }
    if (equations.length === 2 && equations[0].var === equations[1].var) {
      const vList = [equations[0].var];
      const comps2 = [equations[0].expr, equations[1].expr];
      if (hasNoFreeForeignParameters(vList, comps2)) {
        return [{
          type: 'parametric_2d',
          exprX: injectImplicitVars(equations[0].expr, vList),
          exprY: injectImplicitVars(equations[1].expr, vList),
          indepVar: equations[0].var,
          _desc: 'Curva Parametrica 2D'
        }].map((candidate) => attachExplicitDomains([candidate], explicitDomains)[0]);
      }
    }

    // Para blocos multilinhas não paramétricos, classificar cada linha independentemente
    const merged = [];
    for (const line of parsedLines) {
      const lineCandidates = classifyAll(line);
      for (const candidate of lineCandidates) {
        merged.push(candidate);
      }
    }
    if (merged.length > 0) return finalizeCandidates(merged);
  }

  // Detecção paramétrica em linha única
  const parametricRegex = /([a-zA-Z_][a-zA-Z0-9_]*)\(([a-zA-Z_][a-zA-Z0-9_]*)\)\s*=\s*([^,;]+)/g;
  const parametricMatches = [];
  let match;
  while ((match = parametricRegex.exec(combined)) !== null) {
    parametricMatches.push({ func: match[1], var: match[2], expr: match[3].trim() });
  }

  if (parametricMatches.length >= 2) {
    const allSameVar = parametricMatches.every((m) => m.var === parametricMatches[0].var);
    if (allSameVar) {
      const vList = [parametricMatches[0].var];
      if (parametricMatches.length >= 3) {
        const comps3 = [parametricMatches[0].expr, parametricMatches[1].expr, parametricMatches[2].expr];
        if (hasNoFreeForeignParameters(vList, comps3)) {
          candidates.push({
            type: 'parametric_3d',
            exprX: injectImplicitVars(parametricMatches[0].expr, vList),
            exprY: injectImplicitVars(parametricMatches[1].expr, vList),
            exprZ: injectImplicitVars(parametricMatches[2].expr, vList),
            indepVar: parametricMatches[0].var,
            _desc: 'Curva Parametrica 3D'
          });
        }
      }
      const comps2 = [parametricMatches[0].expr, parametricMatches[1].expr];
      if (hasNoFreeForeignParameters(vList, comps2)) {
        candidates.push({
          type: 'parametric_2d',
          exprX: injectImplicitVars(parametricMatches[0].expr, vList),
          exprY: injectImplicitVars(parametricMatches[1].expr, vList),
          indepVar: parametricMatches[0].var,
          _desc: 'Curva Parametrica 2D'
        });
      }
      const compsAll = parametricMatches.map((m) => m.expr);
      if (hasNoFreeForeignParameters(vList, compsAll)) {
        candidates.push({
          type: 'line_2d',
          exprs: compsAll.map((expr) => injectImplicitVars(expr, vList)),
          indepVar: parametricMatches[0].var,
          _desc: 'Graficos de Funcoes 2D'
        });
      }
    }
  }

  let lhs = 'y';
  let rhs = combined;
  let funcName = null;
  let varsList = [];

  if (combined.includes('=')) {
    [lhs, rhs] = combined.split('=', 2).map((value) => value.trim());
    rhs = rhs.replace(/[.,;:!?]+$/, '').trim();
    const lhsMatch = lhs.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\(([^)]+)\)$/);
    if (lhsMatch) {
      const args = splitTopLevel(lhsMatch[2], ',');
      // `f(2,3) = …` é AVALIAÇÃO numérica, não definição de função: os
      // "argumentos" 2 e 3 não são variáveis. Tratá-los como assinatura gerava
      // uma "Superfície 3D" com vars ['2','3'] e expressão inválida; tratá-los
      // como função genérica gerava "Gráfico 2D" de `f*(2, 3) - …`. Uma
      // igualdade com argumentos numéricos não define figura nenhuma.
      const isSignature = args.length > 0 && args.every((arg) => /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(arg.trim()));
      if (!isSignature) return finalizeCandidates([]);
      funcName = lhsMatch[1];
      varsList = args;
    } else {
      funcName = lhs;
    }
  }

  if (varsList.length === 0) {
    if (funcName === 'z' || lhs === 'z') {
      varsList = ['x', 'y'];
    } else if (funcName === 'r' || lhs === 'r') {
      varsList = ['theta'];
    } else {
      const inferred = inferFreeVariables(rhs);
      if (inferred.length > 0) {
        if (inferred.includes('x') && inferred.includes('y')) varsList = ['x', 'y'];
        else varsList = inferred.slice(0, 2);
      }
    }
  }

  // Formas paramétricas ESPECÍFICAS antes da leitura genérica de tupla.
  //
  // `r(t)=(1,2,3)+t(4,-1,2)` tem a PRIMEIRA tupla igual ao PONTO BASE, não à
  // parametrização. Ler a tupla solta emitia x(t)=1, y(t)=2, z(t)=3 (curva
  // degenerada num ponto — 801 amostras coincidentes, nada visível) e ainda um
  // campo vetorial constante espúrio, ANTES do solver específico. Quem
  // reconhece a forma específica é dono da equação.
  // Reta vetorial: a AST decide quando entende a forma; a regex do solver segue
  // como fallback (é o texto legado que ela lê). Ver patterns.ts.
  const paramLine =
    detectParametricVectorLineFromLatex(rawInput) ?? tryResolveParametricVectorLine(combined);
  // Superfície paramétrica: mesma política — a AST primeiro (é ela que enxerga
  // a ASSINATURA `r(u,v)` e a faixa `0 <= u,v <= 2\pi` declarada na linha), o
  // solver legado como fallback. Ver `resolveParametricSurfaceBounds`.
  let paramSurface = null;
  if (!paramLine) {
    const astSurface = detectParametricSurfaceFromLatex(rawInput);
    paramSurface = astSurface
      ? resolveParametricSurfaceBounds(astSurface)
      : tryResolveParametricSurface3D(combined, explicitDomains);
  }

  // Extrair tupla principal do RHS (para campos vetoriais e paramétricas)
  let inner = null;
  if (isEnclosedInParens(rhs)) {
    inner = rhs.trim().slice(1, -1).trim();
  } else {
    const group = readBalancedParens(rhs);
    // Tupla é a tupla: quando os parênteses vêm logo depois de um NOME, eles são
    // ARGUMENTO de função (`\max(x, 3)`, `log(x, 10)`, `atan2(x, 1)`) e a vírgula
    // não separa componentes. Sem esta checagem, qualquer função de dois
    // argumentos era oferecida como "Curva Paramétrica 2D" e "Campo Vetorial 2D".
    // (`0.25(x, y)` continua tupla: o prefixo termina em número, não em nome.)
    const prefix = group ? rhs.slice(0, group.startIndex).trim() : '';
    const callLike = /[a-zA-Z_][a-zA-Z0-9_]*$/.test(prefix);
    if (group && !callLike) inner = group.content.trim();
  }

  if (inner && !paramLine && !paramSurface) {
    const comps = splitTopLevel(inner, ',');
    if (comps.length === 3) {
      const targetVars = varsList.length === 3 ? varsList : ['x', 'y', 'z'];
      const normComps = comps.map((value) => injectImplicitVars(value, targetVars));
      const allFreeVars = [...new Set(normComps.flatMap((value) => inferFreeVariables(value)))];
      // Sem variável livre não há curva: componentes constantes só geram um
      // ponto repetido (era o caso do ponto base da reta vetorial).
      if (
        allFreeVars.length > 0 &&
        (varsList.length === 1 || (varsList.length === 0 && allFreeVars.length === 1))
      ) {
        const value = varsList.length === 1 ? varsList[0] : allFreeVars[0];
        if (hasNoFreeForeignParameters([value], normComps)) {
          candidates.push({
            type: 'parametric_3d',
            exprX: injectImplicitVars(normComps[0], [value]),
            exprY: injectImplicitVars(normComps[1], [value]),
            exprZ: injectImplicitVars(normComps[2], [value]),
            indepVar: value,
            _desc: 'Curva Parametrica 3D'
          });
        }
      }
      if (hasNoFreeForeignParameters(targetVars, normComps)) {
        candidates.push({
          type: 'vector_field_3d',
          exprs: normComps,
          vars: targetVars,
          _desc: 'Campo Vetorial 3D'
        });
      }
    } else if (comps.length === 2) {
      const targetVars = varsList.length === 2 ? varsList : ['x', 'y'];
      const normComps = comps.map((value) => injectImplicitVars(value, targetVars));
      const allFreeVars = [...new Set(normComps.flatMap((value) => inferFreeVariables(value)))];
      // Mesma guarda do caso 3D: sem variável livre não há curva.
      if (
        allFreeVars.length > 0 &&
        (varsList.length === 1 || (varsList.length === 0 && allFreeVars.length === 1))
      ) {
        const value = varsList.length === 1 ? varsList[0] : allFreeVars[0];
        if (hasNoFreeForeignParameters([value], normComps)) {
          candidates.push({
            type: 'parametric_2d',
            exprX: injectImplicitVars(normComps[0], [value]),
            exprY: injectImplicitVars(normComps[1], [value]),
            indepVar: value,
            _desc: 'Curva Parametrica 2D'
          });
        }
      }
      if (hasNoFreeForeignParameters(targetVars, normComps)) {
        candidates.push({
          type: 'vector_field_2d',
          exprs: normComps,
          vars: targetVars,
          _desc: 'Campo Vetorial 2D'
        });
      }
    }
  }

  // ── Resolução de Quádricas 3D e Cônicas 2D Implícitas ──
  const quadric = tryResolveImplicit3DQuadric(combined);
  if (quadric) {
    if (Array.isArray(quadric)) candidates.push(...quadric);
    else candidates.push(quadric);
  }
  const conic = tryResolveImplicit2DConic(combined);
  if (conic) {
    if (Array.isArray(conic)) candidates.push(...conic);
    else candidates.push(conic);
  }

  // ── Formas paramétricas resolvidas no topo (ver comentário lá) ──
  if (paramSurface) {
    candidates.push(paramSurface);
  }
  if (paramLine) {
    candidates.push(paramLine);
  }

  // ── Restrições e Inequações Lineares 2D (Programação Linear) ──
  // A AST decide quando entende a forma (inclusive o prefixo funcional
  // `pi(x_1, x_2) =`); a regex do solver segue como fallback (é o texto legado
  // que ela lê). Ver patterns.ts.
  const linearConstraint =
    detectLinearConstraintFromLatex(rawInput) ?? tryResolveLinearConstraint(combined);
  if (linearConstraint) {
    candidates.push(linearConstraint);
  }

  if (candidates.length === 0) {
    if (varsList.length === 2) {
      const plusMinusSurface = (lhs === 'z' || funcName === 'z') && rhs.match(/^\+\-\s*(.+)$/);
      if (plusMinusSurface) {
        const baseRhsPm = plusMinusSurface[1].trim();
        const baseExpr = injectImplicitVars(baseRhsPm, varsList);
        if (hasNoFreeForeignParameters(varsList, baseExpr)) {
          candidates.push({
            type: 'surface_3d_pm',
            expr: baseExpr,
            exprPositive: baseExpr,
            exprNegative: `-(${baseExpr})`,
            vars: varsList,
            _desc: 'Superficie 3D (±)'
          });
        }
      } else {
        const injectedSurface = injectImplicitVars(rhs, varsList);
        if (hasNoFreeForeignParameters(varsList, injectedSurface)) {
          candidates.push({ type: 'surface_3d', expr: injectedSurface, vars: varsList, _desc: 'Superficie 3D' });
        }
      }
    } else if (varsList.length === 1) {
      const value = varsList[0];
      const rhsVars1 = inferFreeVariables(rhs);
      if (hasNoFreeForeignParameters([value], rhs)) {
        const rawExpr = _BUILTIN_FUNCS.has(funcName)
          ? `(${lhs}) - (${rhs})`
          : (rhsVars1.length === 0 && inferFreeVariables(lhs).length > 0)
            ? (rhs === '0' ? lhs : `(${lhs}) - (${rhs})`)
            : rhs;
        const expr = injectImplicitVars(rawExpr, [value]);
        // Polar exige `r` no lado esquerdo (o raio como função do ângulo). A
        // condição anterior (`value === 'theta'`) classificava QUALQUER equação
        // de uma variável chamada theta como polar — `y = \theta^2` virava
        // "Curva Polar". `funcName` já vale `r` tanto para `r = …` quanto para
        // `r(\theta) = …` (ver bloco que monta varsList).
        if (funcName === 'r') candidates.push({ type: 'polar', expr, indepVar: value, _desc: 'Curva Polar' });
        else candidates.push({ type: 'line_2d', expr, indepVar: value, _desc: 'Grafico 2D' });
      }
    } else if (lhs === 'r') {
      if (hasNoFreeForeignParameters(['theta'], rhs)) {
        candidates.push({ type: 'polar', expr: rhs, indepVar: 'theta', _desc: 'Curva Polar' });
      }
    } else {
      const lhsVars = inferFreeVariables(lhs ?? '');
      const rhsVars0 = inferFreeVariables(rhs ?? '');
      if (lhs !== 'y' && lhsVars.length > 0 && rhsVars0.length === 0) {
        if (hasNoFreeForeignParameters(lhsVars, lhs)) {
          const rawExpr = rhs === '0' ? lhs : `(${lhs}) - (${rhs})`;
          candidates.push({ type: 'line_2d', expr: injectImplicitVars(rawExpr, lhsVars), indepVar: lhsVars[0], _desc: 'Grafico 2D' });
        }
      } else {
        if (hasNoFreeForeignParameters(['x'], rhs)) {
          candidates.push({ type: 'line_2d', expr: rhs, indepVar: 'x', _desc: 'Grafico 2D' });
        }
      }
    }
  }

  // Substituir constantes arbitrárias (C_1, C_2, c_1) por 1 para permitir renderização gráfica imediata
  for (const c of candidates) {
    if (c.expr) {
      c.rawExpr = c.expr;
      c.expr = substituteArbitraryConstants(c.expr, 1);
    }
    if (c.exprs && Array.isArray(c.exprs)) {
      c.rawExprs = c.exprs;
      c.exprs = c.exprs.map((e) => substituteArbitraryConstants(e, 1));
    }
    if (c.exprX) c.exprX = substituteArbitraryConstants(c.exprX, 1);
    if (c.exprY) c.exprY = substituteArbitraryConstants(c.exprY, 1);
    if (c.exprZ) c.exprZ = substituteArbitraryConstants(c.exprZ, 1);
  }

  return finalizeCandidates(candidates);
}
