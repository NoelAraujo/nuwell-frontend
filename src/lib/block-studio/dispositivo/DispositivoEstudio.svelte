<script lang="ts">
  import Icon from '../../components/Icon.svelte';
  import SettingsSlider from '../../components/SettingsSlider.svelte';
  import SettingsDisclosure from '../SettingsDisclosure.svelte';
  import NumberValueInput from '../../components/NumberValueInput.svelte';
  import {
    criarDadosDispositivo,
    APARELHOS_DISPOSITIVO,
    CORES_DISPOSITIVO,
    FUNDOS_DISPOSITIVO,
    type DadosDispositivo,
    type TelaDispositivo,
  } from '../../blocos/dispositivo/modelo';
  import { tamanhoParaSlider, sliderParaTamanho } from '../../blocos/dispositivo/geometria';
  import { prepararImagemDispositivo } from '../../blocos/dispositivo/assets';
  import { persistirAssetDispositivo } from '../../blocos/dispositivo/arquivos';
  import { sessaoEstudio } from '../sessao.svelte';
  import { uiDispositivo } from './ui.svelte';
  import { t } from '../i18n';
  let {
    dados,
    ferramenta,
    projeto,
    atualizar,
  }: {
    dados: DadosDispositivo;
    ferramenta: string;
    projeto: string;
    atualizar: (patch: Record<string, unknown>, unset?: string[]) => void;
  } = $props();
  function tela(lado: 'principal' | 'secundaria', patch: Partial<TelaDispositivo>) {
    atualizar({ telas: { ...dados.telas, [lado]: { ...dados.telas[lado], ...patch } } });
  }
  async function enviar(event: Event, lado: 'principal' | 'secundaria') {
    const input = event.currentTarget as HTMLInputElement,
      file = input.files?.[0];
    input.value = '';
    if (!file || uiDispositivo.ocupado) return;
    const endereco = sessaoEstudio.endereco,
      destino = projeto,
      copia = JSON.parse(JSON.stringify(dados)) as DadosDispositivo;
    uiDispositivo.ocupado = true;
    uiDispositivo.erro = '';
    try {
      const preparado = await prepararImagemDispositivo(file);
      if (sessaoEstudio.endereco !== endereco) return;
      const resultado = await persistirAssetDispositivo(destino, copia, `telas.${lado}`, preparado);
      if (sessaoEstudio.endereco === endereco) atualizar({ telas: resultado.dados.telas });
    } catch (e) {
      uiDispositivo.erro = e instanceof Error ? e.message : t('device.uploadError');
    } finally {
      uiDispositivo.ocupado = false;
    }
  }
  function restaurar() {
    const padrao = criarDadosDispositivo();
    if (ferramenta === 'deviceType') {
      const telas = { ...dados.telas };
      delete telas.secundaria;
      atualizar({ aparelho: padrao.aparelho, orientacao: padrao.orientacao, telas });
    }
    if (ferramenta === 'deviceScreens')
      atualizar({
        telas: {
          principal: { imagem: '', alt: '', ajuste: 'preencher' },
          ...(dados.aparelho === 'conjunto' ? { secundaria: { imagem: '', alt: '', ajuste: 'preencher' } } : {}),
        },
      });
    if (ferramenta === 'deviceAngle') atualizar({ pose: padrao.pose });
    if (ferramenta === 'deviceSize') atualizar({ tamanho: 100, deslocamento: { x: 0, y: 0 } });
    if (ferramenta === 'deviceAppearance')
      atualizar({
        cor: padrao.cor,
        reflexo: padrao.reflexo,
        sombra: padrao.sombra,
        fundo: padrao.fundo,
        sangria: false,
        rotulosSangria: false,
      });
    if (ferramenta === 'deviceBehavior') atualizar({ comportamento: padrao.comportamento });
  }
</script>

