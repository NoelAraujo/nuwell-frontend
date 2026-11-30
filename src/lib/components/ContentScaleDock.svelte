<script lang="ts">
  /** Controle do tamanho do conteúdo dos blocos. Porta do SlidesFullscreenZoom do nuwell-frontend. */
  import { contentScale } from '../zoom/contentScale.svelte';
  import { ZOOM_MAX, ZOOM_MIN } from '../zoom/zoomLimits';
  import Icon from './Icon.svelte';
  import { t } from '../state/idioma.svelte';

  const percent = $derived(Math.round(contentScale.value * 100));
  const minPercent = Math.round(ZOOM_MIN * 100);
  const maxPercent = Math.round(ZOOM_MAX * 100);
</script>

<div class="content-scale-dock" role="group" aria-label={t('content.size')}>
  <button
    type="button"
    class="content-scale-button"
    onclick={() => contentScale.zoomOut()}
    disabled={percent <= minPercent}
    aria-label={t('content.decrease')}
    title={t('content.decrease')}
  >
    <Icon name="zoom-out" />
  </button>
  <input
    class="content-scale-slider"
    type="range"
    min={minPercent}
    max={maxPercent}
    step="10"
    value={percent}
    oninput={(event) => contentScale.set(Number(event.currentTarget.value) / 100)}
    aria-label={t('content.size')}
    aria-valuetext={`${percent}%`}
  />
  <button
    type="button"
    class="content-scale-value"
    onclick={() => contentScale.reset()}
    title={t('content.reset')}
    aria-label={t('content.resetAria', { percent })}
  >
    <span aria-live="polite">{percent}%</span>
  </button>
  <button
    type="button"
    class="content-scale-button"
    onclick={() => contentScale.zoomIn()}
    disabled={percent >= maxPercent}
    aria-label={t('content.increase')}
    title={t('content.increase')}
  >
    <Icon name="zoom-in" />
  </button>
</div>
