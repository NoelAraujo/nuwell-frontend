/**
 * expression-parser.js
 *
 * Facade limpo (Clean Code Architecture) para o motor de expressões matemáticas.
 * Mantém 100% de compatibilidade retroativa com a API estática da classe ExpressionParser,
 * delegando as responsabilidades para submódulos especializados:
 *
 * - domain-parser.js: extração e validação de intervalos e domínios explícitos.
 * - ode-pattern-matcher.js: reconhecimento de derivadas e condições iniciais de EDOs.
 * - equation-validator-core.js: validação semântica/sintática e mensagens de erro didáticas.
 * - equation-classifier.js: pipeline de classificação e detecção de formas plotáveis.
 * - candidate-summary.js: sumários, rótulos e metadados para o card de inspeção da UI.
 * - variable-analyzer.js: inferência de variáveis e multiplicação implícita.
 */

import {
  injectImplicitVars,
  inferFreeVariables,
  hasNoFreeForeignParameters
} from './variable-analyzer.js';

import {
  normalizeNumericBoundExpression,
  domainsAreEquivalent,
  normalizeInputLine,
  expandParsedInputLines,
  isConstraintOnlyLine,
  normalizeDomainVariableName,
  normalizeExplicitDomainSource,
  parseExplicitDomain,
  extractExplicitDomainsFromLine,
  extractStructuredInput,
  attachExplicitDomains
} from './domain-parser.js';

import {
  parseIC,
  stripTrailingOdeConditionClauses,
  extractImplicitOde1,
  extractImplicitOde2
} from './ode-pattern-matcher.js';

import {
  validateEquation,
  isReservedMatrixOperatorExpression
} from './equation-validator-core.js';

import { classifyAll } from './equation-classifier.js';

export { buildCandidateSummary } from './candidate-summary.js';

export class ExpressionParser {
  // ── Variáveis e Símbolos ──
  static injectImplicitVars(expr, varsList) {
    return injectImplicitVars(expr, varsList);
  }

  static inferFreeVariables(expr) {
    return inferFreeVariables(expr);
  }

  static hasNoFreeForeignParams(declaredVars, exprs) {
    return hasNoFreeForeignParameters(declaredVars, exprs);
  }

  // ── Domínios e Intervalos Explícitos ──
  static normalizeNumericBoundExpression(expr) {
    return normalizeNumericBoundExpression(expr);
  }

  static domainsAreEquivalent(left, right) {
    return domainsAreEquivalent(left, right);
  }

  static normalizeInputLine(line) {
    return normalizeInputLine(line);
  }

  static expandParsedInputLines(rawInput) {
    return expandParsedInputLines(rawInput);
  }

  static isConstraintOnlyLine(line) {
    return isConstraintOnlyLine(line);
  }

  static normalizeDomainVariableName(value) {
    return normalizeDomainVariableName(value);
  }

  static normalizeExplicitDomainSource(rawInput) {
    return normalizeExplicitDomainSource(rawInput);
  }

  static parseExplicitDomain(variable, openChar, closeChar, boundsText) {
    return parseExplicitDomain(variable, openChar, closeChar, boundsText);
  }

  static extractExplicitDomainsFromLine(line) {
    return extractExplicitDomainsFromLine(line);
  }

  static extractStructuredInput(rawInput) {
    return extractStructuredInput(rawInput);
  }

  static attachExplicitDomains(candidates, explicitDomains) {
    return attachExplicitDomains(candidates, explicitDomains);
  }

  // ── Validação Sintática e Semântica ──
  static isReservedMatrixOperatorExpression(rawInput, parsedInput = '') {
    return isReservedMatrixOperatorExpression(rawInput, parsedInput);
  }

  static validateEquation(rawInput) {
    return validateEquation(rawInput);
  }

  // ── EDOs e Condições Iniciais ──
  static parseIC(lines, depVar) {
    return parseIC(lines, depVar);
  }

  static stripTrailingOdeConditionClauses(rhs, depVar) {
    return stripTrailingOdeConditionClauses(rhs, depVar);
  }

  static _extractImplicitOde2(combined, lines) {
    return extractImplicitOde2(combined, lines);
  }

  static _extractImplicitOde1(combined, lines) {
    return extractImplicitOde1(combined, lines);
  }

  // ── Classificação de Candidatos Gráficos ──
  static classifyAll(rawInput) {
    return classifyAll(rawInput);
  }
}