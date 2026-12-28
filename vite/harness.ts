import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const PASTA = fileURLToPath(new URL('../harness', import.meta.url));
const RAIZ = fileURLToPath(new URL('..', import.meta.url));

/**
 * Liga o assistente de IA junto com `npm run dev`. Os servidores dos testes ficam de fora,
 * assim como quem aponta NUWELL_HARNESS para outro lugar ou já tem um harness no ar.
 */
export function harness(endereco: string): Plugin {
  // Quando o Vite reinicia, o servidor novo é montado antes de o antigo fechar: o processo
  // fica no objeto global para o novo encerrá-lo (e carregar o código atual) em vez de o ver "no ar".
  const global = globalThis as { nuwellHarness?: ChildProcess };
  let meu: ChildProcess | undefined;
  const parar = () => meu?.kill();
  return {
    name: 'nuwell:harness',
    apply: 'serve',
    async configureServer(server) {
      if (process.env.npm_lifecycle_event !== 'dev' || process.env.NUWELL_HARNESS?.trim()) return;
      const anterior = global.nuwellHarness;
      if (anterior && anterior.exitCode === null && anterior.signalCode === null) {
        await new Promise((fim) => {
          anterior.once('exit', fim);
          anterior.kill();
        });
      }
      const noAr = await fetch(`${endereco}/api/estado`, { signal: AbortSignal.timeout(1500) }).then(
        () => true,
        () => false,
      );
      if (noAr) return;
      const porta = new URL(endereco).port;
      meu = spawn('python3', ['-B', '-m', 'harness.servidor', '--porta', porta, '--raiz', RAIZ], {
        cwd: PASTA,
        stdio: ['ignore', 'ignore', 'inherit'],
      });
      global.nuwellHarness = meu;
      meu.on('error', (erro) => server.config.logger.warn(`Assistente de IA desligado: ${erro.message}`));
      server.httpServer?.once('close', parar);
      process.once('exit', parar);
    },
  };
}
