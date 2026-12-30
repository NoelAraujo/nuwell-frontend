<script lang="ts">
  import { untrack } from 'svelte';
  import type { Block } from '../types.ts';
  import { NOME_DO_TIPO } from '../deck/catalogo.ts';
  import { editor } from '../state/editor.svelte';
  import { slideNotes } from '../state/slideNotes.svelte';
  import { idioma } from '../state/idioma.svelte';
  import { accent } from '../state/accent.svelte';
  import { estadoResolucao } from '../state/editorResolucao.svelte';
  import { analisarExpressao, type PlotCandidate } from '../block-studio/equacao/graficos/index';
  import { equacoesParaUnir } from '../deck/unirEquacoes';
  import {
    LINGUAGENS_CONHECIDAS,
    LINGUAGENS_DE_DESTAQUE,
    LINGUAGENS_LOCAIS,
    LINGUAGENS_REMOTAS,
  } from '../blocos/codigo/linguagens';
  import { equationLatex } from '../math/equationLatex';
  import { palette } from '../block-studio/cores';
  import { lerCorHarmonica } from '../coresHarmonicas';
  import IconeBloco from '../estrutura/IconeBloco.svelte';
  import Icon from './Icon.svelte';
  import { candidatoGrafo } from '../deck/acoesGrafo';
  import BlockQuickPopovers, { type QuickPopoverKind } from './BlockQuickPopovers.svelte';
  import './block-tools.css';

  interface Props {
    block: Block;
    nearTop?: boolean;
    nearRight?: boolean;
    cuttingAxis?: 'vertical' | 'horizontal' | null;
    paletteOpen?: boolean;
    editing?: boolean;
    ontrocartipo?: (anchor: HTMLElement) => void;
    ondividir: (eixo: 'vertical' | 'horizontal') => void;
    onpin: () => void;
    onconfigurar: () => void;
    onduplicar: () => void;
    onexcluir: () => void;
    onedit?: () => void;
    oncancel?: () => void;
  }

  let {
    block,
    nearTop = false,
    nearRight = false,
    cuttingAxis = null,
    paletteOpen = false,
    editing = false,
    ontrocartipo,
    ondividir,
    onpin,
    onconfigurar,
    onduplicar,
    onexcluir,
    onedit,
    oncancel,
  }: Props = $props();

  /** Blocos cuja cor de conteúdo é editada no próprio estúdio, não no popover genérico. */
  const TIPOS_SEM_POPOVER_DE_COR = new Set<Block['type']>(['codigo', 'figura', 'video', 'objeto3d', 'dispositivo']);

  let tipoBtnEl = $state<HTMLButtonElement>();
  let popoverAtivo = $state<QuickPopoverKind | null>(null);
  let popoverAnchor = $state<HTMLElement | null>(null);

  const grafo = $derived(candidatoGrafo(block));
  const label = (pt: string, en: string) => (idioma.atual === 'pt-BR' ? pt : en);

  const nomeTipo = $derived(NOME_DO_TIPO[block.type] ?? block.type);
  const pinned = $derived(Boolean(block.pinned));
  const qtdNotasMaterial = $derived(
    (editor.slide.material ?? []).filter((item) => item.blockId === block.id).length,
  );
  const isCutting = $derived(cuttingAxis !== null);
  const aceitaCor = $derived(!TIPOS_SEM_POPOVER_DE_COR.has(block.type));
  const isOpen = $derived(paletteOpen || popoverAtivo !== null || editing);

  function resolverCorPreview(raw?: string): string | null {
    if (!raw) return null;
    const vinculo = lerCorHarmonica(raw);
    return vinculo ? (palette(vinculo.tipo)[vinculo.indice]?.color ?? raw) : raw;
  }

  const corFundoAtualPreview = $derived.by(() => {
    void accent.value;
    return resolverCorPreview(block.aparencia?.corFundo);
  });

  const corTextoAtualPreview = $derived.by(() => {
    void accent.value;
    return resolverCorPreview(block.aparencia?.corTexto);
  });

  const escalaImagemAtual = $derived(block.type === 'figura' ? Math.round((block.data.escalaImagem ?? 1) * 100) : 100);

  const linguagemPersonalizada = $derived(
    block.type === 'codigo' && block.data.linguagem && !LINGUAGENS_CONHECIDAS.has(block.data.linguagem.toLowerCase())
      ? block.data.linguagem
      : '',
  );

  function alterarLinguagem(linguagem: string) {
    if (block.type !== 'codigo') return;
    editor.updateBlockContent(editor.slide.id, block.id, {
      ...block.data,
      linguagem: linguagem === 'plaintext' ? '' : linguagem,
    });
  }

  const equacoesVizinhas = $derived(block.type === 'equacao' ? equacoesParaUnir(editor.slide, block.id) : []);

  const latexDoBloco = $derived(block.type === 'equacao' ? equationLatex(block.data) : '');
  let ferramentasResolviveis = $state<PlotCandidate[]>([]);
  $effect(() => {
    const fonte = latexDoBloco;
    ferramentasResolviveis = [];
    if (!fonte.trim()) return;
    let cancelado = false;
    void analisarExpressao(fonte).then(
      (analise) => {
        if (!cancelado) ferramentasResolviveis = analise.candidates.filter((c) => c.kind === 'tool');
      },
      () => {
        /* sem motor: o botão simplesmente não aparece */
      },
    );
    return () => {
      cancelado = true;
    };
  });

  const temContexto = $derived(
    block.type === 'grafos' ||
      block.type === 'codigo' ||
      aceitaCor ||
      block.type === 'figura' ||
      ferramentasResolviveis.length > 0 ||
      equacoesVizinhas.length > 0,
  );

  let ultimoBlocoId = '';
  $effect(() => {
    const id = block.id;
    const emEdicao = editing;
    untrack(() => {
      if (id !== ultimoBlocoId || emEdicao) {
        ultimoBlocoId = id;
        popoverAtivo = null;
        popoverAnchor = null;
      }
    });
  });

  function fecharPopover() {
    popoverAtivo = null;
    popoverAnchor = null;
  }

  function alternarPopover(kind: QuickPopoverKind, anchor: HTMLElement) {
    if (popoverAtivo === kind) {
      fecharPopover();
      return;
    }
    popoverAtivo = kind;
    popoverAnchor = anchor;
  }

  function pararAcao(e: PointerEvent) {
    e.stopPropagation();
  }

  function handleTrocarTipo(e: MouseEvent) {
    e.stopPropagation();
    fecharPopover();
    if (ontrocartipo && tipoBtnEl) {
      ontrocartipo(tipoBtnEl);
    }
  }

  function handleAlternarResolver(e: MouseEvent) {
    e.stopPropagation();
    if (ferramentasResolviveis.length === 1) {
      fecharPopover();
      estadoResolucao.abrir(ferramentasResolviveis[0]!, latexDoBloco);
      return;
    }
    alternarPopover('resolver', e.currentTarget as HTMLElement);
  }

  function handleDividir(e: MouseEvent, eixo: 'vertical' | 'horizontal') {
    e.stopPropagation();
    fecharPopover();
    ondividir(eixo);
  }

  function handlePin(e: MouseEvent) {
    e.stopPropagation();
    fecharPopover();
    onpin();
  }

  function handleComentar(e: MouseEvent) {
    e.stopPropagation();
    fecharPopover();
    slideNotes.openForBlock(block.id);
  }

  function handleConfigurar(e: MouseEvent) {
    e.stopPropagation();
    fecharPopover();
    onconfigurar();
  }

  function handleDuplicar(e: MouseEvent) {
    e.stopPropagation();
    fecharPopover();
    onduplicar();
  }

  function handleExcluir(e: MouseEvent) {
    e.stopPropagation();
    fecharPopover();
    onexcluir();
  }

  function handleConcluir(e: MouseEvent) {
    e.stopPropagation();
    onedit?.();
  }

  function handleCancelar(e: MouseEvent) {
    e.stopPropagation();
    oncancel?.();
  }
