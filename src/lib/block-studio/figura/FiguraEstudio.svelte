<script lang="ts">
  import { estadoEstudio } from '../../state/editorStudio.svelte';
  import { sessaoEstudio } from '../sessao.svelte';
  import { extrairCurvasDeImagem } from '../../blocos/figura/extratorCurvas/extrair';
  import GraficoCurvasPlotly from '../../blocos/figura/extratorCurvas/GraficoCurvasPlotly.svelte';

  const figura = $derived(sessaoEstudio.rascunho?.type === 'figura' ? sessaoEstudio.rascunho.data : null);
  const editorMermaid = $derived(Boolean(figura && !figura.edicaoFigura && figura.mermaid !== undefined));
  const editorTikz = $derived(
    Boolean(figura && !editorMermaid && !figura.edicaoFigura && (figura.figuraModelo || figura.tikz?.trim())),
  );
  const temCurvas = $derived(Boolean(figura?.curvasExtraidas?.traces?.length));

  let extraindo = $state(false);
  let statusExtracao = $state('');
  let erroExtracao = $state('');
  let curvasDialogEl = $state<HTMLDialogElement>();
  let acaoRodapeEl = $state<HTMLDivElement>();
  let montadoNoRodape = $state(false);
  let imagemEstudioMontado = $state(false);

  const montarImagemEstudio = $derived(!editorTikz && !editorMermaid && (!temCurvas || imagemEstudioMontado));

  $effect(() => {
    if (!editorTikz && !editorMermaid && !temCurvas) {
      imagemEstudioMontado = true;
    }
  });

  // Insere a ação de extração no rodapé do diálogo nativo da figura para que fique
  // acessível na top layer sem alterar o grid nem empurrar a altura do estúdio.
  $effect(() => {
    const slot = acaoRodapeEl;
    if (editorTikz || temCurvas || !figura?.imagem || !slot) {
      montadoNoRodape = false;
      return;
    }

    let observador: MutationObserver | null = null;

    const anexar = (): boolean => {
      const rodape = document.querySelector<HTMLElement>('dialog.block-studio--figure[open] .block-studio-footer');
      if (!rodape) return false;
      if (slot.parentElement !== rodape) {
        const referencia = rodape.querySelector('[data-figure-compare]');
        rodape.insertBefore(slot, referencia ?? null);
      }
      montadoNoRodape = true;
      observador?.disconnect();
      observador = null;
      return true;
    };

    if (!anexar()) {
      observador = new MutationObserver(() => {
        anexar();
      });
      observador.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['open'],
      });
    }

    return () => {
      observador?.disconnect();
      if (slot.parentElement?.classList.contains('block-studio-footer')) {
        slot.remove();
      }
      montadoNoRodape = false;
    };
  });

  $effect(() => {
    if (temCurvas && curvasDialogEl && !curvasDialogEl.open) {
      curvasDialogEl.showModal();
    }
  });

  async function executarExtracaoCurvas() {
    if (!figura?.imagem || extraindo) return;
    extraindo = true;
    erroExtracao = '';
    statusExtracao = 'Iniciando extração…';
    try {
      const curvas = await extrairCurvasDeImagem(figura.imagem, {
        onProgresso: (msg) => {
          statusExtracao = msg;
        },
      });
      sessaoEstudio.atualizarDados({ curvasExtraidas: curvas });
      statusExtracao = `${curvas.traces.length} curva(s) extraída(s).`;
    } catch (e) {
      erroExtracao = e instanceof Error ? e.message : 'Não foi possível extrair curvas desta imagem.';
      statusExtracao = '';
    } finally {
      extraindo = false;
    }
  }

  function removerCurvas() {
    sessaoEstudio.atualizarDados({}, ['curvasExtraidas']);
    if (curvasDialogEl?.open) curvasDialogEl.close();
    statusExtracao = '';
    erroExtracao = '';
  }

  function fecharEstudioCurvas() {
    if (curvasDialogEl?.open) curvasDialogEl.close();
    const dialogoFigura = document.querySelector<HTMLDialogElement>('dialog.block-studio--figure');
    if (dialogoFigura?.open) dialogoFigura.close();
    estadoEstudio.fechar();
  }

  function aplicarCurvas() {
    const resultado = sessaoEstudio.aplicar();
    if (!resultado.ok) {
      erroExtracao = resultado.erro;
      return;
    }
    fecharEstudioCurvas();
  }

  function aoFecharDialogoCurvas() {
    if (temCurvas) fecharEstudioCurvas();
  }
