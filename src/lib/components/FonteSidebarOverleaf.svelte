<script lang="ts">
  import type { ArquivoOrigemResumo } from '../importacao/vinculoFonte';
  import type { Slide } from '../types';
  import {
    construirArvoreArquivos,
    contarErrosNaSubarvore,
    extensaoPadraoOrigem,
    pastasAncestrais,
    snippetArquivoParaFormato,
    type FormatoArquivoOrigem,
    type NoArvoreOrigem,
  } from './fonteArvoreArquivos';

  interface Props {
    arquivos: readonly ArquivoOrigemResumo[];
    arquivoSelecionado: string;
    arquivoSujo?: boolean;
    errosPorArquivo: ReadonlyMap<string, number>;
    slides: readonly Slide[];
    slideAtivo: number;
    /** Formato do arquivo principal: muda a extensão padrão e a sintaxe dos snippets. */
    formato?: FormatoArquivoOrigem;
    pt: boolean;
    onabrirarquivo: (arq: ArquivoOrigemResumo) => void;
    oncriararquivo: (caminho: string) => Promise<string | null>;
    onirparaslide: (indice: number) => void;
    onrecolher: () => void;
    onconverter?: () => void;
  }

  let {
    arquivos,
    arquivoSelecionado,
    arquivoSujo = false,
    errosPorArquivo,
    slides,
    slideAtivo,
    formato = 'latex',
    pt,
    onabrirarquivo,
    oncriararquivo,
    onirparaslide,
    onrecolher,
    onconverter,
  }: Props = $props();

  let filtro = $state('');
  let mostrarBusca = $state(false);
  let criandoArquivo = $state(false);
  let novoCaminho = $state('');
  let erroCriar = $state('');
  let salvandoNovo = $state(false);
  let outlineAberto = $state(true);
  let avisoNativoOculto = $state(false);
  let pastasRecolhidas = $state<Set<string>>(new Set());
  let copiadoCaminho = $state<string | null>(null);
  let timerCopia: ReturnType<typeof setTimeout> | undefined;

  const arvore = $derived(construirArvoreArquivos(arquivos, filtro));
  const filtrando = $derived(filtro.trim().length > 0);

  // Garante que as pastas ancestrais do arquivo ativo fiquem expandidas
  $effect(() => {
    if (!arquivoSelecionado) return;
    const ancestrais = pastasAncestrais(arquivoSelecionado);
    if (!ancestrais.length) return;
    let mudou = false;
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- cópia local mutável antes de reatribuir o state pastasRecolhidas
    const proximo = new Set(pastasRecolhidas);
    for (const p of ancestrais) {
      if (proximo.delete(p)) mudou = true;
    }
    if (mudou) pastasRecolhidas = proximo;
  });

  $effect(() => () => clearTimeout(timerCopia));

  function alternarPasta(caminho: string) {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- cópia local mutável antes de reatribuir o state pastasRecolhidas
    const proximo = new Set(pastasRecolhidas);
    if (proximo.has(caminho)) proximo.delete(caminho);
    else proximo.add(caminho);
    pastasRecolhidas = proximo;
  }

  function pastaAberta(caminho: string): boolean {
    return filtrando || !pastasRecolhidas.has(caminho);
  }

  function rotuloSlide(slide: Slide, idx: number): string {
    const blocoTitulo = slide.blocks.find((b) => b.type === 'titulo');
    const textoTitulo = blocoTitulo && blocoTitulo.type === 'titulo' ? blocoTitulo.data.titulo?.trim() : '';
    return textoTitulo || slide.category?.trim() || `Slide ${idx + 1}`;
  }

  async function copiarSnippet(event: MouseEvent, caminho: string) {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(snippetArquivoParaFormato(caminho, formato));
      copiadoCaminho = caminho;
      clearTimeout(timerCopia);
      timerCopia = setTimeout(() => {
        copiadoCaminho = null;
      }, 1400);
    } catch {
      /* clipboard indisponível */
    }
  }

  async function confirmarNovoArquivo(event: SubmitEvent) {
    event.preventDefault();
    const limpo = novoCaminho.trim().replace(/^\/+/, '');
    if (!limpo) return;
    const comExt = /\.[a-z0-9]+$/i.test(limpo) ? limpo : `${limpo}.${extensaoPadraoOrigem(formato)}`;
    salvandoNovo = true;
    erroCriar = '';
    const erro = await oncriararquivo(comExt);
    salvandoNovo = false;
    if (erro) {
      erroCriar = erro;
      return;
    }
    novoCaminho = '';
    criandoArquivo = false;
  }
