<script lang="ts">
  import SettingsDisclosure from '../SettingsDisclosure.svelte';
  import SettingsSlider from '../../components/SettingsSlider.svelte';
  import {
    DURACAO_MAX_RELOGIO,
    DURACAO_PADRAO_RELOGIO,
    type DadosRelogio,
    type ModoRelogio,
  } from '../../blocos/relogio/modelo';

  let {
    dados,
    idioma = 'pt-BR',
    atualizar,
  }: {
    dados: DadosRelogio;
    idioma?: 'pt-BR' | 'en-US';
    atualizar: (patch: Partial<DadosRelogio>, unset?: string[]) => void;
  } = $props();

  const PRESETS_MIN = [1, 3, 5, 10, 15, 30] as const;
  const MAX_SLIDER_MIN = 120;

  const ingles = $derived(idioma === 'en-US');
  const totalSegundos = $derived(dados.duracaoSegundos ?? DURACAO_PADRAO_RELOGIO);
  const minutos = $derived(Math.floor(totalSegundos / 60));
  const segundos = $derived(totalSegundos % 60);
  const maxMinutos = $derived(Math.max(MAX_SLIDER_MIN, minutos));

  const palavras = $derived(
    ingles
      ? {
          modo: 'Mode',
          cronometro: 'Countdown timer',
          relogio: 'Live clock',
          titulo: 'Label / Title',
          tituloPlaceholder: 'e.g. Break, Exam time, Group activity',
          atalhos: 'Quick presets',
          minutos: 'Minutes',
          segundos: 'Seconds',
          exibirSegundos: 'Show seconds',
          exibirData: 'Show date',
          formato12h: '12-hour format (AM/PM)',
        }
      : {
          modo: 'Modo',
          cronometro: 'Cronômetro regressivo',
          relogio: 'Relógio ao vivo',
          titulo: 'Rótulo / Título',
          tituloPlaceholder: 'Ex.: Intervalo, Tempo de prova, Atividade',
          atalhos: 'Atalhos rápidos',
          minutos: 'Minutos',
          segundos: 'Segundos',
          exibirSegundos: 'Exibir segundos',
          exibirData: 'Exibir data',
          formato12h: 'Formato 12 horas (AM/PM)',
        },
  );

  function definirModo(modo: ModoRelogio) {
    atualizar({ modo });
  }

  function definirTitulo(valor: string) {
    if (valor.trim()) atualizar({ titulo: valor });
    else atualizar({}, ['titulo']);
  }

  function definirDuracao(min: number, seg: number) {
    const total = Math.max(1, Math.min(DURACAO_MAX_RELOGIO, Math.floor(min) * 60 + Math.floor(seg)));
    atualizar({ duracaoSegundos: total });
  }
</script>

