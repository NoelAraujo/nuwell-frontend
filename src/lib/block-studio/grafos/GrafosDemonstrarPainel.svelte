<script lang="ts">
  import { nomeVertice } from '../../blocos/grafos/nomes';
  import SettingsSlider from '../../components/SettingsSlider.svelte';
  import type { AlgoritmoGrafo, DadosGrafos } from '../../blocos/grafos/modelo';
  import { ALGORITMOS_GRAFO, PSEUDOCODIGO, compararAlgoritmos, quadrosGrafo } from '../../grafos/algoritmos';
  import { uiGrafos } from './ui.svelte';

  let { dados, idioma }: { dados: DadosGrafos; idioma: string } = $props();
  const pt = (br: string, en: string) => (idioma === 'en-US' ? en : br);

  const quadros = $derived(quadrosGrafo(dados));
  const passoAtual = $derived(Math.min(dados.passo, quadros.length));
  const quadro = $derived(passoAtual > 0 ? quadros[passoAtual - 1] : null);
  const comparacao = $derived(
    uiGrafos.compararAberto ? compararAlgoritmos(dados, [dados.algoritmo, uiGrafos.algoritmoComparar]) : [],
  );

  function definirPasso(novo: number) {
    uiGrafos.parar();
    uiGrafos.mutar({ passo: Math.max(0, Math.min(quadros.length, novo)) }, { registrar: false, resetPasso: false });
  }

  const nomeNo = (idx: number) => { const v = dados.vertices[idx]; return (v && nomeVertice(dados, v, idx)) || v?.id || String(idx); };
</script>

