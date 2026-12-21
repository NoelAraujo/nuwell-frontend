<script lang="ts">
  import Icon from '../../../components/Icon.svelte';
  import { idioma } from '../../../state/idioma.svelte';
  import type { DadosCena3d } from '../../../blocos/cena3d/modelo';
  import type { MarcaMontagem, MontagemCena } from '../../../cenas3d/tipos';
  import { editarMarca, removerMarca } from '../edicao';
  import { uiCena3d as ui } from '../ui.svelte';
  import Anotacao from './Anotacao.svelte';
  import Cor from './Cor.svelte';
  import Feixe from './Feixe.svelte';
  import Fluxo from './Fluxo.svelte';

  type Atualizar = (patch: Record<string, unknown>, unset?: string[]) => void;
  let {
    dados,
    atualizar,
    montagem,
    indice,
    marca,
  }: { dados: DadosCena3d; atualizar: Atualizar; montagem: MontagemCena; indice: number; marca: MarcaMontagem } =
    $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const NOMES = {
    pin: ['Anotação', 'Note'],
    feixe: ['Feixe', 'Beam'],
    fluxo: ['Fluxo', 'Flow'],
  } as const;

  function remover() {
    ui.editar(dados, atualizar, (m) => removerMarca(m, indice));
    ui.selecao = [];
  }
</script>

<header class="c3p-cabecalho">
  <div class="c3p-nome">
    <strong>{pt(NOMES[marca.tipo][0], NOMES[marca.tipo][1])}</strong>
    <small>{pt('Marcação da cena', 'Scene marker')}</small>
  </div>
  <button
    type="button"
    class="c3p-quadrado c3p-perigo"
    title={pt('Remover', 'Remove')}
    aria-label={pt('Remover', 'Remove')}
    onclick={remover}
  >
    <Icon name="trash" />
  </button>
</header>
<div class="c3p-secao c3p-miolo">
  {#if marca.tipo === 'pin'}
    <Anotacao {dados} {atualizar} {montagem} {indice} {marca} />
  {:else if marca.tipo === 'feixe'}
    <Feixe {dados} {atualizar} {montagem} {indice} {marca} />
  {:else}
    <Fluxo {dados} {atualizar} {montagem} {indice} {marca} />
  {/if}
  <Cor
    valor={marca.cor}
    rotulo={pt('Cor', 'Color')}
    aoMudar={(cor) => ui.editar(dados, atualizar, (m) => editarMarca(m, indice, { cor }), `marca-cor-${indice}`)}
  />
</div>
