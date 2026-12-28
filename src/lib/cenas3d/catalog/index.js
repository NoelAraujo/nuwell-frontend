import fisica from './fisica.js';
import campos from './campos.js';
import quimica from './quimica.js';
import processos from './processos.js';
import mecanica from './mecanica.js';
import eletrica from './eletrica.js';
import optica from './optica.js';
import eletronica from './eletronica.js';
import computacao from './computacao.js';
import matematica from './matematica.js';
import formas from './formas.js';
import { registrar } from './registro.js';

// Catálogo inteiro, só para o editor offline, a CLI e o gerador do índice. O site usa ../carregar.ts.
/** Disciplinas na ordem em que aparecem no menu Adicionar e em Cenas prontas. */
const subjects = [fisica, campos, quimica, processos, mecanica, eletrica, optica, eletronica, computacao, matematica, formas].map(registrar);

export { subjects };
export { defaultsOf, itemOf, items, valuesOf } from './registro.js';
