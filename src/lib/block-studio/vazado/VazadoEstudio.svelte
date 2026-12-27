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
    FAMILIAS_VAZADO,
    TAMANHOS_VAZADO,
  } from '../../blocos/vazado/modelo';
  import { sessaoEstudio } from '../sessao.svelte';
  import { idioma } from '../../state/idioma.svelte';
  import { t } from '../i18n';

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
  const PADRAO = criarDadosVazado();
  const MOVIMENTOS = ['kenBurns', 'parallax', 'entrada'] as const;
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

  function efeitos(patch: Partial<DadosVazado['efeitos']>) {
    atualizar({ efeitos: { ...dados.efeitos, ...patch } });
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

{#snippet numerico(c: {
  id: string;
  rotulo: string;
  valor: number;
  min: number;
  max: number;
  passo: number;
  padrao: number;
  formato?: (v: number) => string;
  mudar: (v: number) => void;
})}
  <SettingsSlider
    id={c.id}
    label={c.rotulo}
    min={c.min}
    max={c.max}
    step={c.passo}
    value={c.valor}
    format={c.formato}
    oninput={c.mudar}
  />
  <NumberValueInput
    id={`${c.id}-number`}
    label={c.rotulo}
    value={c.valor}
    min={c.min}
    max={c.max}
    step={c.passo}
    resetValue={c.padrao}
    oninput={(v) => {
      if (v !== '') c.mudar(Number(v));
    }}
  />
{/snippet}

