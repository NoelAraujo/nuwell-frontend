// Chaves de ordem: cada item guarda a sua, então inserir e mover não reescreve a lista.
const DIGITOS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/** Uma chave entre `a` e `b` (sorteada, para duas pessoas não colidirem). */
export function chaveEntre(a: string, b: string | null): string {
  let saida = '';
  let teto = b;
  for (let i = 0; ; i++) {
    const x = i < a.length ? DIGITOS.indexOf(a[i]!) : 0;
    const y = teto !== null && i < teto.length ? DIGITOS.indexOf(teto[i]!) : DIGITOS.length;
    if (y - x > 1) {
      const meio = x + 1 + Math.floor(Math.random() * (y - x - 1));
      return saida + DIGITOS[meio]! + DIGITOS[1 + Math.floor(Math.random() * (DIGITOS.length - 1))]!;
    }
    saida += DIGITOS[x];
    if (y - x === 1) teto = null;
  }
}

/** Chaves para a sequência dada, mantendo o máximo possível das atuais. */
export function reordenar(atuais: readonly (string | undefined)[]): string[] {
  // Maior subsequência crescente: esses itens não precisam de chave nova.
  const melhor: number[] = [];
  const antes: number[] = [];
  atuais.forEach((chave, i) => {
    if (!chave) return;
    let p = melhor.length;
    while (p > 0 && atuais[melhor[p - 1]!]! >= chave) p--;
    antes[i] = p > 0 ? melhor[p - 1]! : -1;
    melhor[p] = i;
  });
  const mantidos = new Set<number>();
  for (let i = melhor.at(-1) ?? -1; i >= 0; i = antes[i]!) mantidos.add(i);
  const saida: string[] = [];
  let anterior = '';
  atuais.forEach((chave, i) => {
    if (!mantidos.has(i)) {
      const proxima = atuais.find((_, j) => j > i && mantidos.has(j)) ?? null;
      chave = chaveEntre(anterior, proxima);
    }
    saida.push((anterior = chave!));
  });
  return saida;
}
