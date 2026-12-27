<script lang="ts">
  import ColorControl from '../../components/ColorControl.svelte';
  import Icon from '../../components/Icon.svelte';
  import NumberValueInput from '../../components/NumberValueInput.svelte';
  import SettingsSlider from '../../components/SettingsSlider.svelte';
  import SettingsDisclosure from '../SettingsDisclosure.svelte';
  import { persistirImagemVazado } from '../../blocos/vazado/arquivos';
  import { prepararImagemVazado } from '../../blocos/vazado/assets';
  import type { ResultadoContrasteVazado } from '../../blocos/vazado/contraste';
  import { linhaVazadoTemFormulaMista } from '../../blocos/vazado/geometria';
  import {
    criarDadosVazado,
    validarDadosVazado,
    type DadosVazado,
    type TipoFundoVazado,
  } from '../../blocos/vazado/modelo';
  import { sessaoEstudio } from '../sessao.svelte';
  import { idioma } from '../../state/idioma.svelte';
  import { t } from '../i18n';

  type CampoNumerico = 'peso' | 'espacamento' | 'tamanho' | 'posicaoVertical' | 'largura';
  interface Props {
    dados: DadosVazado;
    projeto: string;
    ferramenta: string;
    atualizar: (patch: Record<string, unknown>, unset?: string[]) => void;
    onocupado?: (ocupado: boolean) => void;
    contraste?: ResultadoContrasteVazado | null;
    erroContraste?: boolean;
  }

  let {
    dados,
    projeto,
    ferramenta,
    atualizar,
    onocupado = () => {},
    contraste = null,
    erroContraste = false,
  }: Props = $props();
  let inputImagem = $state<HTMLInputElement>();
  let ocupado = $state(false);
  let erroUpload = $state('');

  const erroDados = $derived(validarDadosVazado(dados));
  const temFormulaMista = $derived(dados.texto.split(/\r\n|\r|\n/).some(linhaVazadoTemFormulaMista));

  function fundo(patch: Partial<DadosVazado['fundo']>) {
    atualizar({ fundo: { ...dados.fundo, ...patch } });
  }

  function visual(patch: Partial<DadosVazado['visual']>) {
    atualizar({ visual: { ...dados.visual, ...patch } });
  }

  function numeroVisual(campo: CampoNumerico, valor: number | '') {
    if (valor !== '') visual({ [campo]: Number(valor) });
  }

  function efeitos(patch: Partial<DadosVazado['efeitos']>) {
    atualizar({ efeitos: { ...dados.efeitos, ...patch } });
  }

  function numeroEfeito(campo: keyof DadosVazado['efeitos'], valor: number | '') {
    if (valor !== '') efeitos({ [campo]: Number(valor) });
  }

  function movimento(campo: keyof DadosVazado['movimento']) {
    atualizar({ movimento: { ...dados.movimento, [campo]: !dados.movimento[campo] } });
  }

  function tela(patch: Partial<DadosVazado['tela']>) {
    atualizar({ tela: { ...dados.tela, ...patch } });
  }

  function restaurarFerramenta() {
    const padrao = criarDadosVazado();
    switch (ferramenta) {
      case 'vazadoBackground':
        return atualizar({ fundo: padrao.fundo });
      case 'vazadoText':
        return atualizar({ texto: padrao.texto, visual: padrao.visual });
      case 'vazadoEffects':
        return atualizar({ veu: padrao.veu, efeitos: padrao.efeitos });
      case 'vazadoMotion':
        return atualizar({ movimento: padrao.movimento });
      case 'vazadoScreen':
        return atualizar({ tela: padrao.tela });
    }
  }

  async function enviarImagem(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const arquivo = input.files?.[0];
    input.value = '';
    if (!arquivo || ocupado) return;
    if (!projeto) {
      erroUpload = t('vazado.noProject');
      return;
    }
    const endereco = sessaoEstudio.endereco;
    const destino = projeto;
    const copia = JSON.parse(JSON.stringify(dados)) as DadosVazado;
    ocupado = true;
    erroUpload = '';
    onocupado(true);
    try {
      const asset = await prepararImagemVazado(arquivo);
      if (sessaoEstudio.endereco !== endereco || projeto !== destino) return;
      const resultado = await persistirImagemVazado(destino, copia, asset);
      if (sessaoEstudio.endereco === endereco && projeto === destino) fundo(resultado.dados.fundo);
    } catch (erro) {
      erroUpload = erro instanceof Error ? erro.message : t('vazado.uploadError');
    } finally {
      ocupado = false;
      onocupado(false);
    }
  }
