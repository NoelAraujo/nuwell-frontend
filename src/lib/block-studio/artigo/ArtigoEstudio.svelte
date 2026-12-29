<script lang="ts">
  import Icon from '../../components/Icon.svelte';
  import SettingsSlider from '../../components/SettingsSlider.svelte';
  import SettingsDisclosure from '../SettingsDisclosure.svelte';
  import { persistirPaginaArtigo, urlImagemArtigo } from '../../blocos/artigo/arquivos';
  import {
    DISPOSITIVOS_ARTIGO,
    ESTILOS_DESTAQUE_ARTIGO,
    LIMITES_ARTIGO,
    criarDadosArtigo,
    ordenarDestaquesArtigo,
    type DadosArtigo,
    type DestaqueArtigo,
    type DispositivoArtigo,
    type EntornoArtigo,
    type EstiloDestaqueArtigo,
    type PaginaArtigo,
  } from '../../blocos/artigo/modelo';
  import { nomeValido } from '../../deck/projetos';
  import { idioma } from '../../state/idioma.svelte';
  import { sessaoEstudio } from '../sessao.svelte';
  import { MAX_DESTAQUES_ESTUDIO, ehArquivoPdf, novoIdArtigo, rasterizarPdfParaBlobs } from './pdf';
  import { uiArtigo } from './ui.svelte';

  let {
    dados,
    projeto,
    atualizar,
  }: {
    dados: DadosArtigo;
    projeto: string;
    atualizar: (patch: Record<string, unknown>, unset?: string[]) => void;
  } = $props();

  const en = $derived(idioma.atual === 'en-US');
  const destaquesOrdenados = $derived(ordenarDestaquesArtigo(dados.destaques));

  const ROTULOS_ESTILO: Record<EstiloDestaqueArtigo, { pt: string; en: string }> = {
    lente: { pt: 'Lente editorial', en: 'Editorial lens' },
    marcador: { pt: 'Marca-texto', en: 'Highlighter' },
    recortado: { pt: 'Recorte', en: 'Cutout' },
    dossie: { pt: 'Dossiê', en: 'Dossier' },
  };

  const ROTULOS_DISPOSITIVO: Record<DispositivoArtigo, { pt: string; en: string }> = {
    nenhum: { pt: 'Sem dispositivo', en: 'No device' },
    celular: { pt: 'Celular', en: 'Phone' },
    tablet: { pt: 'Tablet (vertical)', en: 'Tablet (portrait)' },
    'tablet-paisagem': { pt: 'Tablet (horizontal)', en: 'Tablet (landscape)' },
    notebook: { pt: 'Notebook', en: 'Laptop' },
  };

  const GRUPOS_ENTORNO: ReadonlyArray<{
    rotulo: { pt: string; en: string };
    itens: readonly EntornoArtigo[];
  }> = [
    {
      rotulo: { pt: 'Básico', en: 'Basic' },
      itens: ['transparente', 'claro', 'nogueira', 'escuro'],
    },
    {
      rotulo: { pt: 'Pesquisa e mesa', en: 'Research & desk' },
      itens: [
        'laboratorio',
        'editorial',
        'engenharia',
        'cartografia',
        'pesquisador',
        'eletronica',
        'historia',
        'quimica',
        'arquitetura',
      ],
    },
  ];

  const ROTULOS_ENTORNO: Record<EntornoArtigo, { pt: string; en: string }> = {
    transparente: { pt: 'Transparente', en: 'Transparent' },
    claro: { pt: 'Carvalho claro', en: 'Light oak' },
    nogueira: { pt: 'Nogueira', en: 'Walnut' },
    escuro: { pt: 'Carvalho escuro', en: 'Dark oak' },
    laboratorio: { pt: 'Bancada de biologia', en: 'Biology bench' },
    editorial: { pt: 'Estação de campo', en: 'Field station' },
    engenharia: { pt: 'Mesa de engenharia', en: 'Engineering desk' },
    cartografia: { pt: 'Mesa de cartografia', en: 'Cartography desk' },
    pesquisador: { pt: 'Mesa de pesquisador', en: 'Researcher desk' },
    eletronica: { pt: 'Bancada de eletrônica', en: 'Electronics bench' },
    historia: { pt: 'Mesa de historiador', en: 'Historian desk' },
    quimica: { pt: 'Bancada de química', en: 'Chemistry bench' },
    arquitetura: { pt: 'Mesa de arquitetura', en: 'Architecture desk' },
  };

  function urlSeguro(referencia: string): string {
    try {
      return urlImagemArtigo(referencia, projeto);
    } catch {
      return '';
    }
  }

  function indicePagina(paginaId: string): number {
    return dados.paginas.findIndex((p) => p.id === paginaId);
  }

  function rotuloPagina(paginaId: string): string {
    const idx = indicePagina(paginaId);
    if (idx < 0) return en ? 'Missing page' : 'Página removida';
    const pagina = dados.paginas[idx]!;
    return pagina.rotulo?.trim() || (en ? `Page ${idx + 1}` : `Página ${idx + 1}`);
  }

  function contarDestaquesPagina(paginaId: string): number {
    return dados.destaques.filter((d) => d.pagina === paginaId).length;
  }

  async function importarArquivos(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const arquivos = Array.from(input.files ?? []);
    input.value = '';
    if (!arquivos.length || uiArtigo.ocupado) return;

    if (!nomeValido(projeto)) {
      uiArtigo.erro = en
        ? 'Save or name the project before importing PDF or image pages.'
        : 'Salve ou nomeie o projeto antes de importar páginas de PDF ou imagem.';
      return;
    }

    const endereco = sessaoEstudio.endereco;
    const destino = projeto;
    const aindaAtivo = () => sessaoEstudio.endereco === endereco && projeto === destino;

    uiArtigo.ocupado = true;
    uiArtigo.erro = '';
    uiArtigo.progresso = '';
    uiArtigo.progressoPercentual = null;

    try {
      const pdf = arquivos.find(ehArquivoPdf);
      if (pdf) {
        uiArtigo.progresso = en ? 'Reading PDF…' : 'Lendo PDF…';
        const paginasRaster = await rasterizarPdfParaBlobs(pdf, {
          maxPaginas: LIMITES_ARTIGO.paginasMax,
          onProgresso: (atual, total) => {
            uiArtigo.progresso = en
              ? `Rasterized page ${atual} of ${total}`
              : `Página ${atual} de ${total} rasterizada`;
            uiArtigo.progressoPercentual = Math.round((atual / total) * 50);
          },
        });
        if (!aindaAtivo()) return;

        const novasPaginas: PaginaArtigo[] = [];
        for (const [indice, item] of paginasRaster.entries()) {
          if (!aindaAtivo()) return;
          uiArtigo.progresso = en
            ? `Uploading page ${indice + 1} of ${paginasRaster.length}…`
            : `Enviando página ${indice + 1} de ${paginasRaster.length}…`;
          const salva = await persistirPaginaArtigo(destino, item.blob);
          uiArtigo.progressoPercentual = 50 + Math.round(((indice + 1) / paginasRaster.length) * 50);
          novasPaginas.push({
            id: novoIdArtigo('pag'),
            imagem: salva.imagem,
            largura: salva.largura,
            altura: salva.altura,
            rotulo: item.rotulo,
            ...(item.linhas.length ? { linhas: item.linhas } : {}),
          });
        }
        if (!aindaAtivo()) return;
        uiArtigo.paginaAtivaId = novasPaginas[0]?.id ?? '';
        uiArtigo.passoPreview = 0;
        uiArtigo.editandoDestaqueId = null;
        atualizar({
          paginas: novasPaginas,
          destaques: [],
          passoInicial: 0,
        });
        return;
      }

      const vagas = Math.max(0, LIMITES_ARTIGO.paginasMax - dados.paginas.length);
      if (vagas === 0) {
        throw new Error(
          en
            ? `Page limit (${LIMITES_ARTIGO.paginasMax}) reached.`
            : `Limite de ${LIMITES_ARTIGO.paginasMax} páginas atingido.`,
        );
      }

      const selecionados = arquivos.slice(0, vagas);
      const adicionadas: PaginaArtigo[] = [];
      for (const [indice, arquivo] of selecionados.entries()) {
        if (!aindaAtivo()) return;
        uiArtigo.progressoPercentual = Math.round((indice / selecionados.length) * 100);
        uiArtigo.progresso = en
          ? `Uploading image ${indice + 1} of ${selecionados.length}…`
          : `Enviando imagem ${indice + 1} de ${selecionados.length}…`;
        const salva = await persistirPaginaArtigo(destino, arquivo);
        uiArtigo.progressoPercentual = Math.round(((indice + 1) / selecionados.length) * 100);
        adicionadas.push({
          id: novoIdArtigo('pag'),
          imagem: salva.imagem,
          largura: salva.largura,
          altura: salva.altura,
          rotulo: arquivo.name.replace(/\.[^.]+$/, '').slice(0, LIMITES_ARTIGO.rotuloPagina) || undefined,
        });
      }
      if (!aindaAtivo() || !adicionadas.length) return;
      uiArtigo.paginaAtivaId = adicionadas[0]!.id;
      uiArtigo.passoPreview = 0;
      atualizar({ paginas: [...dados.paginas, ...adicionadas] });
    } catch (erro) {
      uiArtigo.erro =
        erro instanceof Error
          ? erro.message
          : en
            ? 'Could not import the file.'
            : 'Não foi possível importar o arquivo.';
    } finally {
      uiArtigo.ocupado = false;
      uiArtigo.progresso = '';
      uiArtigo.progressoPercentual = null;
    }
  }

  function removerPagina(paginaId: string) {
    const restantesPaginas = dados.paginas.filter((p) => p.id !== paginaId);
    const restantesDestaques = dados.destaques
      .filter((d) => d.pagina !== paginaId)
      .map((d, idx) => ({ ...d, ordem: idx + 1 }));
    if (uiArtigo.paginaAtivaId === paginaId) {
      uiArtigo.paginaAtivaId = restantesPaginas[0]?.id ?? '';
    }
    if (uiArtigo.editandoDestaqueId && !restantesDestaques.some((d) => d.id === uiArtigo.editandoDestaqueId)) {
      uiArtigo.editandoDestaqueId = null;
    }
    atualizar({
      paginas: restantesPaginas,
      destaques: restantesDestaques,
      passoInicial: Math.min(dados.passoInicial, restantesDestaques.length),
    });
  }

  function removerDestaque(destaqueId: string) {
    const restantes = dados.destaques
      .filter((d) => d.id !== destaqueId)
      .map((d, idx) => ({ ...d, ordem: idx + 1 }));
    if (uiArtigo.editandoDestaqueId === destaqueId) uiArtigo.editandoDestaqueId = null;
    atualizar({
      destaques: restantes,
      passoInicial: Math.min(dados.passoInicial, restantes.length),
    });
  }

  function legendar(destaqueId: string, legenda: string) {
    atualizar({
      destaques: dados.destaques.map((d) => {
        if (d.id !== destaqueId) return d;
        const { legenda: _antiga, ...resto } = d;
        return legenda ? { ...resto, legenda } : resto;
      }),
    });
  }

  function moverDestaque(indiceOrdenado: number, direcao: -1 | 1) {
    const destino = indiceOrdenado + direcao;
    if (destino < 0 || destino >= destaquesOrdenados.length) return;
    const lista = [...destaquesOrdenados];
    const [movido] = lista.splice(indiceOrdenado, 1);
    if (!movido) return;
    lista.splice(destino, 0, movido);
    const normalizados: DestaqueArtigo[] = lista.map((d, idx) => ({ ...d, ordem: idx + 1 }));
    atualizar({ destaques: normalizados });
  }

  function editarAreaDestaque(destaque: DestaqueArtigo) {
    uiArtigo.paginaAtivaId = destaque.pagina;
    uiArtigo.passoPreview = 0;
    uiArtigo.modoPreview = false;
    uiArtigo.editandoDestaqueId = uiArtigo.editandoDestaqueId === destaque.id ? null : destaque.id;
  }

  function restaurarAjustes() {
    const padrao = criarDadosArtigo();
    atualizar({
      estilo: padrao.estilo,
      entorno: padrao.entorno,
      dispositivo: padrao.dispositivo,
      zoom: padrao.zoom,
      desfoque: padrao.desfoque,
      porEtapas: padrao.porEtapas,
      passoInicial: Math.min(padrao.passoInicial, dados.destaques.length),
    });
  }
