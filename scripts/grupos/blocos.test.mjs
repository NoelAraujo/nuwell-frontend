// Blocos com página de fixture própria: os casos rodam num processo só e compartilham o Vite e o Chrome.
// TEST_CONCURRENCY=1 npm test -- scripts/grupos/blocos.test.mjs
import '../exigir-limite-memoria.mjs';
import './blocos-casos-cena3d-motor.mjs';
import './blocos-casos-comparacao-arquivos.mjs';
import './blocos-casos-comparacao-estudio.mjs';
import './blocos-casos-dinamico-cientifico.mjs';
import './blocos-casos-objeto3d-carregador.mjs';
import './blocos-casos-timeline-render.mjs';
import './blocos-casos-vazado-efeitos.mjs';
import './blocos-casos-vazado-imagem.mjs';
import './blocos-casos-vazado-imagem-modo-navegador.mjs';
import './blocos-casos-dispositivo.mjs';
import './blocos-casos-dispositivo-zoom-pisca.mjs';
