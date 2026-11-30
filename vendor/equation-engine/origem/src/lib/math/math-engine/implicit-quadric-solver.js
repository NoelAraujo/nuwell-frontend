/**
 * implicit-quadric-solver.js
 *
 * Módulo puro responsável por identificar e resolver formas implícitas e quádricas:
 * - Esferas, elipsoides, hiperboloides, cones e paraboloides em 3D
 * - Conicas implícitas em 2D (círculos, elipses, hipérboles)
 * - Decomposição de igualdades encadeadas (A = B = C)
 *
 * Princípio Clean Code: Funções puras, pequenas, autoexplicativas e testáveis (SRP).
 */

/**
 * Decompõe igualdades encadeadas como:
 * f(x) = -2(x-1)(x-5) = -2x^2+12x-10
 * em pares equivalentes:
 * ['f(x) = -2(x-1)(x-5)', 'f(x) = -2x^2+12x-10']
 *
 * O `=` de uma INEQUAÇÃO (`<=`, `>=`, `!=`, `==`) não é igualdade encadeada: em
 * `\pi(x_1,x_2)=2x_1+x_2\le 40` ele era contado como segundo `=`, a linha era
 * partida em `2x_1+x_2<` e `40`, e a restrição linear (`Semiplano`) nunca era
 * detectada — no lugar dela apareciam duas "Superfícies 3D" com expressão
 * inválida.
 *
 * @param {string} line
 * @returns {string[]}
 */
export function resolveChainedEqualities(line) {
  if (!line) return [];
  const s = String(line).trim();
  const REAL_EQUALITY = /(?<![<>=!])=(?!=)/g;
  const equalsCount = (s.match(REAL_EQUALITY) || []).length;
  if (equalsCount < 2) return [s];

  // Se começar com atribuição f(...) = expr1 = expr2
  const match = s.match(/^([a-zA-Z_][a-zA-Z0-9_]*(?:\([^()]+\))?)\s*=\s*(.+)$/);
  if (match) {
    const lhs = match[1].trim();
    const rhsFull = match[2].trim();
    const parts = rhsFull.split(new RegExp(REAL_EQUALITY.source)).map((p) => p.trim()).filter(Boolean);
    if (parts.some((p) => p.includes(','))) return [s];
    if (parts.length >= 2) {
      return parts.map((part) => `${lhs} = ${part}`);
    }
  }

  return [s];
}

/**
 * Tenta resolver uma equação implícita ou quádrica em 3D para isolar z:
 * - Se linear em z (ex.: x + y + z = 1 ou f(x,y,z) = x^2/4 + y^2/9 - z):
 *     retorna candidate 'surface_3d' com z = g(x, y)
 * - Se quadrática em z (ex.: x^2+y^2+z^2 = 25 ou (x-1)^2+(y-2)^2+(z+1)^2 = 9 ou f(x,y,z) = x^2+y^2+z^2-9):
 *     retorna candidate 'surface_3d_pm' com z = z0 ± sqrt(g(x, y))
 *
 * @param {string} line
 * @returns {object|null}
 */
export function tryResolveImplicit3DQuadric(line) {
  if (!line) return null;
  const s = line.trim();

  // 1. Caso f(x,y,z) = expr
  const fxyzMatch = s.match(/^[a-zA-Z_][a-zA-Z0-9_]*\s*\(\s*x\s*,\s*y\s*,\s*z\s*\)\s*=\s*(.+)$/i);
  if (fxyzMatch) {
    const expr = fxyzMatch[1].trim();
    return solveQuadricExpressionForZ(expr, '0');
  }

  // 2. Caso LHS = RHS com x, y, z
  if (s.includes('=')) {
    const [lhs, rhs] = s.split('=', 2).map((p) => p.trim());
    const hasX = /\bx\b/.test(s);
    const hasY = /\by\b/.test(s);
    const hasZ = /\bz\b/.test(s);

    if (hasX && hasY && hasZ) {
      // Caso plano linear: x + y + z = 1
      const planeMatch = s.match(/^x\s*\+\s*y\s*\+\s*z\s*=\s*(.+)$/i);
      if (planeMatch) {
        const val = planeMatch[1].trim();
        return {
          type: 'surface_3d',
          expr: `${val} - x - y`,
          vars: ['x', 'y'],
          _desc: 'Superfície 3D (Plano)'
        };
      }

      return solveQuadricExpressionForZ(lhs, rhs);
    }
  }

  return null;
}

