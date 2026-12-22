// Peças disponíveis nesta página. Cada disciplina entra uma vez: o site registra sob demanda (../carregar.ts);
// o editor offline e a CLI registram todas de uma vez (./index.js).
const items = new Map();

function registrar(subject) {
  for (const { parts } of subject.groups) for (const part of parts) items.set(part.id, part);
  return subject;
}
const itemOf = (o) => items.get(o?.fixture);
const defaultsOf = (def) => Object.fromEntries((def.params || []).map((p) => [p.key, p.value]));
/** Valores da peça. Parâmetros criados depois de a cena ser salva usam o padrão. */
const valuesOf = (o) => ({ ...defaultsOf(itemOf(o)), ...o.params });

export { defaultsOf, itemOf, items, registrar, valuesOf };