</script>

<aside class="ov-sidebar" aria-label={pt ? 'Árvore de arquivos do projeto' : 'Project file tree'}>
  <div class="ov-section-head">
    <span class="ov-section-title">
      {pt ? 'Arquivos' : 'Files'}
      <span class="ov-count">{arquivos.length}</span>
    </span>
    <div class="ov-head-actions">
      <button
        type="button"
        class="ov-icon-btn"
        aria-pressed={criandoArquivo}
        title={formato === 'markdown'
          ? pt
            ? 'Novo arquivo (.md, .bib)'
            : 'New file (.md, .bib)'
          : pt
            ? 'Novo arquivo (.tex, .bib, .sty)'
            : 'New file (.tex, .bib, .sty)'}
        aria-label={pt ? 'Novo arquivo' : 'New file'}
        onclick={() => {
          criandoArquivo = !criandoArquivo;
          erroCriar = '';
        }}
      >
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
          <path d="M8 3.2v9.6M3.2 8h9.6" stroke-linecap="round" />
        </svg>
      </button>
      <button
        type="button"
        class="ov-icon-btn"
        aria-pressed={mostrarBusca || filtrando}
        title={pt ? 'Filtrar arquivos' : 'Filter files'}
        aria-label={pt ? 'Filtrar arquivos' : 'Filter files'}
        onclick={() => {
          mostrarBusca = !mostrarBusca;
          if (!mostrarBusca) filtro = '';
        }}
      >
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" />
          <path d="M10.5 10.5L14 14" stroke-linecap="round" />
        </svg>
      </button>
      <button
        type="button"
        class="ov-icon-btn"
        title={pt ? 'Recolher painel de arquivos' : 'Collapse file tree'}
        aria-label={pt ? 'Recolher painel de arquivos' : 'Collapse file tree'}
        onclick={onrecolher}
      >
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
          <rect x="2" y="2.5" width="12" height="11" rx="1.8" />
          <path d="M6 2.5v11" />
          <path d="M10.5 6.2L8.7 8l1.8 1.8" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </div>
  </div>

  {#if criandoArquivo}
    <form class="ov-new-form" onsubmit={confirmarNovoArquivo}>
      <input
        type="text"
        class="ov-search-input"
        bind:value={novoCaminho}
        disabled={salvandoNovo}
        placeholder={formato === 'markdown'
          ? pt
            ? 'ex.: chapters/08-conclusao.md'
            : 'e.g. chapters/08-conclusion.md'
          : pt
            ? 'ex.: chapters/08-conclusao.tex'
            : 'e.g. chapters/08-conclusion.tex'}
        aria-label={pt ? 'Caminho do novo arquivo' : 'New file path'}
      />
      <div class="ov-new-actions">
        <button type="submit" class="ov-new-btn primary" disabled={salvandoNovo || !novoCaminho.trim()}>
          {salvandoNovo ? '…' : pt ? 'Criar' : 'Create'}
        </button>
        <button
          type="button"
          class="ov-new-btn"
          onclick={() => {
            criandoArquivo = false;
            erroCriar = '';
          }}
        >
          {pt ? 'Cancelar' : 'Cancel'}
        </button>
      </div>
      {#if erroCriar}<p class="ov-new-err" role="alert">{erroCriar}</p>{/if}
    </form>
  {/if}

  {#if mostrarBusca || filtrando}
    <div class="ov-search-wrap">
      <input
        type="search"
        class="ov-search-input"
        bind:value={filtro}
        placeholder={pt ? 'Filtrar arquivos…' : 'Filter files…'}
        aria-label={pt ? 'Filtrar arquivos' : 'Filter files'}
      />
    </div>
  {/if}

  <div class="ov-tree" role="tree" aria-label={pt ? 'Arquivos de origem' : 'Source files'}>
    {#snippet renderizarNos(nos: readonly NoArvoreOrigem[], nivel: number)}
      {#each nos as no (no.caminho)}
        {#if no.tipo === 'pasta'}
          {@const aberta = pastaAberta(no.caminho)}
          {@const errosPasta = contarErrosNaSubarvore(no, errosPorArquivo)}
          <div class="ov-tree-group" role="treeitem" aria-expanded={aberta} aria-selected="false">
            <button
              type="button"
              class="ov-row ov-folder-row"
              style:--ov-depth={nivel}
              onclick={() => alternarPasta(no.caminho)}
            >
              <svg
                class="ov-chevron"
                class:is-open={aberta}
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                aria-hidden="true"
              >
                <path d="M6 4l4 4-4 4" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <svg
                class="ov-file-icon is-folder"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                aria-hidden="true"
              >
                <path
                  d="M2.2 4.3A1.3 1.3 0 0 1 3.5 3h3l1.3 1.5h4.7a1.3 1.3 0 0 1 1.3 1.3v5.9a1.3 1.3 0 0 1-1.3 1.3h-9a1.3 1.3 0 0 1-1.3-1.3V4.3Z"
                  stroke-linejoin="round"
                />
              </svg>
              <span class="ov-row-label">{no.nome}</span>
              {#if !aberta && errosPasta > 0}
                <span class="ov-err-badge">{errosPasta}</span>
              {/if}
            </button>
            {#if aberta}
              <div role="group">
                {@render renderizarNos(no.filhos, nivel + 1)}
              </div>
            {/if}
          </div>
        {:else}
          {@const ativo = arquivoSelecionado === no.caminho}
          {@const errosArq = errosPorArquivo.get(no.caminho) ?? 0}
          <div class="ov-file-wrap" role="treeitem" aria-selected={ativo}>
            <button
              type="button"
              class="ov-row ov-file-row"
              class:is-active={ativo}
              class:is-asset={!no.arquivo.editavel}
              class:has-error={errosArq > 0}
              style:--ov-depth={nivel}
              title={no.caminho}
              onclick={() => onabrirarquivo(no.arquivo)}
            >
              <span class="ov-chevron-spacer" aria-hidden="true"></span>
              {#if no.extensao === 'imagem'}
                <svg
                  class="ov-file-icon is-image"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  aria-hidden="true"
                >
                  <rect x="2.2" y="2.8" width="11.6" height="10.4" rx="1.5" />
                  <circle cx="5.7" cy="6.1" r="1" fill="currentColor" stroke="none" />
                  <path d="M2.5 11.4l3.1-3.1 2.4 2.4 2-1.8 3.5 3.3" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              {:else if no.extensao === 'bib'}
                <svg
                  class="ov-file-icon is-bib"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  aria-hidden="true"
                >
                  <path
                    d="M3.5 2.5h7.8A1.2 1.2 0 0 1 12.5 3.7v9.8H4.8a1.3 1.3 0 0 1-1.3-1.3V2.5Z"
                    stroke-linejoin="round"
                  />
                  <path d="M5.8 5.5h4.2M5.8 8h3.4" stroke-linecap="round" />
                </svg>
              {:else if no.extensao === 'pdf'}
                <svg
                  class="ov-file-icon is-pdf"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  aria-hidden="true"
                >
                  <path
                    d="M4 2.2h5.2L12.5 5.5v8.3a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3.2a1 1 0 0 1 1-1Z"
                    stroke-linejoin="round"
                  />
                  <path d="M9.2 2.2v3.3h3.3" stroke-linejoin="round" />
                </svg>
              {:else}
                <svg
                  class="ov-file-icon is-tex"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  aria-hidden="true"
                >
                  <path
                    d="M4 2.2h5.2L12.5 5.5v8.3a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3.2a1 1 0 0 1 1-1Z"
                    stroke-linejoin="round"
                  />
                  <path d="M9.2 2.2v3.3h3.3M5.5 8.5h5M5.5 11h3.5" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              {/if}
              <span class="ov-row-label">{no.nome}</span>
              {#if no.arquivo.principal}
                <span class="ov-main-tag" title={pt ? 'Arquivo principal' : 'Main file'}>
                  {pt ? 'main' : 'main'}
                </span>
              {/if}
              {#if ativo && arquivoSujo}
                <span class="ov-dirty-dot" title={pt ? 'Não salvo' : 'Unsaved'}></span>
              {/if}
              {#if errosArq > 0}
                <span class="ov-err-badge">{errosArq}</span>
              {/if}
            </button>
            {#if !no.arquivo.principal && (no.extensao === 'tex' || no.extensao === 'imagem' || no.extensao === 'bib')}
              <button
                type="button"
                class="ov-copy-snippet"
                title={copiadoCaminho === no.caminho
                  ? pt
                    ? 'Copiado!'
                    : 'Copied!'
                  : pt
                    ? `Copiar ${snippetArquivoParaFormato(no.caminho, formato)}`
                    : `Copy ${snippetArquivoParaFormato(no.caminho, formato)}`}
                aria-label={pt ? `Copiar referência de ${no.nome}` : `Copy reference for ${no.nome}`}
                onclick={(event) => void copiarSnippet(event, no.caminho)}
              >
                {copiadoCaminho === no.caminho ? '✓' : '⎘'}
              </button>
            {/if}
          </div>
        {/if}
      {/each}
    {/snippet}

    {#if arvore.length > 0}
      {@render renderizarNos(arvore, 0)}
    {:else}
      <p class="ov-empty">
        {filtrando
          ? pt
            ? 'Nenhum arquivo encontrado.'
            : 'No matching files.'
          : pt
            ? 'Nenhum arquivo em origem/.'
            : 'No files in origem/.'}
      </p>
    {/if}
  </div>

  {#if slides.length > 0}
    <div class="ov-outline" class:is-open={outlineAberto}>
      <button
        type="button"
        class="ov-outline-toggle"
        aria-expanded={outlineAberto}
        onclick={() => {
          outlineAberto = !outlineAberto;
        }}
      >
        <svg
          class="ov-chevron"
          class:is-open={outlineAberto}
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          aria-hidden="true"
        >
          <path d="M6 4l4 4-4 4" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <span class="ov-section-title">
          {pt ? 'Estrutura' : 'Outline'}
          <span class="ov-count">{slides.length}</span>
        </span>
      </button>
      {#if outlineAberto}
        <div class="ov-outline-list" role="list">
          {#each slides as s, idx (s.id)}
            <button
              type="button"
              class="ov-outline-item"
              class:is-current={idx === slideAtivo}
              title={s.origem?.arquivo
                ? `${rotuloSlide(s, idx)} (${s.origem.arquivo}:${s.origem.linha ?? 1})`
                : rotuloSlide(s, idx)}
              onclick={() => onirparaslide(idx)}
            >
              <span class="ov-outline-num">{String(idx + 1).padStart(2, '0')}</span>
              <span class="ov-outline-label">{rotuloSlide(s, idx)}</span>
            </button>
          {/each}
        </div>
      {/if}
    </div>
  {/if}

  {#if onconverter && !avisoNativoOculto}
    <div
      class="ov-native-card"
      role="region"
      aria-label={pt ? 'Sugestão de formato nativo' : 'Native format suggestion'}
    >
      <div class="ov-native-head">
        <div class="ov-native-title-wrap">
          <span class="ov-native-title">{pt ? 'Formato nativo' : 'Native format'}</span>
          <span class="ov-native-free">{pt ? 'Gratuito' : 'Free'}</span>
        </div>
        <button
          type="button"
          class="ov-native-close"
          title={pt ? 'Ocultar aviso' : 'Dismiss notice'}
          aria-label={pt ? 'Ocultar aviso' : 'Dismiss notice'}
          onclick={() => {
            avisoNativoOculto = true;
          }}
        >
          ×
        </button>
      </div>
      <p class="ov-native-desc">
        {pt
          ? 'Sem custo algum — é só para sua conveniência e para liberar mais recursos:'
          : 'Completely free — just for your convenience and richer slides:'}
      </p>
      <ul class="ov-native-list">
        <li>{pt ? 'Edição visual e 26 layouts' : 'Visual editing & 26 layouts'}</li>
        <li>{pt ? 'Quizzes, gráficos 3D e código' : 'Quizzes, 3D plots & live code'}</li>
        <li>{pt ? 'Animações por slide' : 'Per-slide animations'}</li>
      </ul>
      <button type="button" class="ov-native-btn" onclick={onconverter}>
        {pt ? 'Converter para nativo' : 'Convert to native'}
      </button>
      <p class="ov-native-safe">
        {pt ? 'Seu .tex continua salvo em origem/.' : 'Your .tex stays saved in origem/.'}
      </p>
    </div>
  {/if}
</aside>

<style>
  .ov-sidebar {
    width: 232px;
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--surface-sunken);
    border-right: 1px solid var(--line);
    color: var(--ink);
    user-select: none;
  }

  .ov-section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-height: 36px;
    padding: 0 8px 0 12px;
    border-bottom: 1px solid var(--line-soft);
    flex-shrink: 0;
  }

  .ov-section-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--font-size-xs);
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--muted);
    flex: 1;
    text-align: left;
  }

  .ov-count {
    font-variant-numeric: tabular-nums;
    font-weight: 600;
    color: var(--muted);
    opacity: 0.8;
  }

  .ov-head-actions {
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .ov-icon-btn {
    width: 26px;
    height: 26px;
    min-height: 26px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .ov-icon-btn svg {
    width: 14px;
    height: 14px;
  }

  .ov-icon-btn:hover:not(:disabled),
  .ov-icon-btn[aria-pressed='true'] {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .ov-search-wrap {
    padding: 6px 8px;
    border-bottom: 1px solid var(--line-soft);
    flex-shrink: 0;
  }

  .ov-search-input {
    width: 100%;
    height: 28px;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-xs);
    background: var(--panel);
    color: var(--ink);
    font-size: var(--font-size-sm);
    font-family: var(--font-ui);
  }

  .ov-search-input:focus {
    outline: none;
    border-color: var(--accent);
  }

  .ov-new-form {
    padding: 8px;
    border-bottom: 1px solid var(--line-soft);
    background: color-mix(in srgb, var(--panel) 55%, var(--surface-sunken));
    display: flex;
    flex-direction: column;
    gap: 6px;
    flex-shrink: 0;
  }

  .ov-new-actions {
    display: flex;
    gap: 6px;
  }

  .ov-new-btn {
    flex: 1;
    min-height: 24px;
    padding: 2px 8px;
    font-size: var(--font-size-xs);
    font-weight: 600;
    border-radius: var(--radius-xs);
  }

  .ov-new-btn.primary {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--ink-inverse);
  }

  .ov-new-err {
    margin: 0;
    font-size: var(--font-size-xs);
    color: var(--danger);
  }

  .ov-tree {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding: 6px 4px;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .ov-file-wrap {
    position: relative;
    display: flex;
    align-items: center;
  }

  .ov-row {
    width: 100%;
    min-height: 28px;
    padding: 3px 8px 3px calc(8px + var(--ov-depth, 0) * 14px);
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--ink);
    font-size: var(--font-size-md);
    font-weight: 500;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    text-align: left;
    gap: 6px;
    cursor: pointer;
    position: relative;
  }

  .ov-row:hover:not(:disabled) {
    background: var(--surface-hover);
  }

  .ov-folder-row {
    color: var(--ink);
    font-weight: 600;
  }

  .ov-file-row.is-asset {
    color: var(--muted);
  }

  .ov-file-row.is-active {
    background: var(--selected);
    color: var(--accent);
    font-weight: 600;
  }

  .ov-file-row.is-active::before {
    content: '';
    position: absolute;
    left: 0;
    top: 4px;
    bottom: 4px;
    width: 2.5px;
    border-radius: 2px;
    background: var(--accent);
  }

  .ov-file-row.has-error:not(.is-active) {
    color: var(--danger);
  }

  .ov-chevron {
    width: 12px;
    height: 12px;
    flex: 0 0 12px;
    color: var(--muted);
    transition: transform 120ms ease;
  }

  .ov-chevron.is-open {
    transform: rotate(90deg);
  }

  .ov-chevron-spacer {
    width: 12px;
    flex: 0 0 12px;
  }

  .ov-file-icon {
    width: 14px;
    height: 14px;
    flex: 0 0 14px;
    color: var(--muted);
  }

  .ov-file-icon.is-folder {
    color: color-mix(in srgb, var(--accent) 72%, var(--muted));
  }

  .ov-file-row.is-active .ov-file-icon {
    color: var(--accent);
  }

  .ov-row-label {
    flex: 1;
    min-width: 0;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ov-main-tag {
    font-size: var(--font-size-2xs);
    font-weight: 700;
    padding: 1px 5px;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    color: var(--accent);
    flex-shrink: 0;
  }

  .ov-dirty-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--warning);
    flex-shrink: 0;
  }

  .ov-err-badge {
    font-size: var(--font-size-2xs);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    padding: 0 5px;
    min-width: 16px;
    height: 16px;
    line-height: 16px;
    text-align: center;
    border-radius: var(--radius-pill);
    background: var(--danger);
    color: var(--ink-inverse);
    flex-shrink: 0;
  }

  .ov-copy-snippet {
    position: absolute;
    right: 4px;
    top: 50%;
    transform: translateY(-50%);
    width: 22px;
    height: 22px;
    min-height: 22px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-xs);
    background: var(--panel);
    color: var(--muted);
    font-size: var(--font-size-xs);
    opacity: 0;
    pointer-events: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 1px 3px rgb(0 0 0 / 10%);
    transition: opacity 100ms ease;
  }

  .ov-file-wrap:hover .ov-copy-snippet,
  .ov-copy-snippet:focus-visible {
    opacity: 1;
    pointer-events: auto;
  }

  .ov-copy-snippet:hover {
    color: var(--accent);
    background: var(--selected);
  }

  .ov-empty {
    margin: 12px 10px;
    font-size: var(--font-size-sm);
    color: var(--muted);
  }

  /* ── File Outline (slides) at bottom of sidebar ──────────────────────── */
  .ov-outline {
    flex-shrink: 0;
    border-top: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    max-height: 36%;
  }

  .ov-outline-toggle {
    width: 100%;
    min-height: 32px;
    padding: 0 10px;
    border: 0;
    border-radius: 0;
    background: transparent;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    text-align: left;
    gap: 6px;
    cursor: pointer;
  }

  .ov-outline-toggle:hover {
    background: var(--surface-hover);
  }

  .ov-outline-list {
    overflow-y: auto;
    padding: 2px 4px 6px;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .ov-outline-item {
    width: 100%;
    min-height: 26px;
    padding: 2px 8px;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--muted);
    font-size: var(--font-size-sm);
    display: flex;
    align-items: center;
    justify-content: flex-start;
    text-align: left;
    gap: 7px;
    cursor: pointer;
  }

  .ov-outline-item:hover {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .ov-outline-item.is-current {
    background: var(--selected);
    color: var(--accent);
    font-weight: 600;
  }

  .ov-outline-num {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-variant-numeric: tabular-nums;
    opacity: 0.72;
    flex-shrink: 0;
  }

  .ov-outline-label {
    flex: 1;
    min-width: 0;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* ── Native format convenience card at bottom of sidebar ─────────────── */
  .ov-native-card {
    flex-shrink: 0;
    margin: 8px;
    padding: 10px 11px;
    border-radius: var(--radius-sm, 8px);
    background: color-mix(in srgb, var(--accent) 9%, var(--panel));
    border: 1px solid color-mix(in srgb, var(--accent) 28%, var(--line));
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .ov-native-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .ov-native-title-wrap {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .ov-native-title {
    font-size: var(--font-size-sm);
    font-weight: 700;
    color: var(--ink);
  }

  .ov-native-free {
    font-size: var(--font-size-2xs);
    font-weight: 650;
    padding: 1px 6px;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    color: var(--accent);
  }

  .ov-native-close {
    width: 20px;
    height: 20px;
    min-height: 20px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--muted);
    font-size: var(--font-size-lg);
    line-height: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }

  .ov-native-close:hover {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .ov-native-desc {
    margin: 0;
    font-size: var(--font-size-xs);
    line-height: 1.35;
    color: var(--muted);
  }

  .ov-native-list {
    margin: 0;
    padding-left: 15px;
    font-size: var(--font-size-xs);
    line-height: 1.4;
    color: var(--ink);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .ov-native-btn {
    width: 100%;
    min-height: 28px;
    padding: 4px 10px;
    margin-top: 2px;
    border: 0;
    border-radius: var(--radius-xs);
    background: var(--accent);
    color: var(--ink-inverse);
    font-size: var(--font-size-sm);
    font-weight: 600;
    cursor: pointer;
  }

  .ov-native-btn:hover {
    filter: brightness(1.06);
  }

  .ov-native-safe {
    margin: 0;
    font-size: var(--font-size-2xs);
    color: var(--muted);
    text-align: center;
  }
</style>
