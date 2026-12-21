<script lang="ts">
  import SettingsSlider from '../../components/SettingsSlider.svelte';
  import { idioma } from '../../state/idioma.svelte';
  import type { BlockAppearance } from '../../types';
  import { colorsMatch, contrastText, palette } from '../cores';

  let {
    aparencia,
    atualizarAparencia,
  }: { aparencia: BlockAppearance; atualizarAparencia: (patch: Partial<BlockAppearance> | null) => void } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const campos = $derived([
    { chave: 'corFundo', rotulo: pt('Fundo do bloco', 'Block background'), tipo: 'background', padrao: '#ffffff' },
    {
      chave: 'corTexto',
      rotulo: pt('Cor do texto e rótulos', 'Text and label color'),
      tipo: 'text',
      padrao: '#152443',
    },
    { chave: 'borda', rotulo: pt('Cor da borda', 'Border color'), tipo: 'annotation', padrao: '#cbd5e1' },
  ] as const);
</script>

<div class="studio-control-stack">
  {#each campos as campo (campo.chave)}
    {@const atual = aparencia[campo.chave]}
    {@const exibida = atual ?? campo.padrao}
    <section class="studio-color-field">
      <span class="studio-field-label">{campo.rotulo}</span>
      <div class="studio-color-line">
        <label class="studio-color-custom studio-color-custom--trigger" style="--custom-color-preview: {exibida}">
          <input
            type="color"
            value={exibida}
            aria-label={campo.rotulo}
            oninput={(e) => atualizarAparencia({ [campo.chave]: e.currentTarget.value })}
          />
          <span class="studio-color-preview" aria-hidden="true"></span>
        </label>
        <div class="studio-swatches" role="group" aria-label={campo.rotulo}>
          {#each palette(campo.tipo) as item (item.label)}
            <button
              type="button"
              class="studio-swatch"
              style="--studio-swatch-color: {item.color}; --studio-swatch-ink: {contrastText(item.color)}"
              aria-label={item.label}
              title={item.label}
              aria-pressed={Boolean(atual && colorsMatch(atual, item.color))}
              onclick={() => atualizarAparencia({ [campo.chave]: item.color })}
            ></button>
          {/each}
        </div>
        <output class="studio-color-hex">{exibida.toUpperCase()}</output>
      </div>
      <button
        type="button"
        class="quiet studio-color-reset"
        disabled={!atual}
        onclick={() => atualizarAparencia({ [campo.chave]: undefined })}
      >
        {atual ? pt('Usar do tema', 'Use theme') : pt('Usando o tema', 'Using theme')}
      </button>
    </section>
  {/each}

  <SettingsSlider
    id="cena3d-espaco"
    label={pt('Espaço interno', 'Inner spacing')}
    min={0}
    max={2}
    step={0.1}
    value={aparencia.espaco ?? 0}
    format={(v) => `${v.toFixed(1)} em`}
    oninput={(v) => atualizarAparencia({ espaco: v < 0.05 ? undefined : v })}
  />
</div>
