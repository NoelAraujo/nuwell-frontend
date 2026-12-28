<script lang="ts">
  import LatexMath from './LatexMath.svelte';
  import { splitAlignedLine } from '../slides/equationMorph/alignedEquationParser';

  let {
    rows,
    color,
    alignment = 'center',
    fontScale = 1,
    attributes = () => ({}),
  }: {
    rows: string[];
    color?: string;
    fontScale?: number;
    alignment?: 'left' | 'center' | 'right' | 'justify';
    attributes?: (index: number) => Record<string, string | number | boolean | undefined>;
  } = $props();

  /** Valor de `justify-content`/`justify-items` equivalente ao alinhamento pedido. */
  const posicaoDoAlinhamento = (alinhamento: 'left' | 'center' | 'right' | 'justify'): string =>
    alinhamento === 'left' ? 'start' : alinhamento === 'right' ? 'end' : 'center';
</script>

<div class="aligned-equation" style:color style:justify-content={posicaoDoAlinhamento(alignment)}>
  {#each rows as row, index (index)}
    {@const halves = splitAlignedLine(row)}
    {#if halves}
      <div class="aligned-equation-row" style:font-size={`${fontScale}em`} {...attributes(index)}>
        <span class="aligned-equation-left"><LatexMath latex={`\\displaystyle ${halves.left}`} display={false} /></span>
        <span class="aligned-equation-right">
          <LatexMath latex={`\\displaystyle ${halves.right}`} display={false} />
        </span>
      </div>
    {:else}
      <div
        class="aligned-equation-row aligned-equation-row-full"
        style:font-size={`${fontScale}em`}
        style:justify-items={posicaoDoAlinhamento(alignment)}
        {...attributes(index)}
      >
        <LatexMath latex={`\\displaystyle ${row}`} display={false} />
      </div>
    {/if}
  {/each}
</div>

<style>
  .aligned-equation {
    display: grid;
    grid-template-columns: max-content max-content;
    row-gap: 0.45em;
    justify-content: center;
    width: 100%;
    min-width: 0;
    margin-block: 0.25em;
    flex: 0 0 auto;
  }
  .aligned-equation-row {
    display: grid;
    grid-column: 1 / -1;
    /* Sem subgrid a linha ainda fica inteira, só perde o alinhamento com as outras. */
    grid-template-columns: max-content max-content;
    grid-template-columns: subgrid;
    align-items: baseline;
    min-height: 1.5em;
  }
  .aligned-equation-row-full {
    grid-template-columns: 1fr;
    justify-items: center;
  }
  /* Lugar fixo: o lado esquerdo na coluna errada empurraria o direito para a linha de baixo. */
  .aligned-equation-left {
    grid-area: 1 / 1;
    text-align: end;
    padding-inline-end: 0.25em;
  }
  .aligned-equation-right {
    grid-area: 1 / 2;
    text-align: start;
    padding-inline-start: 0.25em;
  }
</style>
