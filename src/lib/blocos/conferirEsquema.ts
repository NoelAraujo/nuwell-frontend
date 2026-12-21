const objeto = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
interface Regra {
  type?: string;
  enum?: unknown[];
  properties?: Record<string, unknown>;
  required?: string[];
  /** `true` aceita chaves livres; por omissão, campo fora de `properties` é erro. */
  additionalProperties?: boolean;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  maxItems?: number;
  items?: unknown;
}
const falha = (caminho: string, motivo: string) => `${caminho}: ${motivo}.`;

/** O mesmo esquema governa validação em memória e o contrato publicado. Devolve a primeira falha, ou `null`. */
export function conferir(valor: unknown, regra: Regra, caminho: string): string | null {
  if (regra.enum && !regra.enum.includes(valor)) return falha(caminho, 'valor inválido');
  switch (regra.type) {
    case 'object':
      return conferirObjeto(valor, regra, caminho);
    case 'integer':
      if (!Number.isInteger(valor)) return falha(caminho, 'precisa ser inteiro');
      return conferirNumero(valor, regra, caminho);
    case 'number':
      return conferirNumero(valor, regra, caminho);
    case 'boolean':
      return typeof valor === 'boolean' ? null : falha(caminho, 'precisa ser booleano');
    case 'string':
      return conferirTexto(valor, regra, caminho);
    case 'array':
      return conferirLista(valor, regra, caminho);
    default:
      return null;
  }
}

function conferirObjeto(valor: unknown, regra: Regra, caminho: string): string | null {
  if (!objeto(valor)) return falha(caminho, 'precisa ser objeto');
  const campos = regra.properties ?? {};
  for (const chave of Object.keys(valor)) {
    if (!Object.hasOwn(campos, chave)) {
      if (regra.additionalProperties === true) continue;
      return falha(caminho, `campo desconhecido "${chave}"`);
    }
    const erro = conferir(valor[chave], campos[chave] as Regra, `${caminho}.${chave}`);
    if (erro) return erro;
  }
  for (const chave of regra.required ?? []) {
    if (!Object.hasOwn(valor, chave)) return falha(caminho, `${chave} é obrigatório`);
  }
  return null;
}

function conferirNumero(valor: unknown, regra: Regra, caminho: string): string | null {
  const { minimum, maximum, exclusiveMinimum } = regra;
  const valido =
    typeof valor === 'number' &&
    Number.isFinite(valor) &&
    (minimum === undefined || valor >= minimum) &&
    (maximum === undefined || valor <= maximum) &&
    (exclusiveMinimum === undefined || valor > exclusiveMinimum);
  return valido ? null : falha(caminho, 'número fora dos limites');
}

function conferirTexto(valor: unknown, regra: Regra, caminho: string): string | null {
  if (typeof valor !== 'string') return falha(caminho, 'precisa ser texto');
  const tamanho = [...valor].length;
  if (
    (regra.minLength !== undefined && tamanho < regra.minLength) ||
    (regra.maxLength !== undefined && tamanho > regra.maxLength)
  ) {
    return falha(caminho, 'comprimento inválido');
  }
  if (regra.pattern && !new RegExp(regra.pattern).test(valor)) return falha(caminho, 'formato inválido');
  return null;
}

function conferirLista(valor: unknown, regra: Regra, caminho: string): string | null {
  if (!Array.isArray(valor)) return falha(caminho, 'precisa ser lista');
  if (regra.maxItems !== undefined && valor.length > regra.maxItems)
    return falha(caminho, 'quantidade acima do limite');
  for (const [indice, item] of valor.entries()) {
    const erro = conferir(item, regra.items as Regra, `${caminho}[${indice}]`);
    if (erro) return erro;
  }
  return null;
}
