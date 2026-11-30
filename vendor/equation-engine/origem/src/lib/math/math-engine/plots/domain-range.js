/**
 * Aplica limites digitados isoladamente a um domínio de um eixo.
 * Um lado vazio preserva o limite original (ou o default da família).
 */
export function resolveDomainPair(toDomainBound, rawLower, rawUpper, original, fallback) {
  const lower = toDomainBound(rawLower);
  const upper = toDomainBound(rawUpper);
  const base = original || fallback;
  const effectiveLower = lower === null ? base[0] : lower;
  const effectiveUpper = upper === null ? base[1] : upper;
  if (!(effectiveUpper > effectiveLower)) return base;
  return [effectiveLower, effectiveUpper];
}
