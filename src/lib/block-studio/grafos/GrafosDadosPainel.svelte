<script lang="ts">
  import type { DadosGrafos, TipoGeradorGrafo } from '../../blocos/grafos/modelo';
  import { CONTROLES_GERADORES, NOMES_GERADORES } from '../../grafos/geradores';
  import { formatarTextoGrafo } from '../../grafos/texto';
  import { uiGrafos } from './ui.svelte';

  let { dados, idioma }: { dados: DadosGrafos; idioma: string } = $props();
  const pt = (br: string, en: string) => (idioma === 'en-US' ? en : br);

  // Código (texto DSL / JSON / avulso v1)
  let formatoCodigo = $state<'dsl' | 'json' | 'v1'>('dsl');
  let rascunhoCodigo = $state<string | null>(null);
  let erroCodigo = $state('');

  const textoAtual = $derived.by(() => {
    if (rascunhoCodigo !== null) return rascunhoCodigo;
    if (formatoCodigo === 'dsl') return formatarTextoGrafo(dados);
    if (formatoCodigo === 'v1') return uiGrafos.exportarAvulso();
    return JSON.stringify(dados, null, 2);
  });

  function aplicarCodigo() {
    const src = textoAtual;
    const ok =
      formatoCodigo === 'dsl'
        ? uiGrafos.aplicarTexto(src)
        : formatoCodigo === 'v1'
          ? uiGrafos.importarAvulso(src)
          : uiGrafos.aplicarJson(src);
    if (ok) {
      erroCodigo = '';
      rascunhoCodigo = null;
    } else {
      erroCodigo = uiGrafos.erro;
    }
  }

  // Geradores
  const modelos = Object.keys(NOMES_GERADORES) as TipoGeradorGrafo[];
  let modelo = $state<TipoGeradorGrafo>('tree');
  let params = $state<Record<string, string>>({});

  function resetParams(m: TipoGeradorGrafo) {
    params = Object.fromEntries(CONTROLES_GERADORES[m].map((c) => [c.chave, String(c.padrao)]));
  }
  $effect(() => {
    resetParams(modelo);
  });

  // Matriz de adjacência
  const indiceMatriz = $derived.by(() => {
    const mapa = new Map(dados.vertices.map((v, i) => [v.id, i]));
    const idx = dados.vertices.map(() => new Map<number, number>());
    dados.arestas.forEach((a, k) => {
      const i = mapa.get(a.de);
      const j = mapa.get(a.para);
      if (i === undefined || j === undefined) return;
      idx[i].set(j, k);
      if (!dados.dirigido) idx[j].set(i, k);
    });
    return idx;
  });
</script>

