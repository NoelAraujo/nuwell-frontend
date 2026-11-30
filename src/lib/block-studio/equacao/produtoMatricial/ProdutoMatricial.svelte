<script lang="ts">
  import LatexMath from '../../../components/LatexMath.svelte';
  import { ZOOM_DEFAULT, ZOOM_STEP } from '../../../zoom/zoomLimits';
  import { carregarMotor, mensagemErro } from '../graficos/index';
  import {
    celulasConcluidas,
    chaveDaCelula,
    destaqueEmA,
    destaqueEmB,
    estadoEmC,
    focoDoPasso,
    formatarValor,
    hexOuPadrao,
    indiceAoTrocarModo,
    latexDoPasso,
    legendaDoPasso,
    misturarHex,
    passosDoModo,
    produtoDoMotor,
    valorDaCelulaAtiva,
    type CoresLatex,
    type ModoPassos,
    type ProdutoMatricial,
  } from './modelo';
  import { preferenciasProduto as prefs } from './preferencias.svelte';

  let { esquerda, direita }: { esquerda: number[][]; direita: number[][] } = $props();

  let raiz = $state<HTMLElement>();
  let produto = $state<ProdutoMatricial | null>(null);
  let erro = $state('');
  let indice = $state(0);
  let campoPasso = $derived(String(indice + 1));

  // O motor chega sob demanda; uma resposta que chega depois de trocarem as matrizes é descartada.
  $effect(() => {
    const a = esquerda;
    const b = direita;
    let cancelado = false;
    produto = null;
    erro = '';
    indice = 0;
    void carregarMotor()
      .then((motor) => {
        if (cancelado) return;
        produto = produtoDoMotor(motor.multiplyMatrices(a, b));
      })
      .catch((falha: unknown) => {
        if (!cancelado) erro = mensagemErro(falha);
      });
    return () => {
      cancelado = true;
    };
  });

  const passos = $derived(produto ? passosDoModo(produto.passos, prefs.modo) : []);
  const passo = $derived(passos[indice] ?? null);
  const foco = $derived(passo ? focoDoPasso(passo) : null);
  const concluidas = $derived(celulasConcluidas(passos, indice));
  const totalTermos = $derived(esquerda[0]?.length ?? 0);
  const legenda = $derived(passo ? legendaDoPasso(passo, totalTermos) : '');
  const noInicio = $derived(indice <= 0);
  const noFim = $derived(indice >= passos.length - 1);
  // O LaTeX só aceita `#rrggbb`: as cores vêm dos tokens do tema, já resolvidos em hex.
  const cores = $derived.by<CoresLatex>(() => {
    const css = raiz ? getComputedStyle(raiz) : null;
    const ler = (nome: string, padrao: string) => hexOuPadrao(css?.getPropertyValue(nome) ?? '', padrao);
    const resultado = ler('--pm-resultado', '#1f8a9c');
    const fundo = ler('--pm-fundo', '#ffffff');
    return {
      linha: ler('--pm-linha', '#648c78'),
      coluna: ler('--pm-coluna', '#a33131'),
      resultado,
      apagado: misturarHex(ler('--pm-apagado', '#5d6a71'), fundo, 0.55),
      caixa: misturarHex(resultado, fundo, 0.16),
    };
  });
  const latex = $derived(passo ? latexDoPasso(passo, cores) : '');

  function ir(destino: number) {
    indice = Math.max(0, Math.min(passos.length - 1, destino));
  }
  function trocarModo(modo: ModoPassos) {
    if (!produto || modo === prefs.modo) return;
    indice = indiceAoTrocarModo(passos, indice, passosDoModo(produto.passos, modo), modo);
    prefs.modo = modo;
  }
  function confirmarCampo() {
    const numero = Number.parseInt(campoPasso, 10);
    if (numero >= 1 && numero <= passos.length) ir(numero - 1);
    else campoPasso = String(indice + 1);
  }
  function teclas(evento: KeyboardEvent) {
    const alvo = evento.target as HTMLElement | null;
    if (
      !produto ||
      evento.ctrlKey ||
      evento.metaKey ||
      evento.altKey ||
      alvo?.closest('input, textarea, [contenteditable]')
    )
      return;
    if (evento.key === 'ArrowRight') ir(indice + 1);
    else if (evento.key === 'ArrowLeft') ir(indice - 1);
    else if (evento.key === '+' || evento.key === '=') prefs.ajustarZoom(prefs.zoom + ZOOM_STEP);
    else if (evento.key === '-') prefs.ajustarZoom(prefs.zoom - ZOOM_STEP);
    else if (evento.key === '0') prefs.ajustarZoom(ZOOM_DEFAULT);
    else return;
    evento.preventDefault();
  }
