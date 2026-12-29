<script lang="ts">
  import { tick } from 'svelte';
  import { paraNDJSON, type Deck } from '../deck/ndjson';
  import { idioma } from '../state/idioma.svelte';
  import { workspaceState } from './estado.svelte';
  import { pastaDoProjeto } from './filtros';
  import ImportarCodigoLoteDialog from '../components/ImportarCodigoLoteDialog.svelte';
  import type ImportarCodigoLoteDialogComponent from '../components/ImportarCodigoLoteDialog.svelte';
  import type { Props } from './dashboardDialogsTipos';
  import ModalNovaApresentacao from './dialogs/ModalNovaApresentacao.svelte';
  import ModalImportar from './dialogs/ModalImportar.svelte';
  import ModalMover from './dialogs/ModalMover.svelte';
  import ModalRenomear from './dialogs/ModalRenomear.svelte';
  import ModalExcluir from './dialogs/ModalExcluir.svelte';
  import ModalNovaPasta from './dialogs/ModalNovaPasta.svelte';
  import { erroMensagemModal, projetoInicialDoDashboard } from './dialogs/comuns';
  import './dialogs/dashboard-dialogs.css';

  type EstadoModal =
    | { kind: 'nova'; projetoId?: string; copiarDeId?: string; seq: number }
    | { kind: 'importar'; substituirId?: string; projetoId?: string; arquivos?: File[]; seq: number }
    | { kind: 'mover'; alvo: { kind: 'deck' | 'bulk' | 'project'; ids: string[] }; seq: number }
    | { kind: 'renomear'; alvo: { kind: 'deck' | 'project'; id: string }; seq: number }
    | { kind: 'excluir'; alvo: { kind: 'deck' | 'bulk' | 'project'; ids: string[] }; seq: number }
    | { kind: 'pasta'; seq: number };

  let { onopened, onimported, ondeleted, onmutated, oncancelled }: Props = $props();

  const pt = $derived(idioma.atual === 'pt-BR');
  let dialogEl = $state<HTMLDialogElement>();
  let codigoLote = $state<ImportarCodigoLoteDialogComponent>();
  let modalNovaRef = $state<ModalNovaApresentacao>();
  let modalImportarRef = $state<ModalImportar>();
  let ativo = $state<EstadoModal | null>(null);
  let busy = $state(false);
  let projetoCodigoLote = '';
  let seq = 0;

  async function mostrarModal(estado: EstadoModal) {
    ativo = estado;
    busy = false;
    await tick();
    if (dialogEl && !dialogEl.open) dialogEl.showModal();
    await tick();
    const campo = dialogEl?.querySelector<HTMLElement>(
      'input:not([type="file"]):not(:disabled), button.dash-mode-choice:not(:disabled), button.dash-select:not(:disabled), .dash-modal-foot button:not(:disabled)',
    );
    campo?.focus({ preventScroll: true });
  }

  export function fechar(concluido: unknown = false) {
    if (busy) {
      if (ativo?.kind === 'importar') modalImportarRef?.cancelarEmAndamento();
      return;
    }
    const haviaModal = ativo !== null;
    ativo = null;
    if (dialogEl?.open) dialogEl.close();
    if (haviaModal && concluido !== true) oncancelled?.();
  }

  function handleCancel(event: Event) {
    event.preventDefault();
    fechar();
  }

  function handleBackdropClick(event: MouseEvent) {
    if (event.target === dialogEl && !busy) fechar();
  }

  export function abrirNova(opcoes?: { projetoId?: string; copiarDeId?: string }) {
    void mostrarModal({ kind: 'nova', projetoId: opcoes?.projetoId, copiarDeId: opcoes?.copiarDeId, seq: ++seq });
  }

  export function abrirImportar(opcoes?: { substituirId?: string; projetoId?: string; arquivos?: File[] }) {
    void mostrarModal({
      kind: 'importar',
      substituirId: opcoes?.substituirId,
      projetoId: opcoes?.projetoId,
      arquivos: opcoes?.arquivos,
      seq: ++seq,
    });
  }

  export function abrirMover(alvo: { kind: 'deck' | 'bulk' | 'project'; ids: string[] }) {
    if (!alvo.ids.length) return;
    void mostrarModal({ kind: 'mover', alvo, seq: ++seq });
  }

  export function abrirRenomear(alvo: { kind: 'deck' | 'project'; id: string }) {
    void mostrarModal({ kind: 'renomear', alvo, seq: ++seq });
  }

  export function abrirExcluir(alvo: { kind: 'deck' | 'bulk' | 'project'; ids: string[] }) {
    if (!alvo.ids.length) return;
    void mostrarModal({ kind: 'excluir', alvo, seq: ++seq });
  }

  export function abrirNovaPasta() {
    void mostrarModal({ kind: 'pasta', seq: ++seq });
  }

  function abrirCodigoLote(projetoId: string) {
    projetoCodigoLote = projetoId;
    void codigoLote?.abrir();
  }

  async function criarApartirDeCodigo(entrada: { titulo: string; slides: Deck['slides'] }) {
    const destino = projetoCodigoLote || projetoInicialDoDashboard();
    if (!destino) {
      return { ok: false, erro: pt ? 'Escolha um projeto.' : 'Choose a project.' };
    }
    busy = true;
    try {
      const pasta = pastaDoProjeto(
        destino,
        workspaceState.dados.projetos,
        workspaceState.dados.pastas,
        workspaceState.dados.pastaPadrao,
      );
      const deck: Deck = { titulo: entrada.titulo, slides: entrada.slides };
      const res = await workspaceState.executar({
        acao: 'criar-apresentacao',
        titulo: entrada.titulo,
        projetoId: destino,
        pastaId: pasta?.id,
        texto: paraNDJSON(deck),
      });
      if (!res.ok) return { ok: false, erro: res.erro };
      busy = false;
      fechar(true);
      onmutated?.(pt ? 'Apresentação criada a partir de códigos-fonte.' : 'Presentation created from source code.');
      if (res.id) onopened?.(res.id);
      return { ok: true };
    } catch (err) {
      return { ok: false, erro: erroMensagemModal(err, pt) };
    } finally {
      busy = false;
    }
  }
