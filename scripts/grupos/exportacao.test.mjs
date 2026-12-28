// Exportações (HTML, PDF, 3D) e segurança: os casos rodam num processo só e compartilham o Vite e o Chrome.
// TEST_CONCURRENCY=1 npm test -- scripts/grupos/exportacao.test.mjs
import '../exigir-limite-memoria.mjs';
import './exportacao-casos-cena3d-exportacao.mjs';
import './exportacao-casos-exportacao-3d-misto.mjs';
import './exportacao-casos-exportacao-midia-offline.mjs';
import './exportacao-casos-pdf-download.mjs';
import './exportacao-casos-xss-adversarial.mjs';
import './exportacao-casos-cena3d-formas3d.mjs';
import './exportacao-casos-exportacao-html.mjs';
import './exportacao-casos-grafos-tikz.mjs';
