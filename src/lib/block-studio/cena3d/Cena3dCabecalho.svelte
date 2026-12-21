<script lang="ts">
  import Icon from '../../components/Icon.svelte';
  import { idioma } from '../../state/idioma.svelte';
  import type { DadosCena3d } from '../../blocos/cena3d/modelo';
  import { uiCena3d as ui } from './ui.svelte';

  let {
    dados,
    atualizar,
    mensagem,
    ocupado,
    aplicar,
    cancelar,
    restaurar,
    comparar,
    noSlide,
    maximizada = $bindable(),
  }: {
    dados: DadosCena3d;
    atualizar: (patch: Record<string, unknown>, unset?: string[]) => void;
    mensagem: string;
    ocupado: boolean;
    aplicar: (fechar: boolean) => void;
    cancelar: () => void;
    restaurar: () => void;
    comparar: () => void;
    noSlide: () => void;
    maximizada: boolean;
  } = $props();
  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  let apresentando = $state(false);
  let opcoes = $state<HTMLDivElement>();
  const tamanho = $derived(maximizada ? pt('Restaurar janela', 'Restore window') : pt('Maximizar', 'Maximize'));
  function sair(evento: KeyboardEvent) {
    if (evento.key !== 'Escape' || ui.folha) return;
    if (opcoes?.matches(':popover-open')) {
      evento.preventDefault();
      evento.stopImmediatePropagation();
      opcoes.hidePopover();
      return;
    }
    if (!apresentando) return;
    evento.stopImmediatePropagation();
    evento.preventDefault();
    apresentando = false;
  }
</script>

<svelte:window onkeydowncapture={sair} />
<div class="barra-formas" class:apresentando>
  <svg
    class="cubo"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M12 2 22 7.5v10L12 23 2 17.5v-10ZM2 7.5 12 13l10-5.5M12 13v10" />
  </svg>
  <h2 data-host-title>{pt('Formas 3D', '3D shapes')}</h2>
  <button type="button" class="cena3d-cenas" onclick={() => (ui.folha = ui.folha === 'cenas' ? '' : 'cenas')}>
    {pt('Cenas prontas', 'Scene library')}
  </button>
  <button
    type="button"
    class="quiet"
    title={pt('Desfazer (Ctrl Z)', 'Undo (Ctrl Z)')}
    aria-label={pt('Desfazer', 'Undo')}
    disabled={!ui.podeDesfazer}
    onclick={() => ui.desfazer(dados, atualizar)}
  >
    <Icon name="undo" />
  </button>
  <button
    type="button"
    class="quiet"
    title={pt('Refazer (Ctrl Shift Z)', 'Redo (Ctrl Shift Z)')}
    aria-label={pt('Refazer', 'Redo')}
    disabled={!ui.podeRefazer}
    onclick={() => ui.refazer(dados, atualizar)}
  >
    <Icon name="redo" />
  </button>
  <small role="status" title={mensagem}>{mensagem}</small>
  <button
    type="button"
    class="quiet"
    title={pt('Atalhos de teclado', 'Keyboard shortcuts')}
    aria-label={pt('Atalhos de teclado', 'Keyboard shortcuts')}
    onclick={() => (ui.folha = ui.folha === 'atalhos' ? '' : 'atalhos')}
  >
    <Icon name="keyboard" />
  </button>
  <button type="button" class="quiet" title={tamanho} aria-label={tamanho} onclick={() => (maximizada = !maximizada)}>
    <svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" aria-hidden="true">
      <path d={maximizada ? 'M3 9h6V3m6 0v6h6M9 21v-6H3m18 0h-6v6' : 'M4 9V4h5M15 4h5v5M4 15v5h5m6 0h5v-5'} />
    </svg>
  </button>
  <button
    type="button"
    class="quiet"
    popovertarget="cena3d-opcoes"
    aria-label={pt('Opções do bloco', 'Block options')}
    title={pt('Opções do bloco', 'Block options')}
  >
    •••
  </button>
  <div popover="auto" id="cena3d-opcoes" bind:this={opcoes}>
    {#each [[pt('No slide', 'On slide'), noSlide], [pt('Ver original', 'View original'), comparar], [pt('Restaurar', 'Reset'), restaurar], [pt('Aplicar', 'Apply'), () => aplicar(false)]] as const as [rotulo, acao] (rotulo)}
      <button
        type="button"
        disabled={ocupado}
        onclick={() => {
          opcoes?.hidePopover();
          acao();
        }}
      >
        <span>{rotulo}</span>
      </button>
    {/each}
  </div>
  <button
    type="button"
    class="quiet apresentar"
    aria-pressed={apresentando}
    aria-label={pt('Apresentar', 'Present')}
    onclick={() => {
      ui.folha = '';
      apresentando = !apresentando;
    }}
  >
    <Icon name="play" /><span>
      {apresentando ? pt('Voltar ao editor', 'Back to editor') : pt('Apresentar', 'Present')}
    </span>
  </button>
  <button
    type="button"
    disabled={ocupado}
    class="primary"
    aria-label={pt('Aplicar e fechar', 'Apply and close')}
    onclick={() => aplicar(true)}
  >
    {pt('Concluir', 'Done')}
  </button>
  <button
    type="button"
    disabled={ocupado}
    class="quiet"
    aria-label={pt('Cancelar', 'Cancel')}
    title={pt('Cancelar', 'Cancel')}
    onclick={cancelar}
  >
    <Icon name="close" />
  </button>
</div>

<style>
  .barra-formas {
    display: flex;
    align-items: center;
    width: 100%;
    gap: 6px;
    min-width: 0;
  }
  .barra-formas .cubo {
    width: 22px;
    height: 22px;
    color: var(--accent);
    flex: none;
  }
  .barra-formas h2 {
    margin: 0 10px 0 2px;
    font-size: 15px;
    letter-spacing: -0.2px;
    white-space: nowrap;
  }
  .barra-formas small {
    margin: 0 8px 0 auto;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 12px;
  }
  .barra-formas button {
    flex: none;
    min-height: 32px;
    gap: 6px;
    padding: 0 10px;
    border-radius: 8px;
    font-size: 13px;
    white-space: nowrap;
  }
  .barra-formas button.quiet {
    padding: 0 7px;
  }
  .barra-formas .apresentar[aria-pressed='true'] {
    background: var(--accent-soft);
    color: var(--accent);
  }
  [popovertarget] {
    anchor-name: --opcoes-cena;
  }
  #cena3d-opcoes {
    position: fixed;
    position-anchor: --opcoes-cena;
    inset: auto;
    top: anchor(bottom);
    right: anchor(right);
    margin: 5px 0 0;
    padding: 5px;
    width: 176px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 10px;
    box-shadow: 0 8px 28px #17203924;
  }
  #cena3d-opcoes button {
    display: flex;
    justify-content: flex-start;
    text-align: left;
    width: 100%;
    border: 0;
    background: transparent;
  }
  #cena3d-opcoes button:hover {
    background: var(--accent-soft);
  }
  #cena3d-opcoes span {
    flex: 1;
    text-align: left;
  }
  @container (max-width: 800px) {
    .apresentar span,
    .barra-formas h2 {
      display: none;
    }
    .barra-formas {
      gap: 2px;
    }
  }
</style>
