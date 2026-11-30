<script lang="ts">
  import { formatarNumero, type ModoNumero } from './formatacao';

  /**
   * Uma matriz como TABELA HTML (mesmo vocabulário do tableau do Simplex): rótulos de linha e coluna
   * apagados, números em destaque, e células que ganham cor conforme o papel no passo.
   */
  let {
    matriz,
    formato,
    rotulo = '',
    cabecalhos = null,
    colunaRhs = -1,
    rotulos = true,
    nome = 'Matriz',
    celula = () => '',
    linhaTh = () => '',
    colunaTh = () => '',
    troca = null,
  }: {
    matriz: number[][];
    formato: ModoNumero;
    rotulo?: string;
    cabecalhos?: string[] | null;
    colunaRhs?: number;
    rotulos?: boolean;
    nome?: string;
    celula?: (linha: number, coluna: number) => string;
    linhaTh?: (linha: number) => string;
    colunaTh?: (coluna: number) => string;
    /** As duas linhas que trocam de lugar neste passo: elas deslizam até o lugar uma da outra. */
    troca?: [number, number] | null;
  } = $props();

  const colunas = $derived(matriz[0]?.length ?? 0);

  /** Cada linha começa no lugar da outra e desliza até o seu (mede a posição real das linhas). */
  function animarTroca(corpo: HTMLTableSectionElement, par: [number, number] | null) {
    if (!par) return;
    const [a, b] = par;
    const ra = corpo.rows[a];
    const rb = corpo.rows[b];
    if (!ra || !rb) return;
    const distancia = rb.offsetTop - ra.offsetTop;
    ra.style.setProperty('--sl-troca-d', `${distancia}px`);
    rb.style.setProperty('--sl-troca-d', `${-distancia}px`);
    ra.classList.add('sl-mover');
    rb.classList.add('sl-mover');
  }
</script>

<div class="sl-bloco-col">
  {#if rotulo}<span class="sl-rotulo">{rotulo}</span>{/if}
  <div class="sl-moldura" class:sl-sem-rotulos={!rotulos}>
    <table class="sl-tab" aria-label={nome}>
      <thead>
        <tr>
          <th class="sl-canto" aria-hidden="true"></th>
          {#each { length: colunas } as _, c (c)}
            <th scope="col" class={[c === colunaRhs ? 'sl-rhs' : '', colunaTh(c)].filter(Boolean).join(' ')}>
              {cabecalhos ? cabecalhos[c] : c + 1}
            </th>
          {/each}
        </tr>
      </thead>
      <tbody use:animarTroca={troca}>
        {#each matriz as linha, l (l)}
          <tr>
            <th scope="row" class={linhaTh(l)}>L{l + 1}</th>
            {#each linha as valor, c (c)}
              <td class={[c === colunaRhs ? 'sl-rhs' : '', celula(l, c)].filter(Boolean).join(' ')}>
                {formatarNumero(valor, formato)}
              </td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</div>
