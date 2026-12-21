import geometrica from './optica/geometrica.js';
import ondas from './optica/ondas.js';
import instrumentos from './optica/instrumentos.js';
import avancada from './optica/avancada.js';

/** Laboratório de óptica: a luz é traçada entre as peças (src/optics). */
export default {
  id: 'optica',
  name: 'Óptica',
  icon: 'M3 12h6M9 12l4-5v10zM13 12h8M17 9l4 3-4 3',
  groups: [...geometrica.groups, ...ondas.groups, ...instrumentos.groups, ...avancada.groups],
  scenes: [...geometrica.scenes, ...ondas.scenes, ...instrumentos.scenes, ...avancada.scenes],
};
