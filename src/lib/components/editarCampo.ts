/**
 * Escreve `value` no campo `field` (caminho com pontos, ex.: `items.2.titulo`) de uma
 * cópia profunda de `source` (round-trip JSON, como o dado do bloco é persistido).
 * Devolve `null` se o caminho não existe: nada é escrito.
 */
export function editarCampo(source: unknown, field: string, value: string): Record<string, unknown> | null {
  const data = JSON.parse(JSON.stringify(source)) as Record<string, unknown>;
  const parts = field.split('.');
  let cursor: unknown = data;
  for (const part of parts.slice(0, -1)) {
    if (Array.isArray(cursor)) cursor = cursor[Number(part)];
    else if (cursor && typeof cursor === 'object') cursor = (cursor as Record<string, unknown>)[part];
    else return null;
  }
  const last = parts.at(-1)!;
  if (Array.isArray(cursor)) {
    const index = Number(last);
    if (!Number.isInteger(index) || index < 0 || index >= cursor.length) return null;
    cursor[index] = value;
  } else if (cursor && typeof cursor === 'object') {
    (cursor as Record<string, unknown>)[last] = value;
  } else return null;
  // Lista: `itens` é sempre o texto de primeiro nível de `estrutura` (ver deck/dividir.ts).
  if (parts[0] === 'estrutura' && Array.isArray(data.estrutura) && Array.isArray(data.itens)) {
    data.itens = (data.estrutura as { texto?: unknown }[]).map((item) => String(item?.texto ?? ''));
  }
  return data;
}
