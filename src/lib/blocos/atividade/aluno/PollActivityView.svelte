<script lang="ts">
  import EscolhaView from './EscolhaView.svelte';
  import type { PoolActivityProgress } from '../../../backend/liveActivity';

  let props: {
    progresso: PoolActivityProgress;
    escolhida?: string;
    enviando?: boolean;
    erro?: string | null;
    finalizada?: boolean;
    pausada?: boolean;
    onescolher: (optionId: string) => void;
  } = $props();
</script>

<EscolhaView {...props} modalidade="votacao" />
