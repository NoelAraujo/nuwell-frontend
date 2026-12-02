<script lang="ts">
  import { idioma } from '../state/idioma.svelte';
  import { atalhosDaAjuda } from '../state/shortcutsDialog.svelte';
  import Icon from './Icon.svelte';

  interface Atalho {
    /** Teclas que compõem o atalho, na ordem em que se apertam. */
    teclas: string[];
    pt: string;
    en: string;
  }
  interface Secao {
    id: string;
    pt: string;
    en: string;
    atalhos: Atalho[];
  }

  /**
   * Só os atalhos que existem de verdade hoje, por superfície. A tecla `?`
   * alterna este diálogo em qualquer uma delas.
   */
  const SECOES: readonly Secao[] = [
    {
      id: 'editor',
      pt: 'Editor',
      en: 'Editor',
      atalhos: [
        { teclas: ['Ctrl/Cmd', 'Z'], pt: 'Desfazer o último gesto', en: 'Undo the last gesture' },
        { teclas: ['Ctrl/Cmd', 'Shift', 'Z'], pt: 'Refazer', en: 'Redo' },
        { teclas: ['←'], pt: 'Slide anterior', en: 'Previous slide' },
        { teclas: ['→'], pt: 'Próximo slide', en: 'Next slide' },
        { teclas: ['Ctrl', '+'], pt: 'Aumentar o conteúdo do slide', en: 'Enlarge slide content' },
        { teclas: ['Ctrl', '−'], pt: 'Diminuir o conteúdo do slide', en: 'Shrink slide content' },
        {
          teclas: ['Ctrl/Cmd', 'V'],
          pt: 'Colar imagem, código ou CSV no slide',
          en: 'Paste image, code or CSV into the slide',
        },
        { teclas: ['Esc'], pt: 'Sair do modo edição de texto', en: 'Leave text edit mode' },
        { teclas: ['?'], pt: 'Mostrar ou esconder estes atalhos', en: 'Show or hide these shortcuts' },
      ],
    },
    {
      id: 'mesa',
      pt: 'Mesa de slides',
      en: 'Slide desk',
      atalhos: [
        {
          teclas: ['Ctrl/Cmd', 'D'],
          pt: 'Duplicar o bloco ou o slide selecionado',
          en: 'Duplicate the selected block or slide',
        },
        { teclas: ['Delete'], pt: 'Excluir o bloco ou o slide selecionado', en: 'Delete the selected block or slide' },
        { teclas: ['Alt', '←/→'], pt: 'Mover os slides selecionados', en: 'Move the selected slides' },
        {
          teclas: ['Shift', '+'],
          pt: 'Criar um slide em branco no botão +',
          en: 'Create a blank slide on the + button',
        },
        {
          teclas: ['Shift', 'F10'],
          pt: 'Abrir as ações do slide pelo teclado',
          en: 'Open slide actions from the keyboard',
        },
        {
          teclas: ['Enter'],
          pt: 'Expandir ou recolher a mesa (na alça)',
          en: 'Expand or collapse the desk (on the handle)',
        },
        { teclas: ['Esc'], pt: 'Cancelar a seleção múltipla', en: 'Cancel multiple selection' },
      ],
    },
    {
      id: 'estrutura',
      pt: 'Estrutura',
      en: 'Structure',
      atalhos: [
        {
          teclas: ['Alt', '↑/↓'],
          pt: 'Mover o bloco ou o slide uma posição',
          en: 'Move the block or slide one position',
        },
        { teclas: ['Ctrl/Cmd', 'Z'], pt: 'Desfazer o último gesto da árvore', en: 'Undo the last tree gesture' },
        {
          teclas: ['Esc'],
          pt: 'Fechar menu, paleta ou a própria Estrutura',
          en: 'Close the menu, palette or Structure itself',
        },
      ],
    },
    {
      id: 'apresentacao',
      pt: 'Apresentação',
      en: 'Presentation',
      atalhos: [
        { teclas: ['→', 'Espaço', 'PageDown'], pt: 'Avançar', en: 'Advance' },
        { teclas: ['←', 'PageUp'], pt: 'Voltar', en: 'Go back' },
        { teclas: ['↑/↓'], pt: 'Navegar entre sub-slides', en: 'Navigate between sub-slides' },
        {
          teclas: ['T'],
          pt: 'Ampliar o cronômetro enquanto a tecla está pressionada',
          en: 'Enlarge the timer while the key is held',
        },
        { teclas: ['N'], pt: 'Notas do apresentador', en: 'Speaker notes' },
        { teclas: ['L'], pt: 'Lupa nas imagens', en: 'Image magnifier' },
        { teclas: ['B'], pt: 'Tela preta', en: 'Black screen' },
        { teclas: ['W'], pt: 'Tela branca', en: 'White screen' },
        { teclas: ['G'], pt: 'Grade rápida de miniaturas', en: 'Quick thumbnail grid' },
        { teclas: ['Q'], pt: 'Sessão ao vivo e QR Code', en: 'Live session and QR Code' },
        { teclas: ['Esc'], pt: 'Sair da apresentação', en: 'Leave the presentation' },
      ],
    },
  ];

  let dialog = $state<HTMLDialogElement>();
  const pt = $derived(idioma.atual === 'pt-BR');

  $effect(() => {
    const elemento = dialog;
    if (!elemento || !elemento.isConnected) return;
    if (atalhosDaAjuda.aberto && !elemento.open) elemento.showModal();
    else if (!atalhosDaAjuda.aberto && elemento.open) elemento.close();
  });

  function fechar() {
    atalhosDaAjuda.fechar();
  }