<fieldset class="device-controls studio-control-stack" disabled={uiDispositivo.ocupado}>
  {#if ferramenta === 'deviceType'}
    <label class="studio-control-field" for="device-type">
      <b>{t('tool.deviceType')}</b><select
        id="device-type"
        class="settings-choice"
        value={dados.aparelho}
        onchange={(e) => {
          const aparelho = e.currentTarget.value;
          const telas = { ...dados.telas };
          if (aparelho === 'conjunto') telas.secundaria ??= { imagem: '', alt: '', ajuste: 'preencher' };
          else delete telas.secundaria;
          atualizar({ aparelho, telas });
        }}
      >
        {#each APARELHOS_DISPOSITIVO as id (id)}<option value={id}>{t(`device.${id}`)}</option>{/each}
      </select>
    </label>
    {#if dados.aparelho === 'celular' || dados.aparelho === 'tablet'}<label
        class="studio-control-field"
        for="device-orientation"
      >
        <b>{t('device.orientation')}</b><select
          id="device-orientation"
          class="settings-choice"
          value={dados.orientacao}
          onchange={(e) => atualizar({ orientacao: e.currentTarget.value })}
        >
          <option value="retrato">{t('device.retrato')}</option><option value="paisagem">{t('device.paisagem')}</option>
        </select>
      </label>{/if}
  {:else if ferramenta === 'deviceScreens'}
    {#each dados.aparelho === 'conjunto' ? ['principal', 'secundaria'] : ['principal'] as valor (valor)}
      {@const lado = valor as 'principal' | 'secundaria'}{@const conf = dados.telas[lado]!}
      <SettingsDisclosure
        title={t(
          dados.aparelho === 'conjunto'
            ? lado === 'principal'
              ? 'device.notebookScreen'
              : 'device.phoneScreen'
            : 'tool.deviceScreens',
        )}
        summary={conf.imagem ? conf.imagem.split('/').at(-1) || conf.ajuste : t('device.chooseImage')}
      >
        <div class="studio-control-field">
          <div class="studio-control-actions">
            <button
              type="button"
              onclick={(event) => event.currentTarget.parentElement?.querySelector('input')?.click()}
            >
              <Icon name="upload" />{t('device.chooseImage')}
            </button>
            <input
              id={`device-file-${lado}`}
              type="file"
              accept="image/*"
              hidden
              aria-label={t('device.chooseImage')}
              onchange={(e) => enviar(e, lado)}
            />
          </div>
        </div>
        {#if conf.imagem}<p class="studio-control-note">{conf.imagem.split('/').at(-1)}</p>
          <button type="button" onclick={() => tela(lado, { imagem: '' })}>{t('device.removeImage')}</button>{/if}
        <label class="studio-control-field" for={`device-alt-${lado}`}>
          <b>{t('device.alt')}</b><input
            id={`device-alt-${lado}`}
            type="text"
            value={conf.alt}
            oninput={(e) => tela(lado, { alt: e.currentTarget.value })}
          />
        </label>
        <label class="studio-control-field" for={`device-fit-${lado}`}>
          <b>{t('device.fit')}</b><select
            id={`device-fit-${lado}`}
            class="settings-choice"
            value={conf.ajuste}
            onchange={(e) => tela(lado, { ajuste: e.currentTarget.value as 'preencher' | 'inteira' })}
          >
            <option value="preencher">{t('device.preencher')}</option><option value="inteira">
              {t('device.inteira')}
            </option>
          </select>
        </label>
      </SettingsDisclosure>
    {/each}
  {:else if ferramenta === 'deviceAngle'}
    <p class="studio-control-note">{t('device.dragRotate')}</p>
    {#each [{ campo: 'rotacao', min: -180, max: 180 }, { campo: 'inclinacao', min: -90, max: 90 }, ...(dados.aparelho === 'notebook' || dados.aparelho === 'conjunto' ? [{ campo: 'abertura', min: 0, max: 180 }] : [])] as item (item.campo)}
      {@const campo = item.campo as keyof DadosDispositivo['pose']}
      <SettingsSlider
        id={`device-${campo}`}
        label={t(`device.${campo}`)}
        min={item.min}
        max={item.max}
        step={1}
        value={dados.pose[campo]}
        format={(v) => `${Math.round(v)}°`}
        oninput={(v) => atualizar({ pose: { ...dados.pose, [campo]: v } })}
      />
      <NumberValueInput
        id={`device-${campo}-number`}
        label={t(`device.${campo}`)}
        value={dados.pose[campo]}
        min={item.min}
        max={item.max}
        resetValue={criarDadosDispositivo().pose[campo]}
        oninput={(v) => atualizar({ pose: { ...dados.pose, [campo]: Number(v) } })}
      />
    {/each}
  {:else if ferramenta === 'deviceSize'}
    <p class="studio-control-note">{t('device.dragMove')}</p>
    <SettingsSlider
      id="device-size"
      label={t('device.size')}
      min={0}
      max={100}
      step={0.1}
      value={tamanhoParaSlider(dados.tamanho)}
      minLabel="30%"
      maxLabel="400%"
      format={(v) => `${Math.round(sliderParaTamanho(v))}%`}
      oninput={(v) => atualizar({ tamanho: sliderParaTamanho(v) })}
    />
    <NumberValueInput
      id="device-size-number"
      label={t('device.size')}
      value={Math.round(dados.tamanho)}
      min={30}
      max={400}
      resetValue={100}
      oninput={(v) => atualizar({ tamanho: Number(v) })}
    />
    {#each ['x', 'y'] as eixo (eixo)}{@const key = eixo as 'x' | 'y'}<SettingsSlider
        id={`device-offset-${eixo}`}
        label={t(`device.offset${eixo}`)}
        min={-100}
        max={100}
        step={1}
        value={dados.deslocamento[key] * 100}
        format={(v) => `${Math.round(v)}%`}
        oninput={(v) => atualizar({ deslocamento: { ...dados.deslocamento, [key]: v / 100 } })}
      /><NumberValueInput
        id={`device-offset-${eixo}-number`}
        label={t(`device.offset${eixo}`)}
        value={Math.round(dados.deslocamento[key] * 100)}
        min={-100}
        max={100}
        resetValue={0}
        oninput={(v) => atualizar({ deslocamento: { ...dados.deslocamento, [key]: Number(v) / 100 } })}
      />{/each}
    <button type="button" onclick={() => atualizar({ tamanho: 100, deslocamento: { x: 0, y: 0 } })}>
      {t('device.frame')}
    </button>
  {:else if ferramenta === 'deviceAppearance'}
    <label class="studio-control-field" for="device-color">
      <b>{t('device.color')}</b><select
        id="device-color"
        class="settings-choice"
        value={dados.cor}
        onchange={(e) => atualizar({ cor: e.currentTarget.value })}
      >
        {#each CORES_DISPOSITIVO as cor (cor)}<option value={cor}>{t(`device.${cor}`)}</option>{/each}
      </select>
    </label>
    <label class="studio-control-field" for="device-background">
      <b>{t('device.background')}</b><select
        id="device-background"
        class="settings-choice"
        value={dados.fundo}
        onchange={(e) => atualizar({ fundo: e.currentTarget.value })}
      >
        {#each FUNDOS_DISPOSITIVO as fundo (fundo)}<option value={fundo}>{t(`device.${fundo}`)}</option>{/each}
      </select>
    </label>
    <SettingsDisclosure title={t('tool.deviceAppearance')}>
      <SettingsSlider
        id="device-reflection"
        label={t('device.reflection')}
        min={0}
        max={20}
        step={1}
        value={dados.reflexo * 100}
        format={(v) => `${v}%`}
        oninput={(v) => atualizar({ reflexo: v / 100 })}
      />
      {#each ['sombra', 'sangria', 'rotulosSangria'] as campo (campo)}{@const key = campo as
          'sombra' | 'sangria' | 'rotulosSangria'}
        <div class="settings-row">
          <b>{t(`device.${campo}`)}</b><button
            type="button"
            class="settings-switch"
            role="switch"
            aria-label={t(`device.${campo}`)}
            aria-checked={Boolean(dados[key])}
            onclick={() => atualizar({ [key]: !dados[key] })}
          >
            <span></span>
          </button>
        </div>{/each}
    </SettingsDisclosure>
  {:else if ferramenta === 'deviceBehavior'}
    {#each ['travar', 'inclinarComMouse', 'flutuar'] as campo (campo)}{@const key =
        campo as keyof DadosDispositivo['comportamento']}
      <div class="settings-row">
        <b>{t(`device.${campo}`)}</b><button
          type="button"
          class="settings-switch"
          role="switch"
          aria-label={t(`device.${campo}`)}
          aria-checked={dados.comportamento[key]}
          onclick={() => atualizar({ comportamento: { ...dados.comportamento, [key]: !dados.comportamento[key] } })}
        >
          <span></span>
        </button>
      </div>{/each}
    <p class="studio-control-note">{t('device.reducedMotion')}</p>
  {/if}
  <button type="button" class="studio-reset" onclick={restaurar}>{t('device.resetSection')}</button>
</fieldset>
{#if uiDispositivo.erro}<p role="alert">{uiDispositivo.erro}</p>{/if}

<style>
  .device-controls {
    border: 0;
    padding: 0;
    margin: 0;
    min-width: 0;
  }
  .device-controls .settings-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    background: transparent;
    border: 0;
    border-radius: 0;
    padding: 13px 0;
  }
  .settings-switch {
    position: relative;
    width: 32px;
    min-width: 32px;
    height: 20px;
    min-height: 20px;
    padding: 0;
    border: 0;
    border-radius: 20px;
    background: var(--accent);
  }
  .settings-switch span {
    display: block;
    position: absolute;
    width: 14px;
    height: 14px;
    top: 3px;
    right: 3px;
    background: var(--panel);
    border-radius: 50%;
  }
  .settings-switch[aria-checked='false'] {
    background: var(--n-400);
  }
  .settings-switch[aria-checked='false'] span {
    right: 15px;
  }
  .settings-switch:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
</style>
