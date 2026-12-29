<script lang="ts">
  import { untrack } from 'svelte';
  import { idioma } from '../../state/idioma.svelte';
  import DashboardSelect from '../DashboardSelect.svelte';
  import { workspaceState } from '../estado.svelte';
  import { pastaDoProjeto } from '../filtros';
  import BotaoFecharModal from './BotaoFecharModal.svelte';
  import {
    apresentacaoPorId,
    erroMensagemModal,
    opcoesPastasDashboard,
    opcoesProjetosDashboard,
    pastaPorId,
    projetoInicialDoDashboard,
    projetoPorId,
  } from './comuns';

  interface Props {
    alvo: { kind: 'deck' | 'bulk' | 'project'; ids: string[] };
    busy: boolean;
    onbusy: (valor: boolean) => void;
    onfechar: () => void;
    onmutated?: (mensagem?: string) => void;
  }

  let { alvo, busy, onbusy, onfechar, onmutated }: Props = $props();

  const pt = $derived(idioma.atual === 'pt-BR');
  const opcoesProjetos = $derived(opcoesProjetosDashboard());
  const opcoesPastas = $derived(opcoesPastasDashboard());

  let pastaId = $state(
    untrack(() => {
      if (alvo.kind !== 'project') return '';
      const proj = projetoPorId(alvo.ids[0] ?? '');
      return proj?.pastaId || workspaceState.dados.pastaPadrao || workspaceState.dados.pastas[0]?.id || '';
    }),
  );
  let projetoId = $state(
    untrack(() => {
      if (alvo.kind === 'project') return '';
      const first = apresentacaoPorId(alvo.ids[0] ?? '');
      return projetoInicialDoDashboard(first?.projetoId);
    }),
  );
  let erro = $state('');

  const pastaHerdada = $derived(
    alvo.kind === 'project'
      ? pastaPorId(pastaId)
      : pastaDoProjeto(
          projetoId,
          workspaceState.dados.projetos,
          workspaceState.dados.pastas,
          workspaceState.dados.pastaPadrao,
        ),
  );

  async function enviar(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;

    onbusy(true);
    erro = '';
    try {
      if (alvo.kind === 'project') {
        const id = alvo.ids[0];
        if (!id || !pastaId) {
          erro = pt ? 'Escolha uma pasta de armazenamento.' : 'Choose a storage folder.';
          return;
        }
        const res = await workspaceState.executar({ acao: 'mover-projeto', id, pastaId });
        if (!res.ok) {
          erro = res.erro;
          return;
        }
      } else {
        const destino = projetoPorId(projetoId);
        if (!destino) {
          erro = pt ? 'Escolha um projeto de destino.' : 'Choose a destination project.';
          return;
        }
        for (const id of alvo.ids) {
          const res = await workspaceState.executar({
            acao: 'mover-apresentacao',
            id,
            projetoId: destino.id,
            pastaId: destino.pastaId,
          });
          if (!res.ok) {
            erro = res.erro;
            return;
          }
        }
      }
      onbusy(false);
      onfechar();
      onmutated?.(pt ? 'Movido com sucesso.' : 'Moved successfully.');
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
        {pt ? 'Mover projeto' : 'Move project'}
      {:else if alvo.kind === 'bulk'}
        {pt ? `Mover ${alvo.ids.length} apresentações` : `Move ${alvo.ids.length} presentations`}
      {:else}
        {pt ? 'Mover apresentação' : 'Move presentation'}
      {/if}
    </h2>
    <BotaoFecharModal disabled={busy} onclick={onfechar} />
  </header>

  <div class="dash-modal-body">
    {#if alvo.kind === 'project'}
      {@const proj = projetoPorId(alvo.ids[0] ?? '')}
      {#if proj}
        <p class="dash-modal-note">
          {pt
            ? `Escolha a pasta de armazenamento para o projeto "${proj.nome}"`
            : `Choose the storage folder for project "${proj.nome}"`}
        </p>
      {/if}
      <div class="dash-field">
        <span class="dash-field-label">{pt ? 'Pasta de armazenamento' : 'Storage folder'}</span>
        <DashboardSelect
          options={opcoesPastas}
          value={pastaId}
          variant="full"
          disabled={busy}
          ariaLabel={pt ? 'Pasta de armazenamento' : 'Storage folder'}
          onchange={(val) => {
            pastaId = val;
          }}
        />
        {#if pastaHerdada}
          <div class="dash-path-preview" title={pastaHerdada.caminho}>
            <strong>{pastaHerdada.nome}</strong>
            <code>{pastaHerdada.caminho}</code>
          </div>
        {/if}
      </div>
    {:else}
      {@const deck = alvo.ids.length === 1 ? apresentacaoPorId(alvo.ids[0] ?? '') : undefined}
      {#if deck}
        <p class="dash-modal-note">
          {pt ? `Escolha o projeto de destino para "${deck.titulo}"` : `Choose the destination project for "${deck.titulo}"`}
        </p>
      {/if}
      <div class="dash-field">
        <span class="dash-field-label">{pt ? 'Projeto de destino' : 'Destination project'}</span>
        <DashboardSelect
          options={opcoesProjetos}
          value={projetoId}
          variant="full"
          disabled={busy}
          ariaLabel={pt ? 'Projeto de destino' : 'Destination project'}
          onchange={(val) => {
            projetoId = val;
          }}
        />
        {#if pastaHerdada}
          <div class="dash-path-preview" title={pastaHerdada.caminho}>
            <strong>{pastaHerdada.nome}</strong>
            <code>{pastaHerdada.caminho}</code>
          </div>
        {/if}
      </div>
    {/if}

    {#if erro}
      <p class="dash-modal-error" role="alert">{erro}</p>
    {/if}
  </div>

  <footer class="dash-modal-foot">
    <button type="button" class="dash-btn" onclick={onfechar} disabled={busy}>
      {pt ? 'Cancelar' : 'Cancel'}
    </button>
    <button type="submit" class="dash-btn dash-btn-primary" disabled={busy}>
      {busy ? (pt ? 'Movendo…' : 'Moving…') : pt ? 'Mover' : 'Move'}
    </button>
  </footer>
</form>