</script>

<fieldset class="artigo-controls studio-control-stack" disabled={uiArtigo.ocupado}>
  <SettingsDisclosure
    title={en ? 'PDF & Pages' : 'PDF e páginas'}
    summary={en
      ? `${dados.paginas.length} ${dados.paginas.length === 1 ? 'page' : 'pages'}`
      : `${dados.paginas.length} ${dados.paginas.length === 1 ? 'página' : 'páginas'}`}
    open
  >
    <div class="studio-control-field">
      <div class="studio-control-actions">
        <button
          type="button"
          onclick={(e) => e.currentTarget.parentElement?.querySelector('input')?.click()}
        >
          <Icon name="upload" />
          {en ? 'Import PDF or images' : 'Importar PDF ou imagens'}
        </button>
        <input
          type="file"
          accept="application/pdf,image/*"
          multiple
          hidden
          aria-label={en ? 'Import PDF or images' : 'Importar PDF ou imagens'}
          onchange={importarArquivos}
        />
      </div>
      {#if uiArtigo.progresso}
        <div class="artigo-progresso" role="group" aria-label={en ? 'Import progress' : 'Progresso da importação'}>
          <p class="studio-control-note" role="status" aria-live="polite">{uiArtigo.progresso}</p>
          <progress
            class="artigo-progresso-barra"
            max="100"
            value={uiArtigo.progressoPercentual ?? undefined}
            aria-label={en ? 'Page import progress' : 'Progresso das páginas importadas'}
          ></progress>
        </div>
      {/if}
      {#if uiArtigo.erro}
        <p class="artigo-erro" role="alert">{uiArtigo.erro}</p>
      {/if}
    </div>

    {#if dados.paginas.length}
      <div class="artigo-miniaturas" role="list" aria-label={en ? 'Page thumbnails' : 'Miniaturas das páginas'}>
        {#each dados.paginas as pagina, indice (pagina.id)}
          {@const url = urlSeguro(pagina.imagem)}
          {@const ativa = pagina.id === (uiArtigo.paginaAtivaId || dados.paginas[0]?.id)}
          {@const totalDestaques = contarDestaquesPagina(pagina.id)}
          <div class="artigo-miniatura-item" class:ativa role="listitem">
            <button
              type="button"
              class="artigo-miniatura-btn"
              aria-current={ativa ? 'page' : undefined}
              title={pagina.rotulo || (en ? `Page ${indice + 1}` : `Página ${indice + 1}`)}
              onclick={() => {
                uiArtigo.paginaAtivaId = pagina.id;
                uiArtigo.passoPreview = 0;
              }}
            >
              {#if url}
                <img src={url} alt={pagina.rotulo || `Página ${indice + 1}`} loading="lazy" />
              {:else}
                <span class="artigo-miniatura-placeholder">{indice + 1}</span>
              {/if}
              <span class="artigo-miniatura-rodape">
                <span>{indice + 1}</span>
                {#if totalDestaques > 0}
                  <span class="artigo-miniatura-contagem">{totalDestaques}</span>
                {/if}
              </span>
            </button>
            <button
              type="button"
              class="artigo-miniatura-remover"
              aria-label={en ? `Remove page ${indice + 1}` : `Remover página ${indice + 1}`}
              title={en ? 'Remove page' : 'Remover página'}
              onclick={() => removerPagina(pagina.id)}
            >
              ×
            </button>
          </div>
        {/each}
      </div>
    {:else}
      <p class="studio-control-note">
        {en
          ? 'PDF pages are rasterized in the browser and saved as project image assets.'
          : 'As páginas do PDF são rasterizadas no navegador e salvas como imagens do projeto.'}
      </p>
    {/if}
  </SettingsDisclosure>

  <SettingsDisclosure
    title={en ? 'Highlights' : 'Destaques'}
    summary={`${destaquesOrdenados.length}/${MAX_DESTAQUES_ESTUDIO}`}
    open
  >
    {#if destaquesOrdenados.length}
      <div class="artigo-lista-destaques" role="list">
        {#each destaquesOrdenados as dest, idx (dest.id)}
          {@const editando = uiArtigo.editandoDestaqueId === dest.id}
          <div class="artigo-destaque-item" class:editando role="listitem">
            <button
              type="button"
              class="artigo-destaque-info"
              onclick={() => editarAreaDestaque(dest)}
              title={en ? 'Click to redraw rectangle on page' : 'Clique para redesenhar o retângulo na página'}
            >
              <strong>#{idx + 1}</strong>
              <span class="artigo-destaque-meta">
                {rotuloPagina(dest.pagina)} · {Math.round(dest.area.largura * 100)}×{Math.round(dest.area.altura * 100)}%
              </span>
            </button>
            <div class="artigo-destaque-acoes">
              <button
                type="button"
                class="artigo-acao-icone"
                aria-label={en ? 'Preview highlight' : 'Pré-visualizar destaque'}
                title={en ? 'Preview' : 'Prévia'}
                onclick={() => (uiArtigo.passoPreview = idx + 1)}
              >
                ▶
              </button>
              <button
                type="button"
                class="artigo-acao-icone"
                disabled={idx === 0}
                aria-label={en ? 'Move up' : 'Mover para cima'}
                title={en ? 'Move up' : 'Subir'}
                onclick={() => moverDestaque(idx, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                class="artigo-acao-icone"
                disabled={idx === destaquesOrdenados.length - 1}
                aria-label={en ? 'Move down' : 'Mover para baixo'}
                title={en ? 'Move down' : 'Descer'}
                onclick={() => moverDestaque(idx, 1)}
              >
                ↓
              </button>
              <button
                type="button"
                class="artigo-acao-icone"
                aria-label={en ? 'Remove highlight' : 'Remover destaque'}
                title={en ? 'Remove' : 'Remover'}
                onclick={() => removerDestaque(dest.id)}
              >
                ×
              </button>
            </div>
            <input
              type="text"
              class="artigo-destaque-legenda"
              maxlength={LIMITES_ARTIGO.legenda}
              value={dest.legenda ?? ''}
              aria-label={en ? `Caption of highlight ${idx + 1}` : `Legenda do destaque ${idx + 1}`}
              placeholder={en ? 'Caption (optional)' : 'Legenda (opcional)'}
              oninput={(e) => legendar(dest.id, e.currentTarget.value)}
            />
          </div>
        {/each}
      </div>
    {:else}
      <p class="studio-control-note">
        {en
          ? 'Drag up to 3 rectangles across pages on the left canvas.'
          : 'Arraste até 3 retângulos pelas páginas no palco ao lado.'}
      </p>
    {/if}
  </SettingsDisclosure>

  <SettingsDisclosure
    title={en ? 'Style & backdrop' : 'Estilo e entorno'}
    summary={dados.dispositivo && dados.dispositivo !== 'nenhum'
      ? `${ROTULOS_ESTILO[dados.estilo][en ? 'en' : 'pt']} · ${ROTULOS_DISPOSITIVO[dados.dispositivo][en ? 'en' : 'pt']}`
      : ROTULOS_ESTILO[dados.estilo][en ? 'en' : 'pt']}
    open
  >
    <label class="studio-control-field" for="artigo-estilo">
      <b>{en ? 'Highlight style' : 'Estilo de destaque'}</b>
      <select
        id="artigo-estilo"
        class="settings-choice"
        value={dados.estilo}
        onchange={(e) => atualizar({ estilo: e.currentTarget.value as EstiloDestaqueArtigo })}
      >
        {#each ESTILOS_DESTAQUE_ARTIGO as estilo (estilo)}
          <option value={estilo}>{ROTULOS_ESTILO[estilo][en ? 'en' : 'pt']}</option>
        {/each}
      </select>
    </label>

    <label class="studio-control-field" for="artigo-dispositivo">
      <b>{en ? 'Device screen' : 'Tela de dispositivo'}</b>
      <select
        id="artigo-dispositivo"
        class="settings-choice"
        value={dados.dispositivo ?? 'nenhum'}
        onchange={(e) => {
          const valor = e.currentTarget.value as DispositivoArtigo;
          atualizar({ dispositivo: valor });
          if (dados.paginas.length > 0 && !uiArtigo.editandoDestaqueId) {
            uiArtigo.modoPreview = valor !== 'nenhum';
          }
        }}
      >
        {#each DISPOSITIVOS_ARTIGO as dispositivo (dispositivo)}
          <option value={dispositivo}>{ROTULOS_DISPOSITIVO[dispositivo][en ? 'en' : 'pt']}</option>
        {/each}
      </select>
    </label>

    <label class="studio-control-field" for="artigo-entorno">
      <b>{en ? 'Backdrop' : 'Entorno'}</b>
      <select
        id="artigo-entorno"
        class="settings-choice"
        value={dados.entorno}
        onchange={(e) => atualizar({ entorno: e.currentTarget.value as EntornoArtigo })}
      >
        {#each GRUPOS_ENTORNO as grupo (grupo.rotulo.pt)}
          <optgroup label={grupo.rotulo[en ? 'en' : 'pt']}>
            {#each grupo.itens as entorno (entorno)}
              <option value={entorno}>{ROTULOS_ENTORNO[entorno][en ? 'en' : 'pt']}</option>
            {/each}
          </optgroup>
        {/each}
      </select>
    </label>
  </SettingsDisclosure>

  <SettingsDisclosure title={en ? 'Framing & playback' : 'Enquadramento e reprodução'}>
    <label class="studio-control-field" for="artigo-titulo">
      <b>{en ? 'Title' : 'Título'}</b>
      <input
        id="artigo-titulo"
        type="text"
        maxlength={LIMITES_ARTIGO.titulo}
        value={dados.titulo ?? ''}
        placeholder={en ? 'Optional article title' : 'Título opcional do artigo'}
        oninput={(e) => {
          const valor = e.currentTarget.value;
          if (valor) atualizar({ titulo: valor });
          else atualizar({}, ['titulo']);
        }}
      />
    </label>

    <div class="studio-control-field">
      <SettingsSlider
        id="artigo-zoom"
        label={en ? 'Zoom' : 'Zoom'}
        min={LIMITES_ARTIGO.zoomMin}
        max={LIMITES_ARTIGO.zoomMax}
        step={0.05}
        value={dados.zoom}
        oninput={(valor) => atualizar({ zoom: valor })}
      />
    </div>

    <div class="studio-control-field">
      <SettingsSlider
        id="artigo-desfoque"
        label={en ? 'Background blur (px)' : 'Desfoque do fundo (px)'}
        min={LIMITES_ARTIGO.desfoqueMin}
        max={LIMITES_ARTIGO.desfoqueMax}
        step={0.5}
        value={dados.desfoque}
        oninput={(valor) => atualizar({ desfoque: valor })}
      />
    </div>

    <label class="studio-control-check" for="artigo-por-etapas">
      <input
        id="artigo-por-etapas"
        type="checkbox"
        checked={dados.porEtapas}
        onchange={(e) => atualizar({ porEtapas: e.currentTarget.checked })}
      />
      <span>{en ? 'Advance highlights step-by-step' : 'Avançar destaques por etapas'}</span>
    </label>

    <label class="studio-control-field" for="artigo-passo-inicial">
      <b>{en ? 'Initial step' : 'Passo inicial'}</b>
      <select
        id="artigo-passo-inicial"
        class="settings-choice"
        value={String(dados.passoInicial)}
        onchange={(e) => atualizar({ passoInicial: Number(e.currentTarget.value) })}
      >
        <option value="0">{en ? '0 · Overview' : '0 · Visão geral'}</option>
        {#each destaquesOrdenados as _, idx (idx)}
          <option value={String(idx + 1)}>
            {en ? `${idx + 1} · Highlight ${idx + 1}` : `${idx + 1} · Destaque ${idx + 1}`}
          </option>
        {/each}
      </select>
    </label>

    <div class="studio-control-actions">
      <button type="button" class="quiet" onclick={restaurarAjustes}>
        {en ? 'Reset style & framing' : 'Restaurar estilo e enquadramento'}
      </button>
    </div>
  </SettingsDisclosure>
</fieldset>

<style>
  .artigo-controls {
    border: 0;
    padding: 0;
    margin: 0;
    min-width: 0;
  }

  .artigo-erro {
    margin: 0;
    font-size: 12px;
    color: var(--danger, #c62828);
  }

  .artigo-progresso {
    display: grid;
    gap: 6px;
  }

  .artigo-progresso p {
    margin: 0;
  }

  .artigo-progresso-barra {
    appearance: none;
    width: 100%;
    height: 6px;
    overflow: hidden;
    border: 0;
    border-radius: 999px;
    background: var(--line-soft, var(--line));
  }

  .artigo-progresso-barra::-webkit-progress-bar {
    border-radius: 999px;
    background: var(--line-soft, var(--line));
  }

  .artigo-progresso-barra::-webkit-progress-value {
    border-radius: 999px;
    background: var(--accent);
    transition: width 160ms ease-out;
  }

  .artigo-progresso-barra::-moz-progress-bar {
    border-radius: 999px;
    background: var(--accent);
    transition: width 160ms ease-out;
  }

  .artigo-miniaturas {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(72px, 1fr));
    gap: 8px;
  }

  .artigo-miniatura-item {
    position: relative;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--panel);
    overflow: hidden;
  }

  .artigo-miniatura-item.ativa {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }

  .artigo-miniatura-btn {
    display: grid;
    gap: 4px;
    width: 100%;
    padding: 4px;
    border: 0;
    min-height: 0;
    background: transparent;
    justify-content: stretch;
    text-align: left;
  }

  .artigo-miniatura-btn img {
    width: 100%;
    aspect-ratio: 3 / 4;
    object-fit: cover;
    border-radius: 3px;
    display: block;
    background: #fff;
  }

  .artigo-miniatura-placeholder {
    display: grid;
    place-items: center;
    width: 100%;
    aspect-ratio: 3 / 4;
    background: var(--bg);
    color: var(--muted);
    font-size: 12px;
  }

  .artigo-miniatura-rodape {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 11px;
    color: var(--muted);
    padding: 0 2px;
  }

  .artigo-miniatura-contagem {
    padding: 0 5px;
    border-radius: 999px;
    background: var(--accent);
    color: #fff;
    font-size: 10px;
    font-weight: 700;
  }

  .artigo-miniatura-remover {
    position: absolute;
    top: 2px;
    right: 2px;
    min-width: 18px;
    min-height: 18px;
    height: 18px;
    padding: 0 4px;
    border-radius: 999px;
    font-size: 11px;
    line-height: 1;
    background: color-mix(in srgb, var(--panel) 90%, transparent);
  }

  .artigo-lista-destaques {
    display: grid;
    gap: 6px;
  }

  .artigo-destaque-legenda {
    flex: 1 0 100%;
    min-width: 0;
    font-size: 12px;
  }

  .artigo-destaque-item {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 4px 6px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
  }

  .artigo-destaque-item.editando {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 8%, var(--panel));
  }

  .artigo-destaque-info {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 6px;
    border: 0;
    min-height: 28px;
    padding: 2px 4px;
    background: transparent;
    text-align: left;
  }

  .artigo-destaque-meta {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    color: var(--muted);
    text-align: left;
  }

  .artigo-destaque-acoes {
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .artigo-acao-icone {
    min-width: 24px;
    min-height: 24px;
    height: 24px;
    padding: 0 4px;
    font-size: 11px;
  }
</style>
