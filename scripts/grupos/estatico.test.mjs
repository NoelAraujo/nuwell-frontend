// Site estático, com um build só: os casos rodam num processo só e compartilham o build.
// TEST_CONCURRENCY=1 npm test -- scripts/grupos/estatico.test.mjs
import '../exigir-limite-memoria.mjs';
import './estatico-casos-importacao-corpus.mjs';
import './estatico-casos-importacao-formatos.mjs';
import './estatico-casos-importacao-navegador.mjs';
import './estatico-casos-importacao-worker.mjs';
import './estatico-casos-projetos-persistencia.mjs';
