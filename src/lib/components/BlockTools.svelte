<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { editor } from '../state/editor.svelte';
  import { idioma } from '../state/idioma.svelte';
  import { abrirEstudioTitulo } from '../state/editorTitulo.svelte';
  import { estadoEstudio } from '../state/editorStudio.svelte';
  import { estadoResolucao } from '../state/editorResolucao.svelte';
  import { analisarExpressao, type PlotCandidate } from '../block-studio/equacao/graficos/index';
  import { rotuloDaFerramenta } from '../block-studio/equacao/resolucaoJanela';
  import { registrarFigura } from '../block-studio/figura/registro';
  import { equacoesParaUnir } from '../deck/unirEquacoes';
  import {
    LINGUAGENS_CONHECIDAS,
    LINGUAGENS_DE_DESTAQUE,
    LINGUAGENS_LOCAIS,
    LINGUAGENS_REMOTAS,
  } from '../blocos/codigo/linguagens';
  import { aparenciaDoTema, CODE_THEMES, temaAtivo } from '../blocos/codigo/temas';
  import type { Block, BlockId } from '../types';
  import { equationLatex } from '../math/equationLatex';
  import { accent } from '../state/accent.svelte';
  import {
    compositeOver,
    contrastRatio,
    INK_CLARO,
    INK_ESCURO,
    palette,
    superficiesHarmonicas,
  } from '../block-studio/cores';
  import { lerCorHarmonica } from '../coresHarmonicas';
  import { t } from '../block-studio/i18n';
  import ColorControl from './ColorControl.svelte';
  import Icon from './Icon.svelte';
  import './block-tools.css';

  let {
    block,
    anchor,
    onclose,
    onedit,
    oncancel,
    editing = false,
    oninsert,
    onreanchor,
  }: {
    block: Block;
    anchor: HTMLElement;
    onclose: () => void;
    onedit: (blockId: BlockId) => void;
    oncancel?: () => void;
    editing?: boolean;
    oninsert: (anchor: HTMLElement, depois: BlockId | null) => void;
    onreanchor?: (blockId: BlockId, anchor: HTMLElement) => void;
  } = $props();

  let layer = $state<HTMLDivElement>();
  let toolbarEl = $state<HTMLDivElement>();
  let popupEl = $state<HTMLElement>();
  let firstButton = $state<HTMLButtonElement>();
  let anchorEl = $state<HTMLElement>();
  let menu = $state<'unir' | 'resolver' | 'cor' | 'tema' | 'tamanho' | null>(null);
  let point = $state({ left: 12, top: 12, above: true });
  let popupPoint = $state({ left: 12, top: 12 });

  const label = (pt: string, en: string) => (idioma.atual === 'pt-BR' ? pt : en);

  /** Blocos cuja cor de conteúdo é editada no próprio estúdio, não no popover genérico. */
  const TIPOS_SEM_POPOVER_DE_COR = new Set<Block['type']>(['codigo', 'figura', 'video', 'objeto3d', 'dispositivo']);

  /** Rótulo da ação principal conforme o que o bloco edita de fato. */
  function rotuloDaAcaoPrincipal(tipo: Block['type']): string {
    switch (tipo) {
      case 'codigo':
        return label('Editar código', 'Edit code');
      case 'equacao':
        return label('Editar fórmula', 'Edit formula');
      case 'tabela':
        return label('Editar células', 'Edit cells');
      case 'figura':
        return label('Trocar imagem', 'Replace image');
      case 'atividade':
        return label('Editar pergunta', 'Edit question');
      case 'timeline':
        return label('Editar eventos', 'Edit events');
      case 'texto':
      case 'lista':
      case 'citacao':
      case 'caixa':
      case 'titulo':
        return label('Editar texto', 'Edit text');
      default:
        return label('Editar bloco', 'Edit block');
    }
  }

  function alterarLinguagem(linguagem: string) {
    editor.updateBlockContent(editor.slide.id, block.id, {
      ...block.data,
      linguagem: linguagem === 'plaintext' ? '' : linguagem,
    });
  }

  const escalaImagemAtual = $derived(block.type === 'figura' ? Math.round((block.data.escalaImagem ?? 1) * 100) : 100);

  function alterarEscalaImagem(percentual: number) {
    if (block.type !== 'figura') return;
    const clamped = Math.max(1, Math.min(200, Math.round(percentual)));
    const proximo = { ...block.data };
    if (clamped === 100) {
      delete proximo.escalaImagem;
    } else {
      proximo.escalaImagem = Math.round(clamped) / 100;
    }
    editor.updateBlockContent(editor.slide.id, block.id, proximo);
  }

  const linguagemPersonalizada = $derived(
    block.type === 'codigo' && block.data.linguagem && !LINGUAGENS_CONHECIDAS.has(block.data.linguagem.toLowerCase())
      ? block.data.linguagem
      : '',
  );

  function aplicarTemaCodigo(id: string) {
    editor.setBlockAppearance(editor.slide.id, block.id, aparenciaDoTema(id));
  }

  const colorPresets = $derived.by(() => {
    void accent.value;
    const harmonicas = superficiesHarmonicas().slice(0, 5);
    return [
      {
        id: 'padrao',
        labelPt: 'Padrão',
        labelEn: 'Default',
        preview: 'transparent',
        ink: undefined,
        corFundo: undefined,
        corTexto: undefined,
        borda: undefined,
      },
      ...harmonicas.map((item) => ({
        id: item.id,
        labelPt: item.labelPt,
        labelEn: item.labelEn,
        preview: item.color,
        ink: item.ink,
        corFundo: item.value,
        corTexto: undefined,
        borda: undefined,
      })),
      {
        id: 'vidro-claro',
        labelPt: 'Cartão claro',
        labelEn: 'Light card',
        preview: '#ffffffeb',
        ink: INK_ESCURO,
        corFundo: '#ffffffeb',
        corTexto: undefined,
        borda: '#111c2224',
      },
      {
        id: 'vidro-escuro',
        labelPt: 'Cartão escuro',
        labelEn: 'Dark card',
        preview: '#121b21e0',
        ink: INK_CLARO,
        corFundo: '#121b21e0',
        corTexto: undefined,
        borda: '#ffffff29',
      },
    ];
  });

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

  const contrasteManualBaixo = $derived.by(() => {
    void accent.value;
    const texto = resolverCorPreview(block.aparencia?.corTexto);
    if (!texto) return null;
    const fundoBloco = resolverCorPreview(block.aparencia?.corFundo);
    const slideBg =
      editor.slide.fundo?.tipo === 'cor'
        ? compositeOver(resolverCorPreview(editor.slide.fundo.cor) ?? '#ffffff', '#ffffff')
        : '#ffffff';
    const superficie = fundoBloco ? compositeOver(fundoBloco, slideBg) : slideBg;
    const ratio = contrastRatio(texto, superficie);
    return ratio < 4.5 ? ratio : null;
  });

  function aplicarCorBloco(patch: Partial<Record<'corTexto' | 'corFundo' | 'borda', string | undefined>>) {
    const proximoPatch = { ...patch };
    // Ao trocar o fundo do bloco, limpa cor de texto manual se ela ficar ilegível (< 4.5:1).
    if ('corFundo' in patch && !('corTexto' in patch) && block.aparencia?.corTexto) {
      const textoAtual = resolverCorPreview(block.aparencia.corTexto);
      const novoFundo = resolverCorPreview(patch.corFundo);
      const slideBg =
        editor.slide.fundo?.tipo === 'cor'
          ? compositeOver(resolverCorPreview(editor.slide.fundo.cor) ?? '#ffffff', '#ffffff')
          : '#ffffff';
      const superficie = novoFundo ? compositeOver(novoFundo, slideBg) : slideBg;
      if (textoAtual && contrastRatio(textoAtual, superficie) < 4.5) {
        proximoPatch.corTexto = undefined;
      }
    }
    editor.setBlockAppearance(editor.slide.id, block.id, proximoPatch);
  }

  const equacoesVizinhas = $derived(equacoesParaUnir(editor.slide, block.id));

  // "Calcular" só existe quando o motor reconhece uma ferramenta na expressão (análise assíncrona).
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

  function position() {
    if (!anchorEl) return;
    const rect = anchorEl.getBoundingClientRect();
    const toolbarWidth = toolbarEl?.offsetWidth ?? 190;
    const toolbarHeight = toolbarEl?.offsetHeight ?? 38;
    const margin = 12;
    const left = Math.max(margin, Math.min(rect.left, innerWidth - toolbarWidth - margin));
    let top = rect.bottom + 10;
    let above = false;
    if (top + toolbarHeight > innerHeight - margin) {
      above = true;
      top = rect.top - toolbarHeight - 10;
    }
    top = Math.max(margin, top);
    point = { left, top, above };
    if (!popupEl) return;
    const popupWidth = popupEl.offsetWidth;
    const popupHeight = popupEl.offsetHeight;
    let popupTop = above ? top - popupHeight - 6 : top + toolbarHeight + 6;
    if (popupTop < margin) popupTop = top + toolbarHeight + 6;
    if (popupTop + popupHeight > innerHeight - margin) {
      popupTop = Math.max(margin, top - popupHeight - 6);
    }
    popupTop = Math.max(margin, Math.min(popupTop, innerHeight - popupHeight - margin));
    // Alinha a borda direita do menu à da barra, sem empurrá-lo para a direita do bloco.
    const popupLeft = Math.max(margin, Math.min(left + toolbarWidth - popupWidth, innerWidth - popupWidth - margin));
    popupPoint = { left: popupLeft, top: popupTop };
  }

  /** Fecha o menu aberto e devolve o foco a quem o abriu (ou à primeira ação da barra). */
  function fecharMenu() {
    const gatilho = toolbarEl?.querySelector<HTMLButtonElement>('[aria-haspopup="menu"][aria-expanded="true"]');
    menu = null;
    void tick().then(() => (gatilho?.isConnected ? gatilho : firstButton)?.focus({ preventScroll: true }));
  }

  function navegarMenu(event: KeyboardEvent) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const itens = [...(popupEl?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])];
    if (!itens.length) return;
    event.preventDefault();
    const atual = itens.indexOf(document.activeElement as HTMLElement);
    const proximo =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? itens.length - 1
          : atual < 0
            ? 0
            : (atual + (event.key === 'ArrowDown' ? 1 : -1) + itens.length) % itens.length;
    itens[proximo]?.focus();
  }

  function fechar(devolverFoco = true) {
    menu = null;
    const alvo = anchorEl;
    onclose();
    if (!devolverFoco) return;
    void tick().then(() => {
      if (alvo?.isConnected) alvo.focus({ preventScroll: true });
    });
  }

  function duplicar() {
    if (!anchorEl) return;
    const novoId = editor.duplicateBlock(block.id);
    if (!novoId) {
      fechar(false);
      return;
    }
    menu = null;
    const escopo = anchorEl.closest('.main-preview') ?? anchorEl.parentElement;
    void tick().then(() => {
      const novoAnchor = escopo?.querySelector<HTMLElement>(`[data-block="${CSS.escape(novoId)}"]`) ?? null;
      if (!novoAnchor) {
        fechar(false);
        return;
      }
      anchorEl = novoAnchor;
      onreanchor?.(novoId, novoAnchor);
      void tick().then(position);
    });
  }

  function excluir() {
    editor.removeBlock(block.id);
    fechar(false);
  }

  function inserir() {
    if (!anchorEl) return;
    oninsert(anchorEl, block.id);
    fechar(false);
  }

  function resolver(ferramenta: PlotCandidate) {
    estadoResolucao.abrir(ferramenta, latexDoBloco);
    fechar(false);
  }

  function alternarMenu(qual: 'unir' | 'resolver' | 'cor' | 'tema' | 'tamanho') {
    menu = menu === qual ? null : qual;
    void tick().then(() => {
      position();
      popupEl?.querySelector<HTMLElement>('input[type="range"], button')?.focus();
    });
  }

  function alternarResolver() {
    if (ferramentasResolviveis.length === 1) {
      resolver(ferramentasResolviveis[0]!);
      return;
    }
    alternarMenu('resolver');
  }

  function abrirEstudio() {
    if (block.type === 'titulo') {
      abrirEstudioTitulo(editor.slide.id, block.id);
      fechar(false);
      return;
    }
    const figura = block.type === 'figura';
    if (figura) registrarFigura('barra: clicou em Configurar bloco', { slideId: editor.slide.id, blockId: block.id });
    const abriu = estadoEstudio.abrir(editor.slide.id, block.id);
    if (figura)
      registrarFigura(abriu ? 'barra: estúdio pedido' : 'barra: estúdio NÃO abriu (bloco não encontrado)', {
        slideId: editor.slide.id,
        blockId: block.id,
      });
    if (abriu) fechar(false);
  }

  function outside(event: PointerEvent) {
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (layer?.contains(target) || anchorEl?.contains(target)) return;
    if (
      target instanceof Element &&
      target.closest('.nuwell-color-picker, [data-nuwell-color-picker], .color-picker-popover, [data-inline-color-bar]')
    )
      return;
    const dentroDeBloco = target instanceof Element && target.closest('[data-block]') !== null;
    fechar(!dentroDeBloco);
  }

  function keydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    if (editing && oncancel) {
      event.preventDefault();
      event.stopPropagation();
      oncancel();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (menu) {
      fecharMenu();
      return;
    }
    fechar(true);
  }

  let ultimoId = '';
  let ultimoAnchor: HTMLElement | null = null;

  $effect(() => {
    const id = block.id;
    const alvo = anchor;
    untrack(() => {
      if (id === ultimoId && alvo === ultimoAnchor) return;
      ultimoId = id;
      ultimoAnchor = alvo;
      anchorEl = alvo;
      menu = null;
      void tick().then(position);
    });
  });

  $effect(() => {
    if (layer && !layer.matches(':popover-open')) layer.showPopover();
  });

  $effect(() => {
    const alvo = anchorEl;
    if (!alvo) return;
    const observer = new ResizeObserver(() => position());
    observer.observe(alvo);
    if (popupEl) observer.observe(popupEl);
    return () => observer.disconnect();
  });

  onMount(() => {
    if (block.type === 'figura')
      registrarFigura('barra: apareceu para a figura', { blockId: block.id, editandoTexto: editing });
    void tick().then(() => firstButton?.focus({ preventScroll: true }));
  });