</script>

{#if editorMermaid}
  {#await import('./mermaid/FiguraMermaidEstudio.svelte') then modulo}
    <modulo.default />
  {/await}
{:else if editorTikz}
  {#await import('./tikz/FiguraTikzEstudio.svelte') then modulo}
    <modulo.default />
  {/await}
{:else}
  {#if montarImagemEstudio}
    {#await import('./FiguraImagemEstudio.svelte') then modulo}
      <modulo.default />
    {/await}
  {/if}

  {#if !temCurvas && figura?.imagem}
    <div bind:this={acaoRodapeEl} class="figura-curvas-footer-slot" hidden={!montadoNoRodape}>
      <button type="button" disabled={extraindo} onclick={() => void executarExtracaoCurvas()}>
        {extraindo ? statusExtracao || 'Extraindo curvas…' : 'Extrair curvas (IA → Plotly)'}
      </button>
      {#if erroExtracao}
        <small class="figura-curvas-err" role="alert">{erroExtracao}</small>
      {/if}
    </div>
  {/if}

  {#if temCurvas && figura?.curvasExtraidas}
    <dialog
      bind:this={curvasDialogEl}
      class="block-studio figura-curvas-dialog"
      aria-label="Curvas extraídas (IA → Plotly)"
      onclose={aoFecharDialogoCurvas}
    >
      <div class="block-studio-shell">
        <header class="block-studio-head">
          <div>
            <strong>Curvas extraídas (Plotly)</strong>
            <small>{figura.curvasExtraidas.traces.length} curva(s) interativa(s) pronta(s) para o slide</small>
          </div>
          <button type="button" class="block-studio-close" aria-label="Fechar" onclick={fecharEstudioCurvas}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
          </button>
        </header>

        <div class="figura-curvas-body">
          {#if figura.imagem}
            <div class="figura-curvas-bar">
              <button type="button" disabled={extraindo} onclick={() => void executarExtracaoCurvas()}>
                {extraindo ? statusExtracao || 'Extraindo curvas…' : 'Reextrair curvas (IA → Plotly)'}
              </button>
              <button type="button" disabled={extraindo} onclick={removerCurvas}> Voltar para imagem original </button>
              {#if statusExtracao && !extraindo}
                <small class="figura-curvas-ok" role="status">{statusExtracao}</small>
              {/if}
              {#if erroExtracao}
                <small class="figura-curvas-err" role="alert">{erroExtracao}</small>
              {/if}
            </div>
          {/if}
          <div class="figura-curvas-preview">
            <GraficoCurvasPlotly dados={figura.curvasExtraidas} interativo={true} />
          </div>
        </div>

        <footer class="block-studio-footer">
          <span class="block-studio-state" role="status" aria-live="polite">
            {extraindo ? statusExtracao || 'Extraindo curvas…' : statusExtracao || 'Prévia interativa pronta.'}
          </span>
          <button type="button" onclick={fecharEstudioCurvas}>Cancelar</button>
          <button type="button" class="primary" disabled={extraindo} onclick={aplicarCurvas}>Aplicar</button>
        </footer>
      </div>
    </dialog>
  {/if}
{/if}

<style>
  .figura-curvas-footer-slot {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .figura-curvas-footer-slot[hidden] {
    display: none;
  }

  .figura-curvas-body {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    background: var(--canvas);
  }

  .figura-curvas-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 10px 20px;
    border-bottom: 1px solid var(--line-mid);
    background: var(--surface-sunken);
  }

  .figura-curvas-ok {
    color: var(--accent-ink);
    font-size: var(--font-size-xs);
  }

  .figura-curvas-err {
    color: var(--danger);
    font-size: var(--font-size-xs);
  }

  .figura-curvas-preview {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    padding: 16px 20px;
  }
</style>
