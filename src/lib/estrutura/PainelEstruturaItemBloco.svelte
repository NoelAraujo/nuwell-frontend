<script lang="ts">
  import type { BlockId } from '../types';
  import type { LinhaDeBloco } from './estrutura';
  import Icon from '../components/Icon.svelte';

  interface Props {
    slideId: number;
    bloco: LinhaDeBloco;
    posicao: number;
    selecionado: boolean;
    inserirExpandido: boolean;
    rotulos: {
      arrastar: string;
      ferramentas: string;
      inserirDepois: string;
      duplicar: string;
      apagar: string;
    };
    aoSelecionar: (slideId: number, blocoId: BlockId) => void;
    aoTeclar: (event: KeyboardEvent, slideId: number, blocoId: BlockId) => void;
    aoRealcar: (slideId: number, blocoId: BlockId | null) => void;
    aoAbrirEstudio: (slideId: number, blocoId: BlockId) => void;
    aoInserirDepois: (slideId: number, blocoId: BlockId) => void;
    aoDuplicar: (slideId: number, blocoId: BlockId) => void;
    aoApagar: (slideId: number, blocoId: BlockId) => void;
  }

  let {
    slideId,
    bloco,
    posicao,
    selecionado,
    inserirExpandido,
    rotulos,
    aoSelecionar,
    aoTeclar,
    aoRealcar,
    aoAbrirEstudio,
    aoInserirDepois,
    aoDuplicar,
    aoApagar,
  }: Props = $props();
</script>

<button
  type="button"
  class="estrutura-linha"
  title={rotulos.arrastar}
  aria-pressed={selecionado}
  onclick={() => aoSelecionar(slideId, bloco.id)}
  onkeydown={(event) => aoTeclar(event, slideId, bloco.id)}
  onpointerenter={() => aoRealcar(slideId, bloco.id)}
  onpointerleave={() => aoRealcar(slideId, null)}
  onfocus={() => aoRealcar(slideId, bloco.id)}
  onblur={() => aoRealcar(slideId, null)}
>
  <span class="ord">{posicao + 1}</span>
  <span class="rot"><b>{bloco.nome}</b> <span>{bloco.resumo}</span></span>
</button>
<div class="estrutura-acoes">
  <button
    type="button"
    class="icon-control"
    title={rotulos.ferramentas}
    aria-label={`${rotulos.ferramentas} ${bloco.nome}`}
    onclick={() => aoAbrirEstudio(slideId, bloco.id)}
  >
    <Icon name="sliders" />
  </button>
  <button
    type="button"
    class="icon-control"
    title={rotulos.inserirDepois}
    aria-label={`${rotulos.inserirDepois} ${bloco.nome}`}
    aria-expanded={inserirExpandido}
    onclick={() => aoInserirDepois(slideId, bloco.id)}
  >
    <Icon name="plus" />
  </button>
  <button
    type="button"
    class="icon-control"
    title={rotulos.duplicar}
    aria-label={`${rotulos.duplicar} ${bloco.nome}`}
    onclick={() => aoDuplicar(slideId, bloco.id)}
  >
    <Icon name="copy" />
  </button>
  <button
    type="button"
    class="icon-control"
    title={rotulos.apagar}
    aria-label={`${rotulos.apagar} ${bloco.nome}`}
    onclick={() => aoApagar(slideId, bloco.id)}
  >
    <Icon name="trash" />
  </button>
</div>
