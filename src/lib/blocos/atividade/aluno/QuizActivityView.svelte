<script lang="ts">
  import EscolhaView from './EscolhaView.svelte';
  import type { QuizActivityProgress } from '../../../backend/liveActivity';

  let props: {
    progresso: QuizActivityProgress;
    escolhida?: string;
    enviando?: boolean;
    erro?: string | null;
    finalizada?: boolean;
    pausada?: boolean;
    onescolher: (optionId: string) => void;
  } = $props();
</script>

<EscolhaView {...props} modalidade="quiz" />
