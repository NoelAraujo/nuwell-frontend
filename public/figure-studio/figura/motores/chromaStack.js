// Adaptado de nuwell-frontend/src/lib/image-bg-remove/chromaStack.ts (núcleo puro existente).
// Transpilação para o laboratório estático; sem alteração da matemática.
/**
 * Composição pura da máscara da ferramenta "Por cor" (spec 004).
 *
 * A ferramenta deixa de ser "uma cor, uma passada, só apagar" e passa a aplicar uma
 * pilha de entradas (cor + tolerância + modo) sobre o instantâneo da máscara. Este
 * módulo não toca em DOM: recebe pixels e a lista, devolve a máscara. É a única fonte
 * de verdade da composição, usada pela prévia e pela aplicação final.
 */
/** Distância euclidiana entre duas cores RGB (mesma regra de hoje). */
export function colorDistance(r1, g1, b1, r2, g2, b2) {
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}
/**
 * Alfa final de cada pixel: parte do instantâneo e aplica as entradas em ordem.
 * A ÚLTIMA entrada que casar decide o alfa — é isso que torna o resultado
 * independente da ordem de edição (FR-006) e faz a ordem da lista ser a regra
 * visível (FR-007).
 *
 * @param base     pixels originais (RGBA), usados para comparar cor
 * @param snapshot máscara (RGBA) no momento da ativação da ferramenta
 * @param entries  entradas em ordem de aplicação (primeira → última)
 * @param out      buffer de saída opcional reutilizável (mesmo tamanho de `snapshot`)
 */
export function composeChromaMask(base, snapshot, entries, out) {
  const dst = out ?? new Uint8ClampedArray(snapshot.length);
  dst.set(snapshot);
  const n = entries.length;
  if (n === 0) return dst;
  // Pré-computa as entradas para o laço quente: evita `Math.hypot` (sqrt) e
  // acessos a objeto por pixel. Comparar distância² <= tolerância² preserva
  // exatamente a regra `<=` de hoje, pois ambos os lados são não negativos.
  const er = new Int16Array(n);
  const eg = new Int16Array(n);
  const eb = new Int16Array(n);
  const tolSq = new Int32Array(n);
  const rm = new Uint8Array(n); // 1 = remove, 0 = keep
  for (let k = 0; k < n; k++) {
    const e = entries[k];
    er[k] = e.rgb[0];
    eg[k] = e.rgb[1];
    eb[k] = e.rgb[2];
    const t = e.tolerance;
    tolSq[k] = t * t;
    rm[k] = e.mode === "remove" ? 1 : 0;
  }
  for (let i = 0; i < dst.length; i += 4) {
    const r = base[i];
    const g = base[i + 1];
    const b = base[i + 2];
    for (let k = 0; k < n; k++) {
      const dr = r - er[k];
      const dg = g - eg[k];
      const db = b - eb[k];
      if (dr * dr + dg * dg + db * db <= tolSq[k]) {
        dst[i + 3] = rm[k] ? 0 : 255;
      }
    }
  }
  return dst;
}
