<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from '../../components/Icon.svelte';
  import {
    filtrarModelosCatalogo,
    urlCatalogo3d,
    urlMiniaturaCatalogo3d,
    type ModeloCatalogo3d,
  } from '../../blocos/objeto3d/catalogos';
  import { uiObjeto3d as ui } from './ui.svelte';

  /**
   * Galeria de modelos do catálogo, na área principal do estúdio (no lugar da prévia). Clicar num cartão importa o modelo
   * para o rascunho; a escolha de qualidade e dos rótulos fica no painel ao lado.
   */
  const POR_PAGINA = 24;
  let modelos = $state<ModeloCatalogo3d[]>([]),
    carregando = $state(true),
    erro = $state('');
  let busca = $state(''),
    categoria = $state(''),
    pagina = $state(0);
  let campoBusca = $state<HTMLInputElement>(),
    controller: AbortController | null = null;
  let categoriasAbertas = $state(false),
    filtros = $state<HTMLDivElement>();

  const ocupado = $derived(ui.ocupado || ui.aplicando);
  const categorias = $derived(
    [...new Map(modelos.map((m) => [m.categoria, m.categoriaNome || m.categoria])).entries()].sort((a, b) =>
      a[1].localeCompare(b[1]),
    ),
  );
  const nomeDaCategoria = $derived(categorias.find(([id]) => id === categoria)?.[1] ?? 'Todas as categorias');
  const filtrados = $derived(filtrarModelosCatalogo(modelos, busca, categoria));
  const paginas = $derived(Math.max(1, Math.ceil(filtrados.length / POR_PAGINA)));
  const exibidos = $derived(filtrados.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA));

  const tamanho = (bytes: number) =>
    !bytes
      ? 'Tamanho não informado'
      : `${(bytes / (bytes < 1024 ** 2 ? 1024 : 1024 ** 2)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${bytes < 1024 ** 2 ? 'KB' : 'MB'}`;
  /** A variante preferida, ou a que existir. */
  const arquivoDe = (modelo: ModeloCatalogo3d) =>
    modelo.arquivos.find((a) => a.variante === ui.qualidade) || modelo.arquivos[0]!;

  $effect(() => {
    void busca;
    void categoria;
    pagina = 0;
  });

  function escolherCategoria(id: string) {
    categoria = id;
    categoriasAbertas = false;
  }
  /** A lista de categorias fecha ao clicar fora dela ou com Esc (e o Esc não fecha o estúdio). */
  function fecharAoClicarFora(evento: PointerEvent) {
    if (categoriasAbertas && !filtros?.contains(evento.target as Node)) categoriasAbertas = false;
  }
  function fecharComEsc(evento: KeyboardEvent) {
    if (evento.key !== 'Escape' || !categoriasAbertas) return;
    evento.preventDefault();
    evento.stopPropagation();
    categoriasAbertas = false;
  }

  async function carregar() {
    controller?.abort();
    const operacao = new AbortController();
    controller = operacao;
    carregando = true;
    erro = '';
    try {
      const resposta = await fetch(urlCatalogo3d, { signal: operacao.signal });
      if (!resposta.ok) throw new Error('Não foi possível acessar o catálogo. Tente novamente.');
      const corpo = await resposta.json();
      if (!Array.isArray(corpo.modelos)) throw new Error('O catálogo retornou dados inesperados.');
      if (!operacao.signal.aborted) modelos = corpo.modelos;
    } catch (e) {
      if (!operacao.signal.aborted) erro = e instanceof Error ? e.message : 'Falha ao carregar catálogo.';
    } finally {
      if (!operacao.signal.aborted) carregando = false;
    }
  }

  onMount(() => {
    campoBusca?.focus();
    void carregar();
    return () => controller?.abort();
  });
</script>