/**
 * Resolve algebricamente f(x,y,z) = rhs em relação a z.
 * Suporta esferas, elipsoides, paraboloides, hiperboloides e cones.
 * @param {string} lhs
 * @param {string} rhs
 * @returns {object|null}
 */
function solveQuadricExpressionForZ(lhs, rhs) {
  // 1. Caso linear em z: ... - z = 0 ou ... + z = 0
  const minusZMatch = lhs.match(/^(.*?)\s*-\s*z$/);
  if (minusZMatch) {
    const gxy = minusZMatch[1].trim();
    return {
      type: 'surface_3d',
      expr: rhs === '0' ? gxy : `(${gxy}) - (${rhs})`,
      vars: ['x', 'y'],
      _desc: 'Superfície 3D (Paraboloide)'
    };
  }

  const plusZMatch = lhs.match(/^(.*?)\s*\+\s*z$/);
  if (plusZMatch) {
    const gxy = plusZMatch[1].trim();
    return {
      type: 'surface_3d',
      expr: rhs === '0' ? `-(${gxy})` : `(${rhs}) - (${gxy})`,
      vars: ['x', 'y'],
      _desc: 'Superfície 3D'
    };
  }

  // 2. Extração robusta de termos quadráticos em x, y, z
  const fullEq = `${lhs}=${rhs}`;
  // Captura termos como: x^2, (x-1)^2, ((x^2)/(4)), + (y^2/16), - ((z^2)/(25))
  const termRegex = /([+-]?)\s*(?:\(+)?\s*(\([xyz]\s*[+-]\s*\d+(?:\.\d+)?\)|[xyz])\s*(?:\^2|\^\(2\))\s*(?:\)+)?(?:\s*\/\s*(?:\(+)?(\d+(?:\.\d+)?)(?:\)+)?)?(?:\)+)?/g;
  const terms = {};
  let m;
  while ((m = termRegex.exec(fullEq)) !== null) {
    const rawTerm = m[2];
    if (!rawTerm) continue;
    const v = rawTerm.includes('x') ? 'x' : (rawTerm.includes('y') ? 'y' : (rawTerm.includes('z') ? 'z' : null));
    if (!v) continue;
    const sign = m[1] === '-' ? -1 : 1;
    const denom = m[3] ? parseFloat(m[3]) : 1;
    terms[v] = {
      termStr: rawTerm.startsWith('(') ? `${rawTerm}^2` : `${rawTerm}^2`,
      rawTerm,
      coeff: sign / denom,
      denom,
      sign,
    };
  }

  // Se não tem termo em z, não resolve como superfície z = f(x, y)
  if (!terms.z) return null;

  // 3. Extração da constante isolada (R^2, 1, 9, etc.)
  let rhsConst = 0;
  const constMatch1 = fullEq.match(/=\s*([+-]?\d+(?:\.\d+)?)/);
  if (constMatch1 && constMatch1[1] !== '0') {
    rhsConst = parseFloat(constMatch1[1]);
  } else {
    const constMatch2 = lhs.match(/[+-]\s*(\d+(?:\.\d+)?)\s*$/);
    if (constMatch2) {
      const isNeg = constMatch2[0].trim().startsWith('-');
      rhsConst = isNeg ? parseFloat(constMatch2[1]) : -parseFloat(constMatch2[1]);
    }
  }

  // Se todos os sinais dos termos quadráticos são positivos e a constante é <= 0 (ex.: x^2 + y^2 + z^2 <= 0)
  // ou todos negativos e constante >= 0: não é uma superfície real (é ponto degenerado ou conjunto vazio).
  if (terms.x && terms.y && terms.z) {
    if (terms.x.sign === 1 && terms.y.sign === 1 && terms.z.sign === 1 && rhsConst <= 0) {
      return null;
    }
    if (terms.x.sign === -1 && terms.y.sign === -1 && terms.z.sign === -1 && rhsConst >= 0) {
      return null;
    }
  }

  const zSign = terms.z.sign;
  const zDenom = terms.z.denom;
  // zTerm = zDenom * [ zSign * rhsConst - (zSign * signX / denomX) * xTerm - (zSign * signY / denomY) * yTerm ]
  const parts = [];
  const effConst = rhsConst * zSign;
  if (effConst !== 0) parts.push(`${effConst}`);
  if (terms.x) {
    const effSignX = -(terms.x.sign * zSign);
    const signStr = effSignX === 1 ? '+' : '-';
    parts.push(terms.x.denom === 1 ? `${signStr} ${terms.x.termStr}` : `${signStr} (${terms.x.termStr}/${terms.x.denom})`);
  }
  if (terms.y) {
    const effSignY = -(terms.y.sign * zSign);
    const signStr = effSignY === 1 ? '+' : '-';
    parts.push(terms.y.denom === 1 ? `${signStr} ${terms.y.termStr}` : `${signStr} (${terms.y.termStr}/${terms.y.denom})`);
  }

  let inner = parts.join(' ').trim();
  if (!inner) inner = '0';
  if (inner.startsWith('+ ')) inner = inner.slice(2);

  if (zDenom !== 1) {
    inner = `${zDenom} * (${inner})`;
  }

  // Se o termo de z é deslocado: (z - z0)^2
  let zOffset = 0;
  if (terms.z.rawTerm.startsWith('(')) {
    const offMatch = terms.z.rawTerm.match(/\(\s*z\s*([+-]\s*\d+(?:\.\d+)?)\s*\)/);
    if (offMatch) {
      zOffset = -parseFloat(offMatch[1].replace(/\s+/g, ''));
    }
  }

  const zBase = zOffset !== 0 ? `${zOffset} + ` : '';
  const zBaseNeg = zOffset !== 0 ? `${zOffset} - ` : '-';

  // ── Domínio do "chapéu" (esfera/elipsoide/hiperboloide de uma folha) ──────
  // A malha quadrada é a pior escolha para um domínio com fronteira elíptica:
  // as células fora do domínio viram `null` (grade jogada fora) e a fronteira é
  // aproximada por uma ESCADA, então as duas folhas ± não fecham na mesma borda
  // — dentes de serra na silhueta (esfera) ou "coroa" serrilhada na garganta
  // (hiperboloide de uma folha). Declarando o domínio, o plot alinha a malha à
  // elipse.
  //
  //   inner = C − A·(x−cx)² − B·(y−cy)² ≥ 0  → DENTRO da elipse  (ρ ∈ [0, 1])
  //   inner = A·(x−cx)² + B·(y−cy)² − C ≥ 0  → FORA da elipse    (ρ ≥ 1)
  let polarDomain = null;
  if (terms.x && terms.y) {
    const innerCoeffX = (-(terms.x.sign * zSign)) / terms.x.denom;
    const innerCoeffY = (-(terms.y.sign * zSign)) / terms.y.denom;
    const centerX = extractLinearOffset(terms.x.rawTerm, 'x');
    const centerY = extractLinearOffset(terms.y.rawTerm, 'y');

    if (innerCoeffX < 0 && innerCoeffY < 0 && effConst > 0) {
      polarDomain = {
        centerX,
        centerY,
        radiusX: Math.sqrt(effConst / -innerCoeffX),
        radiusY: Math.sqrt(effConst / -innerCoeffY),
        innerRatio: 0,
      };
    } else if (innerCoeffX > 0 && innerCoeffY > 0 && effConst < 0) {
      // Hiperboloide de uma folha: existe só fora da elipse (a garganta é o
      // contorno onde z = 0).
      polarDomain = {
        centerX,
        centerY,
        radiusX: Math.sqrt(-effConst / innerCoeffX),
        radiusY: Math.sqrt(-effConst / innerCoeffY),
        innerRatio: 1,
      };
    }
  }

  return {
    type: 'surface_3d_pm',
    expr: `${zBase}sqrt(${inner})`,
    exprPositive: `${zBase}sqrt(${inner})`,
    exprNegative: `${zBaseNeg}sqrt(${inner})`,
    vars: ['x', 'y'],
    polarDomain,
    _desc: 'Superfície 3D (Quádrica ±)'
  };
}

