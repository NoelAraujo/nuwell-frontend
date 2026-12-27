<script lang="ts">
  import { ESTILOS_CIENTIFICOS, GRUPOS_CIENTIFICOS, ehCientifico } from '../../blocos/dinamico/cientifico/estilos';
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import { idioma } from '../../state/idioma.svelte';
  import ColorControl from '../../components/ColorControl.svelte';
  import SettingsSlider from '../../components/SettingsSlider.svelte';
  import {
    FOTOS_CELESTES,
    CONSTELACOES,
    IDS_CONSTELACOES,
    ZODIACO,
    OUTRAS_CONSTELACOES,
    type Constelacao,
    coresDaPaleta,
    PALETAS_DINAMICO,
    PADROES_DINAMICO,
    LIMITES_DINAMICO as L,
    type DadosDinamico,
    type PaletaDinamico,
  } from '../../blocos/dinamico/modelo';
  import { contrasteDoTexto } from '../../blocos/dinamico/contraste';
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
  const paletasDisponiveis = $derived(
    PALETAS_DINAMICO.filter(
      (id) =>
        id === 'custom' ||
        id === dados.paleta ||
        FOTOS_CELESTES.some((foto) => foto === id) === (dados.estilo === 'estrelas'),
    ),
  );
  const contraste = $derived(contrasteDoTexto(dados));
  const contrasteAutomatico = $derived(contrasteDoTexto({ ...dados, corTexto: undefined }));
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  const pt = $derived(idioma.atual === 'pt-BR');
  let busca = $state('');
  const normalizar = (texto: string) =>
    texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  const termo = $derived(normalizar(busca));
  const nomeDe = (id: Constelacao) => (pt ? CONSTELACOES[id].pt : CONSTELACOES[id].en);
  const visiveis = $derived(dados.constelacoes ?? IDS_CONSTELACOES);
  const grupos = [
    { pt: 'Zodíaco', en: 'Zodiac', ids: Object.keys(ZODIACO) as Constelacao[] },
    { pt: 'Outras constelações', en: 'Other constellations', ids: Object.keys(OUTRAS_CONSTELACOES) as Constelacao[] },
  ];
  const resultados = $derived(
    grupos
      .map((grupo) => ({
        ...grupo,
        ids: grupo.ids.filter((id) => normalizar(nomeDe(id)).includes(termo)),
      }))
      .filter((grupo) => grupo.ids.length),
  );
  const camposDeTexto = [
    {
      id: 'title',
      visivel: 'tituloVisivel',
      escala: 'escalaTitulo',
      mostrar: ['Mostrar título', 'Show title'],
      tamanho: ['Tamanho do título', 'Title size'],
    },
    {
      id: 'subtitle',
      visivel: 'subtituloVisivel',
      escala: 'escalaSubtitulo',
      mostrar: ['Mostrar subtítulo', 'Show subtitle'],
      tamanho: ['Tamanho do subtítulo', 'Subtitle size'],
    },
  ] as const;
  function selecionar(ids: Constelacao[], marcada: boolean) {
    const constelacoes = IDS_CONSTELACOES.filter((item) => (ids.includes(item) ? marcada : visiveis.includes(item)));
    if (constelacoes.length === IDS_CONSTELACOES.length) atualizar({}, ['constelacoes']);
    else atualizar({ constelacoes });
  }
  function escolherPaleta(value: PaletaDinamico) {
    if (value === 'custom') atualizar({ paleta: value, cores: dados.cores });
    else {
      const foto = FOTOS_CELESTES.find((id) => id === value);
      atualizar({
        paleta: value, cores: coresDaPaleta(value),
        ...(foto && dados.fotoCeleste ? { fotoCeleste: foto } : {}),
      }, ['corTexto']);
    }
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
      atualizar({ estilo: PADROES_DINAMICO.estilo, paleta: PADROES_DINAMICO.paleta, cores: coresDaPaleta(PADROES_DINAMICO.paleta) }, [
        'fotoCeleste',
        'voo',
        'constelacoes',
        'corTexto',
      ]);
    if (aba === 'movimento')
      atualizar(
        { velocidade: PADROES_DINAMICO.velocidade, suavidade: PADROES_DINAMICO.suavidade, grao: PADROES_DINAMICO.grao },
        ['animacao', 'animarSemFoco'],
      );
    if (aba === 'texto')
      atualizar(
        {
          titulo: PADROES_DINAMICO.titulo,
          subtitulo: PADROES_DINAMICO.subtitulo,
          alinhamento: PADROES_DINAMICO.alinhamento,
          alinhamentoVertical: PADROES_DINAMICO.alinhamentoVertical,
          escalaTitulo: PADROES_DINAMICO.escalaTitulo,
          escalaSubtitulo: PADROES_DINAMICO.escalaSubtitulo,
          tituloVisivel: PADROES_DINAMICO.tituloVisivel,
          subtituloVisivel: PADROES_DINAMICO.subtituloVisivel,
        },
        ['corTexto'],
      );
    if (aba === 'tela') atualizar({}, ['tela']);
  }
  function tela(patch: Record<string, unknown>) {
    atualizar({ tela: { ...(dados.tela ?? {}), ...patch } });
  }
