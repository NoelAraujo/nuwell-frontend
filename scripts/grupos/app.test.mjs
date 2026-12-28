// Telas do app: os casos rodam num processo só e compartilham o Vite e o Chrome.
// TEST_CONCURRENCY=1 npm test -- scripts/grupos/app.test.mjs
import '../exigir-limite-memoria.mjs';
import './app-casos-abrir-espaco.mjs';
import './app-casos-acessibilidade-responsivo.mjs';
import './app-casos-dashboard-ux.mjs';
import './app-casos-codigo-interface.mjs';
import './app-casos-pasta-local-pacote-agente.mjs';
import './app-casos-equacaoCorridas.mjs';
import './app-casos-estatisticas.mjs';
import './app-casos-atividade-mobile.mjs';