/**
 * Centro de um termo quadrático deslocado: `(x-1)` → 1, `(x+2)` → -2, `x` → 0.
 * @param {string} rawTerm
 * @param {string} variable
 * @returns {number}
 */
function extractLinearOffset(rawTerm, variable) {
  const match = String(rawTerm || '').match(new RegExp(`\\(\\s*${variable}\\s*([+-]\\s*\\d+(?:\\.\\d+)?)\\s*\\)`));
  if (!match) return 0;
  return -parseFloat(match[1].replace(/\s+/g, ''));
}

/**
 * Tenta resolver uma cônica implícita em 2D:
 * ex.: x^2 + y^2 = 16 ou x^2/4 - y^2/9 = 1
 *
 * Devolve APENAS a curva 2D (dois ramos ±). A antiga superfície "Cilindro 3D"
 * (`z = R² − x²`) era um cilindro PARABÓLICO — não a superfície do cilindro
 * circular `x² + y² = R²`, que exige parametrização (x=R cos u, y=R sen u, z=v).
 * Exibir a figura errada era pior do que não exibir nada.
 *
 * `equalScale: true` pede escala igual entre os eixos (o círculo precisa
 * parecer redondo) — ver `overlays/plot/candidateAspect.ts`.
 *
 * @param {string} line
 * @returns {object[]|null}
 */
