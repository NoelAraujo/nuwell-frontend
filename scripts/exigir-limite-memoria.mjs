/**
 * OBRIGATÓRIO: não remover para fazer um teste passar. Dois travamentos motivaram
 * este portão. Execute `npm test -- scripts/arquivo.test.mjs` ou `scripts/testes.sh`.
 * systemd-run limita Node + Vite + Chrome juntos; só limitar heap/timeout não basta.
 * Detalhes: docs/TESTES-E-MEMORIA.md e scripts/AGENTS.md.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export function exigirLimiteMemoria() {
  try {
    const grupo = readFileSync('/proc/self/cgroup', 'utf8')
      .split('\n')
      .find((l) => l.startsWith('0::'))
      ?.slice(3);
    if (!grupo || process.env.NUWELL_TEST_MEMORY_LIMITED !== '1') throw new Error('launcher ausente');
    const base = join('/sys/fs/cgroup', grupo);
    const max = readFileSync(join(base, 'memory.max'), 'utf8').trim();
    const swap = readFileSync(join(base, 'memory.swap.max'), 'utf8').trim();
    if (!/^\d+$/.test(max) || BigInt(max) <= 0n || swap !== '0') throw new Error('cgroup sem teto ou com swap');
  } catch {
    throw new Error(
      'Teste bloqueado: falta limite real de memória via systemd-run. Use npm test -- scripts/arquivo.test.mjs, scripts/testes.sh ou scripts/teste-memoria-limitada.sh <comando>. Não remova este portão. Veja docs/TESTES-E-MEMORIA.md.',
    );
  }
}
exigirLimiteMemoria();
