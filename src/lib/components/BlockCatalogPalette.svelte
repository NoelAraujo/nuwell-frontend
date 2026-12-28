<script module lang="ts">
  import { TIPOS_INSERIVEIS } from '../deck/catalogo.ts';
  import type { BlockType } from '../types.ts';
  import { armazenamentoLocal } from '../windows/armazenamento.ts';

  const CHAVE_RECENTES = 'nuwell:blocos-recentes-v1';
  const MAX_RECENTES = 4;
  const RECENTES_PADRAO: readonly BlockType[] = ['figura', 'dinamico', 'equacao', 'cena3d'];

  function ehTipoInserivelCatalogo(valor: unknown): valor is BlockType {
    return typeof valor === 'string' && valor !== 'fonte' && (TIPOS_INSERIVEIS as readonly string[]).includes(valor);
  }

  export function lerRecentesBlocos(): BlockType[] {
    const bruto = armazenamentoLocal().ler(CHAVE_RECENTES);
    if (!bruto) return [...RECENTES_PADRAO];
    try {
      const parsed: unknown = JSON.parse(bruto);
      if (!Array.isArray(parsed)) return [...RECENTES_PADRAO];
      // eslint-disable-next-line svelte/prefer-svelte-reactivity -- coleção local, descartada ao fim da função
      const vistos = new Set<BlockType>();
      const validos: BlockType[] = [];
      for (const item of parsed) {
        if (ehTipoInserivelCatalogo(item) && !vistos.has(item)) {
          vistos.add(item);
          validos.push(item);
          if (validos.length >= MAX_RECENTES) break;
        }
      }
      return validos.length > 0 ? validos : [...RECENTES_PADRAO];
    } catch {
      return [...RECENTES_PADRAO];
    }
  }

  export function registrarRecenteBloco(type: BlockType): BlockType[] {
    const atuais = lerRecentesBlocos();
    if (!ehTipoInserivelCatalogo(type)) return atuais;
    const proximos = [type, ...atuais.filter((item) => item !== type)].slice(0, MAX_RECENTES);
    armazenamentoLocal().gravar(CHAVE_RECENTES, JSON.stringify(proximos));
    return proximos;
  }
</script>

