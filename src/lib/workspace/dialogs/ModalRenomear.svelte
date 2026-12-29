<script lang="ts">
  import { untrack } from 'svelte';
  import { idioma } from '../../state/idioma.svelte';
  import { workspaceState } from '../estado.svelte';
  import BotaoFecharModal from './BotaoFecharModal.svelte';
  import { apresentacaoPorId, erroMensagemModal, projetoPorId } from './comuns';

  interface Props {
    alvo: { kind: 'deck' | 'project'; id: string };
    busy: boolean;
    onbusy: (valor: boolean) => void;
    onfechar: () => void;
    onmutated?: (mensagem?: string) => void;
  }

  let { alvo, busy, onbusy, onfechar, onmutated }: Props = $props();

  const pt = $derived(idioma.atual === 'pt-BR');
  let valor = $state(
    untrack(() =>
      alvo.kind === 'deck' ? (apresentacaoPorId(alvo.id)?.titulo ?? '') : (projetoPorId(alvo.id)?.nome ?? ''),
    ),
  );
  let erro = $state('');

  async function enviar(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    const novo = valor.trim();
    if (!novo) {
      erro = pt ? 'Informe o novo nome.' : 'Enter the new name.';
      return;
    }

    onbusy(true);
    erro = '';
    try {
      const res =
        alvo.kind === 'deck'
          ? await workspaceState.executar({ acao: 'renomear-apresentacao', id: alvo.id, titulo: novo })
          : await workspaceState.executar({ acao: 'renomear-projeto', id: alvo.id, nome: novo });
      if (!res.ok) {
        erro = res.erro;
        return;
      }
      onbusy(false);
      onfechar();
      onmutated?.(pt ? 'Renomeado com sucesso.' : 'Renamed successfully.');
    } catch (err) {
      erro = erroMensagemModal(err, pt);
    } finally {
      onbusy(false);
    }
  }
</script>

<form onsubmit={enviar}>
  <header class="dash-modal-head">
    <h2>
      {alvo.kind === 'project'
        ? pt
          ? 'Renomear projeto'
          : 'Rename project'
        : pt
          ? 'Renomear apresentação'
          : 'Rename presentation'}
    </h2>
    <BotaoFecharModal disabled={busy} onclick={onfechar} />
  </header>

  <div class="dash-modal-body">
    <label class="dash-field">
      <span>
        {alvo.kind === 'project'
          ? pt
            ? 'Nome do projeto'
            : 'Project name'
          : pt
            ? 'Título da apresentação'
            : 'Presentation title'}
      </span>
      <input type="text" bind:value={valor} disabled={busy} required />
    </label>

    {#if erro}
      <p class="dash-modal-error" role="alert">{erro}</p>
    {/if}
  </div>

  <footer class="dash-modal-foot">
    <button type="button" class="dash-btn" onclick={onfechar} disabled={busy}>
      {pt ? 'Cancelar' : 'Cancel'}
    </button>
    <button type="submit" class="dash-btn dash-btn-primary" disabled={busy}>
      {busy ? (pt ? 'Salvando…' : 'Saving…') : pt ? 'Renomear' : 'Rename'}
    </button>
  </footer>
</form>