</script>

{#snippet interruptor(marcado: boolean, alternar: () => void, atributos: HTMLButtonAttributes)}
  <button
    type="button"
    class="settings-switch studio-settings-switch"
    role="switch"
    aria-checked={marcado}
    onclick={alternar}
    {...atributos}
  >
    <span></span>
  </button>
{/snippet}

{#snippet amostraPaleta(id: PaletaDinamico)}
  {@const cores = id === 'custom' ? dados.cores : coresDaPaleta(id)}
  <i
    aria-hidden="true"
    class="dinamico-swatch"
    style:--swatch-bg={cores.fundo}
    style:--swatch-a={cores.manchas[0]}
    style:--swatch-b={cores.manchas[1]}
  ></i>
{/snippet}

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
            label={pt ? grupo.pt : grupo.en}
          >
            {#each ESTILOS_CIENTIFICOS.filter((item) => item.grupo === grupo.id) as estilo (estilo.id)}<option
                value={estilo.id}
              >
                {pt ? estilo.pt : estilo.en}
              </option>{/each}
          </optgroup>{/each}
      </select>
    </div>
    {#if dados.estilo === 'estrelas'}
      <div class="studio-control-field">
        <label for="voo"><b>{pt ? 'Variante' : 'Variant'}</b></label>
        <select
          id="voo"
          class="settings-choice"
          value={dados.voo ?? ''}
          onchange={({ currentTarget }) =>
            currentTarget.value ? atualizar({ voo: currentTarget.value }) : atualizar({}, ['voo'])}
        >
          <option value="">{pt ? 'Céu em camadas' : 'Layered sky'}</option>
          <option value="tracos">{pt ? 'Voo suave' : 'Gentle flight'}</option>
          <option value="atlas">{pt ? 'Carta celeste' : 'Sky chart'}</option>
          <option value="rastros">{pt ? 'Voo com rastros' : 'Star trails'}</option>
        </select>
      </div>
      {#if dados.voo}
        <details
          class="ajustes"
          name="fundo-estilo"
          ontoggle={(event) => {
            if (!event.currentTarget.open) busca = '';
          }}
        >
          <summary>
            <strong>{pt ? 'Constelações' : 'Constellations'}</strong>
            <span>{visiveis.length} / {IDS_CONSTELACOES.length}</span>
          </summary>
          <div class="conteudo-grupo">
            <input
              type="search"
              class="dinamico-text-input"
              bind:value={busca}
              aria-label={pt ? 'Buscar constelação' : 'Search constellations'}
              placeholder={pt ? 'Buscar constelação…' : 'Search constellations…'}
            />
            {#each resultados as grupo (grupo.en)}
              {@const total = grupo.ids.filter((id) => visiveis.includes(id)).length}
              {@const todas = total === grupo.ids.length}
              {@const nomeGrupo = pt ? grupo.pt : grupo.en}
              <fieldset class="constelacoes">
                <legend>{nomeGrupo} · {total}/{grupo.ids.length}</legend>
                <label class="grupo-todas">
                  {termo ? (pt ? 'Todas encontradas' : 'All matches') : pt ? 'Todas do grupo' : 'All in group'}
                  {@render interruptor(todas, () => selecionar(grupo.ids, !todas), {
                    'aria-label': (pt ? 'Selecionar todas em ' : 'Select all in ') + nomeGrupo,
                  })}
                </label>
                <div class="estrelas-grid">
                  {#each grupo.ids as id (id)}
                    <label>
                      {nomeDe(id)}
                      {@render interruptor(visiveis.includes(id), () => selecionar([id], !visiveis.includes(id)), {
                        'aria-label': nomeDe(id),
                      })}
                    </label>
                  {/each}
                </div>
              </fieldset>
            {:else}
              <p role="status">{pt ? 'Nenhuma constelação encontrada.' : 'No constellations found.'}</p>
            {/each}
          </div>
        </details>
      {/if}
    {/if}
    <details class="ajustes" name="fundo-estilo">
      <summary>
        <strong>{t('dinamico.palette')}</strong>
        <span class="paleta-atual">
          {t(`dinamico.palette.${dados.paleta}`)}
          {@render amostraPaleta(dados.paleta)}
        </span>
      </summary>
      <div class="dinamico-palette-options" role="group" aria-label={t('dinamico.palette')}>
        {#each paletasDisponiveis as id (id)}
          <button
            type="button"
            class="dinamico-palette"
            aria-pressed={dados.paleta === id}
            onclick={() => escolherPaleta(id)}
          >
            {@render amostraPaleta(id)}
            {t(`dinamico.palette.${id}`)}
          </button>
        {/each}
      </div>
    </details>
    {#if dados.estilo === 'estrelas'}
      <div class="settings-row dinamico-switch-row">
        <b id="foto-celeste-label">{pt ? 'Foto de fundo' : 'Background photo'}</b>
        {@render interruptor(
          !!dados.fotoCeleste,
          () =>
            dados.fotoCeleste
              ? atualizar({}, ['fotoCeleste'])
              : atualizar({ fotoCeleste: FOTOS_CELESTES.find((id) => id === dados.paleta) ?? 'crab' }),
          { 'aria-labelledby': 'foto-celeste-label' },
        )}
      </div>
      {#if dados.fotoCeleste}
        <select class="settings-choice" aria-label={pt ? 'Fotografia da NASA' : 'NASA photograph'}
          value={dados.fotoCeleste} onchange={(e) => atualizar({ fotoCeleste: e.currentTarget.value })}>
          {#each FOTOS_CELESTES as foto (foto)}
            <option value={foto}>{t(`dinamico.palette.${foto}`)} · {foto === 'pleiades' ? 'Spitzer' : 'Hubble'}</option>
          {/each}
        </select>
      {/if}
    {/if}
    <details class="ajustes" name="fundo-estilo">
      <summary>
        <strong>{t('dinamico.customColors')}</strong>
        <span class="amostras" aria-hidden="true">
          {#each [dados.cores.fundo, ...dados.cores.manchas] as cor, i (i)}
            <i style:background={cor}></i>
          {/each}
        </span>
      </summary>
      <div class="conteudo-grupo">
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
      </div>
    </details>
  {:else if aba === 'movimento'}
    <div class="settings-row dinamico-switch-row">
      <div>
        <b id="dinamico-animation-label">{t('dinamico.animation')}</b>
        <p class="studio-control-note">{t('dinamico.animationHelp')}</p>
      </div>
      {@render interruptor(dados.animacao !== false, () => atualizar({ animacao: dados.animacao === false }), {
        'aria-labelledby': 'dinamico-animation-label',
      })}
    </div>
    <div class="settings-row dinamico-switch-row">
      <div>
        <b id="dinamico-continuous-label">{t('dinamico.continuous')}</b>
        <p id="dinamico-continuous-help" class="studio-control-note">{t('dinamico.continuousHelp')}</p>
      </div>
      {@render interruptor(
        dados.animarSemFoco !== false,
        () => atualizar({ animarSemFoco: dados.animarSemFoco === false }),
        {
          'aria-labelledby': 'dinamico-continuous-label',
          'aria-describedby': 'dinamico-continuous-help',
          disabled: dados.animacao === false,
        },
      )}
    </div>
    <SettingsSlider
      id="dinamico-speed"
      label={t('dinamico.speed')}
      help={t('dinamico.speedHelp')}
      min={L.velocidadeMin}
      max={L.velocidadeMax}
      step={0.1}
      value={dados.velocidade}
      format={(v) => `${v.toFixed(1)}×`}
      oninput={(velocidade) => atualizar({ velocidade })}
    />
    {#if !ehCientifico(dados.estilo)}<SettingsSlider
        id="dinamico-softness"
        label={t('dinamico.softness')}
        min={L.suavidadeMin}
        max={L.suavidadeMax}
        step={1}
        value={dados.suavidade}
        format={(v) => `${v} cqw`}
        oninput={(suavidade) => atualizar({ suavidade })}
      />{/if}
    {#if !ehCientifico(dados.estilo)}<SettingsSlider
        id="dinamico-grain"
        label={t('dinamico.grain')}
        min={L.graoMin}
        max={L.graoMax}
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
    <section class="dinamico-text-alignment">
      <span class="field-label">{pt ? 'Alinhamento horizontal' : 'Horizontal alignment'}</span>
      <div
        class="dinamico-segments"
        role="group"
        aria-label={pt ? 'Alinhamento horizontal do texto' : 'Text horizontal alignment'}
      >
        {#each [{ id: 'esquerda', nome: t('opt.left') }, { id: 'centro', nome: t('opt.center') }, { id: 'direita', nome: t('opt.right') }] as item (item.id)}
          <button
            type="button"
            aria-pressed={dados.alinhamento === item.id}
            aria-label={item.nome}
            title={item.nome}
            onclick={() => atualizar({ alinhamento: item.id })}
          >
            <span class={`alinhamento-icone alinhamento-icone-${item.id}`} aria-hidden="true">
              <i></i><i></i><i></i>
            </span>
            <span>{item.nome}</span>
          </button>
        {/each}
      </div>
    </section>
    <section class="dinamico-text-alignment">
      <span class="field-label">{t('field.verticalAlignment')}</span>
      <div class="dinamico-segments" role="group" aria-label={t('field.verticalAlignment')}>
        {#each [{ id: 'topo', nome: t('opt.top') }, { id: 'centro', nome: t('opt.center') }, { id: 'base', nome: t('opt.bottom') }] as item (item.id)}
          <button
            type="button"
            aria-pressed={(dados.alinhamentoVertical ?? 'centro') === item.id}
            onclick={() => atualizar({ alinhamentoVertical: item.id })}
          >
            {item.nome}
          </button>
        {/each}
      </div>
    </section>
    <details class="ajustes">
      <summary>
        <strong>{pt ? 'Tamanho e visibilidade' : 'Size and visibility'}</strong>
        <span>
          {dados.tituloVisivel === false ? (pt ? 'Oculto' : 'Hidden') : pct(dados.escalaTitulo ?? 1)} · {dados.subtituloVisivel ===
          false
            ? pt
              ? 'Oculto'
              : 'Hidden'
            : pct(dados.escalaSubtitulo ?? 1)}
        </span>
      </summary>
      <div class="conteudo-grupo">
        {#each camposDeTexto as item (item.id)}
          {@const visivel = dados[item.visivel] !== false}
          <div class="settings-row dinamico-switch-row">
            <b id={`dinamico-${item.id}-visible-label`}>{pt ? item.mostrar[0] : item.mostrar[1]}</b>
            {@render interruptor(visivel, () => atualizar({ [item.visivel]: !visivel }), {
              'aria-labelledby': `dinamico-${item.id}-visible-label`,
            })}
          </div>
          <SettingsSlider
            id={`dinamico-${item.id}-size`}
            label={pt ? item.tamanho[0] : item.tamanho[1]}
            min={L.escalaMin}
            max={L.escalaMax}
            step={0.05}
            value={dados[item.escala] ?? 1}
            format={pct}
            oninput={(escala) => atualizar({ [item.escala]: escala })}
            onreset={() => atualizar({}, [item.escala])}
          />
        {/each}
      </div>
    </details>
    <details class="ajustes">
      <summary>
        <strong>{pt ? 'Cor e contraste' : 'Colour and contrast'}</strong>
        <span>{dados.corTexto ?? (pt ? 'Automática' : 'Automatic')} · {contraste.razao.toFixed(1)}:1</span>
      </summary>
      <div class="conteudo-grupo">
        <div class="settings-row dinamico-switch-row">
          <div>
            <b id="dinamico-auto-label">{t('dinamico.automatic')}</b>
            <p class="studio-control-note">{t('dinamico.autoHelp')}</p>
          </div>
          {@render interruptor(
            !dados.corTexto,
            () => (dados.corTexto ? atualizar({}, ['corTexto']) : atualizar({ corTexto: contraste.cor })),
            { 'aria-labelledby': 'dinamico-auto-label' },
          )}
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
      </div>
    </details>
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
      <b id="dinamico-labels-label">{t('dinamico.slideLabels')}</b>
      {@render interruptor(dados.tela?.rotulos ?? false, () => tela({ rotulos: !(dados.tela?.rotulos ?? false) }), {
        'aria-labelledby': 'dinamico-labels-label',
      })}
    </div>
  {/if}
  <div class="dinamico-reset-row">
    <button type="button" class="dinamico-reset" onclick={restaurarAba}>{t('dinamico.resetSection')}</button>
  </div>
</div>

<style>
  .ajustes {
    border-block-start: 1px solid var(--line);
    min-width: 0;
  }
  .ajustes summary {
    display: flex;
    align-items: center;
    gap: 9px;
    min-height: 42px;
    cursor: pointer;
    list-style: none;
  }
  .ajustes summary::-webkit-details-marker {
    display: none;
  }
  .ajustes summary::before {
    content: '';
    width: 6px;
    height: 6px;
    flex: none;
    border: solid currentColor;
    border-width: 0 1.5px 1.5px 0;
    transform: rotate(-45deg);
    margin-inline: 3px;
  }
  .ajustes[open] summary::before {
    transform: rotate(45deg);
  }
  .ajustes summary span {
    margin-inline-start: auto;
    color: var(--muted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
  .ajustes summary:hover {
    color: var(--accent);
  }
  .amostras {
    display: flex;
    gap: 3px;
  }
  .amostras i {
    width: 15px;
    height: 15px;
    border-radius: 50%;
    border: 1px solid var(--line);
  }
  .conteudo-grupo {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    padding-block: 4px 10px;
  }
  .conteudo-grupo .dinamico-switch-row {
    padding: 4px 0;
  }
  .constelacoes {
    border: 0;
    padding: 0;
    margin: 0;
    min-inline-size: 0;
  }
  .constelacoes legend {
    font-weight: 650;
    padding: 0;
  }
  .grupo-todas {
    color: var(--muted);
    border-bottom: 1px solid var(--line);
  }
  .estrelas-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 152px), 1fr));
    column-gap: 20px;
  }
  .constelacoes label {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 36px;
    cursor: pointer;
  }
  .dinamico-editor {
    color: var(--ink);
  }
  .dinamico-text-alignment {
    display: grid;
    gap: 7px;
  }
  .dinamico-segments {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 4px;
  }
  .dinamico-segments button {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-width: 0;
    min-height: 36px;
    padding: 4px 6px;
    border: 1px solid var(--line);
    border-radius: 4px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--font-size-sm);
    cursor: pointer;
  }
  .alinhamento-icone {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    width: 15px;
    height: 10px;
  }
  .alinhamento-icone i {
    display: block;
    width: 100%;
    height: 2px;
    border-radius: 2px;
    background: currentColor;
  }
  .alinhamento-icone i:nth-child(2) {
    width: 70%;
  }
  .alinhamento-icone i:nth-child(3) {
    width: 85%;
  }
  .alinhamento-icone-centro {
    align-items: center;
  }
  .alinhamento-icone-direita {
    align-items: flex-end;
  }
  .dinamico-segments button[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--selected);
    color: var(--ink);
    font-weight: 650;
  }
  .dinamico-segments button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .paleta-atual {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .paleta-atual .dinamico-swatch {
    width: 24px;
    height: 16px;
  }
  .dinamico-palette-options {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4px;
  }
  .dinamico-palette {
    display: flex;
    justify-content: flex-start;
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
    margin-top: 0;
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
  @media (max-width: 520px) {
    .dinamico-palette-options {
      grid-template-columns: 1fr;
    }
  }
</style>
