<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from '../../components/Icon.svelte';
  import { idioma } from '../../state/idioma.svelte';
  import { LISTA_DE_ATALHOS } from './atalhos';
  import { uiCena3d as ui } from './ui.svelte';

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  let fechar = $state<HTMLButtonElement>();

  onMount(() => fechar?.focus());
</script>

<div class="cena3d-folha" role="dialog" aria-label={pt('Atalhos de teclado', 'Keyboard shortcuts')}>
  <header>
    <h3>{pt('Atalhos e gestos', 'Shortcuts and gestures')}</h3>
    <button bind:this={fechar} type="button" class="quiet" aria-label={pt('Fechar', 'Close')} onclick={() => (ui.folha = '')}>
      <Icon name="close" />
    </button>
  </header>
  <div class="cena3d-atalhos-corpo">
    {#each LISTA_DE_ATALHOS as grupo (grupo.grupo[0])}
      <section>
        <h4>{pt(...grupo.grupo)}</h4>
        <dl>
          {#each grupo.itens as item (item.teclas)}
            <div>
              <dt><kbd>{item.teclas}</kbd></dt>
              <dd>{pt(...item.texto)}</dd>
            </div>
          {/each}
        </dl>
      </section>
    {/each}
  </div>
</div>

<style>
  .cena3d-folha {
    position: absolute;
    inset: 0;
    z-index: var(--layer-menu-inline);
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--panel);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 18px 8px;
  }
  h3 {
    margin: 0;
    font-size: 17px;
  }
  header button {
    width: 32px;
    padding: 0;
    border-color: transparent;
  }
  .cena3d-atalhos-corpo {
    display: grid;
    flex: 1;
    grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
    align-content: start;
    gap: 18px 28px;
    min-height: 0;
    padding: 6px 18px 18px;
    overflow: auto;
  }
  h4 {
    margin: 0 0 6px;
    color: var(--muted);
    font-size: 12px;
  }
  dl {
    display: grid;
    gap: 6px;
    margin: 0;
  }
  dl div {
    display: grid;
    grid-template-columns: minmax(120px, 44%) 1fr;
    gap: 12px;
    align-items: baseline;
    font-size: 13px;
  }
  dt,
  dd {
    margin: 0;
  }
  kbd {
    display: inline-block;
    padding: 1px 7px;
    border: 1px solid var(--line-strong);
    border-radius: 6px;
    background: var(--surface-sunken);
    font: inherit;
    font-size: 12px;
  }
</style>
