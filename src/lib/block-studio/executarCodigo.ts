import type { RunResult } from '../blocos/codigo/execucao/outputBlocks';

/** Carrega runtimes apenas quando o usuário solicita uma execução. */
export async function executarCodigoDoBloco(
  codigo: string,
  linguagem = 'javascript',
  signal?: AbortSignal,
): Promise<RunResult> {
  const { runCode } = await import('../blocos/codigo/execucao/runCodeRuntime.ts');
  return runCode(codigo, linguagem, { signal });
}

/** Compatibilidade com a saída textual do estúdio, sem avaliar na thread da UI. */
export async function avaliarCodigo(codigo: string, linguagem = 'javascript', signal?: AbortSignal): Promise<string> {
  const resultado = await executarCodigoDoBloco(codigo, linguagem, signal);
  return (
    resultado.blocks.map((bloco) => (bloco.label ? `${bloco.label}\n${bloco.text}` : bloco.text)).join('\n\n') ||
    'Execução concluída sem saída.'
  );
}
