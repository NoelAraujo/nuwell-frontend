<script lang="ts">
  import type { ModoUnificacao, ResultadoPodeUnificar } from '../deck/unificarBlocos.ts';
  import type { ModoAlinhamentoBlocos } from '../deck/layoutLivre';
  import Icon from './Icon.svelte';

  interface Props {
    count: number;
    unificacao: ResultadoPodeUnificar;
    leftPct: number;
    topPct: number;
    onunificar: () => void;
    onajustar: (modo: ModoAlinhamentoBlocos) => void;
    onalinhar: () => void;
    onexcluir: () => void;
  }

  let { count, unificacao, leftPct, topPct, onunificar, onajustar, onalinhar, onexcluir }: Props = $props();

  const ROTULO_POR_MODO: Readonly<Record<ModoUnificacao, string>> = {
    'alinhar-equacoes': 'Unificar equações',
    'legendar-equacao': 'Legendar equação',
    'legendar-figura': 'Legendar figura',
    'absorver-em-titulo': 'Unificar título',
    'concatenar-texto': 'Unificar textos',
    'mesclar-listas': 'Mesclar listas',
    'enriquecer-lista': 'Unificar em lista',
    'absorver-em-caixa': 'Agrupar em caixa',
    'concatenar-codigo': 'Unificar códigos',
    'rotular-codigo': 'Rotular código',
    'enriquecer-citacao': 'Unificar citação',
    'legendar-indicador': 'Legendar indicador',
    'rotular-autocontido': 'Rotular bloco',
  };

  function rotuloDaUnificacao(res: Extract<ResultadoPodeUnificar, { ok: true }>): string {
    const comRotulo = res as Extract<ResultadoPodeUnificar, { ok: true }> & { rotulo?: string };
    if (typeof comRotulo.rotulo === 'string' && comRotulo.rotulo.trim()) {
      return comRotulo.rotulo.trim();
    }
    return ROTULO_POR_MODO[res.modo] || 'Unificar';
  }

  const ajustes: [ModoAlinhamentoBlocos, string, string][] = [
    ['topo', 'Alinhar topo', 'M2 3h20M7 7v13M17 7v8'],
    ['centroVertical', 'Alinhar centro vertical', 'M2 12h20M7 3v18M17 7v10'],
    ['base', 'Alinhar base', 'M2 21h20M7 4v13M17 9v8'],
    ['esquerda', 'Alinhar à esquerda', 'M3 2v20M7 7h13M7 17h8'],
    ['centroHorizontal', 'Alinhar centro horizontal', 'M12 2v20M3 7h18M7 17h10'],
    ['direita', 'Alinhar à direita', 'M21 2v20M4 7h13M9 17h8'],
    ['largura', 'Igualar largura à do primeiro bloco', 'M3 4v16M21 4v16M6 12h12M9 9l-3 3 3 3M15 9l3 3-3 3'],
    ['altura', 'Igualar altura à do primeiro bloco', 'M4 3h16M4 21h16M12 6v12M9 9l3-3 3 3M9 15l3 3 3-3'],
    ['distribuirHorizontal', 'Distribuir espaço horizontal', 'M3 3v18M21 3v18M8 7v10M16 7v10M8 12h8'],
    ['distribuirVertical', 'Distribuir espaço vertical', 'M3 3h18M3 21h18M7 8h10M7 16h10M12 8v8'],
  ];
  let largura = $state(0);
  let altura = $state(0);

  function pararPropagacao(e: PointerEvent) {
    e.stopPropagation();
  }
</script>

<div
  class="multi-select-bar"
  role="toolbar"
  tabindex="-1"
  aria-label="Ações para seleção múltipla"
  bind:offsetWidth={largura}
  bind:offsetHeight={altura}
  style:left={`clamp(${largura / 2}px, ${leftPct}%, calc(100% - ${largura / 2}px))`}
  style:top={`max(${altura + 10}px, ${topPct}%)`}
  onpointerdown={pararPropagacao}
