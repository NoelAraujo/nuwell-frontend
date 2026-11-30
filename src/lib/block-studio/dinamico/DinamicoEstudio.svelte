<script lang="ts">
  import { ESTILOS_CIENTIFICOS, GRUPOS_CIENTIFICOS, ehCientifico } from '../../blocos/dinamico/cientifico/estilos';
  import { idioma } from '../../state/idioma.svelte';
  import ColorControl from '../../components/ColorControl.svelte';
  import SettingsSlider from '../../components/SettingsSlider.svelte';
  import {
    coresDaPaleta,
    PALETAS_DINAMICO,
    PADROES_DINAMICO,
    type DadosDinamico,
    type PaletaDinamico,
  } from '../../blocos/dinamico/modelo';
  import { contrasteDaPaleta } from '../../blocos/dinamico/contraste';
  import { t } from '../i18n';

  let {
    dados,
    atualizar,
    ferramenta,
  }: {
    dados: DadosDinamico;
    atualizar: (patch: Record<string, unknown>, unset?: string[]) => void;
    ferramenta: string;
  } = $props();
  type Aba = 'estilo' | 'movimento' | 'texto' | 'tela';
  const abaDaFerramenta: Record<string, Aba> = {
    dynamicStyle: 'estilo',
    dynamicMotion: 'movimento',
    dynamicText: 'texto',
    dynamicScreen: 'tela',
  };
  const aba = $derived(abaDaFerramenta[ferramenta] ?? 'estilo');
  const paletas: { id: PaletaDinamico; nome: string }[] = PALETAS_DINAMICO.map((id) => ({
    id,
    nome: t(`dinamico.palette.${id}`),
  }));
  const coresAtuais = $derived(dados.cores);
  const contraste = $derived(contrasteDaPaleta(coresAtuais, dados.corTexto));
  const contrasteAutomatico = $derived(contrasteDaPaleta(coresAtuais));
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  function escolherPaleta(value: PaletaDinamico) {
    if (value === 'custom') atualizar({ paleta: value, cores: dados.cores });
    else atualizar({ paleta: value, cores: coresDaPaleta(value) }, ['corTexto']);
  }
  function mudarCor(indice: number, value: string) {
    if (indice < 0) {
      atualizar({ paleta: 'custom', cores: { ...dados.cores, fundo: value } });
      return;
    }
    const manchas = [...dados.cores.manchas] as [string, string, string, string];
    manchas[indice] = value;
    atualizar({ paleta: 'custom', cores: { ...dados.cores, manchas } });
  }
  function restaurarAba() {
    if (aba === 'estilo')
      atualizar({ estilo: PADROES_DINAMICO.estilo, paleta: PADROES_DINAMICO.paleta, cores: coresDaPaleta('aurora') }, [
        'corTexto',
      ]);
    if (aba === 'movimento')
      atualizar(
        { velocidade: PADROES_DINAMICO.velocidade, suavidade: PADROES_DINAMICO.suavidade, grao: PADROES_DINAMICO.grao },
        ['animacao'],
      );
    if (aba === 'texto')
      atualizar(
        {
          titulo: PADROES_DINAMICO.titulo,
          subtitulo: PADROES_DINAMICO.subtitulo,
          alinhamento: PADROES_DINAMICO.alinhamento,
        },
        ['corTexto'],
      );
    if (aba === 'tela') atualizar({}, ['tela']);
  }
  function tela(patch: Record<string, unknown>) {
    atualizar({ tela: { ...(dados.tela ?? {}), ...patch } });
  }
</script>