{#snippet chevron()}
  <svg class="grafo-chev" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M6 3.5 10.5 8 6 12.5" />
  </svg>
{/snippet}

<div class="demonstrar-painel studio-control-stack">
  <div class="resumo-card">
    <div class="resumo-topo">
      <strong>{dados.algoritmo}</strong>
      <span class="resumo-badge">{pt('Passo', 'Step')} {passoAtual}/{quadros.length}</span>
    </div>
    <p class="resumo-meta">{quadro?.msg ?? pt('Rede inicial pronta para demonstração.', 'Initial network ready.')}</p>
    {#if quadro?.pending}
      <p class="fronteira">{quadro.pending}</p>
    {/if}
  </div>

  <div class="toggles-grupo">
    <label class="studio-control-check studio-control-switch">
      <span>{pt('Avançar por clique na apresentação', 'Advance on click during presentation')}</span>
      <input
        type="checkbox"
        class="studio-switch-input"
        checked={dados.porEtapas}
        onchange={(e) => uiGrafos.mutar({ porEtapas: e.currentTarget.checked })}
      />
    </label>
  </div>

  <label class="studio-control-field">
    <span>{pt('Algoritmo', 'Algorithm')}</span>
    <select
      value={dados.algoritmo}
      onchange={(e) => {
        uiGrafos.parar();
        uiGrafos.mutar({ algoritmo: e.currentTarget.value as AlgoritmoGrafo, passo: 0 });
      }}
    >
      {#each ALGORITMOS_GRAFO as nome (nome)}
        <option value={nome}>{nome}</option>
      {/each}
    </select>
  </label>

  {#if dados.algoritmo !== 'Kruskal'}
    <div class="studio-control-row">
      <label class="studio-control-field">
        <span>{pt('Origem', 'Start')}</span>
        <select value={dados.origem} onchange={(e) => uiGrafos.mutar({ origem: e.currentTarget.value })}>
          {#each dados.vertices as v, iv (iv)}<option value={v.id}>{nomeVertice(dados, v, dados.vertices.indexOf(v)) || v.id}</option>{/each}
        </select>
      </label>
      {#if !['Propagação', 'Prim', 'Kruskal'].includes(dados.algoritmo)}
        <label class="studio-control-field">
          <span>{pt('Destino', 'Goal')}</span>
          <select value={dados.destino} onchange={(e) => uiGrafos.mutar({ destino: e.currentTarget.value })}>
            <option value="">{pt('Nenhum (percorre tudo)', 'None (visit everything)')}</option>
            {#each dados.vertices as v, iv (iv)}<option value={v.id}>{nomeVertice(dados, v, dados.vertices.indexOf(v)) || v.id}</option>{/each}
          </select>
        </label>
      {/if}
    </div>
  {/if}

  {#if dados.algoritmo === 'Propagação'}
    <label class="studio-control-field">
      <span>{pt('Limite de saltos', 'Hop limit')}</span>
      <input
        type="number"
        min="0"
        max="64"
        value={dados.saltos}
        onchange={(e) => uiGrafos.mutar({ saltos: e.currentTarget.valueAsNumber })}
      />
    </label>
  {/if}

  <div class="controles-play">
    <button
      type="button"
      class:ativo={uiGrafos.reproduzindo}
      onclick={() => (uiGrafos.reproduzindo ? uiGrafos.parar() : uiGrafos.iniciarReproducao())}
    >
      {uiGrafos.reproduzindo ? pt('Pausar', 'Pause') : pt('Iniciar', 'Play')}
    </button>
    <button type="button" disabled={passoAtual <= 0} onclick={() => definirPasso(passoAtual - 1)}>←</button>
    <button type="button" disabled={passoAtual >= quadros.length} onclick={() => definirPasso(passoAtual + 1)}>→</button>
    <button type="button" onclick={() => definirPasso(0)}>{pt('Início', 'Start')}</button>
    <button type="button" onclick={() => definirPasso(quadros.length)}>{pt('Resultado', 'Result')}</button>
  </div>

  <SettingsSlider
    id="grafos-passo"
    label={pt('Passo inicial', 'Initial step')}
    min={0}
    max={Math.max(1, quadros.length)}
    step={1}
    value={passoAtual}
    format={(v) => `${Math.round(v)} / ${quadros.length}`}
    oninput={(v) => definirPasso(v)}
  />

  <div class="grafo-acordeoes">
    <details class="grafo-secao" open>
      <summary>
        {@render chevron()}
        <span class="sec-titulo">{pt('Pseudocódigo', 'Pseudocode')}</span>
        <span class="sec-meta">{dados.algoritmo}</span>
      </summary>
      <div class="sec-corpo">
        <pre class="pseudo">{#each PSEUDOCODIGO[dados.algoritmo] as linha, i (i)}<span class:ativa={quadro?.line === i}>{linha}
</span>{/each}</pre>
      </div>
    </details>

    <details class="grafo-secao">
      <summary>
        {@render chevron()}
        <span class="sec-titulo">{pt('Velocidade de reprodução', 'Playback speed')}</span>
        <span class="sec-meta">{dados.velocidade} ms</span>
      </summary>
      <div class="sec-corpo">
        <SettingsSlider
          id="grafos-velocidade"
          label={pt('Velocidade', 'Speed')}
          min={150}
          max={1800}
          step={50}
          value={dados.velocidade}
          format={(v) => `${Math.round(v)} ms`}
          oninput={(v) => uiGrafos.mutar({ velocidade: v }, { registrar: false, resetPasso: false })}
        />
      </div>
    </details>

    {#if quadro && Object.keys(quadro.dist).length > 0}
      <details class="grafo-secao">
        <summary>
          {@render chevron()}
          <span class="sec-titulo">{pt('Tabela de estados', 'State table')}</span>
          <span class="sec-meta">{Object.keys(quadro.dist).length}</span>
        </summary>
        <div class="sec-corpo">
          <table class="tabela-dist">
            <thead>
              <tr>
                <th>{pt('Vértice', 'Vertex')}</th>
                <th>{dados.algoritmo === 'Kruskal' ? pt('Comp.', 'Comp.') : dados.algoritmo === 'Prim' ? pt('Peso', 'Weight') : pt('Dist.', 'Dist.')}</th>
                <th>{pt('Pred.', 'Pred.')}</th>
              </tr>
            </thead>
            <tbody>
              {#each Object.entries(quadro.dist) as [idxStr, val] (idxStr)}
                {@const idx = Number(idxStr)}
                <tr>
                  <td>{nomeNo(idx)}</td>
                  <td>{val}</td>
                  <td>{quadro.pred[idx] !== undefined ? nomeNo(quadro.pred[idx]) : '—'}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </details>
    {/if}

    <details class="grafo-secao">
      <summary>
        {@render chevron()}
        <span class="sec-titulo">{pt('Comparar algoritmos', 'Compare algorithms')}</span>
        <span class="sec-meta">{uiGrafos.algoritmoComparar}</span>
      </summary>
      <div class="sec-corpo studio-control-stack">
        <div class="toggles-grupo">
          <label class="studio-control-check studio-control-switch">
            <span>{pt('Ativar comparação', 'Enable comparison')}</span>
            <input
              type="checkbox"
              class="studio-switch-input"
              checked={uiGrafos.compararAberto}
              onchange={(e) => (uiGrafos.compararAberto = e.currentTarget.checked)}
            />
          </label>
        </div>
        {#if uiGrafos.compararAberto}
          <label class="studio-control-field">
            <span>{pt('Comparar com', 'Compare with')}</span>
            <select
              value={uiGrafos.algoritmoComparar}
              onchange={(e) => (uiGrafos.algoritmoComparar = e.currentTarget.value as AlgoritmoGrafo)}
            >
              {#each ALGORITMOS_GRAFO as alg (alg)}<option value={alg}>{alg}</option>{/each}
            </select>
          </label>
          <table class="tabela-dist">
            <thead>
              <tr>
                <th>{pt('Algoritmo', 'Algorithm')}</th>
                <th>{pt('Passos', 'Steps')}</th>
                <th>{pt('Resultado', 'Result')}</th>
              </tr>
            </thead>
            <tbody>
              {#each comparacao as item, i (i)}
                <tr>
                  <td>{item.algoritmo}</td>
                  <td>{item.passos}</td>
                  <td>{item.mensagemFinal}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        {/if}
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
    font-variant-numeric: tabular-nums;
  }
  .resumo-meta,
  .fronteira {
    margin: 0;
    font-size: 12px;
  }
  .resumo-meta {
    color: var(--muted, #5c6b80);
  }
  .fronteira {
    color: var(--accent, #3b82f6);
    font-weight: 600;
  }
  .toggles-grupo {
    display: grid;
    gap: 2px;
    padding: 4px 12px;
    border-radius: var(--radius-sm, 8px);
    background: var(--surface-subtle, color-mix(in srgb, var(--line) 12%, transparent));
  }
  .controles-play {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .controles-play button {
    flex: 1;
    min-height: 32px;
    padding: 4px 8px;
    font-size: 12px;
    border-radius: var(--radius-sm, 8px);
  }
  .controles-play button.ativo {
    color: var(--accent);
    border-color: var(--accent);
    font-weight: 600;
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
  .pseudo {
    margin: 0;
    padding: 8px 10px;
    border-radius: var(--radius-sm, 8px);
    background: color-mix(in srgb, var(--line, #888) 12%, transparent);
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: 11.5px;
    line-height: 1.45;
    white-space: pre-wrap;
  }
  .pseudo span.ativa {
    display: inline-block;
    width: 100%;
    padding: 1px 4px;
    margin: 0 -4px;
    background: color-mix(in srgb, #f59e0b 28%, transparent);
    border-radius: 4px;
    font-weight: 700;
  }
  .tabela-dist {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
  }
  .tabela-dist th,
  .tabela-dist td {
    text-align: left;
    padding: 4px 6px;
    border-bottom: 1px solid var(--line, rgba(128, 128, 128, 0.2));
  }
</style>