</script>

<svelte:window onpointerdown={outside} onkeydown={keydown} onresize={position} />
<svelte:document onscrollcapture={position} />
<div bind:this={layer} class="block-tools-layer" popover="manual">
  <div
    bind:this={toolbarEl}
    class="block-tools-toolbar"
    role="toolbar"
    aria-label={label('Ações do bloco', 'Block actions')}
    style:left={`${point.left}px`}
    style:top={`${point.top}px`}
  >
    {#if editing}
      <button
        bind:this={firstButton}
        type="button"
        class="block-tools-action block-tools-finish"
        onclick={() => onedit(block.id)}
      >
        <Icon name="check" />{label('Concluir edição', 'Finish editing')}
      </button>
      <button type="button" class="block-tools-action" onclick={() => oncancel?.()}>
        <Icon name="close" />{label('Cancelar', 'Cancel')}
      </button>
    {:else}
      <button bind:this={firstButton} type="button" class="block-tools-action" onclick={() => onedit(block.id)}>
        <Icon name="edit" />{rotuloDaAcaoPrincipal(block.type)}
      </button>
      {#if block.type === 'codigo'}
        <label class="block-tools-quick-select">
          <select
            aria-label={label('Linguagem do código', 'Code language')}
            value={block.data.linguagem || 'plaintext'}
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
          class="block-tools-action"
          aria-haspopup="menu"
          aria-expanded={menu === 'tema'}
          aria-pressed={menu === 'tema'}
          onclick={() => alternarMenu('tema')}
        >
          <Icon name="palette" />
          {label('Tema', 'Theme')}
        </button>
      {/if}
      {#if !TIPOS_SEM_POPOVER_DE_COR.has(block.type)}
        <button
          type="button"
          class="block-tools-action"
          aria-haspopup="dialog"
          aria-expanded={menu === 'cor'}
          aria-pressed={menu === 'cor'}
          onclick={() => alternarMenu('cor')}
        >
          <span
            class="block-tools-color-dot"
            class:is-empty={!corFundoAtualPreview && !corTextoAtualPreview}
            style:background={corFundoAtualPreview ?? corTextoAtualPreview ?? undefined}
            aria-hidden="true"
          ></span>
          {label('Cor', 'Color')}
        </button>
      {/if}
      {#if block.type === 'figura'}
        <button
          type="button"
          class="block-tools-action"
          aria-haspopup="dialog"
          aria-expanded={menu === 'tamanho'}
          aria-pressed={menu === 'tamanho'}
          onclick={() => alternarMenu('tamanho')}
        >
          <Icon name="slide-size" />
          {escalaImagemAtual === 100 ? label('Tamanho', 'Size') : `${label('Tamanho', 'Size')} ${escalaImagemAtual}%`}
        </button>
      {/if}
      <button type="button" class="block-tools-action" aria-haspopup="dialog" onclick={abrirEstudio}>
        <Icon name="sliders" />{label('Configurar bloco', 'Configure block')}
      </button>
      {#if ferramentasResolviveis.length}
        <button
          type="button"
          class="block-tools-action block-tools-resolver"
          data-block-resolver
          aria-haspopup={ferramentasResolviveis.length > 1 ? 'menu' : 'dialog'}
          aria-expanded={ferramentasResolviveis.length > 1 ? menu === 'resolver' : undefined}
          onclick={alternarResolver}
        >
          <Icon name="calculator" />{label('Calcular', 'Calculate')}
        </button>
      {/if}
      {#if equacoesVizinhas.length}
        <button
          type="button"
          class="block-tools-action"
          aria-haspopup="menu"
          aria-expanded={menu === 'unir'}
          onclick={() => alternarMenu('unir')}
        >
          <Icon name="layers" />{label('Unir equações', 'Merge equations')}
        </button>
      {/if}
      <span class="block-tools-actions-separator" aria-hidden="true"></span>
      <button type="button" class="block-tools-action" onclick={duplicar}>
        <Icon name="copy" />{label('Duplicar', 'Duplicate')}
      </button>
      <button type="button" class="block-tools-action" aria-haspopup="menu" onclick={inserir}>
        <Icon name="plus" />{label('Inserir depois', 'Insert after')}
      </button>
      <button type="button" class="block-tools-action block-tools-delete" onclick={excluir}>
        <Icon name="trash" />{label('Excluir', 'Delete')}
      </button>
    {/if}
  </div>

  {#if menu === 'cor'}
    <div
      bind:this={popupEl}
      class="block-tools-color-popover"
      role="dialog"
      tabindex="-1"
      aria-label={label('Cores do bloco', 'Block colors')}
      style:left={`${popupPoint.left}px`}
      style:top={`${popupPoint.top}px`}
    >
      <div class="block-color-section">
        <div class="block-color-head">
          <span>{label('Superfícies harmônicas', 'Harmonic surfaces')}</span>
          {#if block.aparencia?.corFundo || block.aparencia?.corTexto || block.aparencia?.borda}
            <button
              type="button"
              class="block-color-reset"
              onclick={() => aplicarCorBloco({ corFundo: undefined, corTexto: undefined, borda: undefined })}
            >
              {label('Limpar', 'Reset')}
            </button>
          {/if}
        </div>
        <div class="block-color-presets">
          {#each colorPresets as preset (preset.id)}
            {@const ativo =
              (preset.corFundo ?? '') === (block.aparencia?.corFundo ?? '') &&
              (preset.borda ?? '') === (block.aparencia?.borda ?? '')}
            <button
              type="button"
              class="block-color-preset"
              class:is-active={ativo}
              aria-pressed={ativo}
              onclick={() =>
                aplicarCorBloco({ corFundo: preset.corFundo, corTexto: preset.corTexto, borda: preset.borda })}
            >
              <span
                class="block-color-chip"
                class:is-none={preset.id === 'padrao'}
                style:background={preset.preview}
                style:color={preset.ink}
              >
                {#if preset.ink}Aa{/if}
              </span>
              <span>{label(preset.labelPt, preset.labelEn)}</span>
            </button>
          {/each}
        </div>
      </div>

      <div class="block-color-section">
        <div class="block-color-head">
          <span>{label('Cor do texto', 'Text color')}</span>
          {#if block.aparencia?.corTexto}
            <button type="button" class="block-color-reset" onclick={() => aplicarCorBloco({ corTexto: undefined })}>
              {label('Automático', 'Auto')}
            </button>
          {/if}
        </div>
        <ColorControl
          label={label('Cor do texto do bloco', 'Block text color')}
          value={block.aparencia?.corTexto ?? 'var(--deck-ink)'}
          kind="text"
          allowAlpha={true}
          linkHarmony={true}
          oninput={(val) => aplicarCorBloco({ corTexto: val })}
        />
        {#if contrasteManualBaixo !== null}
          <div class="block-color-contrast-warn" role="status">
            <span>
              {label(
                `Contraste baixo (${contrasteManualBaixo.toFixed(1)}:1)`,
                `Low contrast (${contrasteManualBaixo.toFixed(1)}:1)`,
              )}
            </span>
            <button type="button" class="block-color-reset" onclick={() => aplicarCorBloco({ corTexto: undefined })}>
              {label('Ajustar texto', 'Fix text')}
            </button>
          </div>
        {/if}
      </div>

      <div class="block-color-section">
        <div class="block-color-head">
          <span>{label('Fundo (com opacidade)', 'Background (with opacity)')}</span>
          {#if block.aparencia?.corFundo}
            <button type="button" class="block-color-reset" onclick={() => aplicarCorBloco({ corFundo: undefined })}>
              {label('Sem fundo', 'None')}
            </button>
          {/if}
        </div>
        <ColorControl
          label={label('Cor de fundo do bloco', 'Block background color')}
          value={block.aparencia?.corFundo ?? '#ffffff'}
          kind="background"
          allowAlpha={true}
          linkHarmony={true}
          oninput={(val) => aplicarCorBloco({ corFundo: val })}
        />
      </div>

      <div class="block-color-section">
        <div class="block-color-head">
          <span>{label('Borda', 'Border')}</span>
          {#if block.aparencia?.borda}
            <button type="button" class="block-color-reset" onclick={() => aplicarCorBloco({ borda: undefined })}>
              {label('Sem borda', 'None')}
            </button>
          {/if}
        </div>
        <ColorControl
          label={label('Cor da borda do bloco', 'Block border color')}
          value={block.aparencia?.borda ?? '#256779'}
          kind="annotation"
          allowAlpha={true}
          linkHarmony={true}
          oninput={(val) => aplicarCorBloco({ borda: val })}
        />
      </div>
    </div>
  {/if}
  {#if menu === 'tamanho' && block.type === 'figura'}
    <div
      bind:this={popupEl}
      class="block-tools-size-popover"
      role="dialog"
      tabindex="-1"
      aria-label={label('Tamanho base da imagem', 'Image base size')}
      style:left={`${popupPoint.left}px`}
      style:top={`${popupPoint.top}px`}
    >
      <div class="block-size-head">
        <label for="block-figure-base-scale">{label('Tamanho base', 'Base size')}</label>
        <div class="block-size-head-right">
          <span class="block-size-value">{escalaImagemAtual}%</span>
          {#if escalaImagemAtual !== 100}
            <button type="button" class="block-color-reset" onclick={() => alterarEscalaImagem(100)}>100%</button>
          {/if}
        </div>
      </div>
      <input
        id="block-figure-base-scale"
        class="block-size-slider"
        type="range"
        min="1"
        max="200"
        step="1"
        value={escalaImagemAtual}
        aria-label={label('Tamanho base da imagem (%)', 'Image base size (%)')}
        oninput={(evento) => alterarEscalaImagem(Number(evento.currentTarget.value))}
      />
      <div class="block-size-ticks" aria-hidden="true">
        <span>1%</span>
        <span>100%</span>
        <span>200%</span>
      </div>
    </div>
  {/if}
  {#if menu === 'tema'}
    <div
      bind:this={popupEl}
      class="block-tools-menu"
      role="menu"
      tabindex="-1"
      aria-label={label('Tema do código', 'Code theme')}
      style:left={`${popupPoint.left}px`}
      style:top={`${popupPoint.top}px`}
      onkeydown={navegarMenu}
    >
      {#each CODE_THEMES as tema (tema.id)}
        <button
          type="button"
          role="menuitemradio"
          aria-checked={temaAtivo(block.aparencia, tema)}
          onclick={() => {
            aplicarTemaCodigo(tema.id);
            fecharMenu();
          }}
        >
          <span
            class="block-tools-theme-swatch"
            aria-hidden="true"
            style:background={tema.corFundo}
            style:color={tema.corTexto}
            style:border-color={tema.borda === 'transparent' ? '#304050' : tema.borda}
          >
            Aa
          </span>
          <span>{t(tema.label)}</span>
        </button>
      {/each}
    </div>
  {/if}
  {#if menu === 'resolver'}
    <div
      bind:this={popupEl}
      class="block-tools-menu"
      role="menu"
      tabindex="-1"
      aria-label={label('Calcular com qual ferramenta?', 'Calculate with which tool?')}
      style:left={`${popupPoint.left}px`}
      style:top={`${popupPoint.top}px`}
      onkeydown={navegarMenu}
    >
      {#each ferramentasResolviveis as ferramenta (ferramenta.id)}
        <button type="button" role="menuitem" onclick={() => resolver(ferramenta)}>
          <Icon name="calculator" /><span>{rotuloDaFerramenta(ferramenta)}</span>
        </button>
      {/each}
    </div>
  {/if}
  {#if menu === 'unir'}
    <div
      bind:this={popupEl}
      class="block-tools-menu"
      role="menu"
      tabindex="-1"
      aria-label={label('Unir com qual equação?', 'Merge with which equation?')}
      style:left={`${popupPoint.left}px`}
      style:top={`${popupPoint.top}px`}
      onkeydown={navegarMenu}
    >
      {#each equacoesVizinhas as vizinha (vizinha.id)}
        <button
          type="button"
          role="menuitem"
          onclick={() => {
            if (editor.mergeEquations(block.id, vizinha.id)) fechar(false);
          }}
        >
          <Icon name="layers" /><span>{equationLatex(vizinha.data)}</span>
        </button>
      {/each}
    </div>
  {/if}
</div>
