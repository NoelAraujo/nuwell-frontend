<script lang="ts">
  import { fonteInterface } from '../../state/fonteInterface.svelte';
  import { autossave } from '../../projetos/autossave.svelte';
  import { accent } from '../../state/accent.svelte';
  import { editor } from '../../state/editor.svelte';
  import { ACENTO_OPCOES } from '../../state/editorViewPreferences';
  import { idioma, t } from '../../state/idioma.svelte';
  import { tema } from '../../state/tema.svelte';
  import type { Section } from '../globalSettingsData';
  import SettingsSlider from '../SettingsSlider.svelte';

  let { section }: { section: Section } = $props();

  function escolherTema(modo: 'light' | 'dark' | 'system') {
    tema.set(modo);
    void autossave.forcarSalvar();
  }

  function setZoom(value: number) {
    editor.zoom = value;
  }
</script>

<section id="global-appearance" class="appearance-panel" hidden={section !== 'theme'}>
  <div class="settings-section-heading">
    <h3>{t('settings.tabTheme')}</h3>
    <p>{t('settings.tabThemeDesc')}</p>
  </div>
  <fieldset class="settings-subsection" id="global-theme">
    <legend>{t('settings.theme')}</legend>
    <div
      id="global-theme-options"
      class="settings-choices settings-choices--segmented settings-choices--segmented-3"
      role="radiogroup"
      aria-label={t('settings.theme')}
    >
      <button
        id="global-theme-light"
        type="button"
        class="settings-choice"
        class:is-active={tema.modo === 'light'}
        role="radio"
        aria-checked={tema.modo === 'light'}
        onclick={() => escolherTema('light')}
      >
        <span class="settings-choice-lead">
          <span class="settings-choice-dot" style="--swatch:#f8fafb" aria-hidden="true"></span>{idioma.atual === 'pt-BR'
            ? 'Claro'
            : 'Light'}
        </span>
      </button>
      <button
        id="global-theme-dark"
        type="button"
        class="settings-choice"
        class:is-active={tema.modo === 'dark'}
        role="radio"
        aria-checked={tema.modo === 'dark'}
        onclick={() => escolherTema('dark')}
      >
        <span class="settings-choice-lead">
          <span class="settings-choice-dot" style="--swatch:#161f24" aria-hidden="true"></span>{idioma.atual === 'pt-BR'
            ? 'Escuro'
            : 'Dark'}
        </span>
      </button>
      <button
        id="global-theme-system"
        type="button"
        class="settings-choice"
        class:is-active={tema.modo === 'system'}
        role="radio"
        aria-checked={tema.modo === 'system'}
        onclick={() => escolherTema('system')}
      >
        <span class="settings-choice-lead">
          <span
            class="settings-choice-dot"
            style="--swatch:linear-gradient(135deg, #f8fafb 50%, #161f24 50%)"
            aria-hidden="true"
          ></span>{idioma.atual === 'pt-BR' ? 'Sistema' : 'System'}
        </span>
      </button>
    </div>
  </fieldset>
  <fieldset class="settings-subsection">
    <legend>Interface</legend>
    <SettingsSlider
      id="global-font-scale"
      label={idioma.atual === 'pt-BR' ? 'Tamanho da fonte da interface' : 'Interface font size'}
      help={idioma.atual === 'pt-BR'
        ? 'Ajusta a interface e o Material do aluno. Em 100%, acompanha a resolução da tela. Os slides projetados mantêm o tamanho original.'
        : 'Adjusts the interface and student material. At 100%, sizing follows the screen resolution. Projected slides keep their original size.'}
      min={fonteInterface.minimo}
      max={fonteInterface.maximo}
      step={5}
      value={fonteInterface.percentual}
      format={(valor) => valor + '%'}
      oninput={(valor) => fonteInterface.aplicar(valor)}
      onreset={() => fonteInterface.aplicar(100)}
      resetLabel={idioma.atual === 'pt-BR' ? 'Automático' : 'Automatic'}
    />
  </fieldset>
  <fieldset class="settings-subsection">
    <legend>{t('settings.accent')}</legend>
    <div
      id="global-accent-options"
      class="settings-choices settings-choices--swatches"
      role="radiogroup"
      aria-label={t('settings.accent')}
    >
      {#each ACENTO_OPCOES.filter((o) => o.value !== 'petroleo') as opcao (opcao.value)}
        {@const nomeCor = idioma.atual === 'pt-BR' ? opcao.rotulo : t(`accent.${opcao.value}`)}
        {@const ativo = accent.value === opcao.value || (opcao.value === 'blue' && accent.value === 'petroleo')}
        <button
          id={`global-accent-${opcao.value}`}
          type="button"
          class="settings-accent-swatch"
          class:is-active={ativo}
          style={`--swatch:${opcao.amostra}`}
          role="radio"
          aria-checked={ativo}
          aria-label={nomeCor}
          data-tooltip={nomeCor}
          onclick={() => accent.set(opcao.value)}
        ></button>
      {/each}
    </div>
    <small class="settings-card-help">{t('settings.accentDescription')}</small>
  </fieldset>
  <fieldset id="global-language" class="settings-subsection project-settings-language" tabindex="-1">
    <legend>{t('language.label')}</legend>
    <div
      class="settings-choices settings-choices--segmented language-choices"
      role="radiogroup"
      aria-label={t('language.label')}
    >
      <button
        type="button"
        class="settings-choice"
        class:is-active={idioma.atual === 'pt-BR'}
        role="radio"
        aria-checked={idioma.atual === 'pt-BR'}
        onclick={() => idioma.definir('pt-BR')}
      >
        <span class="settings-choice-lead">
          <svg class="language-flag" viewBox="0 0 28 20" aria-hidden="true">
            <rect width="28" height="20" rx="2" fill="#009b3a" /><path
              d="M14 2.5 25 10 14 17.5 3 10z"
              fill="#ffdf00"
            /><circle cx="14" cy="10" r="4.3" fill="#002776" /><path
              d="M10.2 8.9c2.4-.9 5.3-.7 7.6.4"
              fill="none"
              stroke="#fff"
              stroke-width=".7"
            />
          </svg>{t('language.portuguese')}
        </span>
      </button>
      <button
        type="button"
        class="settings-choice"
        class:is-active={idioma.atual === 'en-US'}
        role="radio"
        aria-checked={idioma.atual === 'en-US'}
        onclick={() => idioma.definir('en-US')}
      >
        <span class="settings-choice-lead">
          <svg class="language-flag" viewBox="0 0 19 10" aria-hidden="true">
            <rect width="19" height="10" rx="1" fill="#b22234" /><path
              d="M0 1.1h19M0 2.7h19M0 4.3h19M0 5.9h19M0 7.5h19M0 9.1h19"
              stroke="#fff"
              stroke-width=".8"
            /><path d="M0 0h8v5.5H0z" fill="#3c3b6e" />
          </svg>{t('language.english')}
        </span>
      </button>
    </div>
    <small class="settings-card-help">{t('settings.languageHelp')}</small>
  </fieldset>
</section>

<section id="global-workspace-section" class="appearance-panel" hidden={section !== 'workspace'}>
  <div class="settings-section-heading">
    <h3>{t('settings.tabWorkspace')}</h3>
    <p>{t('settings.tabWorkspaceDesc')}</p>
  </div>
  <fieldset class="settings-subsection" id="global-workspace">
    <legend>{t('settings.editingArea')}</legend>
    <SettingsSlider
      id="zoom"
      label={t('settings.slideZoom')}
      help={t('settings.zoomHelp')}
      min={60}
      max={100}
      step={1}
      value={editor.zoom}
      format={(value) => `${value}%`}
      oninput={setZoom}
      onreset={() => setZoom(100)}
    />
    <div id="global-filmstrip-row" class="settings-row">
      <div>
        <b>{t('settings.filmstrip')}</b>
        <p>{t('settings.filmstripHelp')}</p>
      </div>
      <button
        class="settings-switch"
        type="button"
        id="global-filmstrip"
        role="switch"
        aria-label={t('settings.filmstrip')}
        aria-checked={!editor.filmstripCollapsed}
        onclick={() => (editor.filmstripCollapsed = !editor.filmstripCollapsed)}
      >
        <span></span>
      </button>
    </div>
    <div id="global-entropy-alerts-row" class="settings-row">
      <div>
        <b>{t('settings.entropyAlerts')}</b>
        <p>{t('settings.entropyAlertsHelp')}</p>
      </div>
      <button
        class="settings-switch"
        type="button"
        id="global-entropy-alerts"
        role="switch"
        aria-label={t('settings.entropyAlerts')}
        aria-checked={editor.entropyEnabled}
        onclick={() => (editor.entropyEnabled = !editor.entropyEnabled)}
      >
        <span></span>
      </button>
    </div>
  </fieldset>
</section>
