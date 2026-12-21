<script lang="ts">
  import { idioma } from '../../../state/idioma.svelte';
  import type { DadosCena3d } from '../../../blocos/cena3d/modelo';
  import Cena3dMenuAdicionar from '../Cena3dMenuAdicionar.svelte';

  type Atualizar = (patch: Record<string, unknown>, unset?: string[]) => void;
  let {
    dados,
    atualizar,
    projeto,
    pecas,
  }: { dados: DadosCena3d; atualizar: Atualizar; projeto: string; pecas: number } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
</script>

<div class="c3p-vazio">
  <p>
    {pecas
      ? pt(
          'Escolha uma peça na lista ou clique nela na cena para ajustar. Arraste para mover.',
          'Pick a part in the list or click it in the scene to adjust it. Drag to move it.',
        )
      : pt(
          'A cena está vazia. Comece adicionando uma peça, uma camada ou uma marcação.',
          'The scene is empty. Start by adding a part, a layer or a marker.',
        )}
  </p>
  <Cena3dMenuAdicionar {dados} {atualizar} {projeto} />
</div>
