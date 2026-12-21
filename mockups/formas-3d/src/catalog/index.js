import fisica from './fisica.js';
import campos from './campos.js';
import quimica from './quimica.js';
import processos from './processos.js';
import mecanica from './mecanica.js';
import eletrica from './eletrica.js';
import optica from './optica.js';

/** Disciplinas na ordem em que aparecem no menu Adicionar e em Cenas prontas. */
const subjects = [fisica, campos, quimica, processos, mecanica, eletrica, optica];
const items = new Map(subjects.flatMap((s) => s.groups.flatMap((g) => g.parts.map((p) => [p.id, p]))));
const itemOf = (o) => items.get(o?.fixture);
const defaultsOf = (def) => Object.fromEntries((def.params || []).map((p) => [p.key, p.value]));
/** Valores da peça. Parâmetros criados depois de a cena ser salva usam o padrão. */
const valuesOf = (o) => ({ ...defaultsOf(itemOf(o)), ...o.params });

export { defaultsOf, itemOf, items, subjects, valuesOf };
