/**
 * parametric-surface-solver.js
 *
 * Módulo puro responsável pela detecção e resolução de superfícies paramétricas 3D:
 * - Forma vetorial: r(u,v) = (X(u,v), Y(u,v), Z(u,v))
 * - Forma angular esférica: r(theta, phi) = (X(theta, phi), Y(theta, phi), Z(theta, phi))
 * - Extração de domínios angulares ou lineares: 0 <= u,v < 2*pi, 0 <= theta < 2*pi, 0 <= phi <= pi
 *
 * Princípio Clean Code: SRP, funções puras, testabilidade isolada.
 */

import { splitTopLevel, isEnclosedInParens } from '../parsing.js';
import { inferFreeVariables } from '../variable-analyzer.js';

/**
 * Avalia um limite de domínio escrito pelo usuário (ex.: "2*3.14159", "(1+1)^2") sem eval nem construtor de função.
 * Só aceita números, + - * / ^ e parênteses; qualquer outra coisa devolve NaN (o chamador mantém o padrão).
 * Correção Nuwell (item 3.3): antes o texto ia para o construtor Function, que executaria JavaScript vindo de um deck.
 */
function avaliarLimiteSeguro(texto) {
  const src = String(texto).replace(/\s+/g, '');
  if (!src || src.length > 200 || !/^[0-9.+\-*/^()]+$/.test(src)) return NaN;
  let i = 0, passos = 0;
  const falha = () => { throw new Error('limite inválido'); };
  const num = () => {
    if (++passos > 2000) falha();
    if (src[i] === '(') { i++; const v = soma(); if (src[i++] !== ')') falha(); return v; }
    if (src[i] === '-') { i++; return -pot(); }
    if (src[i] === '+') { i++; return pot(); }
    const m = /^\d+(?:\.\d+)?|^\.\d+/.exec(src.slice(i));
    if (!m) falha();
    i += m[0].length;
    return parseFloat(m[0]);
  };
  const pot = () => { const b = num(); if (src[i] === '^') { i++; return Math.pow(b, pot()); } return b; };
  const prod = () => { let v = pot(); while (src[i] === '*' || src[i] === '/') { const o = src[i++]; const r = pot(); v = o === '*' ? v * r : v / r; } return v; };
  const soma = () => { let v = prod(); while (src[i] === '+' || src[i] === '-') { const o = src[i++]; const r = prod(); v = o === '+' ? v + r : v - r; } return v; };
  try { const v = soma(); return i === src.length && Number.isFinite(v) ? v : NaN; } catch { return NaN; }
}

/**
 * Normaliza nomes de variáveis angulares ou paramétricas comuns.
 * @param {string} v
 * @returns {string}
 */
function normalizeParamName(v) {
  if (!v) return '';
  const clean = v.trim().replace(/^\\/, '');
  if (clean === 'phi' || clean === 'varphi') return 'phi';
  if (clean === 'theta' || clean === 'vartheta') return 'theta';
  return clean;
}

/**
 * Tenta resolver uma equação paramétrica de superfície 3D:
 * r(u,v) = (x(u,v), y(u,v), z(u,v))
 * @param {string} line
 * @param {object} [existingDomains]
 * @returns {object|null}
 */