</script>

<div
  class="block-quick-pill"
  class:is-near-top={nearTop}
  class:is-near-right={nearRight}
  class:is-cutting={isCutting}
  class:is-open={isOpen}
  role="toolbar"
  aria-label={label(`Ações do bloco ${nomeTipo}`, `${nomeTipo} block actions`)}
>
  <span class="pill-grip" title={label('Arrastar bloco', 'Drag block')} aria-hidden="true">
    <svg class="grip-svg" viewBox="0 0 11 14" width="11" height="14" fill="currentColor" aria-hidden="true">
      <circle cx="3.25" cy="3" r="1.15" />
      <circle cx="7.75" cy="3" r="1.15" />
      <circle cx="3.25" cy="7" r="1.15" />
      <circle cx="7.75" cy="7" r="1.15" />
      <circle cx="3.25" cy="11" r="1.15" />
      <circle cx="7.75" cy="11" r="1.15" />
    </svg>
  </span>

  {#if editing}
    <span class="pill-type pill-type-static">
      <span class="pill-type-icon" aria-hidden="true">
        <IconeBloco tipo={block.type} />
      </span>
      <span class="pill-type-label">{nomeTipo}</span>
    </span>

    <span class="pill-sep" aria-hidden="true"></span>

    <button type="button" class="pill-action-btn pill-btn-primary" onpointerdown={pararAcao} onclick={handleConcluir}>
      <Icon name="check" strokeWidth={1.8} />
      <span>{label('Concluir', 'Done')}</span>
    </button>

    <button type="button" class="pill-action-btn" onpointerdown={pararAcao} onclick={handleCancelar}>
      <Icon name="close" strokeWidth={1.8} />
      <span>{label('Cancelar', 'Cancel')}</span>
    </button>
  {:else}
    <button
      bind:this={tipoBtnEl}
      type="button"
      class="pill-type"
      class:is-open={paletteOpen}
      disabled={!ontrocartipo}
      title={ontrocartipo ? label(`Trocar tipo (${nomeTipo})`, `Change type (${nomeTipo})`) : nomeTipo}
      aria-haspopup={ontrocartipo ? 'dialog' : undefined}
      aria-expanded={ontrocartipo ? paletteOpen : undefined}
      onpointerdown={pararAcao}
      onclick={handleTrocarTipo}
    >
      <span class="pill-type-icon" aria-hidden="true">
        <IconeBloco tipo={block.type} />
      </span>
      <span class="pill-type-label">{nomeTipo}</span>
      {#if ontrocartipo}
        <span class="pill-chevron" class:is-rotated={paletteOpen} aria-hidden="true">
          <Icon name="down" strokeWidth={1.8} />
        </span>
      {/if}
    </button>

    {#if temContexto}
      <span class="pill-sep" aria-hidden="true"></span>

      {#if block.type === 'codigo'}
        <label class="pill-select-wrap">
          <select
            class="pill-select"
            aria-label={label('Linguagem do código', 'Code language')}
            value={block.data.linguagem || 'plaintext'}
            onpointerdown={pararAcao}
            onclick={(e) => e.stopPropagation()}
            onchange={(evento) => alterarLinguagem(evento.currentTarget.value)}
          >
            <optgroup label={label('Execução local', 'Local execution')}>
              {#each LINGUAGENS_LOCAIS as [valor, nome] (valor)}
                <option value={valor}>{nome}</option>
              {/each}
            </optgroup>
            <optgroup label={label('Execução remota', 'Remote execution')}>
              {#each LINGUAGENS_REMOTAS as [valor, nome] (valor)}
                <option value={valor}>{nome}</option>
              {/each}
            </optgroup>
            <optgroup label={label('Destaque de sintaxe', 'Syntax highlighting')}>
              {#each LINGUAGENS_DE_DESTAQUE as [valor, nome] (valor)}
                <option value={valor}>{nome}</option>
              {/each}
            </optgroup>
            {#if linguagemPersonalizada}
              <option value={linguagemPersonalizada}>{linguagemPersonalizada}</option>
            {/if}
          </select>
        </label>

        <button
          type="button"
          class="pill-action-btn"
          class:is-active={popoverAtivo === 'tema'}
          aria-haspopup="menu"
          aria-expanded={popoverAtivo === 'tema'}
          aria-pressed={popoverAtivo === 'tema'}
          onpointerdown={pararAcao}
          onclick={(e) => {
            e.stopPropagation();
            alternarPopover('tema', e.currentTarget);
          }}
        >
          <Icon name="palette" strokeWidth={1.65} />
          <span>{label('Tema', 'Theme')}</span>
        </button>
      {/if}

      {#if aceitaCor}
        <button
          type="button"
          class="pill-action-btn"
          class:is-active={popoverAtivo === 'cor'}
          aria-haspopup="dialog"
          aria-expanded={popoverAtivo === 'cor'}
          aria-pressed={popoverAtivo === 'cor'}
          onpointerdown={pararAcao}
          onclick={(e) => {
            e.stopPropagation();
            alternarPopover('cor', e.currentTarget);
          }}
        >
          <span
            class="block-tools-color-dot"
            class:is-empty={!corFundoAtualPreview && !corTextoAtualPreview}
            style:background={corFundoAtualPreview ?? corTextoAtualPreview ?? undefined}
            aria-hidden="true"
          ></span>
          <span>{label('Cor', 'Color')}</span>
        </button>
      {/if}

      {#if block.type === 'figura'}
        <button
          type="button"
          class="pill-action-btn"
          class:is-active={popoverAtivo === 'tamanho'}
          title={label('Tamanho base da imagem', 'Image base size')}
          aria-haspopup="dialog"
          aria-expanded={popoverAtivo === 'tamanho'}
          aria-pressed={popoverAtivo === 'tamanho'}
          onpointerdown={pararAcao}
          onclick={(e) => {
            e.stopPropagation();
            alternarPopover('tamanho', e.currentTarget);
          }}
        >
          <Icon name="slide-size" strokeWidth={1.65} />
          <span class="pill-numeric">{escalaImagemAtual}%</span>
        </button>
      {/if}

      {#if grafo && (grafo.vertices.length >= 2 || grafo.figuraTikz)}
        {#if block.type === 'figura'}
          {@const sugerido = grafo.pesos && !grafo.arestas.some((a) => a.peso < 0) ? 'Dijkstra' : 'BFS'}
          <button
            type="button"
            class="pill-action-btn"
            onpointerdown={pararAcao}
            title={label('Converter e demonstrar ', 'Convert and demonstrate ') +
              sugerido +
              ' · ' +
              grafo.origem +
              ' → ' +
              grafo.destino}
            onclick={(e) => {
              e.stopPropagation();
              if (grafo) editor.acaoGrafo(block.id, sugerido, grafo.origem, grafo.destino);
              fecharPopover();
            }}
          >
            <Icon name="play" strokeWidth={1.65} />
            <span>{sugerido} · {grafo.origem} → {grafo.destino}</span>
          </button>
        {/if}
        <button
          type="button"
          class="pill-action-btn"
          class:is-active={popoverAtivo === 'grafo'}
          aria-haspopup="dialog"
          aria-expanded={popoverAtivo === 'grafo'}
          onpointerdown={pararAcao}
          onclick={(e) => {
            e.stopPropagation();
            alternarPopover('grafo', e.currentTarget);
          }}
        >
          <Icon name="down" strokeWidth={1.65} />
          <span>
            {block.type === 'figura'
              ? label('Transformar em grafo', 'Convert to graph')
              : label('Ações do grafo', 'Graph actions')}
          </span>
        </button>
      {/if}

      {#if ferramentasResolviveis.length}
        <button
          type="button"
          class="pill-action-btn"
          class:is-active={popoverAtivo === 'resolver'}
          data-block-resolver
          aria-haspopup={ferramentasResolviveis.length > 1 ? 'menu' : 'dialog'}
          aria-expanded={ferramentasResolviveis.length > 1 ? popoverAtivo === 'resolver' : undefined}
          onpointerdown={pararAcao}
          onclick={handleAlternarResolver}
        >
          <Icon name="calculator" strokeWidth={1.65} />
          <span>{label('Calcular', 'Calculate')}</span>
        </button>
      {/if}

      {#if equacoesVizinhas.length}
        <button
          type="button"
          class="pill-action-btn"
          class:is-active={popoverAtivo === 'unir'}
          title={label('Unir equações', 'Merge equations')}
          aria-haspopup="menu"
          aria-expanded={popoverAtivo === 'unir'}
          onpointerdown={pararAcao}
          onclick={(e) => {
            e.stopPropagation();
            alternarPopover('unir', e.currentTarget);
          }}
        >
          <Icon name="layers" strokeWidth={1.65} />
          <span>{label('Unir', 'Merge')}</span>
        </button>
      {/if}
    {/if}

    <span class="pill-sep" aria-hidden="true"></span>

    <button
      type="button"
      class="pill-icon-btn"
      class:is-active={cuttingAxis === 'vertical'}
      title={label('Dividir verticalmente', 'Split vertically')}
      aria-label={label('Dividir verticalmente', 'Split vertically')}
      aria-pressed={cuttingAxis === 'vertical'}
      onpointerdown={pararAcao}
      onclick={(e) => handleDividir(e, 'vertical')}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.65"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
        <line x1="12" y1="4.5" x2="12" y2="19.5" />
      </svg>
    </button>

    <button
      type="button"
      class="pill-icon-btn"
      class:is-active={cuttingAxis === 'horizontal'}
      title={label('Dividir horizontalmente', 'Split horizontally')}
      aria-label={label('Dividir horizontalmente', 'Split horizontally')}
      aria-pressed={cuttingAxis === 'horizontal'}
      onpointerdown={pararAcao}
      onclick={(e) => handleDividir(e, 'horizontal')}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.65"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
        <line x1="3.5" y1="12" x2="20.5" y2="12" />
      </svg>
    </button>

    <button
      type="button"
      class="pill-icon-btn"
      class:is-pinned={pinned}
      title={pinned
        ? label('Desafixar bloco', 'Unpin block')
        : label('Fixar livre (ignorar Alt+L)', 'Pin free (ignore Alt+L)')}
      aria-label={pinned ? label('Desafixar bloco', 'Unpin block') : label('Fixar livre', 'Pin free')}
      aria-pressed={pinned}
      onpointerdown={pararAcao}
      onclick={handlePin}
    >
      <Icon name="pin" strokeWidth={1.65} />
    </button>

    <span class="pill-sep" aria-hidden="true"></span>

    <button
      type="button"
      class="pill-action-btn pill-btn-comment"
      class:has-notes={qtdNotasMaterial > 0}
      title={label(
        'Adicionar ou editar comentário deste bloco (Material do aluno)',
        'Add or edit note for this block (Student material)',
      )}
      onpointerdown={pararAcao}
      onclick={handleComentar}
    >
      <Icon name="comment" strokeWidth={1.65} />
      <span>
        {qtdNotasMaterial > 0
          ? label(`Nota (${qtdNotasMaterial})`, `Note (${qtdNotasMaterial})`)
          : label('Comentar', 'Comment')}
      </span>
    </button>

    <button
      type="button"
      class="pill-icon-btn"
      title={label('Configurar bloco', 'Configure block')}
      aria-label={label('Configurar bloco', 'Configure block')}
      aria-haspopup="dialog"
      onpointerdown={pararAcao}
      onclick={handleConfigurar}
    >
      <Icon name="settings" strokeWidth={1.65} />
    </button>

    <button
      type="button"
      class="pill-icon-btn"
      title={label('Duplicar bloco', 'Duplicate block')}
      aria-label={label('Duplicar bloco', 'Duplicate block')}
      onpointerdown={pararAcao}
      onclick={handleDuplicar}
    >
      <Icon name="copy" strokeWidth={1.65} />
    </button>

    <button
      type="button"
      class="pill-icon-btn pill-btn-danger"
      title={label('Excluir bloco', 'Delete block')}
      aria-label={label('Excluir bloco', 'Delete block')}
      onpointerdown={pararAcao}
      onclick={handleExcluir}
    >
      <Icon name="close" strokeWidth={1.8} />
    </button>
  {/if}
</div>

{#if popoverAtivo && popoverAnchor && !editing}
  <BlockQuickPopovers
    {block}
    kind={popoverAtivo}
    anchorBtn={popoverAnchor}
    {ferramentasResolviveis}
    {equacoesVizinhas}
    {latexDoBloco}
    onclose={fecharPopover}
  />
{/if}

<style>
  .block-quick-pill {
    position: absolute;
    bottom: calc(100% + 6px);
    left: 0;
    z-index: var(--layer-slide-chrome);
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 4px 6px;
    width: max-content;
    white-space: nowrap;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: var(--radius-xs);
    box-shadow: var(--shadow-control);
    font-family: var(--font-ui);
    font-size: 13px;
    line-height: 1.2;
    user-select: none;
    cursor: grab;
    transition:
      opacity 140ms var(--motion-ease, ease) 280ms,
      transform 140ms var(--motion-ease, ease) 280ms,
      visibility 0s linear 420ms;
  }

  /* Tela estreita: a barra quebra em linhas em vez de sair da janela. */
  @media (max-width: 560px) {
    .block-quick-pill {
      flex-wrap: wrap;
      max-width: calc(100vw - 96px);
    }
  }

  .block-quick-pill:active {
    cursor: grabbing;
  }

  /* Ponte invisível de 12px entre o bloco e a pílula para evitar fuga do hover. */
  .block-quick-pill::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: 100%;
    height: 12px;
  }

  .block-quick-pill.is-near-top {
    top: calc(100% + 6px);
    bottom: auto;
  }

  .block-quick-pill.is-near-top::after {
    top: auto;
    bottom: 100%;
  }

  .block-quick-pill.is-near-right {
    left: auto;
    right: 0;
  }

  .block-quick-pill:hover,
  .block-quick-pill:focus-within,
  .block-quick-pill.is-cutting,
  .block-quick-pill.is-open {
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
    transition:
      opacity 120ms var(--motion-ease, ease) 0ms,
      transform 120ms var(--motion-ease, ease) 0ms,
      visibility 0s linear 0ms;
  }

  .pill-grip {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0 3px 0 4px;
    color: var(--muted);
    flex-shrink: 0;
    transition: color var(--motion-fast, 120ms) var(--motion-ease, ease);
  }

  .block-quick-pill:hover .pill-grip {
    color: var(--ink);
  }

  .grip-svg {
    width: 11px;
    height: 14px;
    flex: 0 0 11px;
    display: block;
  }

  .pill-type {
    display: inline-flex;
    align-items: center;
    justify-content: flex-start;
    text-align: left;
    gap: 6px;
    height: 32px;
    min-height: 32px;
    margin: 0;
    padding: 0 9px;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--ink);
    font-family: inherit;
    font-size: 13px;
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
    flex-shrink: 0;
    cursor: pointer;
    transition:
      background-color var(--motion-fast, 120ms) var(--motion-ease, ease),
      color var(--motion-fast, 120ms) var(--motion-ease, ease);
  }

  .pill-type-static {
    cursor: grab;
  }

  .pill-type:hover:not(:disabled):not(.pill-type-static),
  .pill-type.is-open:not(:disabled) {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .pill-type:focus-visible,
  .pill-action-btn:focus-visible,
  .pill-icon-btn:focus-visible,
  .pill-select:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .pill-type:disabled {
    opacity: 1;
    cursor: grab;
  }

  .pill-type-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .pill-type-icon :global(svg) {
    width: 16px;
    height: 16px;
    flex: 0 0 16px;
    display: block;
  }

  .pill-type-label {
    white-space: nowrap;
    text-align: left;
  }

  .pill-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--muted);
    transition:
      transform var(--motion-fast, 120ms) var(--motion-ease, ease),
      color var(--motion-fast, 120ms) var(--motion-ease, ease);
  }

  .pill-type:hover:not(:disabled) .pill-chevron,
  .pill-type.is-open .pill-chevron {
    color: var(--ink);
  }

  .pill-chevron.is-rotated {
    transform: rotate(180deg);
  }

  .pill-chevron :global(svg) {
    width: 14px;
    height: 14px;
    flex: 0 0 14px;
  }

  .pill-sep {
    width: 1px;
    height: 18px;
    margin: 0 3px;
    background: var(--line-mid);
    flex: 0 0 1px;
  }

  .pill-select-wrap {
    display: inline-flex;
    align-items: center;
    margin: 0;
    flex-shrink: 0;
  }

  .pill-select {
    width: auto;
    max-width: 140px;
    height: 30px;
    min-height: 30px;
    margin: 0;
    padding: 0 26px 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-xs);
    background-color: var(--surface-sunken, var(--panel));
    color: var(--ink);
    font-family: inherit;
    font-size: 13px;
    line-height: 1.2;
    cursor: pointer;
    transition:
      border-color var(--motion-fast, 120ms) var(--motion-ease, ease),
      background-color var(--motion-fast, 120ms) var(--motion-ease, ease);
  }

  .pill-select:hover {
    border-color: var(--accent);
    background-color: var(--panel);
  }

  .pill-action-btn {
    display: inline-flex;
    align-items: center;
    justify-content: flex-start;
    text-align: left;
    gap: 6px;
    height: 32px;
    min-height: 32px;
    margin: 0;
    padding: 0 10px;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--ink);
    font-family: inherit;
    font-size: 13px;
    font-weight: 500;
    line-height: 1;
    white-space: nowrap;
    flex-shrink: 0;
    cursor: pointer;
    transition:
      background-color var(--motion-fast, 120ms) var(--motion-ease, ease),
      color var(--motion-fast, 120ms) var(--motion-ease, ease);
  }

  .pill-action-btn :global(svg) {
    width: 16px;
    height: 16px;
    flex: 0 0 16px;
    display: block;
  }

  .pill-action-btn:hover:not(:disabled) {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .pill-action-btn.is-active {
    background: var(--selected, var(--accent-soft));
    color: var(--accent);
  }

  .pill-action-btn.pill-btn-primary {
    background: var(--accent);
    color: var(--ink-inverse);
    font-weight: 600;
    padding: 0 12px;
  }

  .pill-action-btn.pill-btn-primary:hover:not(:disabled) {
    background: var(--accent-hover);
    color: var(--ink-inverse);
  }

  .pill-action-btn.pill-btn-comment {
    color: var(--accent-deep);
  }

  .pill-action-btn.pill-btn-comment.has-notes {
    background: var(--accent-soft);
    color: var(--accent-deep);
  }

  .pill-action-btn.pill-btn-comment:hover:not(:disabled) {
    background: var(--teal-100);
    color: var(--teal-800);
  }

  .pill-numeric {
    font-variant-numeric: tabular-nums;
  }

  .pill-icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0;
    width: 32px;
    height: 32px;
    min-height: 32px;
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--ink);
    cursor: pointer;
    flex-shrink: 0;
    transition:
      background-color var(--motion-fast, 120ms) var(--motion-ease, ease),
      color var(--motion-fast, 120ms) var(--motion-ease, ease),
      transform var(--motion-fast, 120ms) var(--motion-ease, ease);
  }

  .pill-icon-btn :global(svg),
  .pill-icon-btn svg {
    width: 16px;
    height: 16px;
    flex: 0 0 16px;
  }

  .pill-icon-btn:hover:not(:disabled) {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .pill-icon-btn:active:not(:disabled) {
    transform: scale(0.95);
  }

  .pill-icon-btn.is-active {
    background: var(--accent);
    color: var(--ink-inverse);
  }

  .pill-icon-btn.is-active:hover:not(:disabled) {
    background: var(--accent-hover);
    color: var(--ink-inverse);
  }

  .pill-icon-btn.is-pinned {
    background: var(--marked-bg, #fef3c7);
    color: var(--marked-ink, #b45309);
  }

  .pill-icon-btn.is-pinned:hover:not(:disabled) {
    background: var(--marked-bg, #fef3c7);
    color: var(--marked-ink, #b45309);
    filter: brightness(0.96);
  }

  .pill-btn-danger:hover:not(:disabled) {
    background: var(--danger-soft);
    color: var(--danger);
  }
</style>