<div class="relogio-estudio studio-control-stack">
  <div class="studio-control-field">
    <span class="relogio-rotulo" id="relogio-modo-rotulo">{palavras.modo}</span>
    <div class="studio-control-choice" role="group" aria-labelledby="relogio-modo-rotulo">
      <button type="button" aria-pressed={dados.modo === 'cronometro'} onclick={() => definirModo('cronometro')}>
        {palavras.cronometro}
      </button>
      <button type="button" aria-pressed={dados.modo === 'relogio'} onclick={() => definirModo('relogio')}>
        {palavras.relogio}
      </button>
    </div>
  </div>

  <div class="studio-control-field">
    <label for="relogio-studio-titulo"><b>{palavras.titulo}</b></label>
    <input
      id="relogio-studio-titulo"
      type="text"
      value={dados.titulo ?? ''}
      placeholder={palavras.tituloPlaceholder}
      oninput={(e) => definirTitulo(e.currentTarget.value)}
    />
  </div>

  {#if dados.modo === 'cronometro'}
    <div class="relogio-secao studio-control-stack">
      <div class="studio-control-field">
        <span class="relogio-rotulo" id="relogio-presets-rotulo">{palavras.atalhos}</span>
        <div class="studio-control-choice relogio-presets" role="group" aria-labelledby="relogio-presets-rotulo">
          {#each PRESETS_MIN as m (m)}
            <button type="button" aria-pressed={minutos === m && segundos === 0} onclick={() => definirDuracao(m, 0)}>
              {m} min
            </button>
          {/each}
        </div>
      </div>

      <SettingsDisclosure
        title={ingles ? 'Exact duration' : 'Duração exata'}
        summary={`${minutos} min${segundos ? ` ${segundos} s` : ''}`}
      >
        <div class="relogio-sliders">
          <SettingsSlider
            id="relogio-min"
            label={palavras.minutos}
            min={0}
            max={maxMinutos}
            step={1}
            value={minutos}
            format={(v) => `${v} min`}
            oninput={(v) => definirDuracao(v, segundos)}
            onreset={totalSegundos !== DURACAO_PADRAO_RELOGIO
              ? () => definirDuracao(DURACAO_PADRAO_RELOGIO / 60, 0)
              : undefined}
          />
          <SettingsSlider
            id="relogio-sec"
            label={palavras.segundos}
            min={0}
            max={59}
            step={1}
            value={segundos}
            format={(v) => `${v} s`}
            oninput={(v) => definirDuracao(minutos, v)}
          />
        </div>
      </SettingsDisclosure>
    </div>
  {:else}
    <SettingsDisclosure
      title={ingles ? 'Display options' : 'Opções de exibição'}
      summary={`${dados.mostrarSegundos !== false ? (ingles ? 'Seconds' : 'Segundos') : ''}${dados.mostrarData ? (dados.mostrarSegundos !== false ? ' · ' : '') + (ingles ? 'Date' : 'Data') : ''}${dados.formato12h ? (dados.mostrarSegundos !== false || dados.mostrarData ? ' · ' : '') + '12 h' : ''}`}
    >
      <div class="relogio-secao relogio-switches">
        <div class="settings-row studio-switch-row relogio-switch-row">
          <label for="relogio-sw-segundos"><b>{palavras.exibirSegundos}</b></label>
          <button
            id="relogio-sw-segundos"
            type="button"
            class="settings-switch studio-settings-switch"
            role="switch"
            aria-label={palavras.exibirSegundos}
            aria-checked={dados.mostrarSegundos !== false}
            onclick={() => atualizar({ mostrarSegundos: dados.mostrarSegundos === false })}
          >
            <span></span>
          </button>
        </div>
        <div class="settings-row studio-switch-row relogio-switch-row">
          <label for="relogio-sw-data"><b>{palavras.exibirData}</b></label>
          <button
            id="relogio-sw-data"
            type="button"
            class="settings-switch studio-settings-switch"
            role="switch"
            aria-label={palavras.exibirData}
            aria-checked={Boolean(dados.mostrarData)}
            onclick={() => (dados.mostrarData ? atualizar({}, ['mostrarData']) : atualizar({ mostrarData: true }))}
          >
            <span></span>
          </button>
        </div>
        <div class="settings-row studio-switch-row relogio-switch-row">
          <label for="relogio-sw-12h"><b>{palavras.formato12h}</b></label>
          <button
            id="relogio-sw-12h"
            type="button"
            class="settings-switch studio-settings-switch"
            role="switch"
            aria-label={palavras.formato12h}
            aria-checked={Boolean(dados.formato12h)}
            onclick={() => (dados.formato12h ? atualizar({}, ['formato12h']) : atualizar({ formato12h: true }))}
          >
            <span></span>
          </button>
        </div>
      </div>
    </SettingsDisclosure>
  {/if}
</div>

<style>
  .relogio-estudio {
    padding-top: 8px;
  }

  .relogio-rotulo {
    font-size: var(--font-size-md);
    font-weight: 650;
    color: var(--ink);
  }

  .relogio-secao {
    padding-top: 14px;
    border-top: 1px solid var(--line-soft);
  }

  .relogio-presets > button {
    flex: 1 1 68px;
  }

  .relogio-sliders,
  .relogio-switches {
    display: flex;
    flex-direction: column;
  }

  .relogio-switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .relogio-switch-row label {
    cursor: pointer;
    color: var(--ink);
  }
</style>
