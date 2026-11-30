<script lang="ts">
  import LatexMath from '../../../components/LatexMath.svelte';
  import MiniDeterminante from './MiniDeterminante.svelte';
  import TabelaMatriz from './TabelaMatriz.svelte';
  import { nomeDeterminante, type PassoCramer } from './cramer';
  import { formatarNumero, latexParaDecimal, type ModoNumero } from './formatacao';

  let {
    passo,
    solucoes,
    confere,
    formato,
    rotulos,
  }: {
    passo: PassoCramer;
    /** As variáveis já resolvidas até este passo (`null` = ainda não). */
    solucoes: Array<number | null>;
    /** A eliminação gaussiana chega à mesma solução? */
    confere: boolean;
    formato: ModoNumero;
    rotulos: boolean;
  } = $props();

  const fmt = (v: number): string => formatarNumero(v, formato);
  const variaveis = $derived(passo.aumentada[0]!.length - 1);
  const ultima = $derived(passo.tipo === 'divisao' && passo.variavel === passo.n);
  const latex = $derived(formato === 'decimal' ? latexParaDecimal(passo.latex) : passo.latex);
  const selo = $derived(
    passo.tipo === 'plano'
      ? 'Plano'
      : passo.tipo === 'determinantes'
        ? 'Determinantes — só o resultado'
        : passo.tipo === 'singular'
          ? 'det(A) = 0 — Atenção'
          : `Divisão · x${passo.variavel}`,
  );
  const ordinais = (i: number): string => (i === 0 ? 'A' : `A${i}`);
</script>

<section class="sl-cartao">
  {#if passo.tipo === 'determinantes' || passo.tipo === 'singular'}
    <!-- todos os determinantes de uma vez, cada um só com o valor final -->
    <div class="sl-dets" aria-label="Determinantes">
      {#each passo.matrizes as matriz, i (i)}
        <div class="sl-det" class:sl-det--a={i === 0} class:sl-det--i={i > 0}>
          <span class="sl-det-nome">{nomeDeterminante(i)}</span>
          <MiniDeterminante {matriz} {formato} colunaTrocada={i - 1} />
          <span class="sl-det-valor"><span class="sl-det-igual">=</span> {fmt(passo.dets[i]!)}</span>
        </div>
      {/each}
    </div>
  {:else if passo.tipo === 'divisao' && passo.variavel !== null && passo.x !== null}
    {@const i = passo.variavel}
    <div class="sl-divisao" aria-label={`Divisão de x${i}`}>
      <span class="sl-div-x">x<sub>{i}</sub></span><span class="sl-div-eq">=</span>
      <span class="sl-fracao sl-fracao--matrizes">
        <span class="sl-fracao-num">
          <span class="sl-fracao-rot">{nomeDeterminante(i)}</span><MiniDeterminante
            matriz={passo.matrizes[i]!}
            {formato}
            colunaTrocada={i - 1}
          />
        </span>
        <span class="sl-fracao-barra"></span>
        <span class="sl-fracao-den">
          <span class="sl-fracao-rot">det(A)</span><MiniDeterminante matriz={passo.matrizes[0]!} {formato} />
        </span>
      </span>
      <span class="sl-div-eq">=</span>
      <span class="sl-fracao sl-fracao--valores">
        <span class="sl-fracao-num sl-num">{fmt(passo.dets[i]!)}</span>
        <span class="sl-fracao-barra"></span>
        <span class="sl-fracao-den sl-den">{fmt(passo.dets[0]!)}</span>
      </span>
      <span class="sl-div-eq">=</span><span class="sl-div-res">{fmt(passo.x)}</span>
    </div>
    <div class="sl-chips" aria-label="Soluções">
      {#each solucoes as x, k (k)}
        <span class="sl-chip" class:sl-chip--ok={x !== null} class:sl-chip--atual={k === i - 1}>
          <span class="sl-chip-nome">x{k + 1} =</span><span class="sl-chip-valor">{x !== null ? fmt(x) : '?'}</span>
        </span>
      {/each}
    </div>
  {:else}
    <TabelaMatriz
      matriz={passo.aumentada}
      {formato}
      {rotulos}
      rotulo="Sistema [A|b]"
      nome="Matriz aumentada [A|b]"
      colunaRhs={variaveis}
      cabecalhos={[...Array.from({ length: variaveis }, (_, c) => `x${c + 1}`), 'b']}
    />
  {/if}
</section>

<section class="sl-formula">
  <div class="sl-selo"><span>{selo}</span></div>
  {#if latex}<div class="sl-latex"><LatexMath {latex} /></div>{/if}
  {#if passo.tipo === 'determinantes'}
    <p class="sl-texto">
      A coluna trocada por <b>b</b> aparece em destaque. Cada determinante é calculado e só o resultado é indicado.
    </p>
  {:else if passo.tipo === 'divisao' && passo.variavel !== null}
    <p class="sl-texto">
      x<sub>{passo.variavel}</sub> é o determinante da matriz com a coluna {passo.variavel} trocada por <b>b</b>,
      dividido pelo determinante de <b>{ordinais(0)}</b>.
    </p>
  {/if}
  {#if ultima}
    <div class="sl-resultado">
      Sistema resolvido: {solucoes.map((x, k) => `x${k + 1} = ${x === null ? '?' : fmt(x)}`).join(' | ')}
    </div>
    {#if confere}<div class="sl-resultado sl-resultado--confere">
        ✓ Conferência: a eliminação gaussiana chega à mesma solução
      </div>{/if}
  {/if}
</section>