</script>

<svelte:window onkeydowncapture={teclas} />

{#snippet tabela(matriz: number[][], nome: 'A' | 'B' | 'C')}
  {@const colunas = matriz[0]?.length ?? 0}
  <div class="pm-bloco" class:pm-bloco--resultado={nome === 'C'}>
    <span class="pm-rotulo">{nome} <small>{matriz.length}×{colunas}</small></span>
    <div class="pm-moldura">
      <table class="pm-tabela" aria-label={`Matriz ${nome}`}>
        <thead>
          <tr>
            <th class="pm-canto" aria-hidden="true"></th>
            {#each matriz[0] ?? [] as _, c (c)}
              <th
                scope="col"
                class:cab-coluna={nome === 'B' && foco?.coluna === c}
                class:cab-resultado={nome === 'C' && foco?.coluna === c}
              >
                {c + 1}
              </th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each matriz as linha, r (r)}
            <tr>
              <th
                scope="row"
                class:cab-linha={nome === 'A' && foco?.linha === r}
                class:cab-resultado={nome === 'C' && foco?.linha === r}
              >
                {r + 1}
              </th>
              {#each linha as valor, c (c)}
                {#if nome === 'C' && passo}
                  {@const estado = estadoEmC(r, c, passo, concluidas)}
                  <td class={`c-${estado}`} class:zero={valor === 0 && estado !== 'pendente'}>
                    {estado === 'pendente'
                      ? '?'
                      : formatarValor(estado === 'ativa' || estado === 'parcial' ? valorDaCelulaAtiva(passo) : valor)}
                  </td>
                {:else}
                  {@const destaque = foco ? (nome === 'A' ? destaqueEmA(r, c, foco) : destaqueEmB(r, c, foco)) : null}
                  <td
                    class:a-forte={nome === 'A' && destaque === 'forte'}
                    class:a-contexto={nome === 'A' && destaque === 'contexto'}
                    class:b-forte={nome === 'B' && destaque === 'forte'}
                    class:b-contexto={nome === 'B' && destaque === 'contexto'}
                    class:foco-termo={destaque === 'forte' && foco?.k !== null}
                    class:zero={valor === 0}
                  >
                    {formatarValor(valor)}
                  </td>
                {/if}
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </div>
{/snippet}

<div class="pm" bind:this={raiz} class:sem-indices={!prefs.indices} data-produto-matricial>
  {#if erro}
    <p class="pm-aviso" role="alert">{erro}</p>
  {:else if !produto || !passo || !foco}
    <p class="pm-aviso" role="status">Calculando…</p>
  {:else}
    <div class="pm-janela">
      <header class="pm-barra">
        <div class="pm-grupo">
          <button
            type="button"
            class="pm-alternar"
            class:ativo={prefs.indices}
            aria-pressed={prefs.indices}
            onclick={() => (prefs.indices = !prefs.indices)}
            title={prefs.indices
              ? 'Esconder os números das linhas e colunas'
              : 'Mostrar os números das linhas e colunas'}
          >
            # <span class="pm-rotulo-curto">Índices</span>
          </button>
        </div>
        <div class="pm-grupo" role="group" aria-label="Modo do passo a passo">
          <button
            type="button"
            class="pm-alternar"
            class:ativo={prefs.modo === 'celula'}
            aria-pressed={prefs.modo === 'celula'}
            onclick={() => trocarModo('celula')}
            title="Um passo por célula do resultado"
          >
            Célula
          </button>
          <button
            type="button"
            class="pm-alternar"
            class:ativo={prefs.modo === 'termo'}
            aria-pressed={prefs.modo === 'termo'}
            onclick={() => trocarModo('termo')}
            title="Um passo por termo da soma"
          >
            Termo
          </button>
        </div>
        {#if passos.length > 1}
          <nav class="pm-passos" aria-label="Navegação de passos">
            <button
              type="button"
              class="pm-extremo"
              disabled={noInicio}
              onclick={() => ir(0)}
              title="Primeiro passo"
              aria-label="Primeiro passo"
            >
              ⏮
            </button>
            <button
              type="button"
              disabled={noInicio}
              onclick={() => ir(indice - 1)}
              title="Passo anterior"
              aria-label="Passo anterior"
            >
              ◀
            </button>
            <input
              type="text"
              inputmode="numeric"
              bind:value={campoPasso}
              onblur={confirmarCampo}
              onkeydown={(e) => {
                if (e.key === 'Enter') {
                  confirmarCampo();
                  e.currentTarget.blur();
                }
              }}
              aria-label="Número do passo atual"
            />
            <span class="pm-total">/ {passos.length}</span>
            <button
              type="button"
              class="pm-proximo"
              disabled={noFim}
              onclick={() => ir(indice + 1)}
              title="Próximo passo"
              aria-label="Próximo passo"
            >
              ▶
            </button>
            <button
              type="button"
              class="pm-extremo"
              disabled={noFim}
              onclick={() => ir(passos.length - 1)}
              title="Último passo"
              aria-label="Último passo"
            >
              ⏭
            </button>
          </nav>
        {/if}
      </header>

      <div class="pm-area" style:zoom={prefs.zoom}>
        <section class="pm-cartao">
          <div class="pm-equacao">
            {@render tabela(produto.esquerda, 'A')}
            <span class="pm-op">×</span>
            {@render tabela(produto.direita, 'B')}
            <div class="pm-resultado">
              <span class="pm-op">=</span>
              {@render tabela(produto.resultado, 'C')}
            </div>
          </div>
          <section class="pm-formula" aria-live="polite" data-chave={chaveDaCelula(passo.linha, passo.coluna)}>
            {#if legenda}<p class="pm-legenda">{legenda}</p>{/if}
            <LatexMath {latex} />
          </section>
        </section>
      </div>
    </div>
  {/if}
</div>

<style>
  .pm {
    --pm-linha: var(--success);
    --pm-coluna: var(--danger);
    --pm-resultado: var(--accent);
    --pm-apagado: var(--muted);
    --pm-fundo: var(--panel);
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }

  .pm-aviso {
    margin: 0;
    padding: 18px;
    color: var(--muted);
  }

  /* ── A janela: o container que as @container medem (a largura do diálogo, não a da tela) ── */
  .pm-janela {
    container: pm / inline-size;
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    background: linear-gradient(180deg, var(--surface-sunken), var(--panel));
  }
  .pm-barra {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--line-soft);
    background: color-mix(in srgb, var(--panel) 92%, transparent);
  }
  .pm-grupo {
    display: inline-flex;
    gap: 2px;
    padding: 2px 3px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
  }
  .pm-alternar {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    height: 24px;
    padding: 0 8px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--muted);
    font-size: var(--font-size-sm);
    font-weight: 700;
    cursor: pointer;
  }
  .pm-alternar:hover {
    background: var(--panel);
    color: var(--ink);
  }
  .pm-alternar.ativo {
    border-color: var(--line);
    background: var(--panel);
    color: var(--accent);
    box-shadow: 0 1px 3px #0000000f;
  }
  .pm-passos {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    margin-left: auto;
    padding: 2px 4px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
  }
  .pm-passos button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--ink);
    font-size: var(--font-size-md);
    cursor: pointer;
  }
  .pm-passos button:hover:not(:disabled) {
    border-color: var(--line);
    background: var(--panel);
    color: var(--accent);
  }
  .pm-passos button:disabled {
    opacity: 0.3;
    cursor: default;
  }
  .pm-passos .pm-proximo {
    border-color: color-mix(in srgb, var(--accent) 35%, transparent);
    background: var(--accent-soft);
    color: var(--accent);
  }
  .pm-passos input {
    width: 30px;
    height: 24px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    font: 800 var(--font-size-md) var(--font-mono);
    text-align: center;
  }
  .pm-passos input:focus {
    outline: 2px solid color-mix(in srgb, var(--accent) 40%, transparent);
    outline-offset: 0;
  }
  .pm-total {
    color: var(--muted);
    font: 700 var(--font-size-sm) var(--font-mono);
    white-space: nowrap;
  }

  /* ── Área com zoom (a barra de passos não escala) ── */
  .pm-area {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 24px 22px;
  }
  .pm-cartao {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 20px;
    width: min(100%, 880px);
    margin-inline: auto;
    padding: 22px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    background: var(--panel);
    box-shadow: var(--shadow-tile);
  }
  .pm-equacao {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: center;
    gap: 16px;
    width: 100%;
    overflow-x: auto;
  }
  .pm-resultado {
    display: flex;
    align-items: flex-start;
    gap: 16px;
    max-width: 100%;
  }
  .pm-resultado > .pm-op {
    align-self: center;
  }
  .pm-op {
    align-self: center;
    padding: 0 4px;
    color: var(--muted);
    font-size: 1.6rem;
    font-weight: 300;
  }
  .pm-bloco {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
  }
  .pm-rotulo {
    color: var(--muted);
    font-weight: 600;
  }
  .pm-rotulo small {
    font-size: 0.75em;
    opacity: 0.85;
  }

  /* ── Matriz como TABELA HTML (mesmo vocabulário do tableau do Simplex) ── */
  .pm-moldura {
    max-width: 100%;
    overflow: auto;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-sm);
    background: var(--panel);
    box-shadow: var(--shadow-preview);
  }
  .pm-bloco--resultado .pm-moldura {
    border-color: color-mix(in srgb, var(--pm-resultado) 45%, transparent);
  }
  .pm-tabela {
    border-collapse: separate;
    border-spacing: 0;
    font: 0.95rem var(--font-mono);
    font-variant-numeric: tabular-nums;
  }
  .pm-tabela th,
  .pm-tabela td {
    min-width: 3rem;
    padding: 0.62rem 0.84rem;
    border-right: 1px solid var(--line-soft);
    border-bottom: 1px solid var(--line-soft);
    text-align: right;
    white-space: nowrap;
  }
  .pm-tabela th:last-child,
  .pm-tabela td:last-child {
    border-right: 0;
  }
  .pm-tabela tr:last-child th,
  .pm-tabela tr:last-child td {
    border-bottom: 0;
  }
  /* índices: apagados, para os números do conteúdo terem o destaque */
  .pm-tabela th {
    min-width: 0;
    background: var(--surface-sunken);
    color: color-mix(in srgb, var(--muted) 50%, transparent);
    font: 500 0.74rem var(--font-ui);
    text-align: center;
  }
  .pm-tabela td {
    background: var(--panel);
    color: var(--ink);
    font-size: 1.12em;
    font-weight: 800;
  }
  .pm-tabela td.zero {
    color: color-mix(in srgb, var(--muted) 78%, transparent);
    font-weight: 700;
  }
  .pm-canto {
    min-width: 0 !important;
  }
  .sem-indices .pm-tabela thead,
  .sem-indices .pm-tabela tbody th {
    display: none;
  }

  /* entradas A e B: forte = em análise; contexto = só pertence à linha/coluna */
  .pm-tabela td.a-forte {
    background: color-mix(in srgb, var(--pm-linha) 14%, var(--pm-fundo));
    color: color-mix(in srgb, var(--pm-linha) 60%, var(--ink));
  }
  .pm-tabela td.b-forte {
    background: color-mix(in srgb, var(--pm-coluna) 10%, var(--pm-fundo));
    color: color-mix(in srgb, var(--pm-coluna) 70%, var(--ink));
  }
  .pm-tabela td.a-contexto {
    background: color-mix(in srgb, var(--pm-linha) 4%, var(--pm-fundo));
    color: color-mix(in srgb, var(--ink) 38%, transparent);
    font-weight: 600;
  }
  .pm-tabela td.b-contexto {
    background: color-mix(in srgb, var(--pm-coluna) 4%, var(--pm-fundo));
    color: color-mix(in srgb, var(--ink) 38%, transparent);
    font-weight: 600;
  }
  .pm-tabela td.a-forte.foco-termo {
    background: color-mix(in srgb, var(--pm-linha) 26%, var(--pm-fundo));
    box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--pm-linha) 55%, transparent);
    font-weight: 900;
  }
  .pm-tabela td.b-forte.foco-termo {
    background: color-mix(in srgb, var(--pm-coluna) 24%, var(--pm-fundo));
    box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--pm-coluna) 55%, transparent);
    font-weight: 900;
  }
  /* resultado C */
  .pm-tabela td.c-ativa {
    background: color-mix(in srgb, var(--pm-resultado) 18%, var(--pm-fundo));
    color: var(--pm-resultado);
    font-weight: 900;
    box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--pm-resultado) 30%, transparent);
  }
  .pm-tabela td.c-parcial {
    background: color-mix(in srgb, var(--pm-resultado) 9%, var(--pm-fundo));
    color: var(--pm-resultado);
    font-style: italic;
    box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--pm-resultado) 30%, transparent);
  }
  .pm-tabela td.c-concluida {
    background: color-mix(in srgb, var(--pm-resultado) 10%, var(--pm-fundo));
    color: var(--pm-resultado);
  }
  .pm-tabela td.c-pendente {
    color: color-mix(in srgb, var(--muted) 55%, transparent);
    font-weight: 600;
  }
  /* índices acompanham a cor do que está em uso */
  .pm-tabela th.cab-linha {
    background: color-mix(in srgb, var(--pm-linha) 10%, var(--pm-fundo));
    color: color-mix(in srgb, var(--pm-linha) 60%, transparent);
  }
  .pm-tabela th.cab-coluna {
    background: color-mix(in srgb, var(--pm-coluna) 10%, var(--pm-fundo));
    color: color-mix(in srgb, var(--pm-coluna) 60%, transparent);
  }
  .pm-tabela th.cab-resultado {
    background: color-mix(in srgb, var(--pm-resultado) 18%, var(--pm-fundo));
    color: color-mix(in srgb, var(--pm-resultado) 60%, transparent);
  }

  /* ── Fórmula embaixo ── */
  .pm-formula {
    width: min(100%, 720px);
    padding: 14px 20px;
    overflow-x: auto;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
    text-align: center;
  }
  .pm-legenda {
    margin: 0 0 4px;
    color: var(--muted);
    font-size: 0.8rem;
  }

  /* ── Responsividade pela largura do diálogo (mesmos pontos do mockup) ── */
  @container pm (max-width: 620px) {
    .pm-area {
      padding: 12px;
    }
    .pm-cartao {
      padding: 16px 12px;
      gap: 14px;
    }
    .pm-equacao,
    .pm-resultado {
      gap: 11px;
    }
    .pm-op {
      font-size: 1.25rem;
    }
    .pm-formula {
      padding: 10px;
    }
    .pm-tabela {
      font-size: 0.85rem;
    }
    .pm-tabela th,
    .pm-tabela td {
      min-width: 2.4rem;
      padding: 0.46rem 0.58rem;
    }
  }
  @container pm (max-width: 500px) {
    .pm-area {
      padding: 8px;
    }
    .pm-cartao {
      width: 100%;
      padding: 12px 8px;
      gap: 8px;
    }
    .pm-formula {
      width: 100%;
      padding: 8px;
    }
    .pm-op {
      padding: 0;
    }
    .pm-tabela {
      font-size: 0.78rem;
    }
    .pm-tabela th,
    .pm-tabela td {
      min-width: 1.9rem;
      padding: 0.36rem 0.44rem;
    }
    .pm-rotulo-curto {
      display: none;
    }
  }
  @container pm (max-width: 380px) {
    .pm-barra {
      gap: 4px;
      padding: 6px;
    }
    .pm-extremo {
      display: none !important;
    }
    .pm-passos input {
      width: 26px;
    }
    .pm-tabela {
      font-size: 0.7rem;
    }
    .pm-tabela th,
    .pm-tabela td {
      min-width: 1.5rem;
      padding: 0.28rem 0.34rem;
    }
  }
  @container pm (min-width: 920px) {
    .pm-area {
      padding: 32px 28px;
    }
    .pm-equacao {
      gap: 22px;
    }
    .pm-tabela {
      font-size: 1rem;
    }
    .pm-tabela th,
    .pm-tabela td {
      min-width: 3.4rem;
      padding: 0.74rem 1rem;
    }
  }
</style>
