import { bancoNavegador } from '../projetos/bancoNavegador';
import { modoArmazenamento } from '../projetos/modoArmazenamento.svelte';
import type { WorkspaceCommand, WorkspaceResult, WorkspaceSnapshot } from './types';
/**
 * Lê o JSON da resposta e converte o campo `erro` em exceção.
 * `falha` é o prefixo usado quando o servidor responde sem `erro`.
 */
export async function lerRespostaJson<T>(response: Response, falha = 'A operação falhou'): Promise<T> {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.erro || `${falha} (${response.status}).`);
  return body as T;
}
export async function loadWorkspace(): Promise<WorkspaceSnapshot> {
  if (modoArmazenamento.ehNavegador) return bancoNavegador.loadWorkspace();
  return lerRespostaJson(await fetch('/api/workspace'));
}
export async function workspaceCommand(command: WorkspaceCommand): Promise<WorkspaceResult> {
  if (modoArmazenamento.ehNavegador) {
    const res = await bancoNavegador.workspaceCommand(command);
    void modoArmazenamento.atualizarCota();
    return res;
  }
  return lerRespostaJson(
    await fetch('/api/workspace', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(command),
    }),
  );
}
/** Native folder dialog on the local server, so the selected absolute path is usable by the file API. */
export async function pickWorkspaceDirectory(): Promise<string | null> {
  if (modoArmazenamento.ehNavegador) return null;
  const value = await lerRespostaJson<{ caminho: string | null }>(
    await fetch('/api/workspace/pasta/escolher', { method: 'POST' }),
  );
  return value.caminho;
}