</script>

<div class="vazado-estudio studio-control-stack">
  {#if ferramenta === 'vazadoEffects'}
    {#if contraste}
      <p class="studio-control-note vazado-contraste" role="status" data-estimativa={contraste.estimativa}>
        <b>{t('vazado.contrast')}</b>
        {contraste.razao.toFixed(2)}:1 — {t(`vazado.contrast.${contraste.nivel}`)}
        <span>{t('vazado.contrastNote')}</span>
        {#if contraste.estimativa}<span>{t('vazado.contrastEstimate')}</span>{/if}
        {#if contraste.nivel === 'baixo'}<span class="vazado-contraste-baixo">{t('vazado.contrastLow')}</span>{/if}
      </p>
    {:else if erroContraste}
      <p class="studio-control-note vazado-contraste vazado-contraste-baixo" role="status">
        {t('vazado.contrastError')}
      </p>
    {:else}
      <p class="studio-control-note vazado-contraste" role="status">{t('vazado.contrastPending')}</p>
    {/if}
  {/if}
  <fieldset class="vazado-fields studio-control-stack" disabled={ocupado}>
    {#if ferramenta === 'vazadoBackground'}
      <label class="studio-control-field" for="vazado-tipo-fundo">
        <b>{t('vazado.backgroundType')}</b>
        <select
          id="vazado-tipo-fundo"
          class="settings-choice"
          value={dados.fundo.tipo}
          onchange={(event) => fundo({ tipo: event.currentTarget.value as TipoFundoVazado })}
        >
          <option value="imagem">{t('vazado.image')}</option><option value="cor">{t('vazado.color')}</option><option
            value="gradiente"
          >
            {t('vazado.gradient')}
          </option>
        </select>
      </label>
      {#if dados.fundo.tipo === 'imagem'}
        <div class="studio-control-field">
          <b>{t('vazado.image')}</b>
          <div class="studio-control-actions">
            <button type="button" onclick={() => inputImagem?.click()}>
              <Icon name="upload" /><span>
                {dados.fundo.imagem ? t('vazado.replaceImage') : t('vazado.chooseImage')}
              </span>
            </button>
            <input
              bind:this={inputImagem}
              type="file"
              accept="image/*"
              hidden
              aria-label={t('vazado.chooseImage')}
              onchange={enviarImagem}
            />
          </div>
          {#if dados.fundo.imagem}<p class="studio-control-note">{dados.fundo.imagem.split('/').at(-1)}</p>{/if}
        </div>
        <label class="studio-control-field" for="vazado-alt">
          <b>{t('vazado.alt')}</b><input
            id="vazado-alt"
            type="text"
            value={dados.fundo.alt}
            oninput={(event) => fundo({ alt: event.currentTarget.value })}
          />
        </label>
        <label class="studio-control-field" for="vazado-credito">
          <b>{t('vazado.credit')}</b><input
            id="vazado-credito"
            type="text"
            value={dados.fundo.credito}
            oninput={(event) => fundo({ credito: event.currentTarget.value })}
          />
        </label>
        <p class="studio-control-note">{t('vazado.focusHelp')}</p>
        <SettingsSlider
          id="vazado-focus-x"
          label={t('vazado.focusX')}
          min={0}
          max={1}
          step={0.01}
          value={dados.fundo.foco.x}
          format={(v) => `${Math.round(v * 100)}%`}
          oninput={(x) => fundo({ foco: { ...dados.fundo.foco, x } })}
        />
        <NumberValueInput
          id="vazado-focus-x-number"
          label={t('vazado.focusX')}
          value={dados.fundo.foco.x}
          min={0}
          max={1}
          step={0.01}
          resetValue={0.5}
          oninput={(x) => {
            if (x !== '') fundo({ foco: { ...dados.fundo.foco, x: Number(x) } });
          }}
        />
        <SettingsSlider
          id="vazado-focus-y"
          label={t('vazado.focusY')}
          min={0}
          max={1}
          step={0.01}
          value={dados.fundo.foco.y}
          format={(v) => `${Math.round(v * 100)}%`}
          oninput={(y) => fundo({ foco: { ...dados.fundo.foco, y } })}
        />
        <NumberValueInput
          id="vazado-focus-y-number"
          label={t('vazado.focusY')}
          value={dados.fundo.foco.y}
          min={0}
          max={1}
          step={0.01}
          resetValue={0.5}
          oninput={(y) => {
            if (y !== '') fundo({ foco: { ...dados.fundo.foco, y: Number(y) } });
          }}
        />
      {:else if dados.fundo.tipo === 'cor'}
        <ColorControl
          label={t('vazado.backgroundColor')}
          value={dados.fundo.cor}
          kind="background"
          allowAlpha={false}
          oninput={(cor) => fundo({ cor })}
        />
      {:else}
        <ColorControl
          label={t('vazado.gradientStart')}
          value={dados.fundo.gradiente.inicio}
          kind="background"
          allowAlpha={false}
          oninput={(inicio) => fundo({ gradiente: { ...dados.fundo.gradiente, inicio } })}
        />
        <ColorControl
          label={t('vazado.gradientEnd')}
          value={dados.fundo.gradiente.fim}
          kind="background"
          allowAlpha={false}
          oninput={(fim) => fundo({ gradiente: { ...dados.fundo.gradiente, fim } })}
        />
        <SettingsSlider
          id="vazado-gradient-angle"
          label={t('vazado.gradientAngle')}
          min={-180}
          max={180}
          step={1}
          value={dados.fundo.gradiente.angulo}
          format={(v) => `${Math.round(v)}°`}
          oninput={(angulo) => fundo({ gradiente: { ...dados.fundo.gradiente, angulo } })}
        />
        <NumberValueInput
          id="vazado-gradient-angle-number"
          label={t('vazado.gradientAngle')}
          value={dados.fundo.gradiente.angulo}
          min={-180}
          max={180}
          resetValue={135}
          oninput={(angulo) => {
            if (angulo !== '') fundo({ gradiente: { ...dados.fundo.gradiente, angulo: Number(angulo) } });
          }}
        />
      {/if}
    {:else if ferramenta === 'vazadoText'}
      <label class="studio-control-field" for="vazado-texto">
        <b>{t('field.text')}</b>
        <textarea
          id="vazado-texto"
          rows="3"
          maxlength="2000"
          aria-invalid={erroDados ? 'true' : undefined}
          value={dados.texto}
          oninput={(event) => atualizar({ texto: event.currentTarget.value })}></textarea>
      </label>
      {#if temFormulaMista}<p class="studio-control-note" role="status">{t('vazado.mixedFormula')}</p>{/if}
      <SettingsDisclosure title={idioma.atual === 'en-US' ? 'Typography' : 'Tipografia'}>
        <label class="studio-control-field" for="vazado-familia">
          <b>{t('vazado.family')}</b>
          <select
            id="vazado-familia"
            class="settings-choice"
            value={dados.visual.familia}
            onchange={(event) => visual({ familia: event.currentTarget.value as DadosVazado['visual']['familia'] })}
          >
            <option value="titulo">{t('vazado.family.title')}</option><option value="corpo">
              {t('vazado.family.body')}
            </option><option value="mono">{t('vazado.family.mono')}</option>
          </select>
        </label>
        <SettingsSlider
          id="vazado-size"
          label={t('vazado.size')}
          min={1}
          max={40}
          step={0.1}
          value={dados.visual.tamanho}
          format={(v) => `${v.toFixed(1)} cqw`}
          oninput={(tamanho) => visual({ tamanho })}
        />
        <NumberValueInput
          id="vazado-size-number"
          label={t('vazado.size')}
          value={dados.visual.tamanho}
          min={1}
          max={40}
          step={0.1}
          resetValue={12}
          oninput={(value) => numeroVisual('tamanho', value)}
        />
        <SettingsSlider
          id="vazado-width"
          label={t('vazado.width')}
          min={0.1}
          max={1}
          step={0.01}
          value={dados.visual.largura}
          format={(v) => `${Math.round(v * 100)}%`}
          oninput={(largura) => visual({ largura })}
        />
        <NumberValueInput
          id="vazado-width-number"
          label={t('vazado.width')}
          value={dados.visual.largura}
          min={0.1}
          max={1}
          step={0.01}
          resetValue={0.9}
          oninput={(value) => numeroVisual('largura', value)}
        />
        <SettingsSlider
          id="vazado-position-y"
          label={t('vazado.positionY')}
          min={0}
          max={1}
          step={0.01}
          value={dados.visual.posicaoVertical}
          format={(v) => `${Math.round(v * 100)}%`}
          oninput={(posicaoVertical) => visual({ posicaoVertical })}
        />
        <NumberValueInput
          id="vazado-position-y-number"
          label={t('vazado.positionY')}
          value={dados.visual.posicaoVertical}
          min={0}
          max={1}
          step={0.01}
          resetValue={0.5}
          oninput={(value) => numeroVisual('posicaoVertical', value)}
        />
        <label class="studio-control-field" for="vazado-align">
          <b>{t('field.alignment')}</b>
          <select
            id="vazado-align"
            class="settings-choice"
            value={dados.visual.alinhamento}
            onchange={(event) =>
              visual({ alinhamento: event.currentTarget.value as DadosVazado['visual']['alinhamento'] })}
          >
            <option value="esquerda">{t('opt.left')}</option><option value="centro">{t('opt.center')}</option><option
              value="direita"
            >
              {t('opt.right')}
            </option>
          </select>
        </label>
        <SettingsSlider
          id="vazado-weight"
          label={t('vazado.weight')}
          min={100}
          max={900}
          step={100}
          value={dados.visual.peso}
          oninput={(peso) => visual({ peso })}
        />
        <NumberValueInput
          id="vazado-weight-number"
          label={t('vazado.weight')}
          value={dados.visual.peso}
          min={100}
          max={900}
          step={100}
          resetValue={800}
          oninput={(value) => numeroVisual('peso', value)}
        />
        <SettingsSlider
          id="vazado-spacing"
          label={t('vazado.spacing')}
          min={-0.2}
          max={1}
          step={0.01}
          value={dados.visual.espacamento}
          format={(v) => `${v.toFixed(2)} cqw`}
          oninput={(espacamento) => visual({ espacamento })}
        />
        <NumberValueInput
          id="vazado-spacing-number"
          label={t('vazado.spacing')}
          value={dados.visual.espacamento}
          min={-0.2}
          max={1}
          step={0.01}
          resetValue={0}
          oninput={(value) => numeroVisual('espacamento', value)}
        />
        <div class="settings-row">
          <b id="vazado-italic-label">{t('vazado.italic')}</b><button
            type="button"
            class="settings-switch"
            role="switch"
            aria-labelledby="vazado-italic-label"
            aria-checked={dados.visual.italico}
            onclick={() => visual({ italico: !dados.visual.italico })}
          >
            <span></span>
          </button>
        </div>
        <div class="settings-row">
          <b id="vazado-uppercase-label">{t('vazado.uppercase')}</b><button
            type="button"
            class="settings-switch"
            role="switch"
            aria-labelledby="vazado-uppercase-label"
            aria-checked={dados.visual.maiusculas}
            onclick={() => visual({ maiusculas: !dados.visual.maiusculas })}
          >
            <span></span>
          </button>
        </div>
      </SettingsDisclosure>
    {:else if ferramenta === 'vazadoEffects'}
      <ColorControl
        label={t('vazado.veilColor')}
        value={dados.veu.cor}
        kind="background"
        allowAlpha={false}
        oninput={(cor) => atualizar({ veu: { ...dados.veu, cor } })}
      />
      <SettingsSlider
        id="vazado-opacity"
        label={t('vazado.opacity')}
        min={0}
        max={1}
        step={0.01}
        value={dados.veu.opacidade}
        format={(v) => `${Math.round(v * 100)}%`}
        oninput={(opacidade) => atualizar({ veu: { ...dados.veu, opacidade } })}
      />
      <NumberValueInput
        id="vazado-opacity-number"
        label={t('vazado.opacity')}
        value={dados.veu.opacidade}
        min={0}
        max={1}
        step={0.01}
        resetValue={0.7}
        oninput={(value) => {
          if (value !== '') atualizar({ veu: { ...dados.veu, opacidade: Number(value) } });
        }}
      />
      <SettingsDisclosure title={idioma.atual === 'en-US' ? 'Image filters' : 'Filtros da imagem'}>
        <SettingsSlider
          id="vazado-blur"
          label={t('vazado.blur')}
          min={0}
          max={4}
          step={0.1}
          value={dados.efeitos.desfoque}
          format={(v) => `${v.toFixed(1)} cqw`}
          oninput={(desfoque) => efeitos({ desfoque })}
        />
        <NumberValueInput
          id="vazado-blur-number"
          label={t('vazado.blur')}
          value={dados.efeitos.desfoque}
          min={0}
          max={4}
          step={0.1}
          resetValue={0}
          oninput={(value) => numeroEfeito('desfoque', value)}
        />
        <SettingsSlider
          id="vazado-saturation"
          label={t('vazado.saturation')}
          min={0}
          max={2}
          step={0.1}
          value={dados.efeitos.saturacao}
          format={(v) => `${v.toFixed(1)}×`}
          oninput={(saturacao) => efeitos({ saturacao })}
        />
        <NumberValueInput
          id="vazado-saturation-number"
          label={t('vazado.saturation')}
          value={dados.efeitos.saturacao}
          min={0}
          max={2}
          step={0.1}
          resetValue={1}
          oninput={(value) => numeroEfeito('saturacao', value)}
        />
        <SettingsSlider
          id="vazado-hue"
          label={t('vazado.hue')}
          min={-180}
          max={180}
          step={1}
          value={dados.efeitos.matiz}
          format={(v) => `${Math.round(v)}°`}
          oninput={(matiz) => efeitos({ matiz })}
        />
        <NumberValueInput
          id="vazado-hue-number"
          label={t('vazado.hue')}
          value={dados.efeitos.matiz}
          min={-180}
          max={180}
          resetValue={0}
          oninput={(value) => numeroEfeito('matiz', value)}
        />
        <SettingsSlider
          id="vazado-vignette"
          label={t('vazado.vignette')}
          min={0}
          max={1}
          step={0.01}
          value={dados.efeitos.vinheta}
          format={(v) => `${Math.round(v * 100)}%`}
          oninput={(vinheta) => efeitos({ vinheta })}
        />
        <NumberValueInput
          id="vazado-vignette-number"
          label={t('vazado.vignette')}
          value={dados.efeitos.vinheta}
          min={0}
          max={1}
          step={0.01}
          resetValue={0}
          oninput={(value) => numeroEfeito('vinheta', value)}
        />
      </SettingsDisclosure>
    {:else if ferramenta === 'vazadoMotion'}
      {#each ['kenBurns', 'parallax', 'entrada'] as campo (campo)}
        {@const chave = campo as keyof DadosVazado['movimento']}
        <div class="settings-row">
          <b id={`vazado-motion-${campo}`}>{t(`vazado.motion.${campo}`)}</b><button
            type="button"
            class="settings-switch"
            role="switch"
            aria-labelledby={`vazado-motion-${campo}`}
            aria-checked={dados.movimento[chave]}
            onclick={() => movimento(chave)}
          >
            <span></span>
          </button>
        </div>
      {/each}
      <p class="studio-control-note">{t('vazado.motionNote')}</p>
    {:else if ferramenta === 'vazadoScreen'}
      <label class="studio-control-field" for="vazado-screen">
        <b>{t('vazado.screenMode')}</b>
        <select
          id="vazado-screen"
          class="settings-choice"
          value={dados.tela.modo}
          onchange={(event) => tela({ modo: event.currentTarget.value as DadosVazado['tela']['modo'] })}
        >
          <option value="automatica">{t('vazado.screen.auto')}</option><option value="grade">
            {t('vazado.screen.grid')}
          </option>
        </select>
      </label>
      <div class="settings-row">
        <b id="vazado-labels">{t('vazado.showLabels')}</b><button
          type="button"
          class="settings-switch"
          role="switch"
          aria-labelledby="vazado-labels"
          aria-checked={dados.tela.rotulos}
          onclick={() => tela({ rotulos: !dados.tela.rotulos })}
        >
          <span></span>
        </button>
      </div>
    {/if}
  </fieldset>
  {#if ocupado}<p class="studio-control-note" role="status">{t('vazado.uploading')}</p>{/if}
  {#if erroUpload}<p class="studio-control-note" role="alert">{erroUpload}</p>{/if}
  {#if erroDados}<p class="studio-control-note" role="status">{t('vazado.validation')}</p>{/if}
  <button type="button" class="studio-reset" disabled={ocupado} onclick={restaurarFerramenta}>
    {t('device.resetSection')}
  </button>
</div>

<style>
  .vazado-estudio {
    color: var(--ink);
  }
  .vazado-fields {
    min-width: 0;
    border: 0;
    padding: 0;
    margin: 0;
  }
  .vazado-fields .settings-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    border: 0;
    border-radius: 0;
    background: transparent;
    padding: 13px 0;
  }
  .vazado-fields .settings-switch {
    position: relative;
    flex: 0 0 32px;
    width: 32px;
    min-width: 32px;
    height: 20px;
    min-height: 20px;
    padding: 0;
    border: 0;
    border-radius: 20px;
    background: var(--accent);
  }
  .vazado-fields .settings-switch span {
    position: absolute;
    top: 3px;
    right: 3px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--panel);
  }
  .vazado-fields .settings-switch[aria-checked='false'] {
    background: var(--n-400);
  }
  .vazado-fields .settings-switch[aria-checked='false'] span {
    right: 15px;
  }
  .vazado-fields .settings-switch:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
  .vazado-contraste {
    display: grid;
    gap: 4px;
    margin: 0;
  }
  .vazado-contraste-baixo {
    color: var(--danger);
    font-weight: 600;
  }
</style>
