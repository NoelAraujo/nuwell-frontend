<script lang="ts">
  import NumberValueInput from '../../components/NumberValueInput.svelte';
  import SettingsSlider from '../../components/SettingsSlider.svelte';
  import { HEATMAP_PALETTES } from '../../../../vendor/equation-engine/origem/src/lib/math/shared/heatmap-palettes';
  import EquacaoPaletaDropdown from './EquacaoPaletaDropdown.svelte';
  import SeletorConfig from './SeletorConfig.svelte';
  import type { ConfigField } from './graficos/tipos';
  import type { OpcaoPaleta } from './paletas';
  import './controles.css';

  /**
   * Os campos de um esquema de configuração (`ConfigSchema`) como controles: um componente só para o painel do estúdio
   * e para a engrenagem da janela da figura. Quem usa decide de onde vem cada valor e para onde vai a mudança.
   */
  let {
    campos,
    valor,
    padrao,
    onchange,
  }: {
    campos: ConfigField[];
    valor: (chave: string) => unknown;
    padrao: (chave: string) => unknown;
    onchange: (chave: string, valor: unknown) => void;
  } = $props();

  function paletasDoCampo(field: ConfigField): OpcaoPaleta[] {
    if (!field.choices?.length) return HEATMAP_PALETTES;
    const permitidas = new Set(field.choices.map((item) => item.value));
    const filtradas = HEATMAP_PALETTES.filter((item) => permitidas.has(item.key));
    return filtradas.length ? filtradas : HEATMAP_PALETTES;
  }
  function fieldId(key: string) {
    return `eq-config-${key.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  }
  function rangeValue(key: string, min?: number) {
    const current = Number(valor(key));
    return Number.isFinite(current) ? current : (min ?? 0);
  }
  function parDoCampo(field: ConfigField) {
    if (field.type !== 'number' || !field.semantics) return undefined;
    const other = field.key.endsWith('Min')
      ? field.key.slice(0, -3) + 'Max'
      : field.key.endsWith('Max')
        ? field.key.slice(0, -3) + 'Min'
        : '';
    return campos.find(
      (candidate) => candidate.key === other && candidate.type === 'number' && candidate.semantics === field.semantics,
    );
  }
</script>

{#snippet campoNumerico(field: ConfigField, hintId?: string, rotulo?: string)}
  {@const id = fieldId(field.key)}
  {@const automatico = field.semantics === 'window' || field.semantics === 'domain'}
  {@const inicial = Number(padrao(field.key) ?? field.min ?? 0)}
  <div class="studio-control-field">
    <label for={id}><span>{rotulo ?? field.label}</span></label>
    <NumberValueInput
      {id}
      label={field.label}
      value={valor(field.key) === '' ? '' : Number(valor(field.key))}
      min={field.min}
      max={field.max}
      step={field.step ?? 1}
      allowEmpty={automatico}
      resetValue={inicial}
      describedby={hintId ?? (field.hint ? `${id}-hint` : undefined)}
      oninput={(value) => onchange(field.key, value)}
    />
    {#if field.hint && !hintId}<small id={`${id}-hint`} class="studio-control-note">{field.hint}</small>{/if}
  </div>
{/snippet}

{#snippet campoInterruptor(field: ConfigField)}
  {@const id = fieldId(field.key)}
  <div class="settings-row eq-config-toggle">
    <div>
      <b>{field.label}</b>
      {#if field.hint}<p id={`${id}-hint`}>{field.hint}</p>{/if}
    </div>
    <button
      class="settings-switch studio-settings-switch"
      type="button"
      role="switch"
      aria-label={field.label}
      aria-checked={Boolean(valor(field.key))}
      aria-describedby={field.hint ? `${id}-hint` : undefined}
      onclick={() => onchange(field.key, !valor(field.key))}
    >
      <span></span>
    </button>
  </div>
{/snippet}

{#snippet campoFaixa(field: ConfigField)}
  <SettingsSlider
    id={fieldId(field.key)}
    label={field.label}
    help={field.hint}
    min={field.min ?? 0}
    max={field.max ?? 100}
    step={field.step ?? 1}
    value={rangeValue(field.key, field.min)}
    format={(value) => `${value}${field.unit ?? ''}`}
    oninput={(value) => onchange(field.key, value)}
  />
{/snippet}

{#snippet campoPaleta(field: ConfigField)}
  <div class="studio-control-field">
    <EquacaoPaletaDropdown
      paletas={paletasDoCampo(field)}
      valor={String(valor(field.key) ?? 'bicolor')}
      rotulo={field.label}
      onchange={(value) => onchange(field.key, value)}
    />
    {#if field.hint}<small class="studio-control-note">{field.hint}</small>{/if}
  </div>
{/snippet}

{#snippet campoTexto(field: ConfigField)}
  {@const id = fieldId(field.key)}
  <label class="studio-control-field" for={id}>
    <span id={`${id}-label`}>{field.label}</span>
    {#if field.type === 'choice'}
      <SeletorConfig
        {id}
        rotuloId={`${id}-label`}
        valor={String(valor(field.key))}
        opcoes={field.choices ?? []}
        onchange={(value) => onchange(field.key, value)}
      />
    {:else}
      <input
        {id}
        type="text"
        value={String(valor(field.key))}
        oninput={(event) => onchange(field.key, event.currentTarget.value)}
      />
    {/if}
    {#if field.hint}<small class="studio-control-note">{field.hint}</small>{/if}
  </label>
{/snippet}

{#snippet parDeEixo(field: ConfigField, par: ConfigField)}
  {@const id = fieldId(field.key)}
  {@const hint = field.hint || par.hint}
  {@const hintId = hint ? `${id}-pair-hint` : undefined}
  <fieldset class="eq-axis-group">
    <legend>Eixo {field.label.replace(/\s+(?:mínimo|máximo|minimum|maximum)$/iu, '')}</legend>
    <div class="eq-axis-pair">
      {@render campoNumerico(field, hintId, 'Mínimo')}
      {@render campoNumerico(par, hintId, 'Máximo')}
    </div>
    {#if hint}<small id={hintId} class="studio-control-note eq-axis-help">{hint}</small>{/if}
  </fieldset>
{/snippet}

{#snippet campo(field: ConfigField)}
  {@const par = parDoCampo(field)}
  {#if par && field.key.endsWith('Min')}
    {@render parDeEixo(field, par)}
  {:else if par && field.key.endsWith('Max')}
    <!-- O máximo já foi renderizado junto do mínimo do mesmo eixo. -->
  {:else if field.type === 'checkbox'}
    {@render campoInterruptor(field)}
  {:else if field.type === 'range'}
    {@render campoFaixa(field)}
  {:else if field.type === 'palette'}
    {@render campoPaleta(field)}
  {:else if field.type === 'number'}
    {@render campoNumerico(field)}
  {:else}
    {@render campoTexto(field)}
  {/if}
{/snippet}

{#each campos as field (field.key)}
  {@render campo(field)}
{/each}
