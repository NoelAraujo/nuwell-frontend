/** Linhas são base 1. Intervalos só são expandidos dentro do tamanho da fonte. */
export function interpretarLinhasDestacadas(entrada: string, total: number): number[] | null {
  if (!entrada.trim()) return [];
  const linhas = new Set<number>();
  for (const parte of entrada.split(',')) {
    const numeros = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(parte);
    if (!numeros) return null;
    const inicio = Number(numeros[1]);
    const fim = numeros[2] === undefined ? inicio : Number(numeros[2]);
    if (!Number.isSafeInteger(inicio) || !Number.isSafeInteger(fim) || inicio < 1 || fim < inicio || fim > total)
      return null;
    for (let linha = inicio; linha <= fim; linha++) linhas.add(linha);
  }
  return [...linhas].sort((a, b) => a - b);
}