</script>

<dialog
  bind:this={dialog}
  class="shortcuts-dialog"
  aria-labelledby="shortcuts-title"
  onclose={fechar}
  onclick={(evento) => {
    if (evento.target === evento.currentTarget) fechar();
  }}
>
  <div class="shortcuts-shell">
    <header class="shortcuts-header">
      <div>
        <h2 id="shortcuts-title">{pt ? 'Atalhos de teclado' : 'Keyboard shortcuts'}</h2>
        <p>{pt ? 'A tecla ? abre e fecha este quadro.' : 'The ? key opens and closes this panel.'}</p>
      </div>
      <button
        type="button"
        class="icon-control shortcuts-close"
        aria-label={pt ? 'Fechar atalhos' : 'Close shortcuts'}
        title={pt ? 'Fechar atalhos' : 'Close shortcuts'}
        onclick={fechar}
      >
        <Icon name="close" />
      </button>
    </header>
    <div class="shortcuts-sections">
      {#each SECOES as secao (secao.id)}
        <section class="shortcuts-section" aria-labelledby={`shortcuts-${secao.id}`}>
          <h3 id={`shortcuts-${secao.id}`}>{pt ? secao.pt : secao.en}</h3>
          <ul>
            {#each secao.atalhos as atalho (atalho.pt)}
              <li>
                <span class="shortcuts-keys">
                  {#each atalho.teclas as tecla, indice (tecla)}
                    {#if indice > 0}<span class="shortcuts-plus" aria-hidden="true">+</span>{/if}
                    <kbd>{tecla}</kbd>
                  {/each}
                </span>
                <span class="shortcuts-description">{pt ? atalho.pt : atalho.en}</span>
              </li>
            {/each}
          </ul>
        </section>
      {/each}
    </div>
  </div>
</dialog>

<style>
  .shortcuts-dialog {
    width: min(760px, calc(100vw - 32px));
    max-height: min(80vh, 720px);
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg, 10px);
    background: var(--panel);
    color: var(--ink);
    box-shadow: var(--shadow-elevated);
    overflow: hidden;
  }

  .shortcuts-dialog::backdrop {
    background: color-mix(in srgb, var(--n-900) 58%, transparent);
    backdrop-filter: blur(3px);
    -webkit-backdrop-filter: blur(3px);
  }

  .shortcuts-shell {
    display: flex;
    flex-direction: column;
    max-height: inherit;
    overflow: hidden;
  }

  .shortcuts-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    padding: 16px 16px 12px 20px;
    border-bottom: 1px solid var(--line);
    background: var(--surface-sunken);
  }

  .shortcuts-header h2 {
    margin: 0;
    font-size: var(--font-size-lg);
    font-weight: 650;
  }

  .shortcuts-header p {
    margin: 4px 0 0;
    color: var(--muted);
    font-size: var(--font-size-sm);
  }

  .shortcuts-close {
    width: 28px;
    height: 28px;
    min-height: 28px;
    flex: 0 0 28px;
    padding: 4px;
    border-color: transparent;
    background: transparent;
    color: var(--muted);
  }

  .shortcuts-close :global(svg) {
    width: 16px;
    height: 16px;
    flex-basis: 16px;
  }

  .shortcuts-close:hover:not(:disabled) {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .shortcuts-sections {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
    gap: 4px 20px;
    padding: 12px 20px 20px;
    overflow: auto;
  }

  .shortcuts-section h3 {
    margin: 10px 0 6px;
    color: var(--muted);
    font-size: var(--font-size-xs);
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .shortcuts-section ul {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .shortcuts-section li {
    display: grid;
    grid-template-columns: minmax(110px, auto) minmax(0, 1fr);
    align-items: baseline;
    gap: 10px;
    padding: 5px 0;
    border-bottom: 1px dashed color-mix(in srgb, var(--line) 60%, transparent);
  }

  .shortcuts-keys {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px;
  }

  .shortcuts-keys kbd {
    padding: 1px 6px;
    border: 1px solid var(--line-strong, var(--line));
    border-bottom-width: 2px;
    border-radius: var(--radius-xs, 4px);
    background: var(--surface-sunken);
    color: var(--ink);
    font-family: var(--font-mono, monospace);
    font-size: var(--font-size-2xs);
    line-height: 1.6;
    white-space: nowrap;
  }

  .shortcuts-plus {
    color: var(--muted);
    font-size: var(--font-size-2xs);
  }

  .shortcuts-description {
    color: var(--ink);
    font-size: var(--font-size-sm);
    line-height: 1.45;
  }

  @media (max-width: 640px) {
    .shortcuts-sections {
      grid-template-columns: minmax(0, 1fr);
      padding: 8px 14px 16px;
    }

    .shortcuts-section li {
      grid-template-columns: minmax(0, 1fr);
      gap: 4px;
    }
  }
</style>
