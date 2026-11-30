<script lang="ts">
  import EditorTitulo from '../blocos/titulo/EditorTitulo.svelte';
  import type { BlockId } from '../types';

  let { slideId, blockId }: { slideId: number; blockId: BlockId } = $props();
</script>

<EditorTitulo {slideId} {blockId} />
