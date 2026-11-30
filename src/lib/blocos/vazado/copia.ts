import type { Deck } from '../../deck/ndjson.ts';
import { arquivoValido, nomeValido, tipoDaImagem } from '../../deck/projetos.ts';
import { salvarImagemProjeto } from '../../projetos/api.ts';
import {
  espelharImagemVazado,
  imagensDoVazado,
  reescreverReferenciasVazado,
  urlImagemVazado,
  type OpcoesArquivosVazado,
} from './arquivos.ts';

/** Transfere referências (inclusive fundo inativo) uma vez por URL canônica,
 * preserva os bytes e só devolve o deck quando todos os arquivos forem salvos. */
export async function copiarImagensVazadoNoDeck(
  deck: Deck,
  origem: string,
  destino: string,
  opcoes: OpcoesArquivosVazado = {},
): Promise<Deck> {
  if (!nomeValido(destino)) throw new Error('Projeto de destino inválido.');
  const novo = JSON.parse(JSON.stringify(deck)) as Deck;
  const copiados = new Map<string, string>();
  for (const slide of novo.slides)
    for (const bloco of slide.blocks) {
      if (bloco.type !== 'vazado') continue;
      const trocas = new Map<string, string>();
      for (const referencia of imagensDoVazado(bloco.data)) {
        opcoes.signal?.throwIfAborted();
        const url = urlImagemVazado(referencia, origem);
        let copia = copiados.get(url);
        if (!copia) {
          const arquivoOrigem = url.split('/').at(-1)!;
          if (!arquivoValido(arquivoOrigem)) throw new Error('Imagem de origem inválida.');
          const signal = opcoes.signal
            ? AbortSignal.any([opcoes.signal, AbortSignal.timeout(60000)])
            : AbortSignal.timeout(60000);
          const resposta = await fetch(url, { signal, redirect: 'error' });
          if (!resposta.ok) throw new Error('Não foi possível ler uma imagem do texto vazado. A origem foi mantida.');
          const blob = await resposta.blob();
          if (!blob.size) throw new Error('A imagem de origem está vazia.');
          const arquivo = `vazado-copia-${crypto.randomUUID()}.${arquivoOrigem.split('.').at(-1)!.toLowerCase()}`;
          const binario = new Blob([blob], { type: tipoDaImagem(arquivo)! });
          await salvarImagemProjeto(destino, arquivo, binario, signal);
          signal.throwIfAborted();
          await espelharImagemVazado(destino, arquivo, binario, opcoes);
          signal.throwIfAborted();
          copia = `imagens/${arquivo}`;
          copiados.set(url, copia);
        }
        trocas.set(referencia, copia);
      }
      bloco.data = reescreverReferenciasVazado(bloco.data, trocas);
    }
  return novo;
}
