/** A matriz aumentada [A|b] que a detecção entrega à ferramenta de sistema linear. */
export function matrizDoSistema(params: Record<string, unknown>): number[][] | null {
  const analise = params.gaussianAnalysis as { matrix?: unknown } | undefined;
  const bruta = analise?.matrix ?? params.matrix;
  if (!Array.isArray(bruta) || bruta.length === 0) return null;
  const colunas = Array.isArray(bruta[0]) ? bruta[0].length : 0;
  if (colunas < 2) return null;
  const valida = bruta.every(
    (linha) =>
      Array.isArray(linha) &&
      linha.length === colunas &&
      linha.every((v) => typeof v === 'number' && Number.isFinite(v)),
  );
  return valida ? (bruta as number[][]) : null;
}
