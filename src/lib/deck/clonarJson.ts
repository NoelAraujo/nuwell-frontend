const LIMITE_TEXTO_CURTO = 16_384;
const PREFIXO_REFERENCIA = '\u0000nuwell:';

/** Clona com as regras de JSON, reaproveitando strings grandes e imutáveis. */
export function clonarJson<T>(valor: T): T {
  const textos: string[] = [];
  const json = JSON.stringify(valor, (_chave, item: unknown) => {
    if (typeof item !== 'string' || (item.length < LIMITE_TEXTO_CURTO && !item.startsWith(PREFIXO_REFERENCIA))) {
      return item;
    }
    const indice = textos.push(item) - 1;
    return PREFIXO_REFERENCIA + indice;
  });
  return JSON.parse(json, (_chave, item: unknown) =>
    typeof item === 'string' && item.startsWith(PREFIXO_REFERENCIA)
      ? textos[Number(item.slice(PREFIXO_REFERENCIA.length))]
      : item,
  ) as T;
}