{#if uiGrafos.subVista === 'matriz'}
  <div class="subpainel">
    <h4>{dados.dirigido ? pt('Matriz dirigida', 'Directed matrix') : pt('Matriz simétrica', 'Symmetric matrix')}</h4>
    {#if !dados.vertices.length}
      <p class="dica">{pt('Adicione vértices para editar a matriz.', 'Add vertices to edit the matrix.')}</p>
    {:else}
      <div class="matriz-scroll">
        <table class="matriz-tabela">
          <thead>
            <tr>
              <th></th>
              {#each dados.vertices as v (v.id)}
                <th title={v.rotulo || v.id}>{v.id}</th>
              {/each}
            </tr>
          </thead>
          <tbody>
            {#each dados.vertices as vi, i (vi.id)}
              <tr>
                <th title={vi.rotulo || vi.id}>{vi.id}</th>
                {#each dados.vertices as vj, j (vj.id)}
                  {@const eIdx = indiceMatriz[i]?.get(j)}
                  {@const aresta = eIdx !== undefined ? dados.arestas[eIdx] : undefined}
                  <td>
                    <input
                      aria-label={`${vi.id} → ${vj.id}`}
                      disabled={i === j}
                      value={i === j ? '' : aresta !== undefined ? String(aresta.peso) : ''}
                      placeholder="·"
                      onfocus={() =>
                        (uiGrafos.hoverVisual = {
                          nodes: { [i]: '#e04c72', [j]: '#e04c72' },
                          edges: eIdx !== undefined ? { [eIdx]: '#e04c72' } : {},
                        })}
                      onblur={() => (uiGrafos.hoverVisual = null)}
                      onchange={(e) => {
                        const ok = uiGrafos.editarCelulaMatriz(i, j, e.currentTarget.value);
                        if (!ok) e.currentTarget.value = aresta !== undefined ? String(aresta.peso) : '';
                      }}
                    />
                  </td>
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <p class="dica">{pt('Célula vazia remove a ligação; 0 é um peso válido.', 'Empty removes edge; 0 is a valid weight.')}</p>
    {/if}
  </div>
{:else if uiGrafos.subVista === 'lista'}
  <div class="subpainel">
    <h4>{pt('Lista de adjacência', 'Adjacency list')}</h4>
    <ul class="lista-adj">
      {#each dados.vertices as v, i (v.id)}
        {@const viz = dados.arestas.filter((a) => (dados.dirigido ? a.de === v.id : a.de === v.id || a.para === v.id))}
        <li>
          <button type="button" class="link-v" onclick={() => uiGrafos.selecionar(i)}>
            <span><strong>{v.rotulo || v.id}</strong></span>
          </button>
          <span class="vizinhos">
            {#if viz.length}
              {viz.map((a) => `${a.de === v.id ? a.para : a.de} (${a.peso})`).join(', ')}
            {:else}
              {pt('sem ligações', 'no edges')}
            {/if}
          </span>
        </li>
      {/each}
    </ul>
  </div>
{:else if uiGrafos.subVista === 'codigo'}
  <div class="subpainel">
    <div class="par">
      <button
        type="button"
        aria-pressed={formatoCodigo === 'dsl'}
        onclick={() => {
          formatoCodigo = 'dsl';
          rascunhoCodigo = null;
          erroCodigo = '';
        }}
      >
        {pt('Texto', 'Text')}
      </button>
      <button
        type="button"
        aria-pressed={formatoCodigo === 'json'}
        onclick={() => {
          formatoCodigo = 'json';
          rascunhoCodigo = null;
          erroCodigo = '';
        }}
      >
        JSON
      </button>
      <button
        type="button"
        aria-pressed={formatoCodigo === 'v1'}
        onclick={() => {
          formatoCodigo = 'v1';
          rascunhoCodigo = null;
          erroCodigo = '';
        }}
      >
        NDJSON v1
      </button>
    </div>
    <textarea
      class="area-codigo"
      class:invalido={Boolean(erroCodigo)}
      rows="10"
      spellcheck="false"
      value={textoAtual}
      oninput={(e) => {
        rascunhoCodigo = e.currentTarget.value;
      }}
    ></textarea>
    <button type="button" onclick={aplicarCodigo}>{pt('Aplicar código', 'Apply code')}</button>
    {#if erroCodigo}
      <p role="alert" class="erro">{erroCodigo}</p>
    {:else}
      <p class="dica">
        {#if formatoCodigo === 'dsl'}
          {pt('Use A -> B : 2 (dirigido), A -- B : 0 (sem direção) ou isolado A cor=#5845d9 rotulo="Nome".', 'Use A -> B : 2 (directed), A -- B : 0 (undirected), or isolado A cor=#5845d9 rotulo="Name".')}
        {:else if formatoCodigo === 'v1'}
          {pt('Formato NDJSON avulso do protótipo (grafo v1). Cole para importar ou copie para exportar.', 'Standalone prototype NDJSON (grafo v1). Paste to import or copy to export.')}
        {:else}
          {pt('Dados estruturados completos do bloco em JSON.', 'Full structured block data in JSON.')}
        {/if}
      </p>
    {/if}
  </div>
{:else if uiGrafos.subVista === 'gerar'}
  <div class="subpainel">
    <h4>{pt('Gerar estrutura', 'Generate network')}</h4>
    <label>
      {pt('Modelo', 'Model')}
      <select
        value={modelo}
        onchange={(e) => {
          modelo = e.currentTarget.value as TipoGeradorGrafo;
        }}
      >
        {#each modelos as m (m)}
          <option value={m}>{idioma === 'en-US' ? NOMES_GERADORES[m].en : NOMES_GERADORES[m].pt}</option>
        {/each}
      </select>
    </label>
    {#each CONTROLES_GERADORES[modelo] as c (c.chave)}
      <label>
        {idioma === 'en-US' ? c.rotuloEn : c.rotulo}
        <input
          type={c.chave === 'layers' ? 'text' : 'number'}
          step={c.max !== undefined && c.max <= 1 ? '0.05' : '1'}
          min={c.min}
          max={c.max}
          value={params[c.chave] ?? String(c.padrao)}
          oninput={(e) => {
            params = { ...params, [c.chave]: e.currentTarget.value };
          }}
        />
      </label>
    {/each}
    <button type="button" onclick={() => uiGrafos.aplicarGerador(modelo, params)}>
      {pt('Gerar grafo', 'Generate graph')}
    </button>
  </div>
{/if}

<style>
  .subpainel {
    display: grid;
    gap: 10px;
    min-width: 0;
  }
  h4,
  p {
    margin: 0;
  }
  .dica {
    font-size: 12px;
    color: var(--muted, #5c6b80);
  }
  .erro {
    font-size: 12px;
    color: var(--danger, #b23942);
  }
  .par {
    display: flex;
    gap: 6px;
  }
  .par > button {
    flex: 1;
    min-height: 28px;
    font-size: 12px;
  }
  button[aria-pressed='true'] {
    color: var(--accent);
    border-color: currentColor;
  }
  .matriz-scroll {
    overflow: auto;
    max-height: 300px;
    border: 1px solid var(--line, rgba(128, 128, 128, 0.25));
    border-radius: 6px;
  }
  .matriz-tabela {
    border-collapse: collapse;
    font-size: 12px;
  }
  .matriz-tabela th,
  .matriz-tabela td {
    border: 1px solid var(--line, rgba(128, 128, 128, 0.2));
    padding: 2px;
    text-align: center;
  }
  .matriz-tabela input {
    width: 44px;
    min-width: 44px;
    text-align: center;
    padding: 2px;
    border: 0;
    background: transparent;
  }
  .lista-adj {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 6px;
  }
  .lista-adj li {
    display: flex;
    align-items: baseline;
    gap: 8px;
    font-size: 12px;
    border-bottom: 1px solid var(--line, rgba(128, 128, 128, 0.16));
    padding-bottom: 4px;
  }
  .link-v {
    display: flex;
    justify-content: flex-start;
    text-align: left;
    border: 0;
    min-height: 22px;
    padding: 0 4px;
    background: transparent;
  }
  .link-v span {
    flex: 1;
    text-align: left;
  }
  .vizinhos {
    color: var(--muted, #5c6b80);
    word-break: break-word;
  }
  .area-codigo {
    width: 100%;
    font-family: ui-monospace, monospace;
    font-size: 12px;
    padding: 8px;
    border-radius: 6px;
    border: 1px solid var(--line, rgba(128, 128, 128, 0.3));
    resize: vertical;
  }
  .area-codigo.invalido {
    border-color: var(--danger, #b23942);
  }
</style>
