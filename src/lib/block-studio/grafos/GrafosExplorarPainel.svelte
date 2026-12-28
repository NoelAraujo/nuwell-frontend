<script lang="ts">
  import { nomeVertice } from '../../blocos/grafos/nomes';
  import SettingsSlider from '../../components/SettingsSlider.svelte';
  import type { DadosGrafos } from '../../blocos/grafos/modelo';
  import { distanciasBfs, histogramaGraus } from '../../grafos/algoritmos';
  import { uiGrafos } from './ui.svelte';

  let { dados, idioma }: { dados: DadosGrafos; idioma: string } = $props();
  const pt = (br: string, en: string) => (idioma === 'en-US' ? en : br);

  const distancias = $derived(distanciasBfs(dados.vertices, dados.arestas, dados.dirigido, dados.origem));
  const noAlcance = $derived(distancias.filter((k) => k <= (dados.profundidade ?? 100)).length);
  const histograma = $derived(histogramaGraus(dados.vertices, dados.arestas));
  const maxHist = $derived(Math.max(1, ...histograma.map((h) => h.quantidade)));
  const origemObj = $derived(dados.vertices.find((v) => v.id === dados.origem));
</script>

{#snippet chevron()}
  <svg class="grafo-chev" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M6 3.5 10.5 8 6 12.5" />
  </svg>
{/snippet}

<div class="explorar-painel studio-control-stack">
  <div class="resumo-card">
    <div class="resumo-topo">
      <strong>{origemObj ? `${origemObj.icone ? `${origemObj.icone} ` : ''}${origemObj.rotulo || origemObj.id}` : pt('Origem', 'Origin')}</strong>
      <span class="resumo-badge">{noAlcance}/{dados.vertices.length} {pt('no alcance', 'in reach')}</span>
    </div>
    <p class="resumo-meta">
      {dados.profundidade >= 100 ? pt('Alcance ilimitado', 'Unlimited reach') : `${dados.profundidade} ${pt('saltos', 'hops')}`} · {dados.ocultarExterior ? pt('isolado', 'isolated') : pt('atenuado', 'dimmed')}
    </p>
  </div>

  <div class="acoes-rapidas">
    <button type="button" class="acao-card" onclick={() => uiGrafos.aplicarLayout('levels')}>
      <span>{pt('Níveis BFS', 'BFS Levels')}</span>
    </button>
    <button
      type="button"
      class="acao-card"
      onclick={() => {
        uiGrafos.mutar({ profundidade: 100, ocultarExterior: false, mostrarDistancias: false });
        if (uiGrafos.separacao > 0) uiGrafos.aplicarSeparacao(0, true);
      }}
    >
      <span>{pt('Restaurar', 'Restore')}</span>
    </button>
  </div>

  <div class="grafo-acordeoes">
    <details class="grafo-secao" open>
      <summary>
        {@render chevron()}
        <span class="sec-titulo">{pt('Vizinhança', 'Neighborhood')}</span>
        <span class="sec-meta">{dados.profundidade >= 100 ? '∞' : dados.profundidade}</span>
      </summary>
      <div class="sec-corpo studio-control-stack">
        <label class="studio-control-field">
          <span>{pt('Vértice de origem', 'Origin vertex')}</span>
          <select value={dados.origem} onchange={(e) => uiGrafos.mutar({ origem: e.currentTarget.value })}>
            {#each dados.vertices as v, iv (iv)}
              <option value={v.id}>{nomeVertice(dados, v, dados.vertices.indexOf(v)) || v.id}</option>
            {/each}
          </select>
        </label>

        <label class="studio-control-field">
          <span>{pt('Profundidade da vizinhança', 'Neighborhood depth')}</span>
          <select
            value={String(dados.profundidade ?? 100)}
            onchange={(e) => uiGrafos.mutar({ profundidade: Number(e.currentTarget.value) })}
          >
            <option value="0">{pt('0 (somente origem)', '0 (origin only)')}</option>
            <option value="1">{pt('1 salto', '1 hop')}</option>
            <option value="2">{pt('2 saltos', '2 hops')}</option>
            <option value="3">{pt('3 saltos', '3 hops')}</option>
            <option value="100">{pt('Ilimitada', 'Unlimited')}</option>
          </select>
        </label>

        <div class="toggles-grupo">
          <label class="studio-control-check studio-control-switch">
            <span>{pt('Ocultar vértices fora do alcance', 'Hide vertices outside reach')}</span>
            <input
              type="checkbox"
              class="studio-switch-input"
              checked={dados.ocultarExterior}
              onchange={(e) => uiGrafos.mutar({ ocultarExterior: e.currentTarget.checked })}
            />
          </label>

          <label class="studio-control-check studio-control-switch">
            <span>{pt('Mostrar distâncias nos rótulos', 'Show distances on labels')}</span>
            <input
              type="checkbox"
              class="studio-switch-input"
              checked={dados.mostrarDistancias}
              onchange={(e) => uiGrafos.mutar({ mostrarDistancias: e.currentTarget.checked })}
            />
          </label>
        </div>
      </div>
    </details>

    <details class="grafo-secao">
      <summary>
        {@render chevron()}
        <span class="sec-titulo">{pt('Comunidades', 'Communities')}</span>
        <span class="sec-meta">{Math.round(uiGrafos.separacao)}%</span>
      </summary>
      <div class="sec-corpo">
        <SettingsSlider
          id="grafos-separacao"
          label={pt('Separar grupos', 'Separate groups')}
          min={0}
          max={100}
          step={1}
          value={uiGrafos.separacao}
          format={(v) => `${Math.round(v)}%`}
          oninput={(v) => uiGrafos.aplicarSeparacao(v, v === 0)}
        />
      </div>
    </details>

    <details class="grafo-secao" open>
      <summary>
        {@render chevron()}
        <span class="sec-titulo">{pt('Histograma de graus', 'Degree histogram')}</span>
        <span class="sec-meta">{histograma.length} {pt('níveis', 'bins')}</span>
      </summary>
      <div class="sec-corpo">
        <div class="histograma">
          {#each histograma as item (item.grau)}
            <div class="barra-item">
              <span class="rotulo">{pt('Grau', 'Deg')} {item.grau}</span>
              <div class="trilha">
                <div class="preenchimento" style:width={`${(item.quantidade * 100) / maxHist}%`}></div>
              </div>
              <output class="valor">{item.quantidade}</output>
            </div>
          {/each}
        </div>
      </div>
    </details>
  </div>
</div>

<style>
  .resumo-card {
    display: grid;
    gap: 5px;
    padding: 10px 12px;
    border-radius: 12px;
    background: var(--surface-subtle, color-mix(in srgb, var(--line) 16%, transparent));
  }
  .resumo-topo {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .resumo-badge {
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
    min-height: 36px;
    padding: 6px 10px;
    font-size: 12.5px;
    font-weight: 600;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--panel, #ffffff);
  }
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
  }
  .grafo-secao > summary::-webkit-details-marker {
    display: none;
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
  }
  .sec-meta {
    font-size: 11.5px;
    font-weight: 500;
    color: var(--muted, #64748b);
    font-variant-numeric: tabular-nums;
  }
  .sec-corpo {
    padding: 2px 0 14px;
  }
  .toggles-grupo {
    display: grid;
    gap: 2px;
    padding: 4px 12px;
    border-radius: var(--radius-sm, 8px);
    background: var(--surface-subtle, color-mix(in srgb, var(--line) 12%, transparent));
  }
  .histograma {
    display: grid;
    gap: 6px;
    font-size: 12px;
  }
  .barra-item {
    display: grid;
    grid-template-columns: 56px 1fr 24px;
    align-items: center;
    gap: 8px;
  }
  .barra-item .rotulo {
    color: var(--muted, #5c6b80);
  }
  .barra-item .valor {
    text-align: right;
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }
  .trilha {
    height: 8px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--line, #888) 28%, transparent);
    overflow: hidden;
  }
  .preenchimento {
    height: 100%;
    background: var(--accent, #5845d9);
    border-radius: 999px;
  }
</style>
