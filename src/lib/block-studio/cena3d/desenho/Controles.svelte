<script lang="ts">
  import ColorControl from '../../../components/ColorControl.svelte';
  import Icon from '../../../components/Icon.svelte';
  import { idioma } from '../../../state/idioma.svelte';
  import type { ItemDesenho } from '../../../cenas3d/tipos';
  import Deslizante from '../propriedades/Deslizante.svelte';
  import { PALETA } from './gestos';

  let {
    item,
    cor,
    verOutras = $bindable(false),
    haOutras,
    aoCor,
    aoCampo,
    aoAcao,
  }: {
    item?: ItemDesenho;
    cor: string;
    verOutras: boolean;
    haOutras: boolean;
    aoCor: (cor: string) => void;
    aoCampo: (campo: 'opacidade' | 'organico' | 'suave', valor: number) => void;
    aoAcao: (acao: 'duplicar' | 'excluir' | 'frente' | 'tras') => void;
  } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const paleta = PALETA.map((c) => ({ label: c, color: c }));
  const HEX = /^#(?:[a-fA-F0-9]{3}|[a-fA-F0-9]{6})$/;
</script>

<div class="controles">
  <div class="campo">
    <span class="rotulo">{item ? pt('Cor da forma', 'Shape color') : pt('Cor do desenho', 'Drawing color')}</span>
    <ColorControl
      label={pt('Cor', 'Color')}
      value={item?.cor ?? cor}
      kind="background"
      allowAlpha={false}
      items={paleta}
      oninput={(c) => HEX.test(c) && aoCor(c)}
    />
  </div>
  <fieldset class="campo" disabled={!item}>
    <Deslizante
      id="c3d-opacidade"
      rotulo={pt('Opacidade', 'Opacity')}
      valor={item?.opacidade ?? 100}
      min={0}
      max={100}
      passo={5}
      padrao={100}
      formato={(v) => `${v}%`}
      aoMudar={(v) => aoCampo('opacidade', v)}
    />
    <Deslizante
      id="c3d-organico"
      rotulo={pt('Contorno orgânico', 'Organic outline')}
      valor={item?.organico ?? 0}
      min={0}
      max={100}
      passo={5}
      padrao={0}
      formato={(v) => `${v}%`}
      aoMudar={(v) => aoCampo('organico', v)}
    />
    <Deslizante
      id="c3d-suave"
      rotulo={pt('Suavizar', 'Soften')}
      valor={item?.suave ?? 0}
      min={0}
      max={20}
      passo={1}
      padrao={0}
      formato={(v) => `${v} px`}
      aoMudar={(v) => aoCampo('suave', v)}
    />
  </fieldset>
  {#if !item}<p class="nota">
      {pt(
        'Escolha uma forma para ajustar a opacidade e o contorno.',
        'Pick a shape to adjust its opacity and outline.',
      )}
    </p>{/if}
  <div class="botoes" role="group" aria-label={pt('Ações da forma', 'Shape actions')}>
    <button type="button" disabled={!item} onclick={() => aoAcao('duplicar')}>
      <Icon name="copy" />{pt('Duplicar', 'Duplicate')}
    </button>
    <button type="button" class="perigo" disabled={!item} onclick={() => aoAcao('excluir')}>
      <Icon name="trash" />{pt('Excluir', 'Delete')}
    </button>
    <button type="button" disabled={!item} onclick={() => aoAcao('frente')}>
      <Icon name="arrow-up" />{pt('Para a frente', 'Bring forward')}
    </button>
    <button type="button" disabled={!item} onclick={() => aoAcao('tras')}>
      <Icon name="arrow-down" />{pt('Para trás', 'Send back')}
    </button>
  </div>
  <label class="chave">
    <span>{pt('Ver as outras camadas', 'See the other layers')}</span>
    <input type="checkbox" role="switch" class="studio-switch-input" bind:checked={verOutras} disabled={!haOutras} />
  </label>
</div>

<style>
  .controles {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }
  .campo {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }
  .campo:disabled {
    opacity: 0.55;
  }
  .rotulo {
    font-size: 12.5px;
    font-weight: 600;
  }
  .nota {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.4;
  }
  .botoes {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .botoes button {
    gap: 6px;
    min-height: 32px;
    padding: 4px 6px;
    font-size: 12px;
  }
  .perigo:not(:disabled):hover {
    color: var(--danger);
  }
  .chave {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 32px;
    font-size: 12.5px;
    font-weight: 600;
  }
  :global(.controles .deslizante) {
    display: grid;
  }
</style>
