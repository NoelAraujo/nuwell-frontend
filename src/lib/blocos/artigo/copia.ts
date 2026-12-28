import type { Deck } from '../../deck/ndjson.ts';
import { arquivoValido, nomeValido, tipoDaImagem } from '../../deck/projetos.ts';
import { salvarImagemProjeto } from '../../projetos/api.ts';
import {
  imagensDoArtigo,
  reescreverReferenciasArtigo,
  urlImagemArtigo,
  type OpcoesPersistenciaArtigo,
} from './arquivos.ts';

/** Copia bytes existentes das páginas do artigo entre projetos; só devolve o deck quando todos os assets forem salvos. */
export async function copiarImagensArtigoNoDeck(
  deck: Deck,
  origem: string,
  destino: string,
  opcoes: OpcoesPersistenciaArtigo = {},
): Promise<Deck> {
  if (!nomeValido(destino)) throw new Error('Projeto de destino inválido.');
  const novo = structuredClone(deck);
  const copiados = new Map<string, string>();
  for (const slide of novo.slides)
    for (const bloco of slide.blocks) {
      if (bloco.type !== 'artigo') continue;
      const trocas = new Map<string, string>();
      for (const referencia of imagensDoArtigo(bloco.data)) {
        opcoes.signal?.throwIfAborted();
        const url = urlImagemArtigo(referencia, origem);
        let copia = copiados.get(url);
        if (!copia) {
          const arquivoOrigem = url.split('/').at(-1)!;
          if (!arquivoValido(arquivoOrigem)) throw new Error('Imagem de origem inválida.');
          const signal = opcoes.signal
            ? AbortSignal.any([opcoes.signal, AbortSignal.timeout(60000)])
            : AbortSignal.timeout(60000);
          const response = await fetch(url, { signal, redirect: 'error' });
          if (!response.ok) throw new Error('Não foi possível ler uma página do artigo. A origem foi mantida.');
          const blob = await response.blob();
          if (!blob.size) throw new Error('A imagem de origem está vazia.');
          const arquivo = `artigo-copia-${crypto.randomUUID()}.${arquivoOrigem.split('.').at(-1)!.toLowerCase()}`;
          const binario =
            blob.type === tipoDaImagem(arquivo) ? blob : new Blob([blob], { type: tipoDaImagem(arquivo)! });
          await salvarImagemProjeto(destino, arquivo, binario, signal);
          if (opcoes.espelhar) await opcoes.espelhar(destino, arquivo, binario);
          else {
            const { pastaLocal } = await import('../../projetos/pastaLocal.svelte.ts');
            await pastaLocal.espelharImagem(destino, arquivo, binario);
          }
          signal.throwIfAborted();
          copia = `imagens/${arquivo}`;
          copiados.set(url, copia);
        }
        trocas.set(referencia, copia);
      }
      bloco.data = reescreverReferenciasArtigo(bloco.data, trocas);
    }
  return novo;
}
