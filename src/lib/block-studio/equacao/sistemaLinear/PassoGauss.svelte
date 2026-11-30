<script lang="ts">
  import LatexMath from '../../../components/LatexMath.svelte';
  import TabelaMatriz from './TabelaMatriz.svelte';
  import { formatarNumero, latexParaDecimal, type ModoNumero } from './formatacao';
  import type { PassoGauss } from './gauss';

  let { passo, formato, rotulos }: { passo: PassoGauss; formato: ModoNumero; rotulos: boolean } = $props();

  const variaveis = $derived(passo.totalVariaveis);
  const linhasResolvidas = $derived(new Set(passo.resolvidas.map((r) => r.linha)));
  const trocadas = $derived(new Set(passo.fase === 'troca' ? (passo.trocaLinhas ?? []) : []));
  const todasResolvidas = $derived(passo.totalVariaveis > 0 && passo.resolvidas.length >= passo.totalVariaveis);
  const fmt = (v: number): string => formatarNumero(v, formato);
  const latex = $derived(formato === 'decimal' ? latexParaDecimal(passo.latex) : passo.latex);

  function celula(l: number, c: number): string {
    const elim = passo.fase === 'eliminacao';
    const ehPivo = elim && l === passo.pivoLinha && c === passo.pivoColuna;
    return [
      trocadas.has(l) ? 'sl-c-troca' : '',
      ehPivo
        ? 'sl-c-pivo'
        : elim && l === passo.alvoLinha
          ? 'sl-c-alvo'
          : elim && l === passo.pivoLinha
            ? 'sl-c-linha-pivo'
            : linhasResolvidas.has(l)
              ? 'sl-c-resolvida'
              : passo.zeradas.has(`${l}:${c}`) && l !== passo.pivoLinha
                ? 'sl-c-zerada'
                : '',
    ]
      .filter(Boolean)
      .join(' ');
  }
  function linhaTh(l: number): string {
    if (trocadas.has(l)) return 'sl-th-troca';
    if (passo.fase !== 'eliminacao') return '';
    return l === passo.alvoLinha ? 'sl-th-alvo' : l === passo.pivoLinha ? 'sl-th-pivo' : '';
  }
</script>

<section class="sl-cartao">
  <TabelaMatriz
    matriz={passo.matriz}
    {formato}
    {rotulos}
    nome="Matriz aumentada [A|b]"
    colunaRhs={variaveis}
    cabecalhos={[...Array.from({ length: variaveis }, (_, c) => `x${c + 1}`), 'b']}
    {celula}
    {linhaTh}
    colunaTh={(c) => (passo.fase === 'eliminacao' && c === passo.pivoColuna ? 'sl-th-coluna' : '')}
    troca={passo.fase === 'troca' ? passo.trocaLinhas : null}
  />
  {#if passo.fase !== 'eliminacao' && passo.resolvidas.length > 0}
    <div class="sl-chips" aria-label="Soluções encontradas">
      {#each { length: passo.totalVariaveis } as _, i (i)}
        {@const resolvida = passo.resolvidas.find((r) => r.indice === i)}
        <span class="sl-chip" class:sl-chip--ok={Boolean(resolvida)}>
          <span class="sl-chip-nome">x{i + 1} =</span><span class="sl-chip-valor">
            {resolvida ? fmt(resolvida.valor) : '?'}
          </span>
        </span>
      {/each}
    </div>
  {/if}
</section>

<section class="sl-formula">
  <div class="sl-selo"><span>{passo.rotuloFase} — {passo.selo}</span></div>
  {#if latex.trim()}
    <div class="sl-latex"><LatexMath {latex} /></div>
  {:else}
    <div class="sl-texto-forte">{passo.descricao}</div>
  {/if}
  {#if passo.fase === 'eliminacao' && passo.fator}
    {@const f = passo.fator}
    <div class="sl-fator">
      <span class="sl-fator-termo">m<sub>{f.linhaAlvo + 1},{f.linhaPivo + 1}</sub></span><span>=</span>
      <span class="sl-fator-num">a<sub>{f.linhaAlvo + 1},{f.colunaPivo + 1}</sub> = {fmt(f.numerador)}</span><span>
        /
      </span>
      <span class="sl-fator-den">a<sub>{f.linhaPivo + 1},{f.colunaPivo + 1}</sub> = {fmt(f.denominador)}</span><span>
        =
      </span>
      <span class="sl-fator-resultado">{fmt(f.valor)}</span>
    </div>
  {/if}
  {#if todasResolvidas}
    <div class="sl-resultado">
      Sistema resolvido: {passo.resolvidas.map((r) => `${r.rotulo} = ${fmt(r.valor)}`).join(' | ')}
    </div>
  {/if}
</section>
