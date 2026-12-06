// Versão reativa de `imagemLocal.ts` para componentes. No site publicado não existe a rota
// `/api/projetos/…/imagens/…`; `imagens/<arquivo>` vem da pasta conectada ou do banco do navegador
// como `blob:`, revogado quando a referência muda ou o componente sai.
import { modoArmazenamento } from './modoArmazenamento.svelte.ts';
import { urlImagemLocal } from './imagemLocal.ts';

export function imagemLocalReativa(origem: () => { projeto: string; referencia: string }) {
  let url = $state('');
  let resolvido = $state(false);
  const arquivo = $derived.by(() => {
    const { referencia } = origem();
    return modoArmazenamento.ehNavegador && referencia.startsWith('imagens/') ? referencia.slice('imagens/'.length) : '';
  });
  $effect(() => {
    const nome = origem().projeto;
    const alvo = arquivo;
    url = '';
    resolvido = false;
    if (!alvo) return;
    let ativo = true;
    let criada = '';
    void urlImagemLocal(nome, alvo)
      .then((resultado) => {
        if (resultado && !ativo) URL.revokeObjectURL(resultado);
        else if (ativo) url = criada = resultado ?? '';
      })
      .catch(() => {})
      .finally(() => {
        if (ativo) resolvido = true;
      });
    return () => {
      ativo = false;
      if (criada) URL.revokeObjectURL(criada);
    };
  });
  return {
    /** A URL a exibir: a local quando houver; a da API (`urlApi`) fora do modo navegador ou se não achou; `''` enquanto resolve. */
    resolver(urlApi: string): string {
      if (!arquivo) return urlApi;
      if (!resolvido) return '';
      return url || urlApi;
    },
  };
}