<script lang="ts">
  import { tick } from 'svelte';
  import { prepararTikzColado, prepararMermaidColado, type OpcoesDeBloco } from '../deck/catalogo.ts';
  import { DESCRICAO_DO_TIPO, NOME_DO_TIPO } from '../deck/catalogo.ts';
  import Icon from './Icon.svelte';
  import IconeBloco from '../estrutura/IconeBloco.svelte';

  type FamiliaId = 'todos' | 'texto' | 'ciencia' | 'midia' | '3d' | 'aula';

  interface FamiliaDef {
    id: FamiliaId;
    rotulo: string;
    tipos?: readonly BlockType[];
  }

  interface Props {
    anchor?: HTMLElement | null;
    left?: number;
    top?: number;
    armedType?: BlockType | null;
    onfigura?: (dados: OpcoesDeBloco) => void;
    onselect: (type: BlockType) => void;
    onclose: () => void;
  }

  let { anchor = null, left = undefined, top = undefined, armedType = null, onfigura, onselect, onclose }: Props = $props();

  const FAMILIAS: readonly FamiliaDef[] = [
    { id: 'todos', rotulo: 'Todos' },
    {
      id: 'texto',
      rotulo: 'Texto',
      tipos: ['titulo', 'texto', 'lista', 'citacao', 'caixa', 'indicador'],
    },
    {
      id: 'ciencia',
      rotulo: 'Ciência',
      tipos: ['equacao', 'codigo', 'tabela', 'grafos'],
    },
    {
      id: 'midia',
      rotulo: 'Mídia',
      tipos: ['figura', 'video', 'artigo', 'dinamico', 'vazado', 'comparacao', 'dispositivo'],
    },
    {
      id: '3d',
      rotulo: '3D',
      tipos: ['cena3d', 'objeto3d', 'formas', 'movimento'],
    },
    {
      id: 'aula',
      rotulo: 'Aula',
      tipos: ['atividade', 'timeline', 'relogio'],
    },
  ];

  const TODOS_OS_TIPOS: readonly BlockType[] = FAMILIAS.flatMap((familia) => familia.tipos ?? []).filter(
    (tipo) => tipo !== 'fonte' && TIPOS_INSERIVEIS.includes(tipo),
  );

  const MARGEM_VIEWPORT = 8;
  const FOLGA_ANCORA = 10;

  let busca = $state('');
  let familiaAtiva = $state<FamiliaId>('todos');
  let recentes = $state<BlockType[]>(lerRecentesBlocos());
  let paletteEl = $state<HTMLDivElement>();
  let buscaEl = $state<HTMLInputElement>();
  let posLeft = $state(16);
  let posTop = $state(16);

  /**
   * Encaixe na barra flutuante do palco: a paleta cola embaixo da barra com a
   * mesma largura, e as duas formam um cartão só (laterais retas, cantos
   * arredondados só no topo da barra e no pé da paleta). Só quando cabe abaixo
   * da barra e a barra é larga o bastante para a grade.
   */
  const LARGURA_MINIMA_ENCAIXE = 420;
  let encaixe = $state<{ barra: HTMLElement; rect: DOMRect; largura: number } | null>(null);

  function normalizarTexto(valor: string): string {
    return valor
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  const buscaNormalizada = $derived(normalizarTexto(busca));

  const tiposDaFamilia = $derived.by((): readonly BlockType[] => {
    if (buscaNormalizada || familiaAtiva === 'todos') return TODOS_OS_TIPOS;
    const familia = FAMILIAS.find((item) => item.id === familiaAtiva);
    return (familia?.tipos ?? []).filter((tipo) => tipo !== 'fonte' && TIPOS_INSERIVEIS.includes(tipo));
  });

  const itensFiltrados = $derived.by((): readonly BlockType[] => {
    if (!buscaNormalizada) return tiposDaFamilia;
    return TODOS_OS_TIPOS.filter((tipo) => {
      if (onfigura && tipo === 'figura' && 'tikz mermaid imagem'.includes(buscaNormalizada)) return true;
      const alvo = normalizarTexto(`${NOME_DO_TIPO[tipo]} ${DESCRICAO_DO_TIPO[tipo]} ${tipo}`);
      return alvo.includes(buscaNormalizada);
    });
  });

  const mostrarRecentes = $derived(!buscaNormalizada && familiaAtiva === 'todos' && recentes.length > 0);

  function atualizarPosicao() {
    if (typeof window === 'undefined') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const largura = paletteEl?.offsetWidth || 440;
    const altura = paletteEl?.offsetHeight || 460;

    let x = left ?? MARGEM_VIEWPORT;
    let y = top ?? MARGEM_VIEWPORT;

    if (anchor && left === undefined && top === undefined) {
      const rect = anchor.getBoundingClientRect();
      const barraPai = anchor.closest<HTMLElement>('.stage-floating-pill, .block-quick-pill');
      const vRect = barraPai ? barraPai.getBoundingClientRect() : rect;
      x = rect.left;
      const cabeAbaixo = vRect.bottom + FOLGA_ANCORA + altura <= vh - MARGEM_VIEWPORT;
      const cabeAcima = vRect.top - FOLGA_ANCORA - altura >= MARGEM_VIEWPORT;
      if (cabeAbaixo || !cabeAcima) {
        y = vRect.bottom + FOLGA_ANCORA;
      } else {
        y = vRect.top - FOLGA_ANCORA - altura;
      }
      const barraPalco = anchor.closest<HTMLElement>('.stage-floating-pill');
      const larguraEncaixe = vRect.width;
      if (barraPalco && cabeAbaixo && larguraEncaixe >= LARGURA_MINIMA_ENCAIXE) {
        // Sobrepõe 1px: a borda de cima da paleta cai sobre a borda de baixo da barra.
        posLeft = vRect.left;
        posTop = vRect.bottom - 1;
        encaixe = { barra: barraPalco, rect: vRect, largura: larguraEncaixe };
        return;
      }
    }

    encaixe = null;
    posLeft = Math.max(MARGEM_VIEWPORT, Math.min(x, vw - largura - MARGEM_VIEWPORT));
    posTop = Math.max(MARGEM_VIEWPORT, Math.min(y, vh - altura - MARGEM_VIEWPORT));
  }

  $effect(() => {
    const atual = encaixe;
    if (!atual) return;
    atual.barra.dataset.paletaEncaixada = 'abaixo';
    return () => {
      delete atual.barra.dataset.paletaEncaixada;
    };
  });

  $effect(() => {
    void anchor;
    void left;
    void top;
    void familiaAtiva;
    void busca;
    atualizarPosicao();
  });

  $effect(() => {
    buscaEl?.focus();
  });

  type Etapa = 'catalogo' | 'figura' | 'TikZ' | 'Mermaid';
  let etapa = $state<Etapa>('catalogo');
  let codigo = $state('');
  let erro = $state('');
  let campo = $state<HTMLTextAreaElement>();
  let primeiraOpcao = $state<HTMLButtonElement>();

  async function abrirEtapa(proxima: Etapa) {
    etapa = proxima;
    codigo = '';
    erro = '';
    await tick();
    atualizarPosicao();
    (campo ?? primeiraOpcao ?? buscaEl)?.focus();
  }

  function voltar() {
    if (etapa === 'catalogo') onclose();
    else void abrirEtapa(etapa === 'figura' ? 'catalogo' : 'figura');
  }

  function inserirCodigo(event: SubmitEvent) {
    event.preventDefault();
    const tikz = etapa === 'TikZ' ? prepararTikzColado(codigo) : null;
    const dados = tikz ? { tikz: tikz.tikz, tikzBibliotecas: tikz.bibliotecas } :
      etapa === 'Mermaid' ? prepararMermaidColado(codigo) : null;
    if (!dados || (tikz && tikz.tikz.length > 50000)) {
      erro = 'Cole um desenho com até 50 mil caracteres.';
      return;
    }
    onfigura?.(dados);
  }

  function selecionar(tipo: BlockType) {
    if (tipo === 'figura' && onfigura) {
      void abrirEtapa(buscaNormalizada === 'tikz' ? 'TikZ' : buscaNormalizada === 'mermaid' ? 'Mermaid' : 'figura');
      return;
    }
    recentes = registrarRecenteBloco(tipo);
    onselect(tipo);
  }

  function handleWindowPointerDown(event: PointerEvent) {
    const alvo = event.target as Node | null;
    if (!alvo) return;
    if (paletteEl?.contains(alvo)) return;
    if (anchor?.contains(alvo)) return;
    onclose();
  }

  function handleWindowKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      voltar();
    }
  }

  function handleBuscaKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      const primeiro = itensFiltrados[0];
      if (!primeiro) return;
      event.preventDefault();
      event.stopPropagation();
      selecionar(primeiro);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onclose();
    }
  }