<section class="galeria3d" aria-label="Catálogo de modelos 3D">
  <header class="galeria3d-topo">
    <div class="galeria3d-filtros" bind:this={filtros}>
      <h3>Catálogo</h3>
      <label class="galeria3d-busca">
        <span class="visually-hidden">Buscar modelos</span><Icon name="search" />
        <input
          type="search"
          aria-label="Buscar modelos"
          bind:this={campoBusca}
          bind:value={busca}
          disabled={ocupado}
          placeholder="Buscar: coração, brain, cadeira…"
        />
      </label>
      {#if categorias.length}
        <button
          type="button"
          class="galeria3d-categoria"
          aria-haspopup="true"
          aria-expanded={categoriasAbertas}
          disabled={ocupado}
          onclick={() => (categoriasAbertas = !categoriasAbertas)}
        >
          <span>{nomeDaCategoria}</span><Icon name="down" />
        </button>
        {#if categoriasAbertas}
          <div class="galeria3d-categorias" role="group" aria-label="Categoria do catálogo">
            <button type="button" aria-pressed={categoria === ''} onclick={() => escolherCategoria('')}>Todas</button>
            {#each categorias as [id, nome] (id)}<button
                type="button"
                aria-pressed={categoria === id}
                onclick={() => escolherCategoria(id)}
              >
                {nome}
              </button>{/each}
          </div>
        {/if}
      {/if}
      {#if !carregando && !erro}<span class="galeria3d-contagem" role="status">
          {filtrados.length}
          {filtrados.length === 1 ? 'modelo' : 'modelos'}
        </span>{/if}
    </div>
    {#if ocupado}<p class="galeria3d-estado" role="status">
        {ui.etapa}
        {Math.round(ui.progresso * 100)}%<progress value={ui.progresso} max="1" aria-label="Importação do modelo"
        ></progress>
      </p>{/if}
    {#if ui.erro}<p class="galeria3d-erro" role="alert">{ui.erro}</p>{/if}
  </header>

  {#if carregando}
    <p class="galeria3d-vazio" role="status">Carregando catálogo…</p>
  {:else if erro}
    <div class="galeria3d-vazio">
      <p role="alert">{erro}</p>
      <button type="button" onclick={carregar}>Tentar novamente</button>
    </div>
  {:else if !exibidos.length}
    <p class="galeria3d-vazio">Nenhum modelo encontrado. Tente outro termo, um nome em inglês ou outra categoria.</p>
  {:else}
    <ul class="galeria3d-grade">
      {#each exibidos as modelo (modelo.id)}
        {@const arquivo = arquivoDe(modelo)}
        <li class="galeria3d-item">
          <button
            type="button"
            class="galeria3d-cartao"
            disabled={ocupado}
            aria-label={`Usar modelo ${modelo.nome}`}
            onclick={() => ui.usarCatalogo?.(modelo, arquivo.variante)}
          >
            <span class="galeria3d-miniatura">
              <Icon name="image" />{#if modelo.miniatura}<img
                  src={urlMiniaturaCatalogo3d(modelo.id)}
                  alt=""
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  onerror={(e) => {
                    if (e.currentTarget instanceof HTMLImageElement) e.currentTarget.style.visibility = 'hidden';
                  }}
                />{/if}
            </span>
            <b>{modelo.nome}</b>
            <span class="galeria3d-meta">
              {arquivo.variante === 'light' ? 'Leve' : 'Completo'} · {tamanho(arquivo.bytes)} · {modelo.licenca}
            </span>
            {#if modelo.geradoComIA}<span class="galeria3d-meta">Assistido por IA</span>{/if}
          </button>
          <a href={modelo.fonte} target="_blank" rel="noopener noreferrer">Ver na fonte</a>
        </li>
      {/each}
    </ul>
    {#if paginas > 1}
      <nav class="galeria3d-paginacao" aria-label="Páginas do catálogo">
        <button type="button" disabled={ocupado || pagina === 0} onclick={() => pagina--}>Anterior</button>
        <span>Página {pagina + 1} de {paginas}</span>
        <button type="button" disabled={ocupado || pagina + 1 >= paginas} onclick={() => pagina++}>Próxima</button>
      </nav>
    {/if}
  {/if}
  <p class="galeria3d-origem">
    Modelos do <a href="https://grab3d.com/" target="_blank" rel="noopener noreferrer">Grab3D</a>, copiados para o
    projeto: o slide não depende do site depois de importar.
  </p>
</section>

<svelte:window onpointerdown={fecharAoClicarFora} onkeydowncapture={fecharComEsc} />

<style>
  .galeria3d {
    display: grid;
    gap: 14px;
    align-content: start;
    width: 100%;
    min-width: 0;
    min-height: 100%;
    color: var(--ink);
  }
  .galeria3d-topo {
    display: grid;
    gap: 8px;
    min-width: 0;
  }
  .galeria3d-filtros h3 {
    margin: 0;
    font-size: 15px;
  }
  .galeria3d-filtros {
    position: relative;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 12px;
    min-width: 0;
  }
  .galeria3d-contagem,
  .galeria3d-origem {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
  }
  .galeria3d-contagem {
    margin-inline-start: auto;
    white-space: nowrap;
  }
  .galeria3d-origem {
    margin-top: 4px;
  }
  a {
    color: var(--accent);
    text-underline-offset: 3px;
    font-size: 12px;
  }
  a:focus-visible,
  button:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .galeria3d-busca {
    display: flex;
    flex: 1 1 200px;
    align-items: center;
    gap: 8px;
    min-width: 160px;
    max-width: 420px;
    padding: 0 10px;
    border: 1px solid var(--line-strong, var(--line));
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--muted);
  }
  .galeria3d-busca :global(svg) {
    width: 16px;
    height: 16px;
    flex: none;
  }
  .galeria3d-busca input {
    flex: 1;
    min-width: 0;
    min-height: 34px;
    border: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    outline: none;
  }
  .galeria3d-categoria {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 34px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    font: inherit;
    font-size: 13px;
    cursor: pointer;
  }
  .galeria3d-categoria :global(svg) {
    width: 14px;
    height: 14px;
    color: var(--muted);
    transition: transform 0.15s;
  }
  .galeria3d-categoria[aria-expanded='true'] :global(svg) {
    transform: rotate(180deg);
  }
  .galeria3d-categorias {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    right: 0;
    z-index: var(--layer-menu-inline);
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    max-height: 220px;
    overflow: auto;
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    box-shadow: var(--shadow-panel, 0 8px 24px rgb(0 0 0 / 0.16));
  }
  .galeria3d-categorias button,
  .galeria3d-paginacao button,
  .galeria3d-vazio button {
    padding: 5px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
  }
  .galeria3d-categorias button[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--selected);
    color: var(--accent);
    font-weight: 700;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .galeria3d-estado,
  .galeria3d-erro {
    margin: 0;
    font-size: 13px;
  }
  .galeria3d-estado progress {
    display: block;
    width: 100%;
    margin-top: 4px;
  }
  .galeria3d-erro {
    color: var(--danger);
  }
  .galeria3d-vazio {
    display: grid;
    justify-items: center;
    gap: 10px;
    padding: 48px 16px;
    margin: 0;
    color: var(--muted);
    text-align: center;
  }
  .galeria3d-grade {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 12px;
  }
  .galeria3d-item {
    display: grid;
    gap: 4px;
    align-content: start;
    min-width: 0;
  }
  .galeria3d-cartao {
    display: grid;
    gap: 6px;
    align-content: start;
    width: 100%;
    padding: 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
  }
  .galeria3d-cartao:hover:not(:disabled) {
    border-color: var(--accent);
    background: var(--selected);
  }
  .galeria3d-cartao b {
    font-size: 13px;
    overflow-wrap: anywhere;
  }
  .galeria3d-meta {
    font-size: 11px;
    color: var(--muted);
  }
  .galeria3d-miniatura {
    position: relative;
    display: grid;
    place-items: center;
    aspect-ratio: 4 / 3;
    background: var(--surface-hover);
    border-radius: var(--radius-sm);
    color: var(--muted);
    overflow: hidden;
  }
  .galeria3d-miniatura :global(svg) {
    grid-area: 1 / 1;
  }
  .galeria3d-miniatura :global(svg) {
    width: 28px;
    height: 28px;
  }
  /* Posicionada sobre o quadro: altura em % de um quadro definido só por `aspect-ratio` resolvia para 0 e a imagem sumia. */
  .galeria3d-miniatura img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .galeria3d-paginacao {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    font-size: 12px;
    color: var(--muted);
  }
</style>
