<script lang="ts">
  import { ApiError } from '$lib/backend/http';

  let { name, onrename }: { name: string; onrename: (novoNome: string) => Promise<void> } = $props();

  let editando = $state(false);
  let rascunho = $state('');
  let salvando = $state(false);
  let erro = $state<string | null>(null);

  function abrir() {
    rascunho = '';
    erro = null;
    editando = true;
  }

  function cancelar() {
    editando = false;
    erro = null;
  }

  async function salvar(event: SubmitEvent) {
    event.preventDefault();
    const novo = rascunho.trim();
    if (!novo) {
      erro = 'Digite o nome que você quer usar.';
      return;
    }
    salvando = true;
    erro = null;
    try {
      await onrename(novo);
      editando = false;
    } catch (falha) {
      erro =
        falha instanceof ApiError && falha.code === 'E_RENAME_LIMIT_EXCEEDED'
          ? 'Você já trocou de nome o máximo de vezes nesta sessão.'
          : 'Não foi possível trocar o nome agora.';
    } finally {
      salvando = false;
    }
  }
</script>

{#if editando}
  <form class="editor" onsubmit={salvar}>
    <input
      class="campo"
      type="text"
      bind:value={rascunho}
      placeholder="Novo nome"
      aria-label="Novo nome"
      maxlength={64}
      autocomplete="off"
    />
    <button type="submit" class="botao" disabled={salvando}>{salvando ? 'Salvando...' : 'Salvar'}</button>
    <button type="button" class="botao" onclick={cancelar}>Cancelar</button>
    {#if erro}<span class="erro" role="alert">{erro}</span>{/if}
  </form>
{:else}
  <span class="nome">{name}</span>
  <button type="button" class="botao" onclick={abrir}>Trocar nome</button>
{/if}

<style>
  .editor {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  .nome {
    font-size: var(--font-size-lg);
    font-weight: 600;
    color: var(--ink);
  }

  .campo {
    padding: 4px 8px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    background: var(--panel);
    color: var(--ink);
    font-size: var(--font-size-md);
    font-family: var(--font-ui);
  }

  .botao {
    padding: 3px 10px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    background: var(--panel);
    color: var(--ink);
    font-size: var(--font-size-sm);
    cursor: pointer;
  }

  .botao:hover:not(:disabled) {
    background: var(--surface-hover);
  }

  .erro {
    color: var(--danger);
    font-size: var(--font-size-sm);
  }
</style>