>
  <div class="ajustes">
    {#each ajustes as [modo, rotulo, desenho] (modo)}
      {#if count >= 3 || !modo.startsWith('distribuir')}
        <button type="button" class="multi-btn ajuste" title={rotulo} aria-label={rotulo} onclick={() => onajustar(modo)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <path d={desenho} />
          </svg>
        </button>
      {/if}
    {/each}
  </div>
  <span class="multi-count">{count} selecionados</span>

  <span class="multi-sep" aria-hidden="true"></span>

  {#if unificacao.ok}
    <button
      type="button"
      class="multi-btn multi-btn-primary"
      title={unificacao.descricao}
      onclick={onunificar}
    >
      <Icon name="layers" strokeWidth={1.65} />
      <span>{rotuloDaUnificacao(unificacao)}</span>
    </button>
  {/if}

  <button
    type="button"
    class="multi-btn"
    title="Organizar blocos selecionados (Alt+L)"
    onclick={onalinhar}
  >
    <Icon name="grid" strokeWidth={1.65} />
    <span>Organizar</span>
    <kbd class="multi-kbd">Alt+L</kbd>
  </button>

  <span class="multi-sep" aria-hidden="true"></span>

  <button
    type="button"
    class="multi-btn multi-btn-danger"
    title="Excluir blocos selecionados"
    aria-label="Excluir blocos selecionados"
    onclick={onexcluir}
  >
    <Icon name="trash" strokeWidth={1.65} />
    <span>Excluir</span>
  </button>
</div>

<style>
  .multi-select-bar {
    position: absolute;
    z-index: var(--layer-menu);
    transform: translate(-50%, calc(-100% - 8px));
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 6px;
    width: 450px;
    max-width: 100%;
    box-sizing: border-box;
    flex-wrap: wrap;
    justify-content: center;
    white-space: nowrap;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: 14px;
    box-shadow: var(--shadow-float);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
    line-height: 1;
    user-select: none;
  }

  .ajustes {
    display: flex;
    flex: 0 0 100%;
    justify-content: center;
    flex-wrap: wrap;
    border-bottom: 1px solid var(--line);
    padding-bottom: 3px;
  }

  .multi-btn.ajuste {
    padding: 0 7px;
  }

  .multi-count {
    padding: 0 6px 0 8px;
    font-size: var(--font-size-sm);
    font-weight: 600;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }

  .multi-sep {
    width: 1px;
    height: 16px;
    background: var(--line-mid);
    flex: 0 0 1px;
  }

  .multi-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    height: 26px;
    min-height: 0;
    padding: 0 10px;
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--ink);
    font-size: var(--font-size-sm);
    font-weight: 500;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background-color var(--motion-fast, 120ms) var(--motion-ease, ease),
      color var(--motion-fast, 120ms) var(--motion-ease, ease);
  }

  .multi-btn :global(svg) {
    width: 14px;
    height: 14px;
    flex: 0 0 14px;
  }

  .multi-btn:hover:not(:disabled) {
    background: var(--surface-hover);
  }

  .multi-btn:active:not(:disabled) {
    transform: scale(0.98);
  }

  .multi-btn-primary {
    background: var(--accent);
    color: var(--ink-inverse);
    font-weight: 600;
  }

  .multi-btn-primary:hover:not(:disabled) {
    background: var(--accent-hover);
    color: var(--ink-inverse);
  }

  .multi-btn-danger {
    color: var(--muted);
  }

  .multi-btn-danger:hover:not(:disabled) {
    background: var(--danger-soft);
    color: var(--danger);
  }

  .multi-kbd {
    font-family: var(--font-ui);
    font-size: 10px;
    font-weight: 600;
    line-height: 1;
    padding: 2px 5px;
    border-radius: var(--radius-sm);
    background: var(--surface-sunken);
    border: 1px solid var(--line-mid);
    color: var(--muted);
  }
</style>