</script>

<dialog class="dash-modal" bind:this={dialogEl} oncancel={handleCancel} onclick={handleBackdropClick}>
  {#if ativo}
    {#key ativo.seq}
      {#if ativo.kind === 'nova'}
        <ModalNovaApresentacao
          bind:this={modalNovaRef}
          projetoIdInicial={ativo.projetoId}
          copiarDeId={ativo.copiarDeId}
          {busy}
          onbusy={(v) => (busy = v)}
          onfechar={fechar}
          {onopened}
          {onmutated}
          onabrircodigolote={abrirCodigoLote}
        />
      {:else if ativo.kind === 'importar'}
        <ModalImportar
          bind:this={modalImportarRef}
          substituirId={ativo.substituirId}
          projetoIdInicial={ativo.projetoId}
          arquivosIniciais={ativo.arquivos}
          {busy}
          onbusy={(v) => (busy = v)}
          onfechar={fechar}
          {onimported}
          {onmutated}
        />
      {:else if ativo.kind === 'mover'}
        <ModalMover alvo={ativo.alvo} {busy} onbusy={(v) => (busy = v)} onfechar={fechar} {onmutated} />
      {:else if ativo.kind === 'renomear'}
        <ModalRenomear alvo={ativo.alvo} {busy} onbusy={(v) => (busy = v)} onfechar={fechar} {onmutated} />
      {:else if ativo.kind === 'excluir'}
        <ModalExcluir alvo={ativo.alvo} {busy} onbusy={(v) => (busy = v)} onfechar={fechar} {ondeleted} {onmutated} />
      {:else if ativo.kind === 'pasta'}
        <ModalNovaPasta {busy} onbusy={(v) => (busy = v)} onfechar={fechar} {onmutated} />
      {/if}
    {/key}
  {/if}
</dialog>

<ImportarCodigoLoteDialog
  bind:this={codigoLote}
  modo="dashboard"
  oncriar={criarApartirDeCodigo}
  onfechar={() => modalNovaRef?.restaurarSeCodigo()}
/>
