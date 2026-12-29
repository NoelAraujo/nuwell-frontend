<script lang="ts">
  import { autoEmbed } from '../../state/autoEmbed.svelte';
  import { execucaoCodigo } from '../../state/execucaoCodigo.svelte';
  import { idioma, t } from '../../state/idioma.svelte';
  import { pdfPreferencias } from '../../state/pdfPreferencias.svelte';
  import { URL_CHANGELOG, URL_REPOSITORIO, URL_SITE, VERSAO_NUWELL } from '../../state/versao';
  import Icon from '../Icon.svelte';

  let { active }: { active: boolean } = $props();
</script>

<section id="global-advanced" class="appearance-panel" hidden={!active}>
  <div class="settings-section-heading">
    <h3>{t('settings.advancedAndAbout')}</h3>
    <p>{t('settings.advancedDescription')}</p>
  </div>
  <div id="global-pdf-normalize-row" class="settings-row">
    <div>
      <b>
        {idioma.atual === 'pt-BR'
          ? 'Normalizar zoom (100%) ao gerar PDF'
          : 'Normalize zoom (100%) when exporting PDF'}
      </b>
      <p>
        {idioma.atual === 'pt-BR'
          ? 'Imprime os slides na escala padrão (100%) para evitar barras de rolagem e cortes. Desative para imprimir exatamente no zoom atual do palco.'
          : 'Prints slides at 100% content scale to avoid scrollbars and clipping. Disable to print at the current stage zoom.'}
      </p>
    </div>
    <button
      class="settings-switch"
      type="button"
      id="global-pdf-normalize"
      role="switch"
      aria-label={idioma.atual === 'pt-BR'
        ? 'Normalizar zoom (100%) ao gerar PDF'
        : 'Normalize zoom (100%) when exporting PDF'}
      aria-checked={pdfPreferencias.normalizarZoom}
      onclick={() => pdfPreferencias.alternarNormalizarZoom()}
    >
      <span></span>
    </button>
  </div>

  <div id="global-auto-embed-row" class="settings-row">
    <div>
      <b>{idioma.atual === 'pt-BR' ? 'Auto-embed de URLs soltas' : 'Auto-embed standalone URLs'}</b>
      <p>
        {idioma.atual === 'pt-BR'
          ? 'Renderiza automaticamente links isolados de imagem, GIF ou vídeo (YouTube, Vimeo, Dailymotion, MP4) em blocos de texto.'
          : 'Automatically renders standalone image, GIF, or video URLs (YouTube, Vimeo, Dailymotion, MP4) inside text blocks.'}
      </p>
    </div>
    <button
      class="settings-switch"
      type="button"
      id="global-auto-embed"
      role="switch"
      aria-label={idioma.atual === 'pt-BR' ? 'Auto-embed de URLs soltas' : 'Auto-embed standalone URLs'}
      aria-checked={autoEmbed.ativo}
      onclick={() => autoEmbed.alternar()}
    >
      <span></span>
    </button>
  </div>

  <details class="settings-collapsible" id="global-code-execution">
    <summary>
      <span><Icon name="code" /><b>{t('settings.executionCode')}</b></span>
      <small>{t('settings.executionCodeHelp')}</small>
    </summary>
    <div class="settings-collapsible-body">
      <div id="global-remote-code-row" class="settings-row">
        <div>
          <b>{idioma.atual === 'pt-BR' ? 'Execução remota de código' : 'Remote code execution'}</b>
          <p>
            {idioma.atual === 'pt-BR'
              ? 'Permite compilar outras linguagens via serviço externo (Python, JavaScript e C já rodam localmente no navegador).'
              : 'Allows compiling other languages via an external service (Python, JavaScript, and C already run locally in the browser).'}
          </p>
        </div>
        <button
          class="settings-switch"
          type="button"
          id="global-remote-code"
          role="switch"
          aria-label={idioma.atual === 'pt-BR' ? 'Execução remota de código' : 'Remote code execution'}
          aria-checked={execucaoCodigo.remotaPermitida}
          onclick={() => execucaoCodigo.alternarRemota()}
        >
          <span></span>
        </button>
      </div>
    </div>
  </details>

  <div id="global-about" class="settings-section-heading settings-subheading">
    <h3>{t('settings.about')}</h3>
    <p>{t('settings.aboutDescription')}</p>
  </div>
  <dl class="about-list">
    <div>
      <dt>{t('settings.aboutVersion')}</dt>
      <dd data-about-version>{VERSAO_NUWELL}</dd>
    </div>
    <div>
      <dt>{t('settings.aboutLicense')}</dt>
      <dd>AGPL-3.0-or-later</dd>
    </div>
    <div>
      <dt>{t('settings.aboutSite')}</dt>
      <dd><a href={URL_SITE} target="_blank" rel="noopener noreferrer">nuwell.studio</a></dd>
    </div>
  </dl>
  <p class="about-links">
    <a id="global-about-changelog" href={URL_CHANGELOG} target="_blank" rel="noopener noreferrer">
      {t('settings.aboutChangelog')}
    </a>
    ·
    <a href={URL_REPOSITORIO} target="_blank" rel="noopener noreferrer">{t('settings.aboutRepository')}</a>
  </p>
</section>
