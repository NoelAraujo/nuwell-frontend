<script lang="ts">
  /** O botão do cabeçalho. A janela fica em `AssistenteJanela.svelte`, carregada sob demanda. */
  import { untrack } from 'svelte';
  import { apresentacaoAberta } from '../harness/aplicar';
  import { assistente } from '../harness/assistente.svelte';
  import { descreverAtividade, descreverFim, txt } from '../harness/textos';
  import Icon from './Icon.svelte';

  const execucao = $derived(assistente.execucao);
  // Ao voltar para uma apresentação, entra o que o assistente fez enquanto ela estava fechada.
  $effect(() => {
    void apresentacaoAberta();
    untrack(() => assistente.aoTrocarDeApresentacao());
  });
  const rotulo = $derived(
    assistente.algumaRodando
      ? txt('Assistente de IA: há uma execução em andamento', 'AI assistant: a run is in progress')
      : txt('Assistente de IA', 'AI assistant'),
  );
</script>

<button
  type="button"
  class="quiet-button assistente-botao"
  aria-haspopup="dialog"
  aria-label={rotulo}
  title={rotulo}
  onclick={() => assistente.memoria.abrir()}
>
  <Icon name="robot" /><span class="nome-longo">{txt('Assistente de IA', 'AI assistant')}</span><span class="nome-curto">{txt('IA', 'AI')}</span>
  {#if assistente.algumaRodando}<i class="assistente-ponto" aria-hidden="true"></i>{/if}
</button>

<!-- Sobre o editor, sem cobrir o slide: a pessoa vê a mudança acontecer. -->
{#if execucao && !assistente.barraFechada && !assistente.memoria.aberta}
  <div class="assistente-andamento">
    <div role="status">
      <b>{execucao.fim ? descreverFim(execucao.fim) : descreverAtividade(execucao)}</b>
      {#if assistente.falhaAoAplicar}<span class="erro">{assistente.falhaAoAplicar}</span>
      {:else if !execucao.fim && execucao.falhaAoCancelar}<span class="erro">{txt('Não foi possível cancelar. Tente de novo.', 'The run could not be cancelled. Try again.')}</span>
      {:else if execucao.fim}<span>{assistente.mudou ? txt('As mudanças já estão nos slides.', 'The changes are already in the slides.') : txt('A apresentação não foi alterada.', 'The presentation was not changed.')}</span>
      {:else}<span>{txt('As mudanças aparecem nos slides assim que são feitas.', 'Changes show up in the slides as soon as they are made.')}</span>{/if}
    </div>
    <button type="button" class="quiet-button" onclick={() => assistente.memoria.abrir()}>{txt('Ver detalhes', 'See details')}</button>
    {#if !execucao.fim}
      <button type="button" class="quiet-button" disabled={execucao.cancelando} onclick={() => assistente.cancelar()}>{txt('Cancelar', 'Cancel')}</button>
    {:else}
      {#if assistente.mudou}<button type="button" class="quiet-button" onclick={() => assistente.desfazer()}>{txt('Desfazer', 'Undo')}</button>{/if}
      <button type="button" class="quiet-button" onclick={() => (assistente.barraFechada = true)}>{txt('Fechar', 'Close')}</button>
    {/if}
  </div>
{/if}

<style>
  .assistente-andamento {
    position: fixed;
    inset-inline-end: 16px;
    bottom: 64px;
    z-index: var(--layer-menu);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    max-width: min(560px, calc(100vw - 32px));
    padding: 10px 12px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    background: var(--panel);
    box-shadow: 0 8px 28px rgb(0 0 0 / 0.18);
    font-size: var(--font-size-md);
    line-height: 1.4;
    text-align: start;
    white-space: normal;
  }
  .assistente-andamento > div {
    display: flex;
    flex: 1 1 220px;
    flex-direction: column;
  }
  .assistente-andamento span {
    color: var(--muted);
    font-size: var(--font-size-sm);
  }
  .assistente-andamento .erro {
    color: var(--danger);
  }
  .assistente-botao {
    position: relative;
    white-space: nowrap;
  }
  .nome-curto {
    display: none;
  }
  /* Em telas comuns de notebook o nome inteiro apertava o título da apresentação. */
  @media (max-width: 1500px) {
    .nome-longo {
      display: none;
    }
    .nome-curto {
      display: inline;
    }
  }
  @media (max-width: 1180px) {
    .nome-curto {
      display: none;
    }
  }
  .assistente-ponto {
    width: 8px;
    height: 8px;
    flex: none;
    border-radius: 999px;
    background: var(--accent);
    animation: assistente-pulso 1.2s ease-in-out infinite;
  }
  @keyframes assistente-pulso {
    50% {
      opacity: 0.25;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .assistente-ponto {
      animation: none;
    }
  }
</style>
