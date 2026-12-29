<script lang="ts">
  import { idioma } from '../../state/idioma.svelte';
  import { pickWorkspaceDirectory } from '../api';
  import { workspaceState } from '../estado.svelte';
  import BotaoFecharModal from './BotaoFecharModal.svelte';
  import { erroMensagemModal } from './comuns';

  interface Props {
    busy: boolean;
    onbusy: (valor: boolean) => void;
    onfechar: () => void;
    onmutated?: (mensagem?: string) => void;
  }

  let { busy, onbusy, onfechar, onmutated }: Props = $props();

  const pt = $derived(idioma.atual === 'pt-BR');
  let nome = $state('');
  let caminho = $state('');
  let definirPadrao = $state(false);
  let erro = $state('');

  async function escolherDiretorio() {
    if (busy) return;
    erro = '';
    try {
      const escolhido = await pickWorkspaceDirectory();
      if (escolhido) {
        caminho = escolhido;
        if (!nome.trim()) {
          const partes = escolhido.split(/[/\\]+/).filter(Boolean);
          nome = partes[partes.length - 1] ?? '';
        }
      }
    } catch (err) {
      erro = erroMensagemModal(err, pt);
    }
  }

  async function enviar(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    const nomeLimpo = nome.trim();
    const caminhoLimpo = caminho.trim();
    if (!nomeLimpo || !caminhoLimpo) {
      erro = pt ? 'Informe o nome e o caminho da pasta.' : 'Enter the folder name and path.';
      return;
    }

    onbusy(true);
    erro = '';
    try {
      const res = await workspaceState.executar({
        acao: 'adicionar-pasta',
        nome: nomeLimpo,
        caminho: caminhoLimpo,
      });
      if (!res.ok) {
        erro = res.erro;
        return;
      }
      if (definirPadrao && res.id) {
        const def = await workspaceState.executar({ acao: 'pasta-padrao', id: res.id });
        if (!def.ok) {
          erro = def.erro;
          return;
        }
      }
      onbusy(false);
      onfechar();
      onmutated?.(pt ? 'Pasta adicionada.' : 'Folder added.');
    } catch (err) {
      erro = erroMensagemModal(err, pt);
    } finally {
      onbusy(false);
    }
  }
</script>

<form onsubmit={enviar}>
  <header class="dash-modal-head">
    <h2>{pt ? 'Adicionar pasta de armazenamento' : 'Add storage folder'}</h2>
    <BotaoFecharModal disabled={busy} onclick={onfechar} />
  </header>

  <div class="dash-modal-body">
    <label class="dash-field">
      <span>{pt ? 'Nome' : 'Name'}</span>
      <input
        type="text"
        bind:value={nome}
        placeholder={pt ? 'Ex.: Aulas 2026' : 'e.g. Lectures 2026'}
        disabled={busy}
        required
      />
    </label>

    <div class="dash-field">
      <span class="dash-field-label">{pt ? 'Caminho no disco' : 'Disk path'}</span>
      <div class="dash-path-input-row">
        <input
          type="text"
          bind:value={caminho}
          placeholder={pt ? '/caminho/para/pasta' : '/path/to/folder'}
          disabled={busy}
          required
        />
        <button type="button" class="dash-btn" onclick={escolherDiretorio} disabled={busy}>
          {pt ? 'Escolher' : 'Browse'}
        </button>
      </div>
    </div>

    <button
      type="button"
      class="dash-check-row"
      role="switch"
      aria-checked={definirPadrao}
      disabled={busy}
      onclick={() => {
        definirPadrao = !definirPadrao;
      }}
    >
      <span>{pt ? 'Definir como pasta padrão' : 'Set as default folder'}</span>
      <span class="dash-switch-track" class:checked={definirPadrao} aria-hidden="true">
        <span class="dash-switch-thumb"></span>
      </span>
    </button>

    {#if erro}
      <p class="dash-modal-error" role="alert">{erro}</p>
    {/if}
  </div>

  <footer class="dash-modal-foot">
    <button type="button" class="dash-btn" onclick={onfechar} disabled={busy}>
      {pt ? 'Cancelar' : 'Cancel'}
    </button>
    <button type="submit" class="dash-btn dash-btn-primary" disabled={busy}>
      {busy ? (pt ? 'Adicionando…' : 'Adding…') : pt ? 'Adicionar pasta' : 'Add folder'}
    </button>
  </footer>
</form>
