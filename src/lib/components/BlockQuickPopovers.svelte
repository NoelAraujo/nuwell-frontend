<script lang="ts" module>
  export type QuickPopoverKind = 'cor' | 'grafo' | 'tamanho' | 'tema' | 'resolver' | 'unir';
</script>

<script lang="ts">
  import { tick } from 'svelte';
  import { candidatoGrafo, vinculado, type AcaoGrafo } from '../deck/acoesGrafo';
  import { editor } from '../state/editor.svelte';
  import { idioma } from '../state/idioma.svelte';
  import { accent } from '../state/accent.svelte';
  import { estadoResolucao } from '../state/editorResolucao.svelte';
  import type { PlotCandidate } from '../block-studio/equacao/graficos/index';
  import { rotuloDaFerramenta } from '../block-studio/equacao/resolucaoJanela';
  import { aparenciaDoTema, CODE_THEMES, temaAtivo } from '../blocos/codigo/temas';
  import {
    compositeOver,
    contrastRatio,
    INK_CLARO,
    INK_ESCURO,
    palette,
    superficiesHarmonicas,
  } from '../block-studio/cores';
  import { lerCorHarmonica } from '../coresHarmonicas';
  import { equationLatex } from '../math/equationLatex';
  import { t } from '../block-studio/i18n';
  import type { Block } from '../types';
  import ColorControl from './ColorControl.svelte';
  import Icon from './Icon.svelte';
  import './block-tools.css';

  type EquacaoBlock = Extract<Block, { type: 'equacao' }>;

  interface Props {
    block: Block;
    kind: QuickPopoverKind;
    anchorBtn: HTMLElement;
    ferramentasResolviveis?: PlotCandidate[];
    equacoesVizinhas?: EquacaoBlock[];
    latexDoBloco?: string;
    onclose: () => void;
  }

  let {
    block,
    kind,
    anchorBtn,
    ferramentasResolviveis = [],
    equacoesVizinhas = [],
    latexDoBloco = '',
    onclose,
  }: Props = $props();

  let layer = $state<HTMLDivElement>();
  let popupEl = $state<HTMLElement>();
  let popupPoint = $state({ left: 12, top: 12 });

  const label = (pt: string, en: string) => (idioma.atual === 'pt-BR' ? pt : en);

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

  const grafo = $derived(candidatoGrafo(block));
  const negativo = $derived(grafo?.arestas.some((a) => a.peso < 0));
  let origem = $derived(grafo?.origem ?? '');
  let destino = $derived(grafo?.destino ?? '');
  let erroGrafo = $state(false);
  function executarGrafo(acao: AcaoGrafo) {
    erroGrafo = !editor.acaoGrafo(block.id, acao, origem, destino);
    if (!erroGrafo) fecharComFoco();
    else void tick().then(position);
  }

  function position() {
    if (!anchorBtn || !popupEl) return;
    const rect = anchorBtn.getBoundingClientRect();
    const popupWidth = popupEl.offsetWidth || 240;
    const popupHeight = popupEl.offsetHeight || 160;
    const margin = 12;
    const gap = 6;

    let top = rect.bottom + gap;
    if (top + popupHeight > innerHeight - margin) {
      const aboveTop = rect.top - popupHeight - gap;
      if (aboveTop >= margin) {
        top = aboveTop;
      } else {
        top = Math.max(margin, innerHeight - popupHeight - margin);
      }
    }

    let left = rect.left;
    if (left + popupWidth > innerWidth - margin) {
      left = innerWidth - popupWidth - margin;
    }
    left = Math.max(margin, left);

    popupPoint = { left, top };
  }

  function fecharComFoco() {
    const alvo = anchorBtn;
    onclose();
    void tick().then(() => {
      if (alvo?.isConnected) alvo.focus({ preventScroll: true });
    });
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

  function outside(event: PointerEvent) {
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (layer?.contains(target) || anchorBtn?.contains(target)) return;
    if (
      target instanceof Element &&
      target.closest('.nuwell-color-picker, [data-nuwell-color-picker], .color-picker-popover, [data-inline-color-bar]')
    ) {
      return;
    }
    onclose();
  }

  function keydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    fecharComFoco();
  }

  function resolver(ferramenta: PlotCandidate) {
    estadoResolucao.abrir(ferramenta, latexDoBloco);
    onclose();
  }

  function pararPropagacao(event: PointerEvent) {
    event.stopPropagation();
  }

  $effect(() => {
    if (layer && !layer.matches(':popover-open')) {
      layer.showPopover();
    }
  });

  $effect(() => {
    void kind;
    void anchorBtn;
    void tick().then(() => {
      position();
      popupEl?.querySelector<HTMLElement>('input[type="range"], button')?.focus({ preventScroll: true });
    });
  });

  $effect(() => {
    const alvo = anchorBtn;
    const popup = popupEl;
    if (!alvo) return;
    const observer = new ResizeObserver(() => position());
    observer.observe(alvo);
    if (popup) observer.observe(popup);
    return () => observer.disconnect();
  });
</script>

<svelte:window onpointerdown={outside} onkeydown={keydown} onresize={position} />
<svelte:document onscrollcapture={position} />

