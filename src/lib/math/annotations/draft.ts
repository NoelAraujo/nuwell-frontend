import { canonizarDocumentoAnotacoes } from './document.ts';
import { reconciliarDocumentoAnotacoes } from './reconcile.ts';
import type { DocumentoAnotacoesEquacao } from './types.ts';

interface OrigemAlvo {
  latex: string;
  documento: DocumentoAnotacoesEquacao;
}

/** Referências da sessão, nunca parte do NDJSON. Cada alvo nasce numa fonte exata. */
export type OrigensAnotacoes = ReadonlyMap<string, OrigemAlvo>;

export function registrarOrigensAnotacoes(
  anteriores: OrigensAnotacoes,
  documento: DocumentoAnotacoesEquacao,
  latex: string,
): OrigensAnotacoes {
  const origem = { latex, documento: canonizarDocumentoAnotacoes(documento) };
  return new Map(documento.alvos.map((alvo) => [alvo.id, anteriores.get(alvo.id) ?? origem]));
}

/** Reconcilia da origem, permitindo desfazer a fonte sem tornar a pendência permanente. */
export function reconciliarRascunhoAnotacoes(
  documento: DocumentoAnotacoesEquacao,
  latexAntes: string,
  latexDepois: string,
  origens: OrigensAnotacoes,
): DocumentoAnotacoesEquacao {
  const atual = reconciliarDocumentoAnotacoes(documento, latexAntes, latexDepois);
  const documentos = new Map<OrigemAlvo, DocumentoAnotacoesEquacao>();
  return {
    ...atual,
    alvos: atual.alvos.map((alvo) => {
      const origem = origens.get(alvo.id);
      if (!origem) return alvo;
      let reconciliado = documentos.get(origem);
      if (!reconciliado) {
        reconciliado = reconciliarDocumentoAnotacoes(origem.documento, origem.latex, latexDepois);
        documentos.set(origem, reconciliado);
      }
      return reconciliado.alvos.find((item) => item.id === alvo.id) ?? alvo;
    }),
  };
}