<div class="dinamico-editor studio-control-stack">
  {#if aba === 'estilo'}
    <div class="studio-control-field">
      <label for="dinamico-style"><b>{t('dinamico.style')}</b></label><select
        id="dinamico-style"
        class="settings-choice"
        value={dados.estilo}
        onchange={(event) => atualizar({ estilo: event.currentTarget.value })}
      >
        <optgroup label={t('dinamico.abstract')}>
          <option value="malha">{t('dinamico.styleMesh')}</option><option value="aurora">
            {t('dinamico.styleAurora')}
          </option><option value="conico">{t('dinamico.styleConic')}</option>
        </optgroup>{#each GRUPOS_CIENTIFICOS as grupo (grupo.id)}<optgroup
            label={idioma.atual === 'pt-BR' ? grupo.pt : grupo.en}
          >
            {#each ESTILOS_CIENTIFICOS.filter((item) => item.grupo === grupo.id) as estilo (estilo.id)}<option
                value={estilo.id}
              >
                {idioma.atual === 'pt-BR' ? estilo.pt : estilo.en}
              </option>{/each}
          </optgroup>{/each}
      </select>
    </div>
    <fieldset class="dinamico-palettes">
      <legend>{t('dinamico.palette')}</legend>
      <div class="dinamico-palette-options">
        {#each paletas as palette (palette.id)}<button
            type="button"
            class="dinamico-palette"
            aria-pressed={dados.paleta === palette.id}
            onclick={() => escolherPaleta(palette.id)}
          >
            <span
              aria-hidden="true"
              class="dinamico-swatch"
              style={`--swatch-bg:${palette.id === 'custom' ? dados.cores.fundo : coresDaPaleta(palette.id).fundo};--swatch-a:${palette.id === 'custom' ? dados.cores.manchas[0] : palette.id === 'aurora' ? '#22d3ee' : coresDaPaleta(palette.id).manchas[0]};--swatch-b:${palette.id === 'custom' ? dados.cores.manchas[1] : coresDaPaleta(palette.id === 'aurora' ? 'aurora' : palette.id).manchas[1]}`}
            ></span>{palette.nome}
          </button>{/each}
      </div>
    </fieldset>
    <fieldset class="settings-subsection dinamico-colors">
      <legend>{t('dinamico.customColors')}</legend>
      <ColorControl
        label={t('dinamico.background')}
        value={dados.cores.fundo}
        kind="background"
        allowAlpha={false}
        oninput={(value) => mudarCor(-1, value)}
      />
      <!-- As cores não têm identidade estável (podem repetir); o índice é a posição editável. -->
      {#each dados.cores.manchas as cor, i (i)}<ColorControl
          label={t(ehCientifico(dados.estilo) ? 'dinamico.detailColor' : 'dinamico.spot', { n: i + 1 })}
          value={cor}
          kind="background"
          allowAlpha={false}
          oninput={(value) => mudarCor(i, value)}
        />{/each}
    </fieldset>
  {:else if aba === 'movimento'}
    <div class="settings-row dinamico-switch-row">
      <div>
        <b id="dinamico-animation-label">{t('dinamico.animation')}</b>
        <p class="studio-control-note">{t('dinamico.animationHelp')}</p>
      </div>
      <button
        type="button"
        class="settings-switch"
        role="switch"
        aria-labelledby="dinamico-animation-label"
        aria-checked={dados.animacao !== false}
        onclick={() => atualizar({ animacao: dados.animacao === false })}
      >
        <span></span>
      </button>
    </div>
    <SettingsSlider
      id="dinamico-speed"
      label={t('dinamico.speed')}
      help={t('dinamico.speedHelp')}
      min={0.2}
      max={3}
      step={0.1}
      value={dados.velocidade}
      format={(v) => `${v.toFixed(1)}×`}
      oninput={(velocidade) => atualizar({ velocidade })}
    />
    {#if !ehCientifico(dados.estilo)}<SettingsSlider
        id="dinamico-softness"
        label={t('dinamico.softness')}
        min={2}
        max={18}
        step={1}
        value={dados.suavidade}
        format={(v) => `${v} cqw`}
        oninput={(suavidade) => atualizar({ suavidade })}
      />{/if}
    {#if !ehCientifico(dados.estilo)}<SettingsSlider
        id="dinamico-grain"
        label={t('dinamico.grain')}
        min={0}
        max={0.4}
        step={0.01}
        value={dados.grao}
        format={pct}
        oninput={(grao) => atualizar({ grao })}
      />{/if}
    {#if ehCientifico(dados.estilo)}<p class="studio-control-note">{t('dinamico.thematicNote')}</p>{/if}
  {:else if aba === 'texto'}
    <div class="studio-control-field">
      <label for="dinamico-title"><b>{t('field.title')}</b></label><input
        id="dinamico-title"
        aria-describedby="dinamico-latex-help"
        class="dinamico-text-input"
        maxlength="500"
        value={dados.titulo}
        oninput={(event) => atualizar({ titulo: event.currentTarget.value })}
      />
    </div>
    <div class="studio-control-field">
      <label for="dinamico-subtitle"><b>{t('field.subtitle')}</b></label><textarea
        id="dinamico-subtitle"
        aria-describedby="dinamico-latex-help"
        class="dinamico-text-input"
        maxlength="2000"
        rows="3"
        value={dados.subtitulo}
        oninput={(event) => atualizar({ subtitulo: event.currentTarget.value })}></textarea>
    </div>
    <p id="dinamico-latex-help" class="studio-control-note">{t('dinamico.latexHelp')}</p>
    <div class="studio-control-field">
      <label for="dinamico-align"><b>{t('field.alignment')}</b></label><select
        id="dinamico-align"
        class="settings-choice"
        value={dados.alinhamento}
        onchange={(event) => atualizar({ alinhamento: event.currentTarget.value })}
      >
        <option value="esquerda">{t('opt.left')}</option><option value="centro">{t('opt.center')}</option>
      </select>
    </div>
    <div class="settings-row dinamico-switch-row">
      <div>
        <b id="dinamico-auto-label">{t('dinamico.automatic')}</b>
        <p class="studio-control-note">{t('dinamico.autoHelp')}</p>
      </div>
      <button
        type="button"
        class="settings-switch"
        role="switch"
        aria-labelledby="dinamico-auto-label"
        aria-checked={!dados.corTexto}
        onclick={() => (dados.corTexto ? atualizar({}, ['corTexto']) : atualizar({ corTexto: contraste.cor }))}
      >
        <span></span>
      </button>
    </div>
    {#if dados.corTexto}<ColorControl
        label={t('dinamico.textColor')}
        value={dados.corTexto}
        allowAlpha={false}
        oninput={(corTexto) => atualizar({ corTexto })}
      />{/if}
    <output class="dinamico-contrast-chip">
      {contraste.razao.toFixed(1)}:1 · {contraste.nivel === 'baixo' ? t('dinamico.low') : contraste.nivel}
    </output>
    {#if contrasteAutomatico.nivel === 'baixo'}<p class="studio-control-note" role="status">
        {t('dinamico.contrastWarning')}
      </p>{/if}
  {:else}
    <div class="studio-control-field">
      <label for="dinamico-screen"><b>{t('dinamico.screenMode')}</b></label><select
        id="dinamico-screen"
        class="settings-choice"
        value={dados.tela?.modo ?? 'sangria'}
        onchange={(event) => tela({ modo: event.currentTarget.value })}
      >
        <option value="sangria">{t('dinamico.fullBleed')}</option><option value="grade">{t('dinamico.grid')}</option>
      </select>
    </div>
    <div class="settings-row dinamico-switch-row">
      <b id="dinamico-labels-label">{t('dinamico.slideLabels')}</b><button
        type="button"
        class="settings-switch"
        role="switch"
        aria-labelledby="dinamico-labels-label"
        aria-checked={dados.tela?.rotulos ?? false}
        onclick={() => tela({ rotulos: !(dados.tela?.rotulos ?? false) })}
      >
        <span></span>
      </button>
    </div>
  {/if}
  <div class="dinamico-reset-row">
    <button type="button" class="dinamico-reset" onclick={restaurarAba}>{t('dinamico.resetSection')}</button>
  </div>
</div>

<style>
  .dinamico-editor {
    color: var(--ink);
  }
  .dinamico-palettes,
  .dinamico-colors {
    margin: 24px 0 0;
    padding: 0;
    border: 0;
  }
  .dinamico-palettes legend,
  .dinamico-colors legend {
    margin-bottom: 8px;
    font-size: var(--font-size-sm);
    font-weight: 700;
  }
  .dinamico-palette-options {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4px;
  }
  .dinamico-palette {
    display: flex;
    align-items: center;
    gap: 9px;
    min-height: 42px;
    padding: 5px 8px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--ink);
    text-align: left;
    font: inherit;
    cursor: pointer;
  }
  .dinamico-palette[aria-pressed='true'] {
    background: var(--selected);
    font-weight: 650;
  }
  .dinamico-swatch {
    width: 31px;
    height: 24px;
    flex: none;
    border-radius: 3px;
    background:
      radial-gradient(ellipse at 72% 26%, var(--swatch-b), transparent 56%),
      radial-gradient(ellipse at 22% 72%, var(--swatch-a), transparent 58%), var(--swatch-bg);
  }
  .dinamico-contrast-chip {
    display: block;
    padding: 8px 0;
    color: var(--muted);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
  }
  .dinamico-reset-row {
    margin-top: 24px;
  }
  .dinamico-reset {
    border: 0;
    background: transparent;
    padding: 6px 0;
    color: var(--accent);
    font-size: var(--font-size-sm);
  }
  .dinamico-palette:focus-visible,
  .dinamico-reset:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .dinamico-switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 13px 0;
    border: 0;
    border-radius: 0;
    background: transparent;
  }
  /* Mesma geometria dos switches de equação; neutraliza botões herdados do host. */
  .dinamico-editor .settings-switch {
    position: relative;
    width: 32px;
    min-width: 32px;
    height: 20px;
    min-height: 20px;
    padding: 0;
    border: 0;
    border-radius: 20px;
    background: var(--accent);
    flex: 0 0 32px;
    gap: 0;
    line-height: 0;
  }
  .dinamico-editor .settings-switch span {
    display: block;
    position: absolute;
    width: 14px;
    height: 14px;
    top: 3px;
    right: 3px;
    background: var(--panel);
    border-radius: 50%;
  }
  .dinamico-editor .settings-switch[aria-checked='false'] {
    background: var(--n-400);
  }
  .dinamico-editor .settings-switch[aria-checked='false'] span {
    right: 15px;
  }
  .dinamico-editor .settings-switch::before {
    content: '';
    position: absolute;
    inset: -8px;
  }
  .dinamico-editor .settings-switch:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
  @media (max-width: 520px) {
    .dinamico-palette-options {
      grid-template-columns: 1fr;
    }
  }
</style>
