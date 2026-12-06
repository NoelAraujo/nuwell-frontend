// Resolve `imagens/<arquivo>` para uma URL que o navegador consegue abrir quando NÃO há servidor
// de projetos (modo navegador, o site publicado): a rota `/api/projetos/…/imagens/…` não existe
// ali. Lê da pasta conectada (a fonte da verdade) e, na falta, do banco do navegador.
import { assetValido, nomeValido } from '../deck/projetos.ts';

/** Devolve um `blob:` (quem chama revoga) ou `null` se a imagem não está em lugar nenhum. */
export async function urlImagemLocal(projeto: string, arquivo: string): Promise<string | null> {
  if (!nomeValido(projeto) || !assetValido('imagens', arquivo)) return null;
  const { pastaLocal } = await import('./pastaLocal.svelte.ts');
  const { bancoNavegador } = await import('./bancoNavegador.ts');
  const blob = (await pastaLocal.lerImagem(projeto, arquivo)) ?? (await bancoNavegador.lerImagem(projeto, arquivo));
  return blob ? URL.createObjectURL(blob) : null;
}
