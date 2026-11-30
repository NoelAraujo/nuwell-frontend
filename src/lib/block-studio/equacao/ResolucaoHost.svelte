<script lang="ts">
  import { estadoResolucao } from '../../state/editorResolucao.svelte';
  import { editor } from '../../state/editor.svelte';
  import { idioma } from '../../state/idioma.svelte';
  import { SobDemanda } from '../../windows/sobDemanda.svelte';
  import { janela } from '../../windows/janelas.svelte';
  import type ResolucaoDialogComponent from './ResolucaoDialog.svelte';
  import { ID_JANELA_RESOLUCAO, OPCOES_JANELA_RESOLUCAO } from './resolucaoJanela';

  // A resolução depende da equação que a originou: depois de um F5 ela não pode "voltar aberta"
  // sem conteúdo. Só a geometria (posição e tamanho) é lembrada.
  janela(ID_JANELA_RESOLUCAO, OPCOES_JANELA_RESOLUCAO).fechar();

  /** O diálogo só baixa quando alguém pede para resolver: deck sem equação nunca o carrega. */
  const Dialogo = new SobDemanda<typeof ResolucaoDialogComponent>(() => import('./ResolucaoDialog.svelte'));

  $effect(() => {
    if (!estadoResolucao.candidato) return;
    Dialogo.pedir().catch(() => {
      estadoResolucao.fechar();
      editor.announcement =
        idioma.atual === 'pt-BR'
          ? 'Não foi possível carregar a resolução. Tente novamente.'
          : 'Could not load the solver. Please try again.';
    });
  });
</script>

{#if estadoResolucao.candidato && Dialogo.componente}
  {@const Janela = Dialogo.componente}
  {#key estadoResolucao.abertura}
    <Janela
      candidato={estadoResolucao.candidato}
      latex={estadoResolucao.latex}
      onfechar={() => estadoResolucao.fechar()}
    />
  {/key}
{/if}