<div bind:this={layer} class="block-tools-layer" popover="manual">
  {#if kind === 'cor'}
    <div
      bind:this={popupEl}
      class="block-tools-color-popover"
      role="dialog"
      tabindex="-1"
      aria-label={label('Cores do bloco', 'Block colors')}
      style:left={`${popupPoint.left}px`}
      style:top={`${popupPoint.top}px`}
      onpointerdown={pararPropagacao}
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
  {:else if kind === 'grafo' && grafo}
    {@const invalido = !origem || !destino || origem === destino}
    <div
      bind:this={popupEl}
      class="block-tools-menu grafo-acoes"
      tabindex="-1"
      onpointerdown={pararPropagacao}
      role="dialog"
      aria-label={label('Ações do grafo', 'Graph actions')}
      style:left={popupPoint.left + 'px'}
      style:top={popupPoint.top + 'px'}
    >
      <strong>
        {grafo.vertices.length}
        {label('vértices', 'vertices')} · {grafo.arestas.length}
        {label('arestas', 'edges')}
      </strong>
      <div class="grafo-extremos">
        <label>
          {label('Origem', 'Start')}
          <select bind:value={origem} onchange={() => (erroGrafo = false)}>
            {#each grafo.vertices as v}<option value={v.id}>{v.rotulo || v.id}</option>{/each}
          </select>
        </label>
        <label>
          {label('Destino', 'Target')}
          <select bind:value={destino} onchange={() => (erroGrafo = false)}>
            {#each grafo.vertices as v}<option value={v.id}>{v.rotulo || v.id}</option>{/each}
          </select>
        </label>
      </div>
      {#each ['BFS', 'DFS', 'Dijkstra'] as algoritmo}
        <button
          type="button"
          disabled={invalido || (algoritmo === 'Dijkstra' && negativo)}
          onclick={() => executarGrafo(algoritmo as AcaoGrafo)}
        >
          <span>{label('Demonstrar', 'Demonstrate')} {algoritmo}</span>
        </button>
      {/each}
      {#if negativo}<small>
          {label('Dijkstra exige pesos não negativos.', 'Dijkstra requires nonnegative weights.')}
        </small>{/if}
      <strong>{label('Criar atividade', 'Create activity')}</strong>
      <button type="button" disabled={invalido} onclick={() => executarGrafo('trechos')}>
        <span>{label('Caminho com menos arestas', 'Fewest edges')}</span>
      </button>
      <button type="button" disabled={invalido || negativo} onclick={() => executarGrafo('custo')}>
        <span>{label('Caminho de menor custo', 'Lowest cost')}</span>
      </button>
      <button type="button" disabled={invalido} onclick={() => executarGrafo('ordem')}>
        <span>{label('Ordem de visita da BFS', 'BFS visit order')}</span>
      </button>
      {#if erroGrafo}<small role="alert">{label('Não há caminho até o destino.', 'No path to the target.')}</small>{/if}
      {#if block.type === 'grafos' && grafo.figuraTikz}
        {@const ligado = vinculado(editor.slide, block.id)}
        <button type="button" disabled={ligado} onclick={() => executarGrafo('restaurar')}>
          <span>{label('Restaurar TikZ original', 'Restore original TikZ')}</span>
        </button>
        {#if ligado}<small>
            {label('Desvincule a atividade antes de restaurar.', 'Unlink the activity before restoring.')}
          </small>{/if}
      {/if}
    </div>
  {:else if kind === 'tamanho' && block.type === 'figura'}
    <div
      bind:this={popupEl}
      class="block-tools-size-popover"
      role="dialog"
      tabindex="-1"
      aria-label={label('Tamanho base da imagem', 'Image base size')}
      style:left={`${popupPoint.left}px`}
      style:top={`${popupPoint.top}px`}
      onpointerdown={pararPropagacao}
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
  {:else if kind === 'tema'}
    <div
      bind:this={popupEl}
      class="block-tools-menu"
      role="menu"
      tabindex="-1"
      aria-label={label('Tema do código', 'Code theme')}
      style:left={`${popupPoint.left}px`}
      style:top={`${popupPoint.top}px`}
      onpointerdown={pararPropagacao}
      onkeydown={navegarMenu}
    >
      {#each CODE_THEMES as tema (tema.id)}
        <button
          type="button"
          role="menuitemradio"
          aria-checked={temaAtivo(block.aparencia, tema)}
          onclick={() => {
            aplicarTemaCodigo(tema.id);
            fecharComFoco();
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
  {:else if kind === 'resolver'}
    <div
      bind:this={popupEl}
      class="block-tools-menu"
      role="menu"
      tabindex="-1"
      aria-label={label('Calcular com qual ferramenta?', 'Calculate with which tool?')}
      style:left={`${popupPoint.left}px`}
      style:top={`${popupPoint.top}px`}
      onpointerdown={pararPropagacao}
      onkeydown={navegarMenu}
    >
      {#each ferramentasResolviveis as ferramenta (ferramenta.id)}
        <button type="button" role="menuitem" onclick={() => resolver(ferramenta)}>
          <Icon name="calculator" /><span>{rotuloDaFerramenta(ferramenta)}</span>
        </button>
      {/each}
    </div>
  {:else if kind === 'unir'}
    <div
      bind:this={popupEl}
      class="block-tools-menu"
      role="menu"
      tabindex="-1"
      aria-label={label('Unir com qual equação?', 'Merge with which equation?')}
      style:left={`${popupPoint.left}px`}
      style:top={`${popupPoint.top}px`}
      onpointerdown={pararPropagacao}
      onkeydown={navegarMenu}
    >
      {#each equacoesVizinhas as vizinha (vizinha.id)}
        <button
          type="button"
          role="menuitem"
          onclick={() => {
            if (editor.mergeEquations(block.id, vizinha.id)) onclose();
          }}
        >
          <Icon name="layers" /><span>{equationLatex(vizinha.data)}</span>
        </button>
      {/each}
    </div>
  {/if}
</div>
