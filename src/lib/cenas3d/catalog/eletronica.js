import passivos from './eletronica/passivos.js';
import semicondutores from './eletronica/semicondutores.js';
import fontes from './eletronica/fontes.js';
import instrumentos from './eletronica/instrumentos.js';
import integrados from './eletronica/integrados.js';
import saidas from './eletronica/saidas-controle.js';
import cenas from './eletronica/cenas.js';
import arduino from './eletronica/arduino.js';

const partes = [arduino, fontes, instrumentos, passivos, semicondutores, integrados, saidas, cenas];

/** Laboratório de eletrônica: o circuito é resolvido entre as peças (src/circuits). */
export default {
  id: 'eletronica',
  name: 'Eletrônica',
  icon: 'M2 12h5M7 8h10v8H7zM17 12h5M10 8V4M14 8V4M10 20v-4M14 20v-4',
  groups: partes.flatMap((p) => p.groups),
  scenes: partes.flatMap((p) => p.scenes),
};
