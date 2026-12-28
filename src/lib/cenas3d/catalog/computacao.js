import base from './computacao/base.js';
import cpu from './computacao/cpu.js';
import memoria from './computacao/memoria.js';
import gpu from './computacao/gpu.js';
import comunicacao from './computacao/comunicacao.js';
import chips from './computacao/chips.js';

const partes = [base, cpu, memoria, gpu, comunicacao, chips];

/** Laboratório de computação: arquitetura, memória, GPU, comunicação e sistema (ver computacao/CONTRATO.md). */
export default {
  id: 'computacao',
  name: 'Computação',
  icon: 'M7 7h10v10H7zM9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4',
  groups: partes.flatMap((p) => p.groups),
  scenes: partes.flatMap((p) => p.scenes),
};
