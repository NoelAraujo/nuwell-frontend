<script lang="ts">
  import { nomeVertice } from '../blocos/grafos/nomes';
  import SettingsSlider from '../components/SettingsSlider.svelte';
  import type { BlockAppearance } from '../types';
  import type { DadosGrafos, FormaVertice, TipoLayoutGrafo } from '../blocos/grafos/modelo';
  import { enviarAssetObjeto3d, prepararModeloObjeto3d } from '../blocos/objeto3d/arquivos';
  import { grausVertices } from '../grafos/algoritmos';
  import { corVertice, observarTemaGrafo, temaClaro } from '../blocos/grafos/tema';
  let temaGrafo = $state.raw(temaClaro);
  function coresDoGrafo(el: HTMLElement) {
    return observarTemaGrafo(el, (novo) => temaGrafo = novo);
  }
  import { colorsMatch, contrastText, palette } from './cores';
  import { estadoEstudio } from '../state/editorStudio.svelte';
  import { uiGrafos, type SubVistaConstruir } from './grafos/ui.svelte';
  import GrafosDadosPainel from './grafos/GrafosDadosPainel.svelte';
  import GrafosExplorarPainel from './grafos/GrafosExplorarPainel.svelte';
  import GrafosDemonstrarPainel from './grafos/GrafosDemonstrarPainel.svelte';

  let {
    dados,
    projeto = '',
    aparencia = {},
    aula = false,
    ferramenta,
    atualizar,
    atualizarAparencia,
    idioma,
  }: {
    dados: DadosGrafos;
    projeto?: string;
    aparencia?: BlockAppearance;
    aula?: boolean;
    ferramenta?: string;
    atualizar: (patch: Record<string, unknown>) => void;
    atualizarAparencia?: (patch: Partial<BlockAppearance> | null) => void;
    idioma: string;
  } = $props();

  let enviandoModelo = $state(false);
  let inputModelo = $state<HTMLInputElement>();
  const ICONES_RAPIDOS = ['🏙️', '🗼', '🏛️', '🌉', '✈️', '🏥', '🖥️', '🗄️', '📡', '🔒', '⚛️', '🛰️'] as const;

  const t = (pt: string, en: string) => (idioma === 'en-US' ? en : pt);
  const modo = $derived(
    ferramenta === 'grafosAula' || (!ferramenta && aula)
      ? 'demonstrar'
      : ferramenta === 'grafosExplorar'
        ? 'explorar'
        : ferramenta === 'grafosAparencia'
          ? 'aparencia'
          : 'construir',
  );

  const lote = 20;
  let pagina = $state(0);
  const inicio = $derived(Math.min(pagina, Math.max(0, Math.ceil(dados.arestas.length / lote) - 1)) * lote);

  const indiceFoco = $derived(
    uiGrafos.selecionados.length ? uiGrafos.selecionados.at(-1)! : dados.vertices.length ? 0 : -1,
  );
  const vertice = $derived(indiceFoco >= 0 ? dados.vertices[indiceFoco] : undefined);
  const graus = $derived(grausVertices(dados.vertices, dados.arestas));
  const arestaFoco = $derived(uiGrafos.arestaSelecionada >= 0 ? dados.arestas[uiGrafos.arestaSelecionada] : undefined);

  const subVistas: { id: SubVistaConstruir; pt: string; en: string }[] = [
    { id: 'grafo', pt: 'Grafo', en: 'Graph' },
    { id: 'matriz', pt: 'Matriz', en: 'Matrix' },
    { id: 'lista', pt: 'Lista', en: 'List' },
    { id: 'codigo', pt: 'Código', en: 'Code' },
    { id: 'gerar', pt: 'Gerar', en: 'Generate' },
  ];

  const layouts = $derived<{ id: TipoLayoutGrafo; pt: string; en: string }[]>([
    { id: 'force', pt: 'Forças', en: 'Force' },
    { id: 'circle', pt: 'Círculo', en: 'Circle' },
    { id: 'sphere', pt: dados.plano === '2d' ? 'Grade' : 'Esfera', en: dados.plano === '2d' ? 'Grid' : 'Sphere' },
    { id: 'layers', pt: 'Camadas', en: 'Layers' },
    { id: 'spiral', pt: 'Espiral', en: 'Spiral' },
    { id: 'groups', pt: 'Grupos', en: 'Groups' },
  ]);

  const CAMPOS_COR: Array<{
    chave: 'corFundo' | 'corTexto' | 'borda';
    rotulo: string;
    rotuloEn: string;
    tipo: 'background' | 'text' | 'annotation';
    padrao: string;
  }> = [
    { chave: 'corFundo', rotulo: 'Fundo do bloco', rotuloEn: 'Block background', tipo: 'background', padrao: '#ffffff' },
    { chave: 'corTexto', rotulo: 'Cor do texto e rótulos', rotuloEn: 'Text & label color', tipo: 'text', padrao: '#152443' },
    { chave: 'borda', rotulo: 'Cor da borda', rotuloEn: 'Border color', tipo: 'annotation', padrao: '#cbd5e1' },
  ];

  async function importarModeloGlb(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const arquivo = input.files?.[0];
    input.value = '';
    if (!arquivo || !projeto || enviandoModelo) return;
    if (!/\.glb$/i.test(arquivo.name)) {
      uiGrafos.erro = t('Envie um arquivo 3D no formato .glb.', 'Upload a 3D model in .glb format.');
      return;
    }
    enviandoModelo = true;
    uiGrafos.erro = '';
    try {
      const ctrl = new AbortController();
      await prepararModeloObjeto3d(arquivo, ctrl.signal);
      const referencia = await enviarAssetObjeto3d(projeto, 'modelos', arquivo, ctrl.signal);
      editarVerticeFoco({ modelo: referencia, icone: undefined });
      uiGrafos.aviso = t('Modelo 3D aplicado ao vértice.', '3D model applied to vertex.');
    } catch (err) {
      uiGrafos.erro =
        err instanceof Error ? err.message : t('Não foi possível importar o modelo 3D.', 'Could not import 3D model.');
    } finally {
      enviandoModelo = false;
    }
  }

  function ligarRapido() {
    if (!vertice) return;
    const i = dados.vertices.findIndex((v) => v.id === vertice.id);
    for (let j = 0; j < dados.vertices.length; j++) {
      if (i === j) continue;
      const v = dados.vertices[j];
      const existe = dados.arestas.some(
        (e) => (e.de === vertice.id && e.para === v.id) || (!dados.dirigido && e.de === v.id && e.para === vertice.id),
      );
      if (!existe) {
        pagina = Math.floor(dados.arestas.length / lote);
        uiGrafos.conectar(i, j);
        return;
      }
    }
    uiGrafos.erro = t(
      'Não há outra ligação disponível a partir desse vértice.',
      'No other connection is available from this vertex.',
    );
  }

  function editarVerticeFoco(patch: Record<string, unknown>) {
    if (uiGrafos.selecionados.length > 0) {
      uiGrafos.editarVerticesSelecionados(patch);
    } else if (vertice) {
      const vertices = dados.vertices.map((v) => (v.id === vertice.id ? { ...v, ...patch } : v));
      uiGrafos.mutar({ vertices });
    }
  }

  $effect(() => {
    void atualizar;
  });
