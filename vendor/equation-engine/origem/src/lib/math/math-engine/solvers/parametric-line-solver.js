/**
 * parametric-line-solver.js
 *
 * Módulo puro responsável pela resolução de retas no espaço R^3 na forma vetorial:
 * r(t) = (x0, y0, z0) + t*(a, b, c)  ou  r(t) = t*(a, b, c) + (x0, y0, z0)
 *
 * Expande para componentes paramétricas escalares:
 * x(t) = x0 + a*t
 * y(t) = y0 + b*t
 * z(t) = z0 + c*t
 *
 * Princípio Clean Code: SRP, modularidade, desacoplamento.
 */

import { splitTopLevel } from '../parsing.js';

/**
 * Extrai componentes numéricas de uma tupla "(x, y, z)"
 * @param {string} tupleStr
 * @returns {number[]|null}
 */
function parseNumericTuple(tupleStr) {
  if (!tupleStr) return null;
  const s = tupleStr.trim();
  const match = s.match(/^\(([^)]+)\)$/);
  if (!match) return null;
  const parts = splitTopLevel(match[1], ',').map((p) => p.trim());
  if (parts.length !== 3) return null;
  const nums = parts.map((p) => parseFloat(p));
  if (nums.some((n) => Number.isNaN(n))) return null;
  return nums;
}

/**
 * Tenta resolver uma equação de reta vetorial em R^3:
 * r(t) = (1,2,3) + t*(4,-1,2)
 * @param {string} line
 * @returns {object|null}
 */
export function tryResolveParametricVectorLine(line) {
  if (!line || typeof line !== 'string') return null;
  const s = line.trim();

  // Procurar r(t) = ... ou lhs = ...
  if (!s.includes('=')) return null;
  const parts = s.split('=', 2).map((p) => p.trim());
  const lhs = parts[0];
  let rhs = parts[1];

  // Remover restrições no final (ex.: t in R ou t \in \mathbb{R})
  rhs = rhs.replace(/,\s*t\s*(?:in|\\in)\s*.*$/i, '').trim();

  // Descobrir variável do parâmetro (ex.: 't' de r(t))
  let paramVar = 't';
  const paramMatch = lhs.match(/^[a-zA-Z_][a-zA-Z0-9_]*\s*\(\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\)$/);
  if (paramMatch) {
    paramVar = paramMatch[1];
  }

  // Padrão 1: (x0, y0, z0) + t*(a, b, c) ou (x0, y0, z0) - t*(a, b, c) ou (x0, y0, z0) + (a, b, c)*t
  const pattern1 = new RegExp(
    `^(\\([^)]+\\))\\s*([+-])\\s*(?:${paramVar}\\s*\\*?\\s*(\\([^)]+\\))|(\\([^)]+\\))\\s*\\*?\\s*${paramVar})$`
  );
  const match1 = rhs.match(pattern1);
  if (match1) {
    const p0 = parseNumericTuple(match1[1]);
    const sign = match1[2] === '-' ? -1 : 1;
    const dirTuple = match1[3] || match1[4];
    const dir = parseNumericTuple(dirTuple);
    if (p0 && dir) {
      return {
        type: 'parametric_3d',
        exprX: `${p0[0]} + (${sign * dir[0]}) * ${paramVar}`,
        exprY: `${p0[1]} + (${sign * dir[1]}) * ${paramVar}`,
        exprZ: `${p0[2]} + (${sign * dir[2]}) * ${paramVar}`,
        indepVar: paramVar,
        domain: [-10, 10],
        _desc: 'Reta no Espaço (Paramétrica 3D)'
      };
    }
  }

  // Padrão 2: t*(a, b, c) + (x0, y0, z0)
  const pattern2 = new RegExp(
    `^(?:${paramVar}\\s*\\*?\\s*(\\([^)]+\\))|(\\([^)]+\\))\\s*\\*?\\s*${paramVar})\\s*([+-])\\s*(\\([^)]+\\))$`
  );
  const match2 = rhs.match(pattern2);
  if (match2) {
    const dirTuple = match2[1] || match2[2];
    const dir = parseNumericTuple(dirTuple);
    const sign = match2[3] === '-' ? -1 : 1;
    const p0 = parseNumericTuple(match2[4]);
    if (p0 && dir) {
      return {
        type: 'parametric_3d',
        exprX: `${sign * p0[0]} + (${dir[0]}) * ${paramVar}`,
        exprY: `${sign * p0[1]} + (${dir[1]}) * ${paramVar}`,
        exprZ: `${sign * p0[2]} + (${dir[2]}) * ${paramVar}`,
        indepVar: paramVar,
        domain: [-10, 10],
        _desc: 'Reta no Espaço (Paramétrica 3D)'
      };
    }
  }

  return null;
}