export function tryResolveImplicit2DConic(line) {
  if (!line || !line.includes('=')) return null;
  const s = line.trim();
  const [lhs, rhs] = s.split('=', 2).map((p) => p.trim());

  const hasX = /\bx\b/.test(s);
  const hasY = /\by\b/.test(s);
  const hasZ = /\bz\b/.test(s);
  if (!hasX || !hasY || hasZ) return null;

  // Círculo simples: x^2 + y^2 = R^2
  const circleMatch = s.match(/^x\s*(?:\^2|\^\(2\))\s*\+\s*y\s*(?:\^2|\^\(2\))\s*=\s*([+-]?\d+(?:\.\d+)?)$/);
  if (circleMatch) {
    const r2 = parseFloat(circleMatch[1]);
    if (r2 <= 0) return null; // Degenerado ou vazio
    const inner = `${r2} - x^2`;
    return [
      {
        type: 'line_2d',
        exprs: [`sqrt(${inner})`, `-sqrt(${inner})`],
        indepVar: 'x',
        equalScale: true,
        _desc: 'Curva 2D (Círculo ±)'
      }
    ];
  }

  // Cônica com frações: x^2/a^2 ± y^2/b^2 = 1
  const conicFracMatch = s.match(
    /(?:\(+)?x\s*(?:\^2|\^\(2\))(?:\)+)?\s*\/\s*(?:\(+)?(\d+)(?:\)+)?\s*([+-])\s*(?:\(+)?y\s*(?:\^2|\^\(2\))(?:\)+)?\s*\/\s*(?:\(+)?(\d+)(?:\)+)?\s*=\s*(\d+)/
  );
  if (conicFracMatch) {
    const a2 = conicFracMatch[1];
    const sign = conicFracMatch[2];
    const b2 = conicFracMatch[3];
    const rhsVal = conicFracMatch[4];

    const innerY2 = sign === '+'
      ? `${b2} * (${rhsVal} - x^2/${a2})`
      : `${b2} * (x^2/${a2} - ${rhsVal})`;

    return [
      {
        type: 'line_2d',
        exprs: [`sqrt(${innerY2})`, `-sqrt(${innerY2})`],
        indepVar: 'x',
        equalScale: true,
        _desc: 'Curva 2D (Cônica ±)'
      }
    ];
  }

  return null;
}