</script>

<svelte:window onpointerdown={handleWindowPointerDown} onkeydown={handleWindowKeyDown} onresize={atualizarPosicao} />

<!-- svelte-ignore a11y_click_events_have_key_events -->
<div
  bind:this={paletteEl}
  class="block-catalog-palette"
  class:encaixe-abaixo={encaixe !== null}
  style:width={encaixe ? `${encaixe.largura}px` : undefined}
  role="dialog"
  tabindex="-1"
  aria-label="Catálogo de blocos"
  onkeydown={handleWindowKeyDown}
  style:left={`${posLeft}px`}
  style:top={`${posTop}px`}
  onpointerdown={(event) => event.stopPropagation()}
  onclick={(event) => event.stopPropagation()}
>
  {#if etapa !== 'catalogo'}
    <div class="origem-figura">
      <button type="button" class="voltar" onclick={voltar}>← {etapa === 'figura' ? 'Todos os blocos' : 'Figura'}</button>
      {#if etapa === 'figura'}
        <strong>Inserir figura</strong>
        <button type="button" class="palette-card" bind:this={primeiraOpcao} onclick={() => onselect('figura')}>
          <IconeBloco tipo="figura" /><span>Imagem</span>
        </button>
        {#each ['TikZ', 'Mermaid'] as formato}
          <button type="button" class="palette-card" onclick={() => abrirEtapa(formato === 'TikZ' ? 'TikZ' : 'Mermaid')}>
            <IconeBloco tipo={formato === 'TikZ' ? 'figura-tikz' : 'figura-mermaid'} />
            <span class="palette-card-text"><b>{formato}</b><span class="palette-card-desc">Colar código do desenho</span></span>
          </button>
        {/each}
      {:else}
        <form onsubmit={inserirCodigo}>
          <label for="codigo-figura">Código {etapa}</label>
          <textarea id="codigo-figura" bind:this={campo} bind:value={codigo} spellcheck="false"
            placeholder={etapa === 'TikZ' ? 'Cole o ambiente tikzpicture ou os comandos TikZ' : 'Cole o diagrama Mermaid'}
            oninput={() => erro = ''}></textarea>
          {#if erro}<small role="alert">{erro}</small>{/if}
          <button type="submit" class="is-primary" disabled={!codigo.trim()}>Inserir figura</button>
        </form>
      {/if}
    </div>
  {:else}
  <div class="palette-search">
    <span class="palette-search-icon" aria-hidden="true">
      <Icon name="search" strokeWidth={1.7} />
    </span>
    <input
      bind:this={buscaEl}
      bind:value={busca}
      type="text"
      class="palette-search-input"
      placeholder="Buscar bloco (ex: equação, vídeo, 3D)..."
      aria-label="Buscar bloco"
      onkeydown={handleBuscaKeyDown}
    />
    {#if busca}
      <button
        type="button"
        class="palette-clear-btn"
        aria-label="Limpar busca"
        onclick={() => {
          busca = '';
          buscaEl?.focus();
        }}
      >
        <Icon name="close" strokeWidth={1.8} />
      </button>
    {/if}
  </div>

  <div class="palette-tabs" role="tablist" aria-label="Famílias de blocos">
    {#each FAMILIAS as familia (familia.id)}
      {@const ativa = !buscaNormalizada && familiaAtiva === familia.id}
      <button
        type="button"
        role="tab"
        class="palette-tab"
        class:is-active={ativa}
        aria-selected={ativa}
        onclick={() => {
          busca = '';
          familiaAtiva = familia.id;
        }}
      >
        {familia.rotulo}
      </button>
    {/each}
  </div>

  <div class="palette-body">
    {#if mostrarRecentes}
      <section class="palette-section" aria-label="Blocos recentes">
        <h3 class="palette-section-title">Recentes</h3>
        <div class="palette-grid">
          {#each encaixe ? recentes.slice(0, 3) : recentes as tipo (`recente-${tipo}`)}
            <button
              type="button"
              class="palette-card"
              class:is-armed={armedType === tipo}
              aria-pressed={armedType === tipo}
              onclick={() => selecionar(tipo)}
            >
              <span class="palette-card-icon" aria-hidden="true">
                <IconeBloco {tipo} />
              </span>
              <span class="palette-card-text">
                <span class="palette-card-name">{NOME_DO_TIPO[tipo]}{#if onfigura && tipo === 'figura'} <Icon name="chevron-right" />{/if}</span>
                <span class="palette-card-desc">{onfigura && tipo === 'figura' ? 'Imagem, TikZ, Mermaid' : DESCRICAO_DO_TIPO[tipo]}</span>
              </span>
            </button>
          {/each}
        </div>
      </section>
    {/if}

    <section class="palette-section" aria-label="Lista de blocos">
      {#if mostrarRecentes}
        <h3 class="palette-section-title">Todos os blocos</h3>
      {/if}

      {#if itensFiltrados.length > 0}
        <div class="palette-grid">
          {#each itensFiltrados as tipo (tipo)}
            <button
              type="button"
              class="palette-card"
              class:is-armed={armedType === tipo}
              aria-pressed={armedType === tipo}
              onclick={() => selecionar(tipo)}
            >
              <span class="palette-card-icon" aria-hidden="true">
                <IconeBloco {tipo} />
              </span>
              <span class="palette-card-text">
                <span class="palette-card-name">{NOME_DO_TIPO[tipo]}{#if onfigura && tipo === 'figura'} <Icon name="chevron-right" />{/if}</span>
                <span class="palette-card-desc">{onfigura && tipo === 'figura' ? 'Imagem, TikZ, Mermaid' : DESCRICAO_DO_TIPO[tipo]}</span>
              </span>
            </button>
          {/each}
        </div>
      {:else}
        <p class="palette-empty">Nenhum bloco encontrado para "{busca.trim()}".</p>
      {/if}
    </section>
  </div>
  {/if}
</div>

{#if encaixe}
  <!-- Apaga a borda de cima da paleta sob a barra: a junção some. -->
  <div
    class="palette-encaixe-junta"
    aria-hidden="true"
    style:left={`${encaixe.rect.left + 1}px`}
    style:top={`${encaixe.rect.bottom - 1}px`}
    style:width={`${encaixe.rect.width - 2}px`}
  ></div>
{/if}

<style>
  .origem-figura, .origem-figura form {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .origem-figura { padding: 14px; overflow: auto; }
  .origem-figura .voltar {
    display: flex; justify-content: flex-start; text-align: left;
    border: 0; min-height: 28px; padding: 0; background: transparent; color: var(--accent);
  }
  .origem-figura .palette-card { align-items: center; }
  .origem-figura .palette-card :global(svg) { width: 24px; height: 24px; flex: none; }
  .palette-card-name :global(svg) { width: 14px; height: 14px; vertical-align: middle; }
  .origem-figura .palette-card > span { flex: 1; text-align: left; }
  .origem-figura textarea {
    box-sizing: border-box; width: 100%; min-height: min(220px, 32vh);
    font: 14px/1.5 monospace; padding: 10px; resize: vertical;
  }

  .block-catalog-palette {
    position: fixed;
    z-index: var(--layer-menu);
    pointer-events: auto;
    width: min(440px, calc(100vw - 16px));
    max-height: min(520px, calc(100vh - 16px));
    display: flex;
    flex-direction: column;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-elevated);
    overflow: hidden;
    font-family: var(--font-ui);
  }

  /* Encaixada na barra do palco (ver `encaixe`): mesma construção do menu Arquivo. */
  .block-catalog-palette.encaixe-abaixo {
    --cor-encaixe: #edeef0;
    max-width: none;
    border-top-left-radius: 0;
    border-top-right-radius: 0;
    /* Sombra só para baixo e para os lados: não escurece a junção com a barra. */
    box-shadow: 0 24px 32px -16px rgb(0 0 0 / 18%);
  }
  .block-catalog-palette.encaixe-abaixo .palette-search,
  .block-catalog-palette.encaixe-abaixo .palette-tabs {
    background: var(--cor-encaixe);
  }
  .block-catalog-palette.encaixe-abaixo .palette-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  :global(.slide-frame .stage-floating-pill[data-paleta-encaixada]) {
    border-color: var(--line);
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
    background: #edeef0;
  }
  .palette-encaixe-junta {
    --cor-encaixe: #edeef0;
    position: fixed;
    z-index: calc(var(--layer-menu) + 1);
    pointer-events: none;
    height: 1px;
    background: var(--cor-encaixe);
  }
  :global(html[data-theme='dark']) .block-catalog-palette.encaixe-abaixo,
  :global(html[data-theme='dark']) .palette-encaixe-junta {
    --cor-encaixe: var(--panel);
  }
  :global(html[data-theme='dark'] .slide-frame .stage-floating-pill[data-paleta-encaixada]) {
    background: var(--panel);
  }

  .palette-search {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    border-bottom: 1px solid var(--line-soft);
    background: var(--surface-sunken);
  }

  .palette-search-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--muted);
    flex-shrink: 0;
  }

  .palette-search-icon :global(svg) {
    width: 15px;
    height: 15px;
  }

  .palette-search-input {
    flex: 1;
    min-width: 0;
    border: 0;
    background: transparent;
    color: var(--ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-md);
    line-height: 1.4;
    padding: 2px 0;
    outline: none;
  }

  .palette-search-input::placeholder {
    color: var(--muted);
  }

  .palette-clear-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    flex-shrink: 0;
    transition:
      background var(--motion-fast) var(--motion-ease),
      color var(--motion-fast) var(--motion-ease);
  }

  .palette-clear-btn:hover {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .palette-clear-btn :global(svg) {
    width: 13px;
    height: 13px;
  }

  .palette-tabs {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--line-soft);
    overflow-x: auto;
    scrollbar-width: none;
  }

  .palette-tabs::-webkit-scrollbar {
    display: none;
  }

  .palette-tab {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 0;
    padding: 4px 10px;
    border: 1px solid transparent;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background var(--motion-fast) var(--motion-ease),
      color var(--motion-fast) var(--motion-ease),
      border-color var(--motion-fast) var(--motion-ease);
  }

  .palette-tab:hover {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .palette-tab.is-active {
    background: var(--selected);
    color: var(--accent-ink);
    border-color: var(--accent-300);
  }

  .palette-tab:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .palette-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .palette-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .palette-section-title {
    margin: 0;
    padding: 0 2px;
    font-size: var(--font-size-2xs);
    font-weight: 600;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    color: var(--muted);
  }

  .palette-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }

  .palette-card {
    display: flex;
    align-items: flex-start;
    justify-content: flex-start;
    text-align: left;
    gap: 8px;
    width: 100%;
    min-height: 0;
    padding: 8px 9px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--panel);
    color: var(--ink);
    cursor: pointer;
    transition:
      background var(--motion-fast) var(--motion-ease),
      border-color var(--motion-fast) var(--motion-ease),
      box-shadow var(--motion-fast) var(--motion-ease);
  }

  .palette-card:hover {
    background: var(--surface-hover);
    border-color: var(--line-strong);
  }

  .palette-card.is-armed {
    background: var(--selected);
    border-color: var(--accent);
    box-shadow: var(--shadow-tile);
  }

  .palette-card:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .palette-card-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
    color: var(--ink);
    flex-shrink: 0;
    margin-top: 1px;
  }

  .palette-card.is-armed .palette-card-icon {
    background: var(--accent-soft);
  }

  .palette-card-icon :global(svg) {
    width: 20px;
    height: 20px;
  }

  .palette-card-text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    text-align: left;
  }

  .palette-card-name {
    font-size: var(--font-size-sm);
    font-weight: 600;
    line-height: 1.25;
    color: var(--ink);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .palette-card-desc {
    font-size: var(--font-size-2xs);
    line-height: 1.3;
    color: var(--muted);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .palette-empty {
    margin: 16px 4px;
    text-align: center;
    font-size: var(--font-size-sm);
    color: var(--muted);
  }
</style>
