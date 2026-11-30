<script lang="ts">
  import { carregarMotor, mensagemErro } from '../graficos/index';
  import { ZOOM_DEFAULT, ZOOM_STEP } from '../../../zoom/zoomLimits';
  import { montarCramer } from './cramer';
  import { derivarPassoGauss, type ResultadoGaussBruto } from './gauss';
  import { montarGrafico } from './grafico';
  import PassoCramer from './PassoCramer.svelte';
  import PassoGauss from './PassoGauss.svelte';
  import PassoGrafico from './PassoGrafico.svelte';
  import { preferenciasSistema as prefs, type MetodoSistema } from './preferencias.svelte';
  import './sistema-linear.css';

  /**
   * A calculadora de sistemas lineares: o MESMO sistema resolvido por três caminhos — eliminação
   * gaussiana, regra de Cramer e método gráfico — cada um passo a passo. O cálculo do Gauss é do
   * motor (o mesmo do nuwell-frontend); Cramer e o gráfico são módulos puros desta pasta.
   */
  let { aumentada }: { aumentada: number[][] } = $props();

  let gauss = $state<ResultadoGaussBruto | null>(null);
  let erro = $state('');
  let indices = $state<Record<MetodoSistema, number>>({ gauss: 0, cramer: 0, grafico: 0 });

  // O motor chega sob demanda; uma resposta que chega depois de trocarem o sistema é descartada.
  $effect(() => {
    const matriz = aumentada;
    let cancelado = false;
    gauss = null;
    erro = '';
    indices = { gauss: 0, cramer: 0, grafico: 0 };
    void carregarMotor()
      .then((motor) => {
        if (!cancelado) gauss = motor.gaussianElimination(matriz);
      })
      .catch((falha: unknown) => {
        if (!cancelado) erro = mensagemErro(falha);
      });
    return () => {
      cancelado = true;
    };
  });

  const cramer = $derived(montarCramer(aumentada));
  const grafico = $derived(gauss ? montarGrafico(aumentada, gauss.hasUniqueSolution ? gauss.solution : null) : null);

  const metodo = $derived(prefs.metodo);
  const indice = $derived(indices[metodo]);
  let campoPasso = $derived(String(indice + 1));
  const total = $derived(
    metodo === 'gauss'
      ? (gauss?.steps.length ?? 0)
      : metodo === 'cramer'
        ? cramer.passos.length
        : (grafico?.passos.length ?? 0),
  );
  const aviso = $derived(metodo === 'cramer' ? cramer.aviso : metodo === 'grafico' ? (grafico?.aviso ?? '') : '');
  const noInicio = $derived(indice <= 0 || total <= 1);
  const noFim = $derived(indice >= total - 1 || total <= 1);
  const passoGauss = $derived(
    gauss && indices.gauss < gauss.steps.length ? derivarPassoGauss(gauss.steps, indices.gauss) : null,
  );
  const passoCramer = $derived(cramer.passos[indices.cramer] ?? null);
  const solucoesCramer = $derived.by(() => {
    const xs: Array<number | null> = Array(Math.max(aumentada.length, 0)).fill(null);
    for (let i = 0; i <= indices.cramer; i += 1) {
      const p = cramer.passos[i];
      if (p?.tipo === 'divisao' && p.variavel !== null && p.x !== null) xs[p.variavel - 1] = p.x;
    }
    return xs;
  });
  const cramerConfere = $derived(
    Boolean(
      gauss?.solution &&
      cramer.solucao &&
      gauss.solution.every((x, i) => Math.abs(x - (cramer.solucao![i] ?? NaN)) < 1e-6 * Math.max(1, Math.abs(x))),
    ),
  );

  const abas: Array<{ id: MetodoSistema; longo: string; curto: string }> = [
    { id: 'gauss', longo: 'Eliminação gaussiana', curto: 'Gauss' },
    { id: 'cramer', longo: 'Regra de Cramer', curto: 'Cramer' },
    { id: 'grafico', longo: 'Método gráfico', curto: 'Gráfico' },
  ];

  function ir(destino: number) {
    indices[metodo] = Math.max(0, Math.min(total - 1, destino));
  }
  function confirmarCampo() {
    const numero = Number.parseInt(campoPasso, 10);
    if (numero >= 1 && numero <= total) ir(numero - 1);
    else campoPasso = String(indice + 1);
  }
  function teclas(evento: KeyboardEvent) {
    const alvo = evento.target as HTMLElement | null;
    if (evento.ctrlKey || evento.metaKey || evento.altKey || alvo?.closest('input, textarea, [contenteditable]'))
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

<div class="sl" data-sistema-linear>
  {#if erro}
    <p class="sl-aviso-geral" role="alert">{erro}</p>
  {:else if !gauss}
    <p class="sl-aviso-geral" role="status">Calculando…</p>
  {:else}
    <div class="sl-janela">
      <header class="sl-barra">
        <div class="sl-grupo" role="group" aria-label="Modo de exibição numérica">
          <button
            type="button"
            class="sl-alternar"
            class:ativo={prefs.formato === 'fracao'}
            aria-pressed={prefs.formato === 'fracao'}
            onclick={() => (prefs.formato = 'fracao')}
            title="Exibir todos os números como fração (ex: -3/2)"
          >
            <span class="sl-curto">½</span><span class="sl-longo">½ Fração</span>
          </button>
          <button
            type="button"
            class="sl-alternar"
            class:ativo={prefs.formato === 'decimal'}
            aria-pressed={prefs.formato === 'decimal'}
            onclick={() => (prefs.formato = 'decimal')}
            title="Exibir todos os números como decimal (ex: -1.5)"
          >
            <span class="sl-curto">0.5</span><span class="sl-longo">0.5 Decimal</span>
          </button>
        </div>
        <div class="sl-grupo">
          <button
            type="button"
            class="sl-alternar"
            class:ativo={prefs.rotulos}
            aria-pressed={prefs.rotulos}
            onclick={() => (prefs.rotulos = !prefs.rotulos)}
            title={prefs.rotulos
              ? 'Esconder os rótulos das linhas, colunas e eixos'
              : 'Mostrar os rótulos das linhas, colunas e eixos'}
          >
            # <span class="sl-longo">Rótulos</span>
          </button>
        </div>
        {#if total > 1}
          <nav class="sl-passos" aria-label="Navegação de passos">
            <button
              type="button"
              class="sl-extremo"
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
            <span class="sl-total">/ {total}</span>
            <button
              type="button"
              class="sl-proximo"
              disabled={noFim}
              onclick={() => ir(indice + 1)}
              title="Próximo passo"
              aria-label="Próximo passo"
            >
              ▶
            </button>
            <button
              type="button"
              class="sl-extremo"
              disabled={noFim}
              onclick={() => ir(total - 1)}
              title="Último passo"
              aria-label="Último passo"
            >
              ⏭
            </button>
          </nav>
        {/if}
      </header>

      <div class="sl-metodos" role="tablist" aria-label="Método de resolução">
        {#each abas as aba (aba.id)}
          <button
            type="button"
            role="tab"
            class="sl-metodo"
            class:sl-metodo--ativo={metodo === aba.id}
            aria-selected={metodo === aba.id}
            data-metodo={aba.id}
            onclick={() => (prefs.metodo = aba.id)}
          >
            <span class="sl-metodo-longo">{aba.longo}</span><span class="sl-metodo-curto">{aba.curto}</span>
          </button>
        {/each}
      </div>

      <div class="sl-area" style:zoom={prefs.zoom}>
        <div class="sl-pilha">
          {#if aviso}
            <section class="sl-cartao"><div class="sl-aviso" role="status">{aviso}</div></section>
          {:else if metodo === 'gauss' && passoGauss}
            {#key indices.gauss}<PassoGauss passo={passoGauss} formato={prefs.formato} rotulos={prefs.rotulos} />{/key}
          {:else if metodo === 'cramer' && passoCramer}
            <PassoCramer
              passo={passoCramer}
              solucoes={solucoesCramer}
              confere={cramerConfere}
              formato={prefs.formato}
              rotulos={prefs.rotulos}
            />
          {:else if metodo === 'grafico' && grafico && grafico.passos.length}
            <PassoGrafico res={grafico} indice={indices.grafico} formato={prefs.formato} rotulos={prefs.rotulos} />
          {/if}
        </div>
      </div>
    </div>
  {/if}
</div>
