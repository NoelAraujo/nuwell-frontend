<script lang="ts">
  import { idioma } from '../../state/idioma.svelte';
  import type { DadosCena3d } from '../../blocos/cena3d/modelo';
  import { itemOf } from '../../cenas3d/catalog/registro.js';
  import { removerPeca } from './edicao';
  import Marca from './propriedades/Marca.svelte';
  import Nada from './propriedades/Nada.svelte';
  import Peca from './propriedades/Peca.svelte';
  import Varias from './propriedades/Varias.svelte';
  import { uiCena3d as ui } from './ui.svelte';

  type Atualizar = (patch: Record<string, unknown>, unset?: string[]) => void;
  let { dados, atualizar, projeto = '' }: { dados: DadosCena3d; atualizar: Atualizar; projeto?: string } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const montagem = $derived(ui.efetiva(dados));
  const marca = $derived(ui.marca === null ? undefined : montagem?.marcas[ui.marca]);
  const pecas = $derived(ui.pecas);
  const peca = $derived(pecas.length === 1 ? montagem?.pecas.find((p) => p.id === pecas[0]) : undefined);
  const definicao = $derived(peca && itemOf({ fixture: peca.peca }));
</script>

<div class="c3p" aria-label={pt('Propriedades', 'Properties')} role="region">
  {#if !montagem}
    <p class="c3p-nota c3p-vazio" role="status">
      {ui.erro || pt('Carregando as peças da cena…', 'Loading the scene parts…')}
    </p>
  {:else if marca && ui.marca !== null}
    <Marca {dados} {atualizar} {montagem} indice={ui.marca} {marca} />
  {:else if pecas.length > 1}
    <Varias {dados} {atualizar} {montagem} ids={pecas} />
  {:else if peca && definicao}
    <Peca {dados} {atualizar} {montagem} {peca} {definicao} {projeto} />
  {:else if peca}
    <div class="c3p-vazio">
      <p class="c3p-nota">
        {pt(
          `A peça «${peca.peca}» não existe nesta versão do catálogo.`,
          `Part “${peca.peca}” does not exist in this catalog version.`,
        )}
      </p>
      <button type="button" onclick={() => ui.editar(dados, atualizar, (m) => removerPeca(m, peca.id))}>
        {pt('Remover do slide', 'Remove from the slide')}
      </button>
    </div>
  {:else}
    <Nada {dados} {atualizar} {projeto} pecas={montagem.pecas.length} />
  {/if}
</div>

<style>
  .c3p {
    display: flex;
    flex-direction: column;
    min-width: 0;
    color: var(--ink);
    font-size: 13px;
  }
  .c3p :global(.c3p-cabecalho) {
    position: sticky;
    top: 0;
    z-index: var(--layer-stage-timer);
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: 56px;
    padding: 8px 8px 8px 12px;
    background: var(--panel);
    border-bottom: 1px solid var(--line);
  }
  .c3p :global(.c3p-icone-peca) {
    flex: none;
    margin-right: 4px;
    color: var(--accent);
  }
  .c3p :global(.c3p-nome) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }
  .c3p :global(.c3p-nome input) {
    width: 100%;
    min-height: 28px;
    padding: 2px 6px;
    border-color: transparent;
    background: none;
    font-size: 14px;
    font-weight: 650;
    text-overflow: ellipsis;
  }
  .c3p :global(.c3p-nome input:hover),
  .c3p :global(.c3p-nome input:focus) {
    border-color: var(--line-strong);
  }
  .c3p :global(.c3p-nome small),
  .c3p :global(.c3p-nome strong) {
    padding-left: 6px;
    overflow: hidden;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.4;
    text-overflow: ellipsis;
  }
  .c3p :global(.c3p-nome strong) {
    color: var(--ink);
    font-size: 14px;
  }
  .c3p :global(.c3p-quadrado) {
    flex: none;
    width: 30px;
    min-width: 30px;
    min-height: 30px;
    padding: 0;
    border-color: transparent;
    background: none;
    color: var(--muted);
  }
  .c3p :global(.c3p-quadrado:hover) {
    background: color-mix(in srgb, var(--ink) 8%, transparent);
    color: var(--ink);
  }
  .c3p :global(.c3p-quadrado[aria-pressed='true']) {
    color: var(--accent-ink);
    background: var(--accent-soft);
  }
  .c3p :global(.c3p-perigo:hover) {
    color: var(--danger);
  }
  .c3p :global(.c3p-quadrado svg) {
    width: 18px;
    height: 18px;
  }
  .c3p :global(.c3p-secao) {
    display: flex;
    flex-direction: column;
  }
  .c3p :global(.c3p-miolo),
  .c3p :global(.c3p-vazio) {
    gap: 12px;
    padding: 14px;
  }
  .c3p :global(.c3p-vazio) {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px;
  }
  .c3p :global(.c3p-vazio p) {
    margin: 0;
    color: var(--muted);
    line-height: 1.5;
  }
  .c3p :global(.c3p-grupo) {
    border-bottom: 1px solid var(--line);
  }
  .c3p :global(.c3p-grupo > summary) {
    display: flex;
    align-items: center;
    min-height: 36px;
    padding: 0 14px;
    font-size: 13px;
    font-weight: 650;
    cursor: pointer;
    list-style: none;
  }
  .c3p :global(.c3p-grupo > summary::-webkit-details-marker) {
    display: none;
  }
  .c3p :global(.c3p-grupo > summary::after) {
    margin-left: auto;
    color: var(--muted);
    content: '▾';
    transition: transform 0.15s;
  }
  .c3p :global(.c3p-grupo:not([open]) > summary::after) {
    transform: rotate(-90deg);
  }
  .c3p :global(.c3p-grupo > summary:hover) {
    background: color-mix(in srgb, var(--ink) 5%, transparent);
  }
  .c3p :global(.c3p-corpo) {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 4px 14px 14px;
  }
  .c3p :global(.c3p-campos) {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }
  .c3p :global(.c3p-campos:disabled) {
    opacity: 0.55;
  }
  .c3p :global(.c3p-campo) {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }
  .c3p :global(.c3p-rotulo) {
    padding: 0;
    color: var(--ink);
    font-size: 12.5px;
    font-weight: 600;
  }
  .c3p :global(.c3p-campo > :is(select, input, textarea)) {
    width: 100%;
  }
  .c3p :global(.c3p-codigo) {
    resize: vertical;
    overflow-x: auto;
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: 12px;
    line-height: 1.5;
    white-space: pre;
  }
  .c3p :global(.c3p-nota) {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.45;
    overflow-wrap: anywhere;
  }
  .c3p :global(.c3p-erro) {
    margin: 0;
    color: var(--danger);
    font-size: 12px;
  }
  .c3p :global(.c3p-deslizante) {
    display: grid;
    gap: 6px;
  }
  .c3p :global(.c3p-chave) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 32px;
    font-size: 12.5px;
    font-weight: 600;
  }
  .c3p :global(.c3p-opcoes),
  .c3p :global(.c3p-linha-botoes) {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .c3p :global(.c3p-linha-botoes) {
    padding: 0;
  }
  .c3p :global(.c3p-opcoes button),
  .c3p :global(.c3p-linha-botoes button) {
    flex: 1 1 auto;
    min-height: 32px;
    padding: 4px 10px;
    font-size: 12.5px;
  }
  .c3p :global(.c3p-opcoes button[aria-pressed='true']),
  .c3p :global(.c3p-linha-botoes button[aria-pressed='true']),
  .c3p :global(.c3p-largo[aria-pressed='true']) {
    border-color: var(--accent);
    background: var(--accent-soft);
    color: var(--accent-ink);
  }
  .c3p :global(.c3p-largo),
  .c3p :global(.c3p-grande) {
    width: 100%;
    min-height: 34px;
    line-height: 1.25;
  }
  .c3p :global(.c3p-grande) {
    gap: 8px;
    min-height: 42px;
    font-weight: 650;
  }
  .c3p :global(.c3p-aviso) {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--accent-soft);
    color: var(--accent-ink);
    font-size: 12px;
    line-height: 1.4;
  }
  .c3p :global(.c3p-aviso span) {
    flex: 1;
  }
  .c3p :global(.c3p-aviso button) {
    flex: none;
    min-height: 28px;
    padding: 2px 10px;
    font-size: 12px;
  }
  .c3p > :global(.c3p-aviso) {
    margin: 10px 14px 0;
  }
  .c3p :global(.c3p-leituras) {
    display: grid;
    gap: 4px;
    margin: 0;
    padding: 8px 10px;
    border-radius: 8px;
    background: color-mix(in srgb, var(--ink) 5%, transparent);
  }
  .c3p :global(.c3p-leituras div) {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }
  .c3p :global(.c3p-leituras dt) {
    color: var(--muted);
  }
  .c3p :global(.c3p-leituras dd) {
    margin: 0;
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }
  .c3p :global(.c3p-pontos) {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .c3p :global(.c3p-pontos li) {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .c3p :global(.c3p-ponto-nome) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }
  .c3p :global(.c3p-ponto-nome small) {
    overflow: hidden;
    color: var(--muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .c3p :global(.c3p-pontos button) {
    min-height: 30px;
    padding: 2px 8px;
    font-size: 12px;
  }
  .c3p :global(.c3p-etapas) {
    gap: 4px;
  }
  .c3p :global(.c3p-marcar) {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 28px;
  }
</style>
