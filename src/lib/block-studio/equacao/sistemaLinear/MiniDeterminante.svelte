<script lang="ts">
  import { formatarNumero, type ModoNumero } from './formatacao';

  /** Uma matriz pequena entre barras = um determinante. A coluna trocada por `b` aparece destacada. */
  let {
    matriz,
    formato,
    colunaTrocada = -1,
  }: { matriz: number[][]; formato: ModoNumero; colunaTrocada?: number } = $props();
</script>

<table class="sl-mini" aria-hidden="true">
  <tbody>
    {#each matriz as linha, l (l)}
      <tr>
        {#each linha as valor, c (c)}
          <td class:sl-mini-troca={c === colunaTrocada}>{formatarNumero(valor, formato)}</td>
        {/each}
      </tr>
    {/each}
  </tbody>
</table>
