<script lang="ts">
  import { untrack } from 'svelte';
  import { idioma } from '../../state/idioma.svelte';
  import DashboardSelect from '../DashboardSelect.svelte';
  import { workspaceState } from '../estado.svelte';
  import { pastaDoProjeto } from '../filtros';
  import BotaoFecharModal from './BotaoFecharModal.svelte';
  import { apresentacaoPorId, erroMensagemModal, projetoPorId } from './comuns';

  interface Props {
    alvo: { kind: 'deck' | 'bulk' | 'project'; ids: string[] };
    busy: boolean;
    onbusy: (valor: boolean) => void;
    onfechar: () => void;
    ondeleted?: (ids: string[]) => void;
    onmutated?: (mensagem?: string) => void;
  }

  let { alvo, busy, onbusy, onfechar, ondeleted, onmutated }: Props = $props();

  const pt = $derived(idioma.atual === 'pt-BR');
  const filhas = $derived(
    alvo.kind === 'project' && alvo.ids[0]
      ? workspaceState.dados.apresentacoes.filter((a) => a.projetoId === alvo.ids[0])
      : [],
  );
  const outrosProjetos = $derived(
    alvo.kind === 'project' && alvo.ids[0]
      ? workspaceState.dados.projetos
          .filter((p) => p.id !== alvo.ids[0])
          .map((p) => ({
            value: p.id,
            label: p.nome,
            hint: pastaDoProjeto(
              p.id,
              workspaceState.dados.projetos,
              workspaceState.dados.pastas,
              workspaceState.dados.pastaPadrao,
            )?.nome,
          }))
      : [],
  );

  let modoProjeto = $state<'move' | 'delete'>(
    untrack(() =>
      alvo.kind === 'project' && workspaceState.dados.projetos.some((p) => p.id !== alvo.ids[0]) ? 'move' : 'delete',
    ),
  );
  let destinoProjetoId = $state(
    untrack(() =>
      alvo.kind === 'project' ? (workspaceState.dados.projetos.find((p) => p.id !== alvo.ids[0])?.id ?? '') : '',
    ),
  );
  let erro = $state('');

  async function enviar(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;

    onbusy(true);
    erro = '';
    try {
      if (alvo.kind === 'project') {
        const projectId = alvo.ids[0];
        if (!projectId) return;
        const listaFilhas = [...filhas];
        const removidas: string[] = [];

        if (listaFilhas.length > 0) {
          if (modoProjeto === 'move') {
            const destino = projetoPorId(destinoProjetoId);
            if (!destino) {
              erro = pt ? 'Escolha um projeto de destino.' : 'Choose a destination project.';
              return;
            }
            for (const deck of listaFilhas) {
              const moved = await workspaceState.executar({
                acao: 'mover-apresentacao',
                id: deck.id,
                projetoId: destino.id,
                pastaId: destino.pastaId,
              });
              if (!moved.ok) {
                erro = moved.erro;
                return;
              }
            }
          } else {
            for (const deck of listaFilhas) {
              const del = await workspaceState.executar({ acao: 'excluir-apresentacao', id: deck.id });
              if (!del.ok) {
                erro = del.erro;
                return;
              }
              removidas.push(deck.id);
            }
          }
        }

        const res = await workspaceState.executar({ acao: 'excluir-projeto', id: projectId });
        if (!res.ok) {
          erro = res.erro;
          return;
        }
        onbusy(false);
        onfechar();
        if (removidas.length) ondeleted?.(removidas);
        onmutated?.(pt ? 'Projeto excluído.' : 'Project deleted.');
      } else {
        const ids = [...alvo.ids];
        for (const id of ids) {
          const res = await workspaceState.executar({ acao: 'excluir-apresentacao', id });
          if (!res.ok) {
            erro = res.erro;
            return;
          }
        }
        onbusy(false);
        onfechar();
        ondeleted?.(ids);
        onmutated?.(
          ids.length > 1
            ? pt
              ? `${ids.length} apresentações excluídas.`
              : `${ids.length} presentations deleted.`
            : pt
              ? 'Apresentação excluída.'
              : 'Presentation deleted.',
        );
      }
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
      {#if alvo.kind === 'project'}
        {pt ? 'Excluir projeto' : 'Delete project'}
      {:else if alvo.kind === 'bulk'}
        {pt ? `Excluir ${alvo.ids.length} apresentações` : `Delete ${alvo.ids.length} presentations`}
      {:else}
        {pt ? 'Excluir apresentação' : 'Delete presentation'}
      {/if}
    </h2>
    <BotaoFecharModal disabled={busy} onclick={onfechar} />
  </header>

  <div class="dash-modal-body">
    {#if alvo.kind === 'project'}
      {@const proj = projetoPorId(alvo.ids[0] ?? '')}
      <p class="dash-modal-note">
        {pt
          ? `Tem certeza de que deseja excluir o projeto "${proj?.nome ?? ''}"?`
          : `Are you sure you want to delete project "${proj?.nome ?? ''}"?`}
      </p>

      {#if filhas.length > 0}
        <p class="dash-modal-note">
          {pt
            ? `Este projeto contém ${filhas.length} ${filhas.length === 1 ? 'apresentação' : 'apresentações'}. O que deseja fazer com ${filhas.length === 1 ? 'ela' : 'elas'}?`
            : `This project contains ${filhas.length} ${filhas.length === 1 ? 'presentation' : 'presentations'}. What would you like to do with ${filhas.length === 1 ? 'it' : 'them'}?`}
        </p>

        <div
          class="dash-mode-choices"
          role="group"
          aria-label={pt ? 'Ação para apresentações do projeto' : 'Action for project presentations'}
        >
          <button
            type="button"
            class="dash-mode-choice"
            class:active={modoProjeto === 'move'}
            aria-pressed={modoProjeto === 'move'}
            disabled={busy || outrosProjetos.length === 0}
            onclick={() => {
              modoProjeto = 'move';
            }}
          >
            <strong>{pt ? 'Mover para outro projeto' : 'Move to another project'}</strong>
            <small>{pt ? 'Mantém os arquivos intactos' : 'Keeps files intact'}</small>
          </button>
          <button
            type="button"
            class="dash-mode-choice"
            class:active={modoProjeto === 'delete'}
            aria-pressed={modoProjeto === 'delete'}
            disabled={busy}
            onclick={() => {
              modoProjeto = 'delete';
            }}
          >
            <strong>{pt ? 'Excluir junto' : 'Delete as well'}</strong>
            <small>{pt ? 'Remove permanentemente do disco' : 'Permanently removes from disk'}</small>
          </button>
        </div>

        {#if modoProjeto === 'move' && outrosProjetos.length > 0}
          <div class="dash-field">
            <span class="dash-field-label">{pt ? 'Projeto de destino' : 'Destination project'}</span>
            <DashboardSelect
              options={outrosProjetos}
              value={destinoProjetoId}
              variant="full"
              disabled={busy}
              ariaLabel={pt ? 'Projeto de destino' : 'Destination project'}
              onchange={(val) => {
                destinoProjetoId = val;
              }}
            />
          </div>
        {/if}
      {/if}
    {:else if alvo.kind === 'bulk'}
      <p class="dash-modal-note">
        {pt
          ? `As ${alvo.ids.length} apresentações selecionadas serão removidas permanentemente do disco. Essa ação não pode ser desfeita.`
          : `The ${alvo.ids.length} selected presentations will be permanently removed from disk. This action cannot be undone.`}
      </p>
    {:else}
      {@const deck = apresentacaoPorId(alvo.ids[0] ?? '')}
      <p class="dash-modal-note">
        {pt
          ? `A apresentação "${deck?.titulo ?? ''}" será removida permanentemente do disco. Essa ação não pode ser desfeita.`
          : `The presentation "${deck?.titulo ?? ''}" will be permanently removed from disk. This action cannot be undone.`}
      </p>
    {/if}

    {#if erro}
      <p class="dash-modal-error" role="alert">{erro}</p>
    {/if}
  </div>

  <footer class="dash-modal-foot">
    <button type="button" class="dash-btn" onclick={onfechar} disabled={busy}>
      {pt ? 'Cancelar' : 'Cancel'}
    </button>
    <button type="submit" class="dash-btn danger-solid" disabled={busy}>
      {#if busy}
        {pt ? 'Excluindo…' : 'Deleting…'}
      {:else if alvo.kind === 'project'}
        {pt ? 'Excluir projeto' : 'Delete project'}
      {:else if alvo.kind === 'bulk'}
        {pt ? `Excluir ${alvo.ids.length} apresentações` : `Delete ${alvo.ids.length} presentations`}
      {:else}
        {pt ? 'Excluir apresentação' : 'Delete presentation'}
      {/if}
    </button>
  </footer>
</form>
