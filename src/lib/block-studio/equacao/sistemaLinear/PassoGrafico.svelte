<script lang="ts">
  import LatexMath from '../../../components/LatexMath.svelte';
  import GraficoSvg from './GraficoSvg.svelte';
  import { formatarNumero, latexParaDecimal, type ModoNumero } from './formatacao';
  import { equacaoTexto, verificacaoTexto, type ResultadoGrafico } from './grafico';

  let {
    res,
    indice,
    formato,
    rotulos,
  }: { res: ResultadoGrafico; indice: number; formato: ModoNumero; rotulos: boolean } = $props();

  const passo = $derived(res.passos[indice]!);
  const NUMEROS = ['①', '②', '③', '④', '⑤', '⑥'];
  const fmt = (v: number): string => formatarNumero(v, formato);
  const latex = $derived(formato === 'decimal' ? latexParaDecimal(passo.latex) : passo.latex);
  const unica = $derived(passo.tipo === 'intersecao' && res.info?.classe === 'unica' && res.info.ponto !== null);
  const retaVisivel = $derived(
    res.incognitas === 3 &&
      res.passos.findIndex((p) => p.tipo === 'reta12') >= 0 &&
      indice >= res.passos.findIndex((p) => p.tipo === 'reta12'),
  );

  /** Legenda: só os símbolos que aparecem neste passo. */
  const chave = $derived.by(() => {
    const itens: Array<[string, string]> = [];
    if (passo.atual >= 0) itens.push(['eixo', 'onde corta os eixos']);
    if (retaVisivel) itens.push(['reta', 'reta onde os planos 1 e 2 se cruzam']);
    if (unica)
      itens.push(
        ['sol', 'a solução'],
        res.incognitas === 3 ? ['cam', 'caminho até o ponto (x, y, z)'] : ['guia', 'guias até os eixos'],
      );
    return itens;
  });
</script>

<section class="sl-cartao">
  <div class="sl-eqs" aria-label="Equações">
    {#each res.aumentada as linha, i (i)}
      <span
        class="sl-eq"
        class:sl-eq--oculta={i >= passo.k}
        class:sl-eq--ativa={i === passo.atual}
        style:--c={`var(--sl-eq${i % 6})`}
      >
        <span class="sl-eq-n">{i + 1}</span>{equacaoTexto(linha)}
      </span>
    {/each}
  </div>
  <GraficoSvg {res} {passo} indicePasso={indice} {formato} {rotulos} />
  {#if chave.length}
    <div class="sl-chave" aria-label="Legenda">
      {#each chave as [simbolo, texto] (simbolo)}<span class="sl-chave-i">
          <i class={`sl-gk sl-gk--${simbolo}`}></i>{texto}
        </span>{/each}
    </div>
  {/if}
  {#if res.incognitas === 3}<p class="sl-dica">Arraste o gráfico para girar</p>{/if}
  {#if passo.texto}<p class="sl-texto sl-texto--centro">{passo.texto}</p>{/if}
  {#if unica && res.info?.ponto}
    {@const ponto = res.info.ponto}
    <div class="sl-chips" aria-label="Verificação">
      {#each res.aumentada as linha, i (i)}
        <span class="sl-chip sl-chip--ok">
          <span class="sl-chip-nome">{NUMEROS[i]}</span><span class="sl-chip-valor">
            {verificacaoTexto(linha, ponto, fmt)} ✓
          </span>
        </span>
      {/each}
    </div>
  {/if}
</section>

<section class="sl-formula">
  <div class="sl-selo"><span>Gráfico — {passo.selo}</span></div>
  <div class="sl-latex"><LatexMath {latex} /></div>
</section>