export function tryResolveParametricSurface3D(line, existingDomains = {}) {
  if (!line || typeof line !== 'string') return null;
  const s = line.trim();

  // Descartar campos vetoriais e gradientes expressos como F(x,y), \mathbf{F}, \nabla f
  if (/^(?:[Ff]|mathbf\{[Ff]\}|vec\{[Ff]\}|nabla)\b/i.test(s)) {
    return null;
  }

  // 1. Procurar r(u,v) = (...) ou r(theta, phi) = (...) ou vec{r}(...) = (...)
  const match = s.match(/^(?:[a-zA-Z_][a-zA-Z0-9_]*|\b(?:r|mathbf\{r\}|vec\{r\}))\s*\(\s*([a-zA-Z_][a-zA-Z0-9_]*|\\[a-zA-Z]+)\s*,\s*([a-zA-Z_][a-zA-Z0-9_]*|\\[a-zA-Z]+)\s*\)\s*=\s*(.+)$/i);

  let var1 = null;
  let var2 = null;
  let rhsExpr = null;

  if (match) {
    var1 = normalizeParamName(match[1]);
    var2 = normalizeParamName(match[2]);
    rhsExpr = match[3].trim();
  } else {
    // Caso alternativo: linha começa com tupla ou atribuição simples onde RHS tem 3 componentes e 2 variáveis livres
    if (s.includes('=')) {
      const parts = s.split('=', 2).map((p) => p.trim());
      const lhs = parts[0];
      const rhs = parts[1];
      if (/^(?:r|mathbf\{r\}|vec\{r\})$/i.test(lhs) || lhs.length <= 3) {
        rhsExpr = rhs;
      }
    }
  }

  if (!rhsExpr) return null;

  // Extrair domínios anexados na própria linha (ex.: 0 <= u,v < 2*pi ou 0 <= theta < 2*pi, 0 <= phi <= pi)
  const domains = { ...existingDomains };
  const domainParts = rhsExpr.split(/,\s*(?=(?:0|\-?\d+|theta|phi|u|v)\s*<=)/);
  if (domainParts.length > 1) {
    rhsExpr = domainParts[0].trim();
    for (let i = 1; i < domainParts.length; i++) {
      const dStr = domainParts[i].trim();
      // Ex.: 0 <= u,v < 2*pi ou 0 <= u,v <= 2*pi
      const uvMatch = dStr.match(/(-?\d+(?:\.\d+)?)\s*<=\s*([a-zA-Z_]+)\s*,\s*([a-zA-Z_]+)\s*<=\s*(.+)/);
      if (uvMatch) {
        const minVal = parseFloat(uvMatch[1]);
        const maxStr = uvMatch[4].replace(/pi/g, String(Math.PI));
        let maxVal = 2 * Math.PI;
        { const v = avaliarLimiteSeguro(maxStr); if (Number.isFinite(v)) maxVal = v; }
        domains[normalizeParamName(uvMatch[2])] = [minVal, maxVal];
        domains[normalizeParamName(uvMatch[3])] = [minVal, maxVal];
      } else {
        // Ex.: 0 <= theta < 2*pi
        const singleMatch = dStr.match(/(-?\d+(?:\.\d+)?)\s*<=\s*([a-zA-Z_]+)\s*(?:<=|<)\s*(.+)/);
        if (singleMatch) {
          const minVal = parseFloat(singleMatch[1]);
          const maxStr = singleMatch[3].replace(/pi/g, String(Math.PI));
          let maxVal = 2 * Math.PI;
          { const v = avaliarLimiteSeguro(maxStr); if (Number.isFinite(v)) maxVal = v; }
          domains[normalizeParamName(singleMatch[2])] = [minVal, maxVal];
        }
      }
    }
  }

  // Extrair tupla de 3 componentes
  let tupleContent = null;
  if (isEnclosedInParens(rhsExpr)) {
    tupleContent = rhsExpr.trim().slice(1, -1).trim();
  }

  if (!tupleContent) return null;

  const comps = splitTopLevel(tupleContent, ',');
  if (comps.length !== 3) return null;

  // Inferir variáveis livres se não estavam explicitamente na assinatura
  const freeVars = [...new Set(comps.flatMap((c) => inferFreeVariables(c)))];
  if (!var1 || !var2) {
    if (freeVars.length === 2) {
      var1 = freeVars[0];
      var2 = freeVars[1];
    } else {
      return null;
    }
  }

  // Definir domínios padrão se não foram especificados
  const isAngular = (v) => v === 'theta' || v === 'phi' || v === 'u' || v === 'v';
  if (!domains[var1]) {
    domains[var1] = isAngular(var1) ? [0, 2 * Math.PI] : [-5, 5];
  }
  if (!domains[var2]) {
    if (var2 === 'phi') domains[var2] = [0, Math.PI];
    else domains[var2] = isAngular(var2) ? [0, 2 * Math.PI] : [-5, 5];
  }

  return {
    type: 'parametric_surface_3d',
    exprX: comps[0].trim(),
    exprY: comps[1].trim(),
    exprZ: comps[2].trim(),
    vars: [var1, var2],
    domains,
    _desc: 'Superfície Paramétrica 3D'
  };
}
