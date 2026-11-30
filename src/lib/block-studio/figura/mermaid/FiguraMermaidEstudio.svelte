<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { estadoEstudio } from '../../../state/editorStudio.svelte';
  import { sessaoEstudio } from '../../sessao.svelte';
  import MermaidFigure from '../../../components/MermaidFigure.svelte';

  const bloco = $derived(sessaoEstudio.rascunho?.type === 'figura' ? sessaoEstudio.rascunho : null);
  const dados = $derived(bloco?.data ?? null);
  let dialogo = $state<HTMLDialogElement>();
  let fonte = $state('');
  let erro = $state('');
  let alvoFoco: HTMLElement | null = null;
  let chaveSessao = '';

  function estaSessao(): boolean {
    return Boolean(
      sessaoEstudio.endereco && JSON.stringify(sessaoEstudio.endereco) === chaveSessao && estadoEstudio.aberto,
    );
  }

  function cancelar(): void {
    if (estaSessao()) estadoEstudio.fechar('cancelar estúdio Mermaid');
  }

  function aplicar(): void {
    const texto = fonte.replace(/\r\n?/g, '\n').trim();
    if (!texto) {
      erro = 'Adicione a fonte Mermaid do diagrama.';
      return;
    }
    if (texto.length > 50_000) {
      erro = 'A fonte Mermaid excede o limite de 50 mil caracteres.';
      return;
    }
    erro = '';
    sessaoEstudio.atualizarDados({ mermaid: texto, alt: dados?.alt?.trim() || 'Diagrama Mermaid' }, [
      'figuraModelo',
      'tikz',
      'tikzBibliotecas',
      'tikzMotor',
    ]);
    const resultado = sessaoEstudio.aplicar();
    if (!resultado.ok) {
      erro = resultado.erro;
      return;
    }
    estadoEstudio.fechar('aplicar estúdio Mermaid');
  }

  onMount(() => {
    alvoFoco = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    chaveSessao = JSON.stringify(sessaoEstudio.endereco);
    fonte = String(dados?.mermaid ?? '');
    void tick().then(() => {
      if (!estaSessao()) return;
      if (dialogo && !dialogo.open) dialogo.showModal();
    });
    return () => {
      if (alvoFoco?.isConnected) alvoFoco.focus({ preventScroll: true });
    };
  });
</script>

{#if dados}
  <dialog
    class="generic-studio block-studio-reference mermaid-studio"
    bind:this={dialogo}
    aria-labelledby="mermaid-title"
    onclose={() => {
      if (estaSessao()) cancelar();
    }}
  >
    <div class="titulo-editor">
      <div class="q-studio" data-open="true">
        <header class="studio-header">
          <div class="identity">
            <span class="type-symbol" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M4 6h6v6H4zM14 12h6v6h-6zM10 9h4M14 15h-4M12 9v6" />
              </svg>
            </span>
            <div>
              <h2 id="mermaid-title">Estúdio de figura</h2>
              <p>Edite o diagrama Mermaid</p>
            </div>
          </div>
          <div class="header-actions">
            <button type="button" class="icon-button" aria-label="Fechar estúdio" onclick={cancelar}>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                aria-hidden="true"
              >
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
        </header>

        <div class="studio-body">
          <section class="preview mermaid-workspace" aria-label="Área de edição">
            <header class="preview-toolbar">
              <p class="mermaid-hint">A prévia é atualizada após uma breve pausa na digitação.</p>
            </header>
            <div class="preview-canvas">
              <MermaidFigure source={fonte} editable={false} label="Prévia do diagrama Mermaid" />
            </div>
          </section>

          <aside class="settings-panel mermaid-panel">
            <div class="panel-top">
              <div class="panel-tabs" role="group" aria-label="Painel do diagrama">
                <button type="button" aria-pressed="true">Código</button>
              </div>
            </div>
            <div class="studio-controls mermaid-source-editor">
              <div class="studio-control-field mermaid-code-field">
                <label for="mermaid-source">Fonte Mermaid</label>
                <textarea
                  id="mermaid-source"
                  maxlength="50000"
                  spellcheck="false"
                  autocapitalize="off"
                  autocomplete="off"
                  bind:value={fonte}
                  oninput={() => {
                    erro = '';
                  }}></textarea>
              </div>
              <p class="studio-control-note">
                Aceita a fonte do diagrama (flowchart, sequence, class, state, ER…). O SVG é sanitizado antes de entrar
                no slide.
              </p>
            </div>
          </aside>
        </div>

        <footer class="studio-footer">
          <span class="block-studio-state" role="status" aria-live="polite">
            {erro || 'Diagrama pronto para aplicar.'}
          </span>
          <div>
            <button type="button" aria-label="Cancelar" onclick={cancelar}>Cancelar</button>
            <button type="button" class="primary" aria-label="Aplicar" onclick={aplicar}>Aplicar</button>
          </div>
        </footer>
      </div>
    </div>
  </dialog>
{/if}

<style>
  .mermaid-studio {
    display: block;
    position: fixed;
    inset: 50% auto auto 50%;
    transform: translate(-50%, -50%);
  }
  .mermaid-studio:not([open]) {
    display: none;
  }
  .mermaid-studio .q-studio {
    position: relative;
    max-width: none;
    height: 100%;
    min-height: 0;
    border-radius: 0;
    box-shadow: none;
  }
  .mermaid-studio .mermaid-workspace {
    position: relative;
  }
  .mermaid-studio .preview-toolbar {
    height: auto;
    flex-basis: auto;
    min-height: 44px;
    padding: 10px 20px;
  }
  .mermaid-hint {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
  }
  .mermaid-studio .preview-canvas {
    display: block;
    min-height: 0;
    padding: 0 20px 20px;
    overflow: auto;
  }
  .mermaid-source-editor {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 16px 20px 18px;
    overflow: auto;
  }
  .mermaid-studio .mermaid-source-editor .studio-control-field {
    flex: 0 0 auto;
  }
  .mermaid-studio .mermaid-source-editor .mermaid-code-field {
    flex: 1 1 auto;
    grid-template-rows: auto minmax(0, 1fr);
    min-height: 220px;
  }
  #mermaid-source {
    height: 100%;
    min-height: 180px;
    resize: none;
    font: 12.5px/1.55 var(--font-mono, monospace);
    tab-size: 2;
    white-space: pre;
    overflow: auto;
  }
  @media (max-width: 700px) {
    .mermaid-studio .studio-body {
      display: flex;
      flex-direction: column;
      overflow: auto;
    }
    .mermaid-studio .preview-canvas {
      min-height: 240px;
      padding: 0 12px 12px;
    }
    .mermaid-source-editor {
      flex: none;
      padding: 12px;
      overflow: visible;
    }
    #mermaid-source {
      min-height: 240px;
    }
  }
</style>