</script>

{#snippet chevron()}
  <svg class="grafo-chev" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M6 3.5 10.5 8 6 12.5" />
  </svg>
{/snippet}

{#snippet opcoes()}
  {#each dados.vertices as v, iv (iv)}<option value={v.id}>{nomeVertice(dados, v, dados.vertices.indexOf(v)) || v.id}</option>{/each}
{/snippet}

<div use:coresDoGrafo class="painel-grafo studio-control-stack">
  {#if uiGrafos.erro}<p role="alert" class="alerta">{uiGrafos.erro}</p>{/if}
  {#if uiGrafos.aviso && !uiGrafos.erro}<p class="aviso">{uiGrafos.aviso}</p>{/if}

  {#if modo === 'demonstrar'}
    <GrafosDemonstrarPainel {dados} {idioma} />
  {:else if modo === 'explorar'}
    <GrafosExplorarPainel {dados} {idioma} />
  {:else if modo === 'aparencia'}
    <div class="studio-control-stack">
      <div class="resumo-card">
        <div class="resumo-topo">
          <strong>{t('Posição no slide', 'Slide preview')}</strong>
          <span class="resumo-badge">{estadoEstudio.vista === 'slide' ? t('No slide', 'On slide') : t('Bloco', 'Block')}</span>
        </div>
        <p class="resumo-meta">
          {t('Alterne para conferir o encaixe junto aos demais blocos.', 'Switch to check framing alongside other blocks.')}
        </p>
      </div>
      <div class="grafos-seg">
        <button
          type="button"
          aria-pressed={estadoEstudio.vista === 'bloco'}
          onclick={() => (estadoEstudio.vista = 'bloco')}
        >
          {t('Editar grafo', 'Edit graph')}
        </button>
        <button
          type="button"
          aria-pressed={estadoEstudio.vista === 'slide'}
          onclick={() => (estadoEstudio.vista = 'slide')}
        >
          {t('Ver no slide', 'View on slide')}
        </button>
      </div>

      {#each CAMPOS_COR as campo (campo.chave)}
        {@const atual = aparencia[campo.chave]}
        {@const exibida = atual ?? campo.padrao}
        <section class="studio-color-field">
          <span class="studio-field-label">{t(campo.rotulo, campo.rotuloEn)}</span>
          <div class="studio-color-line">
            <label class="studio-color-custom studio-color-custom--trigger" style="--custom-color-preview: {exibida}">
              <input
                type="color"
                value={exibida}
                aria-label={t(campo.rotulo, campo.rotuloEn)}
                oninput={(e) => atualizarAparencia?.({ [campo.chave]: e.currentTarget.value })}
              />
              <span class="studio-color-preview" aria-hidden="true"></span>
            </label>
            <div class="studio-swatches" role="group" aria-label={t(campo.rotulo, campo.rotuloEn)}>
              {#each palette(campo.tipo) as item (item.label)}
                <button
                  type="button"
                  class="studio-swatch"
                  style="--studio-swatch-color: {item.color}; --studio-swatch-ink: {contrastText(item.color)}"
                  aria-label={item.label}
                  title={item.label}
                  aria-pressed={Boolean(atual && colorsMatch(atual, item.color))}
                  onclick={() => atualizarAparencia?.({ [campo.chave]: item.color })}
                ></button>
              {/each}
            </div>
            <output class="studio-color-hex">{exibida.toUpperCase()}</output>
          </div>
          {#if atual}
            <button
              type="button"
              class="quiet studio-color-reset"
              onclick={() => atualizarAparencia?.({ [campo.chave]: undefined })}
            >
              {t('Usar do tema', 'Use theme')}
            </button>
          {:else}
            <button type="button" class="quiet studio-color-reset" disabled>
              {t('Usando o tema', 'Using theme')}
            </button>
          {/if}
        </section>
      {/each}

      <SettingsSlider
        id="grafos-espaco"
        label={t('Espaço interno', 'Inner spacing')}
        min={0}
        max={2}
        step={0.1}
        value={aparencia.espaco ?? 0}
        format={(v) => `${v.toFixed(1)} em`}
        oninput={(v) => atualizarAparencia?.({ espaco: v < 0.05 ? undefined : v })}
      />
    </div>
  {:else}
    <!-- Sub-abas de Construir -->
    <div class="grafos-seg subvistas" role="tablist" aria-label={t('Representações', 'Representations')}>
      {#each subVistas as sv (sv.id)}
        <button
          type="button"
          role="tab"
          aria-selected={uiGrafos.subVista === sv.id}
          onclick={() => (uiGrafos.subVista = sv.id)}
        >
          {t(sv.pt, sv.en)}
        </button>
      {/each}
    </div>

    {#if uiGrafos.subVista !== 'grafo'}
      <GrafosDadosPainel {dados} {idioma} />
    {:else}
      <!-- Cartão de resumo estilo Formas 3D -->
      <div class="resumo-card">
        <div class="resumo-topo">
          <strong>{dados.titulo || t('Rede sem título', 'Untitled graph')}</strong>
          <span class="resumo-badge">{dados.plano.toUpperCase()} · {dados.dirigido ? t('dirigido', 'directed') : t('simples', 'undirected')}</span>
        </div>
        <p class="resumo-meta">
          {dados.vertices.length} {t('vértices', 'vertices')} · {dados.arestas.length} {t('arestas', 'edges')} · {dados.algoritmo}
        </p>
      </div>

      <!-- Ações rápidas em botões-cartão lado a lado -->
      <div class="acoes-rapidas">
        <button
          type="button"
          class="acao-card"
          disabled={dados.vertices.length >= 64}
          onclick={() => uiGrafos.adicionarVertice()}
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
            <circle cx="8" cy="8" r="5.5" />
            <path d="M8 5.5v5M5.5 8h5" />
          </svg>
          <span>{t('+ Vértice', '+ Vertex')}</span>
        </button>
        <button
          type="button"
          class="acao-card"
          disabled={dados.vertices.length < 2}
          onclick={ligarRapido}
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
            <circle cx="3.5" cy="12.5" r="2" />
            <circle cx="12.5" cy="3.5" r="2" />
            <path d="M5 11 11 5" />
          </svg>
          <span>{t('+ Aresta', '+ Edge')}</span>
        </button>
      </div>

      <!-- Título sempre acessível no topo -->
      <label class="studio-control-field">
        <span>{t('Título', 'Title')}</span>
        <input
          maxlength="240"
          value={dados.titulo}
          oninput={(e) => uiGrafos.mutar({ titulo: e.currentTarget.value }, { registrar: false, resetPasso: false })}
        />
      </label>

      {#if arestaFoco}
        <div class="cartao-destaque">
          <div class="resumo-topo">
            <strong>{arestaFoco.de} {dados.dirigido ? '→' : '—'} {arestaFoco.para}</strong>
            <span class="resumo-badge">{t('Aresta selecionada', 'Selected edge')}</span>
          </div>
          <div class="studio-control-row">
            <label class="studio-control-field">
              <span>{t('Peso', 'Weight')}</span>
              <input
                type="number"
                step="any"
                value={arestaFoco.peso}
                onchange={(e) => {
                  if (Number.isFinite(e.currentTarget.valueAsNumber)) {
                    uiGrafos.editarAresta(uiGrafos.arestaSelecionada, { peso: e.currentTarget.valueAsNumber });
                  }
                }}
              />
            </label>
            <label class="studio-control-field">
              <span>{t('Cor', 'Color')}</span>
              <input
                type="color"
                value={arestaFoco.cor ?? temaGrafo.aresta}
                onchange={(e) => uiGrafos.editarAresta(uiGrafos.arestaSelecionada, { cor: e.currentTarget.value })}
              />
            </label>
          </div>
          <label class="studio-control-field">
            <span>{t('Rótulo', 'Label')}</span>
            <input
              value={arestaFoco.rotulo ?? ''}
              maxlength="240"
              onchange={(e) =>
                uiGrafos.editarAresta(uiGrafos.arestaSelecionada, { rotulo: e.currentTarget.value || undefined })}
            />
          </label>
          <div class="par">
            <button
              type="button"
              disabled={!dados.dirigido}
              onclick={() => uiGrafos.inverterAresta(uiGrafos.arestaSelecionada)}
            >
              {t('Inverter', 'Invert')}
            </button>
            <button type="button" onclick={() => uiGrafos.excluirSelecao()}>
              {t('Excluir', 'Delete')}
            </button>
          </div>
        </div>
      {/if}

      <!-- Acordeões limpos estilo Formas 3D -->
      <div class="grafo-acordeoes">
        <!-- 1. Vértice selecionado -->
        <details class="grafo-secao" open>
          <summary>
            {@render chevron()}
            <span class="sec-titulo">
              {uiGrafos.selecionados.length > 1
                ? `${uiGrafos.selecionados.length} ${t('vértices selecionados', 'vertices selected')}`
                : t('Vértice', 'Vertex')}
            </span>
            {#if vertice}
              <span class="sec-meta">{vertice.icone ? `${vertice.icone} ` : ''}{vertice.rotulo || vertice.id} · {t('grau', 'deg')} {graus[indiceFoco] ?? 0}</span>
            {/if}
          </summary>
          <div class="sec-corpo studio-control-stack">
            <label class="studio-control-field">
              <span>{t('Selecionar vértice', 'Select vertex')}</span>
              <select
                aria-label={t('Vértice', 'Vertex')}
                value={vertice?.id}
                onchange={(e) => {
                  const idx = dados.vertices.findIndex((v) => v.id === e.currentTarget.value);
                  if (idx >= 0) uiGrafos.selecionar(idx);
                }}
              >
                {@render opcoes()}
              </select>
            </label>

            {#if vertice}
              {#if uiGrafos.selecionados.length <= 1}
                <div class="studio-control-row">
                  <label class="studio-control-field">
                    <span>ID</span>
                    <input
                      value={vertice.id}
                      maxlength="64"
                      onchange={(e) => uiGrafos.renomearVertice(indiceFoco, e.currentTarget.value)}
                    />
                  </label>
                  <label class="studio-control-field">
                    <span>{t('Rótulo', 'Label')}</span>
                    <input
                      value={vertice.rotulo ?? vertice.id}
                      maxlength="240"
                      oninput={(e) => editarVerticeFoco({ rotulo: e.currentTarget.value })}
                    />
                  </label>
                </div>
              {/if}

              <div class="studio-control-row">
                <label class="studio-control-field">
                  <span>{t('Forma', 'Shape')}</span>
                  <select
                    value={vertice.forma ?? 'sphere'}
                    onchange={(e) => editarVerticeFoco({ forma: e.currentTarget.value as FormaVertice })}
                  >
                    <option value="sphere">{t('Esfera', 'Sphere')}</option>
                    <option value="cube">{t('Cubo', 'Cube')}</option>
                    <option value="cylinder">{t('Cilindro', 'Cylinder')}</option>
                    <option value="disc">{t('Disco', 'Disc')}</option>
                  </select>
                </label>
                <label class="studio-control-field">
                  <span>{t('Cor', 'Color')}</span>
                  <input
                    type="color"
                    value={corVertice(vertice, temaGrafo)}
                    onchange={(e) => editarVerticeFoco({ cor: e.currentTarget.value })}
                  />
                </label>
              </div>

              <SettingsSlider
                id="grafos-tam-vertice"
                label={t('Tamanho', 'Size')}
                min={0.6}
                max={2}
                step={0.1}
                value={vertice.tamanho ?? 1}
                format={(v) => `${v.toFixed(1)}×`}
                oninput={(v) => editarVerticeFoco({ tamanho: v })}
              />

              <div class="studio-control-row">
                <label class="studio-control-field">
                  <span>{t('Grupo', 'Group')}</span>
                  <input
                    type="number"
                    min="1"
                    max="64"
                    value={vertice.grupo ?? 1}
                    onchange={(e) =>
                      editarVerticeFoco({ grupo: Math.max(1, Math.min(64, Math.trunc(e.currentTarget.valueAsNumber) || 1)) })}
                  />
                </label>
              </div>

              <div class="toggles-grupo">
                <label class="studio-control-check studio-control-switch">
                  <span>{t('Fixar na organização', 'Pin during layout')}</span>
                  <input
                    type="checkbox"
                    class="studio-switch-input"
                    checked={Boolean(vertice.fixo)}
                    onchange={(e) => editarVerticeFoco({ fixo: e.currentTarget.checked })}
                  />
                </label>
              </div>

              <div class="par">
                <button
                  type="button"
                  onclick={() => {
                    if (!uiGrafos.selecionados.length && indiceFoco >= 0) uiGrafos.selecionar(indiceFoco);
                    uiGrafos.duplicarSelecao();
                  }}
                >
                  {t('Duplicar', 'Duplicate')}
                </button>
                <button
                  type="button"
                  onclick={() => {
                    if (!uiGrafos.selecionados.length && indiceFoco >= 0) uiGrafos.selecionar(indiceFoco);
                    uiGrafos.excluirSelecao();
                  }}
                >
                  {t('Excluir', 'Delete')}
                </button>
              </div>
            {/if}
          </div>
        </details>

        <!-- 2. Posição XYZ do vértice -->
        {#if vertice && uiGrafos.selecionados.length <= 1}
          <details class="grafo-secao">
            <summary>
              {@render chevron()}
              <span class="sec-titulo">{t('Posição', 'Position')}</span>
              <span class="sec-meta">{vertice.x}, {vertice.y}, {vertice.z}</span>
            </summary>
            <div class="sec-corpo">
              <div class="linha">
                {#each ['x', 'y', 'z'] as eixo (eixo)}
                  <label class="studio-control-field">
                    <span>{eixo.toUpperCase()}</span>
                    <input
                      type="number"
                      step="any"
                      value={vertice[eixo as 'x' | 'y' | 'z']}
                      onchange={(e) => {
                        if (Number.isFinite(e.currentTarget.valueAsNumber)) {
                          editarVerticeFoco({ [eixo]: e.currentTarget.valueAsNumber });
                        }
                      }}
                    />
                  </label>
                {/each}
              </div>
            </div>
          </details>
        {/if}

        <!-- 3. Ícone ou Modelo 3D (.glb) -->
        {#if vertice}
          <details class="grafo-secao">
            <summary>
              {@render chevron()}
              <span class="sec-titulo">{t('Ícone e Modelo 3D', 'Icon & 3D Model')}</span>
              <span class="sec-meta">
                {vertice.modelo ? '.glb' : vertice.icone ? vertice.icone : t('Forma', 'Shape')}
              </span>
            </summary>
            <div class="sec-corpo studio-control-stack">
              <label class="studio-control-field">
                <span>{t('Ícone (emoji ou símbolo)', 'Icon (emoji or symbol)')}</span>
                <input
                  value={vertice.icone ?? ''}
                  maxlength="32"
                  placeholder={t('Ex.: 🗼, 🏛️, 🏙️', 'e.g., 🗼, 🏛️, 🏙️')}
                  oninput={(e) => editarVerticeFoco({ icone: e.currentTarget.value.trim() || undefined, modelo: undefined })}
                />
              </label>
              <div class="grade-icones">
                {#each ICONES_RAPIDOS as ic (ic)}
                  <button
                    type="button"
                    aria-pressed={vertice.icone === ic}
                    onclick={() => editarVerticeFoco({ icone: vertice.icone === ic ? undefined : ic, modelo: undefined })}
                  >
                    {ic}
                  </button>
                {/each}
              </div>
              <input
                type="file"
                accept=".glb,model/gltf-binary"
                hidden
                bind:this={inputModelo}
                onchange={importarModeloGlb}
              />
              <div class="par">
                <button
                  type="button"
                  disabled={!projeto || enviandoModelo}
                  onclick={() => inputModelo?.click()}
                >
                  {enviandoModelo ? t('Enviando .glb…', 'Uploading .glb…') : t('Importar 3D (.glb)', 'Import 3D (.glb)')}
                </button>
                {#if vertice.modelo || vertice.icone}
                  <button
                    type="button"
                    onclick={() => editarVerticeFoco({ modelo: undefined, icone: undefined })}
                  >
                    {t('Usar forma', 'Use shape')}
                  </button>
                {/if}
              </div>
              {#if vertice.modelo}
                <p class="dica">{t('Modelo ativo:', 'Active model:')} <code>{vertice.modelo}</code></p>
              {/if}
            </div>
          </details>
        {/if}

        <!-- 4. Projeção, câmera e opções da rede -->
        <details class="grafo-secao">
          <summary>
            {@render chevron()}
            <span class="sec-titulo">{t('Projeção e câmera', 'Projection & camera')}</span>
            <span class="sec-meta">{dados.plano.toUpperCase()} · {dados.zoom.toFixed(1)}×</span>
          </summary>
          <div class="sec-corpo studio-control-stack">
            <div class="grafos-seg">
              {#each ['2d', '3d'] as plano (plano)}
                <button
                  type="button"
                  aria-pressed={dados.plano === plano}
                  onclick={() => uiGrafos.alternarPlano(plano as DadosGrafos['plano'])}
                >
                  {plano.toUpperCase()}
                </button>
              {/each}
            </div>

            {#if dados.plano === '3d'}
              <SettingsSlider
                id="grafos-giro"
                label={t('Giro', 'Rotation')}
                min={-180}
                max={180}
                step={1}
                value={dados.giro}
                format={(v) => `${Math.round(v)}°`}
                oninput={(v) => uiGrafos.mutar({ giro: v }, { registrar: false, resetPasso: false })}
              />
              <SettingsSlider
                id="grafos-inclinacao"
                label={t('Inclinação', 'Tilt')}
                min={-180}
                max={180}
                step={1}
                value={dados.inclinacao}
                format={(v) => `${Math.round(v)}°`}
                oninput={(v) => uiGrafos.mutar({ inclinacao: v }, { registrar: false, resetPasso: false })}
              />
            {/if}

            <SettingsSlider
              id="grafos-zoom"
              label="Zoom"
              min={0.1}
              max={5}
              step={0.1}
              value={dados.zoom}
              format={(v) => `${v.toFixed(1)}×`}
              oninput={(v) => uiGrafos.mutar({ zoom: v }, { registrar: false, resetPasso: false })}
            />

            {#if dados.vertices.some(v => v.cor) || dados.arestas.some(a => a.cor)}
              <button type="button" onclick={() => {
                const vertices = dados.vertices.map(v => { const item = {...v}; delete item.cor; return item; });
                const arestas = dados.arestas.map(a => { const item = {...a}; delete item.cor; return item; });
                uiGrafos.mutar({vertices, arestas}, {resetPasso: false});
              }}>{t('Restaurar cores do tema', 'Restore theme colors')}</button>
            {/if}
            <div class="toggles-grupo">
              <label class="studio-control-check studio-control-switch">
                <span>{t('Arestas dirigidas', 'Directed edges')}</span>
                <input
                  type="checkbox"
                  class="studio-switch-input"
                  checked={dados.dirigido}
                  onchange={(e) => {
                    const ok = uiGrafos.mutar({ dirigido: e.currentTarget.checked });
                    if (!ok) e.currentTarget.checked = dados.dirigido;
                  }}
                />
              </label>
              <label class="studio-control-check studio-control-switch">
                <span>{t('Mostrar pesos', 'Show weights')}</span>
                <input
                  type="checkbox"
                  class="studio-switch-input"
                  checked={dados.pesos}
                  onchange={(e) => uiGrafos.mutar({ pesos: e.currentTarget.checked }, { resetPasso: false })}
                />
              </label>
            </div>
          </div>
        </details>

        <!-- 5. Organização espacial -->
        <details class="grafo-secao">
          <summary>
            {@render chevron()}
            <span class="sec-titulo">{t('Organização espacial', 'Spatial layout')}</span>
            <span class="sec-meta">{t('6 modos', '6 modes')}</span>
          </summary>
          <div class="sec-corpo">
            <div class="grade-layouts">
              {#each layouts as l (l.id)}
                <button type="button" onclick={() => uiGrafos.aplicarLayout(l.id)}>
                  {t(l.pt, l.en)}
                </button>
              {/each}
            </div>
          </div>
        </details>

        <!-- 6. Arestas -->
        <details class="grafo-secao">
          <summary>
            {@render chevron()}
            <span class="sec-titulo">{t('Arestas', 'Edges')}</span>
            <span class="sec-meta">{dados.arestas.length}</span>
          </summary>
          <div class="sec-corpo studio-control-stack">
            {#if dados.arestas.length > lote}
              <div class="linha">
                <button type="button" disabled={!inicio} onclick={() => (pagina = inicio / lote - 1)}>
                  {t('Anterior', 'Previous')}
                </button>
                <span>{inicio + 1}–{Math.min(inicio + lote, dados.arestas.length)}</span>
                <button type="button" disabled={inicio + lote >= dados.arestas.length} onclick={() => (pagina = inicio / lote + 1)}>
                  {t('Próxima', 'Next')}
                </button>
              </div>
            {/if}
            {#each dados.arestas.slice(inicio, inicio + lote) as a, indice (inicio + indice)}
              {@const i = inicio + indice}
              <div class="linha">
                {#each ['de', 'para'] as k (k)}
                  <select
                    aria-label={k + ' ' + (i + 1)}
                    value={k === 'de' ? a.de : a.para}
                    onchange={(e) => {
                      const ok = uiGrafos.mutar({
                        arestas: dados.arestas.map((x, j) => (j === i ? { ...x, [k]: e.currentTarget.value } : x)),
                      });
                      if (!ok) e.currentTarget.value = k === 'de' ? a.de : a.para;
                    }}
                  >
                    {@render opcoes()}
                  </select>
                {/each}
                <input
                  aria-label={t('Peso', 'Weight') + ' ' + (i + 1)}
                  type="number"
                  step="any"
                  value={a.peso}
                  onchange={(e) => {
                    if (Number.isFinite(e.currentTarget.valueAsNumber)) {
                      uiGrafos.editarAresta(i, { peso: e.currentTarget.valueAsNumber });
                    }
                  }}
                />
                <button
                  type="button"
                  aria-label={t('Excluir aresta', 'Delete edge') + ' ' + (i + 1)}
                  onclick={() => uiGrafos.mutar({ arestas: dados.arestas.filter((_, j) => j !== i) })}
                >
                  ×
                </button>
              </div>
            {/each}
          </div>
        </details>
      </div>
    {/if}
  {/if}
</div>

<style>
  .painel-grafo {
    min-width: 0;
  }
  .resumo-card,
  .cartao-destaque {
    display: grid;
    gap: 6px;
    padding: 10px 12px;
    border-radius: 12px;
    background: var(--surface-subtle, color-mix(in srgb, var(--line) 16%, transparent));
  }
  .cartao-destaque {
    gap: 10px;
    border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--line));
  }
  .resumo-topo {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .resumo-topo strong {
    font-size: 13px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .resumo-badge {
    flex-shrink: 0;
    font-size: 11px;
    font-weight: 600;
    color: var(--accent, #5845d9);
  }
  .resumo-meta {
    margin: 0;
    font-size: 12px;
    color: var(--muted, #5c6b80);
  }
  .acoes-rapidas {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .acao-card {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    min-height: 38px;
    padding: 6px 10px;
    font-size: 12.5px;
    font-weight: 600;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--panel, #ffffff);
  }
  .acao-card:hover:not(:disabled) {
    background: var(--surface-subtle, color-mix(in srgb, var(--accent) 8%, var(--panel)));
    border-color: color-mix(in srgb, var(--accent) 35%, var(--line));
  }

  /* Acordeões compactos no padrão do Formas 3D */
  .grafo-acordeoes {
    display: flex;
    flex-direction: column;
    border-top: 1px solid var(--line);
  }
  .grafo-secao {
    border-bottom: 1px solid var(--line);
  }
  .grafo-secao > summary {
    list-style: none;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 11px 2px;
    cursor: pointer;
    user-select: none;
    font-size: 13px;
    font-weight: 600;
    color: var(--ink);
  }
  .grafo-secao > summary::-webkit-details-marker {
    display: none;
  }
  .grafo-secao > summary:hover {
    color: var(--accent);
  }
  .grafo-chev {
    flex-shrink: 0;
    color: var(--muted, #64748b);
    transition: transform 140ms ease;
  }
  .grafo-secao[open] > summary .grafo-chev {
    transform: rotate(90deg);
  }
  .sec-titulo {
    flex: 1;
    min-width: 0;
  }
  .sec-meta {
    font-size: 11.5px;
    font-weight: 500;
    color: var(--muted, #64748b);
    font-variant-numeric: tabular-nums;
    max-width: 140px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sec-corpo {
    padding: 2px 0 14px;
  }

  .grafos-seg {
    display: flex;
    gap: 3px;
    padding: 3px;
    border-radius: var(--radius-sm, 8px);
    background: var(--surface-subtle, color-mix(in srgb, var(--line) 16%, transparent));
  }
  .grafos-seg button {
    flex: 1;
    min-height: 28px;
    padding: 4px 6px;
    font-size: 12px;
    border: 0;
    border-radius: calc(var(--radius-sm, 8px) - 2px);
    background: transparent;
    color: var(--muted, #5c6b80);
  }
  .grafos-seg button[aria-pressed='true'],
  .grafos-seg button[aria-selected='true'] {
    background: var(--panel, #ffffff);
    color: var(--accent);
    font-weight: 600;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.1);
  }
  .subvistas button {
    font-size: 11px;
    padding: 4px 3px;
  }
  .toggles-grupo {
    display: grid;
    gap: 2px;
    padding: 4px 12px;
    border-radius: var(--radius-sm, 8px);
    background: var(--surface-subtle, color-mix(in srgb, var(--line) 12%, transparent));
  }
  .grade-layouts {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }
  .grade-icones {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 4px;
  }
  .grade-icones button {
    min-height: 30px;
    padding: 2px;
    font-size: 16px;
    border-radius: var(--radius-sm, 8px);
  }
  .grade-icones button[aria-pressed='true'] {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 14%, transparent);
  }
  .grade-layouts button {
    min-height: 30px;
    padding: 4px 6px;
    font-size: 12px;
    border-radius: var(--radius-sm, 8px);
  }
  .par,
  .linha {
    display: flex;
    gap: 6px;
    align-items: center;
    min-width: 0;
  }
  .par > *,
  .linha > select,
  .linha > input[type='number'] {
    flex: 1;
    min-width: 0;
  }
  p {
    margin: 0;
  }
  .dica {
    font-size: 12px;
    color: var(--muted, #5c6b80);
  }
  .alerta {
    color: var(--danger, #b23942);
    font-size: 12px;
  }
  .aviso {
    color: var(--accent, #5845d9);
    font-size: 12px;
  }
</style>
