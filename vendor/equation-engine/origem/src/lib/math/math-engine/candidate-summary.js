import { resolveIntegralCandidateWithNerdamer } from '../math-modules/nerdamer-calculus-adapter.js';

export function hasCompleteOdeInitialCondition(candidate) {
  const ic = candidate?.ic;
  if (!candidate || !ic) return false;
  if (candidate.type === 'ode_1st_order') return !!ic.hasY0;
  if (candidate.type === 'ode_2nd_order') return !!ic.hasY0 && !!ic.hasDy0 && ic.hasConsistentT0 !== false;
  return false;
}

export function buildCandidateSummary(candidate) {
  const formatDomainLabel = (domain) => {
    if (!domain) return 'Range automatico';
    const open = domain.lowerInclusive ? '[' : '(';
    const close = domain.upperInclusive ? ']' : ')';
    return `${open}${domain.lowerExpr}, ${domain.upperExpr}${close}`;
  };

  if (!candidate) return { tag: '', variables: '', debugCode: '', warningHtml: '' };
  if (candidate.type === 'indefinite_integral') {
    const symbolic = resolveIntegralCandidateWithNerdamer(candidate);
    const domainLabel = formatDomainLabel(candidate.domain);
    return {
      tag: candidate.type,
      variables: `Variavel: ${candidate.indepVar} | ${domainLabel}`,
      debugCode: symbolic
        ? `F(${candidate.indepVar}) = ${symbolic.text} + C`
        : `F(${candidate.indepVar}) = ∫ ${candidate.expr} d${candidate.indepVar}`,
      warningHtml: symbolic
        ? `Antiderivada simbolica via Nerdamer: ${symbolic.text} + C.`
        : candidate.domain
          ? 'Antiderivada numerica no dominio explicito informado.'
          : 'Antiderivada numerica com range inteligente.'
    };
  }
  if (candidate.type === 'definite_integral') {
    const symbolic = resolveIntegralCandidateWithNerdamer(candidate);
    const approx = Number.isFinite(symbolic?.numeric) ? symbolic.numeric.toFixed(6) : null;
    return {
      tag: candidate.type,
      variables: `Variavel: ${candidate.indepVar} | Limites: [${candidate.lowerExpr}, ${candidate.upperExpr}]`,
      debugCode: symbolic
        ? `∫_${candidate.lowerExpr}^${candidate.upperExpr} ${candidate.expr} d${candidate.indepVar} = ${symbolic.text}`
        : `∫_${candidate.lowerExpr}^${candidate.upperExpr} ${candidate.expr} d${candidate.indepVar}`,
      warningHtml: symbolic
        ? `Resultado simbolico via Nerdamer: ${symbolic.text}${approx && symbolic.text !== approx ? ` (≈ ${approx})` : ''}.`
        : 'Integracao numerica via regra de Simpson.'
    };
  }
  if (candidate.type === 'pde_heat') {
    return {
      tag: candidate.type,
      variables: `Indep: [x, t] | Dep: [${candidate.depVar}]`,
      debugCode: `∂${candidate.depVar}/∂t = (${candidate.alphaExpr}) * ∂²${candidate.depVar}/∂x²`,
      warningHtml: 'Difusao 1D com solver FTCS.'
    };
  }
  if (candidate.type === 'ode_2nd_order' || candidate.type === 'ode_1st_order') {
    return {
      tag: candidate.type,
      variables: `Indep: [${candidate.indepVar}] | Dep: [${candidate.depVar}]`,
      debugCode: candidate.type === 'ode_2nd_order'
        ? `d²${candidate.depVar}/d${candidate.indepVar}² = ${candidate.expr.replace(/__dy__/g, candidate.depVar + "'")}`
        : `d${candidate.depVar}/d${candidate.indepVar} = ${candidate.expr}`,
      warningHtml: hasCompleteOdeInitialCondition(candidate)
        ? 'Condicao inicial completa detectada. Solucao unica com RK45.'
        : 'Sem condicao inicial completa; exibindo campo/familia.'
    };
  }
  if (candidate.type === 'parametric_surface_3d') {
    return {
      tag: candidate.type,
      variables: `[${(candidate.vars || []).join(', ')}]`,
      debugCode: `x = ${candidate.exprX}\ny = ${candidate.exprY}\nz = ${candidate.exprZ}`,
      warningHtml: 'Superfície paramétrica 3D UV.'
    };
  }
  if (candidate.type === 'linear_constraint') {
    return {
      tag: candidate.type,
      variables: `[${(candidate.vars || []).join(', ')}]`,
      debugCode: `${candidate.coeffA}*${candidate.vars[0]} + ${candidate.coeffB}*${candidate.vars[1]} ${candidate.op} ${candidate.rhs}`,
      warningHtml: 'Semiplano de restrição 2D.'
    };
  }
  if (candidate.type.includes('parametric')) {
    return {
      tag: candidate.type,
      variables: `[${candidate.indepVar}] | ${formatDomainLabel(candidate.domain)}`,
      debugCode: candidate.type === 'parametric_3d'
        ? `x = ${candidate.exprX}\ny = ${candidate.exprY}\nz = ${candidate.exprZ}`
        : `x = ${candidate.exprX}\ny = ${candidate.exprY}`,
      warningHtml: ''
    };
  }
  if (candidate.type.includes('vector')) {
    return {
      tag: candidate.type,
      variables: `[${candidate.vars.join(', ')}]`,
      debugCode: `F = (${candidate.exprs.join(', ')})`,
      warningHtml: ''
    };
  }
  return {
    tag: candidate.type,
    variables: candidate.vars
      ? `[${candidate.vars.join(', ')}]${candidate.domains ? ` | ${candidate.vars.filter((value) => candidate.domains[value]).map((value) => `${value}: ${formatDomainLabel(candidate.domains[value])}`).join(' | ')}` : ''}`
      : `[${candidate.indepVar}] | ${formatDomainLabel(candidate.domain)}`,
    debugCode: `Expr: ${candidate.expr}`,
    warningHtml: ''
  };
}