{#snippet interruptor(id: string, rotulo: string, ligado: boolean, alternar: () => void)}
  <div class="settings-row">
    <b {id}>{rotulo}</b><button
      type="button"
      class="settings-switch studio-settings-switch"
      role="switch"
      aria-labelledby={id}
      aria-checked={ligado}
      onclick={alternar}
    >
      <span></span>
    </button>
  </div>
{/snippet}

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
        {@render numerico({
          id: 'vazado-focus-x',
          rotulo: t('vazado.focusX'),
          valor: dados.fundo.foco.x,
          min: 0,
          max: 1,
          passo: 0.01,
          padrao: PADRAO.fundo.foco.x,
          formato: (v) => `${Math.round(v * 100)}%`,
          mudar: (x) => fundo({ foco: { ...dados.fundo.foco, x } }),
        })}
        {@render numerico({
          id: 'vazado-focus-y',
          rotulo: t('vazado.focusY'),
          valor: dados.fundo.foco.y,
          min: 0,
          max: 1,
          passo: 0.01,
          padrao: PADRAO.fundo.foco.y,
          formato: (v) => `${Math.round(v * 100)}%`,
          mudar: (y) => fundo({ foco: { ...dados.fundo.foco, y } }),
        })}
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
        {@render numerico({
          id: 'vazado-gradient-angle',
          rotulo: t('vazado.gradientAngle'),
          valor: dados.fundo.gradiente.angulo,
          min: -180,
          max: 180,
          passo: 1,
          padrao: PADRAO.fundo.gradiente.angulo,
          formato: (v) => `${Math.round(v)}°`,
          mudar: (angulo) => fundo({ gradiente: { ...dados.fundo.gradiente, angulo } }),
        })}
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
            {#each FAMILIAS_VAZADO as opcao (opcao)}
              <option value={opcao}>{t(`vazado.family.${opcao}`)}</option>
            {/each}
          </select>
        </label>
        <div class="vazado-tamanhos" role="group" aria-label={t('vazado.size')}>
          {#each TAMANHOS_VAZADO as [nome, tamanho] (nome)}
            <button type="button" aria-pressed={dados.visual.tamanho === tamanho} onclick={() => visual({ tamanho })}>
              {nome}
            </button>
          {/each}
        </div>
        {@render numerico({
          id: 'vazado-size',
          rotulo: t('vazado.size'),
          valor: dados.visual.tamanho,
          min: 1,
          max: 40,
          passo: 0.1,
          padrao: PADRAO.visual.tamanho,
          formato: (v) => `${v.toFixed(1)} cqw`,
          mudar: (tamanho) => visual({ tamanho }),
        })}
        {@render numerico({
          id: 'vazado-width',
          rotulo: t('vazado.width'),
          valor: dados.visual.largura,
          min: 0.1,
          max: 1,
          passo: 0.01,
          padrao: PADRAO.visual.largura,
          formato: (v) => `${Math.round(v * 100)}%`,
          mudar: (largura) => visual({ largura }),
        })}
        {@render numerico({
          id: 'vazado-position-y',
          rotulo: t('vazado.positionY'),
          valor: dados.visual.posicaoVertical,
          min: 0,
          max: 1,
          passo: 0.01,
          padrao: PADRAO.visual.posicaoVertical,
          formato: (v) => `${Math.round(v * 100)}%`,
          mudar: (posicaoVertical) => visual({ posicaoVertical }),
        })}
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
        {@render numerico({
          id: 'vazado-weight',
          rotulo: t('vazado.weight'),
          valor: dados.visual.peso,
          min: 100,
          max: 900,
          passo: 100,
          padrao: PADRAO.visual.peso,
          mudar: (peso) => visual({ peso }),
        })}
        {@render numerico({
          id: 'vazado-spacing',
          rotulo: t('vazado.spacing'),
          valor: dados.visual.espacamento,
          min: -0.2,
          max: 1,
          passo: 0.01,
          padrao: PADRAO.visual.espacamento,
          formato: (v) => `${v.toFixed(2)} cqw`,
          mudar: (espacamento) => visual({ espacamento }),
        })}
        {@render interruptor('vazado-italic-label', t('vazado.italic'), dados.visual.italico, () =>
          visual({ italico: !dados.visual.italico }),
        )}
        {@render interruptor('vazado-uppercase-label', t('vazado.uppercase'), dados.visual.maiusculas, () =>
          visual({ maiusculas: !dados.visual.maiusculas }),
        )}
      </SettingsDisclosure>
    {:else if ferramenta === 'vazadoEffects'}
      <ColorControl
        label={t('vazado.veilColor')}
        value={dados.veu.cor}
        kind="background"
        allowAlpha={false}
        oninput={(cor) => atualizar({ veu: { ...dados.veu, cor } })}
      />
      {@render numerico({
        id: 'vazado-opacity',
        rotulo: t('vazado.opacity'),
        valor: dados.veu.opacidade,
        min: 0,
        max: 1,
        passo: 0.01,
        padrao: PADRAO.veu.opacidade,
        formato: (v) => `${Math.round(v * 100)}%`,
        mudar: (opacidade) => atualizar({ veu: { ...dados.veu, opacidade } }),
      })}
      <SettingsDisclosure title={idioma.atual === 'en-US' ? 'Image filters' : 'Filtros da imagem'}>
        {@render numerico({
          id: 'vazado-blur',
          rotulo: t('vazado.blur'),
          valor: dados.efeitos.desfoque,
          min: 0,
          max: 4,
          passo: 0.1,
          padrao: PADRAO.efeitos.desfoque,
          formato: (v) => `${v.toFixed(1)} cqw`,
          mudar: (desfoque) => efeitos({ desfoque }),
        })}
        {@render numerico({
          id: 'vazado-saturation',
          rotulo: t('vazado.saturation'),
          valor: dados.efeitos.saturacao,
          min: 0,
          max: 2,
          passo: 0.1,
          padrao: PADRAO.efeitos.saturacao,
          formato: (v) => `${v.toFixed(1)}×`,
          mudar: (saturacao) => efeitos({ saturacao }),
        })}
        {@render numerico({
          id: 'vazado-hue',
          rotulo: t('vazado.hue'),
          valor: dados.efeitos.matiz,
          min: -180,
          max: 180,
          passo: 1,
          padrao: PADRAO.efeitos.matiz,
          formato: (v) => `${Math.round(v)}°`,
          mudar: (matiz) => efeitos({ matiz }),
        })}
        {@render numerico({
          id: 'vazado-vignette',
          rotulo: t('vazado.vignette'),
          valor: dados.efeitos.vinheta,
          min: 0,
          max: 1,
          passo: 0.01,
          padrao: PADRAO.efeitos.vinheta,
          formato: (v) => `${Math.round(v * 100)}%`,
          mudar: (vinheta) => efeitos({ vinheta }),
        })}
      </SettingsDisclosure>
    {:else if ferramenta === 'vazadoMotion'}
      {#each MOVIMENTOS as campo (campo)}
        {@render interruptor(`vazado-motion-${campo}`, t(`vazado.motion.${campo}`), dados.movimento[campo], () =>
          movimento(campo),
        )}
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
      {@render interruptor('vazado-labels', t('vazado.showLabels'), dados.tela.rotulos, () =>
        tela({ rotulos: !dados.tela.rotulos }),
      )}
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
  .vazado-tamanhos {
    display: flex;
    gap: 6px;
  }
  .vazado-tamanhos button {
    flex: 1;
  }
  .vazado-tamanhos button[aria-pressed='true'] {
    border-color: var(--accent);
    color: var(--accent);
  }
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
