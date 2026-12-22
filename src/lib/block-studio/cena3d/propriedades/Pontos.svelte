<script lang="ts">
  import { idioma } from '../../../state/idioma.svelte';
  import type { DadosCena3d } from '../../../blocos/cena3d/modelo';
  import { itemOf } from '../../../cenas3d/catalog/registro.js';
  import type { MarcaMontagem, MontagemCena } from '../../../cenas3d/tipos';
  import { rotulosDasPecas } from '../edicao';
  import { uiCena3d as ui } from '../ui.svelte';
  import { MAXIMO_DE_ANCORAS, minimoDeAncoras, retirarAncora } from './operacoes';

  type Atualizar = (patch: Record<string, unknown>, unset?: string[]) => void;
  let {
    dados,
    atualizar,
    montagem,
    indice,
    marca,
    nomes = [],
    acrescentar = false,
  }: {
    dados: DadosCena3d;
    atualizar: Atualizar;
    montagem: MontagemCena;
    indice: number;
    marca: MarcaMontagem;
    /** Nome de cada ponto, quando ele tem um papel (origem, destino). */
    nomes?: string[];
    acrescentar?: boolean;
  } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const rotulos = $derived(rotulosDasPecas(montagem.pecas, (tipo) => itemOf({ fixture: tipo })?.name ?? tipo));
  const podeRetirar = $derived(marca.ancoras.length > minimoDeAncoras(marca));
  const mudando = (i: number) =>
    ui.marcacao?.tipo === 'mover' && ui.marcacao.marca === indice && ui.marcacao.ancora === i;
</script>

<ol class="c3p-pontos">
  {#each marca.ancoras as ancora, i (i)}
    <li>
      <span class="c3p-ponto-nome">
        <b>{nomes[i] ?? pt(`Ponto ${i + 1}`, `Point ${i + 1}`)}</b>
        <small>{rotulos.get(ancora.peca) ?? ancora.peca}</small>
      </span>
      <button
        type="button"
        aria-pressed={mudando(i)}
        onclick={() => (ui.marcacao = mudando(i) ? null : { tipo: 'mover', marca: indice, ancora: i })}
      >
        {mudando(i) ? pt('Cancelar', 'Cancel') : pt('Mudar', 'Change')}
      </button>
      {#if acrescentar}
        <button
          type="button"
          disabled={!podeRetirar}
          aria-label={pt(`Retirar o ponto ${i + 1}`, `Remove point ${i + 1}`)}
          onclick={() => ui.editar(dados, atualizar, (m) => retirarAncora(m, indice, i))}
        >
          {pt('Retirar', 'Remove')}
        </button>
      {/if}
    </li>
  {/each}
</ol>
{#if ui.marcacao?.tipo === 'mover' && ui.marcacao.marca === indice}
  <p class="c3p-aviso" role="status">{pt('Clique na cena no ponto novo.', 'Click the new point in the scene.')}</p>
{/if}
{#if acrescentar && marca.ancoras.length < MAXIMO_DE_ANCORAS}
  <button
    type="button"
    class="c3p-largo"
    aria-pressed={mudando(marca.ancoras.length)}
    onclick={() =>
      (ui.marcacao = mudando(marca.ancoras.length)
        ? null
        : { tipo: 'mover', marca: indice, ancora: marca.ancoras.length })}
  >
    {pt('Acrescentar ponto', 'Add a point')}
  </button>
{/if}
