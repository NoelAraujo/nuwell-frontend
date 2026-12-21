import camada from './formas/camada.js';
import cenas from './formas/cenas.js';
import solidos from './formas/solidos.js';

/** Formas para criar cenas do zero: sólidos, setas, texto e camadas (folhas com fundo, desenho e imagem). */
export default {
  id: 'formas',
  name: 'Formas e camadas',
  icon: 'M12 3l8 4v10l-8 4-8-4V7zM12 12l8-5M12 12L4 7M12 12v9',
  groups: [solidos, { name: 'Camadas', parts: [camada] }],
  scenes: cenas,
};
