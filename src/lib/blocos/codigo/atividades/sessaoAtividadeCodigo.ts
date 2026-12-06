import type { Block, Slide } from '../../../types';
import type { CodeActivityMode } from '../../../backend/codeActivity';
import { titleText } from '../../../data/slides';
import { codeActivityStore, type CodeActivityStore } from '../../../backend/codeActivityStore.svelte';
import { liveActivityStore } from '../../../backend/liveActivityStore.svelte';
import { socketStore } from '../../../backend/socketStore.svelte';
import { lerPreferenciasAtividade } from '../../../state/preferenciasAtividade';
import type { IntervaloLacuna } from './lacunasCodigo';

export interface ConfiguracaoAtividadeLacunas {
  title?: string;
  instructions?: string;
  gaps: IntervaloLacuna[];
  allowRun: boolean;
  allowRetry: boolean;
  durationSeconds: number;
  maxStudents: number;
}

/** Inicia a atividade ao vivo de um bloco `codigo` no palco ou na apresentação. */
export function iniciarAtividadeDoBloco({
  slideId,
  slides,
  fallbackSlide,
  block,
  mode,
  configLacunas,
}: {
  slideId: number;
  slides: readonly Slide[];
  fallbackSlide: Slide;
  block: Extract<Block, { type: 'codigo' }>;
  mode: CodeActivityMode;
  configLacunas?: ConfiguracaoAtividadeLacunas;
}): CodeActivityStore {
  const targetSlide = slides.find((item) => item.id === slideId) ?? fallbackSlide;
  const slideTitle =
    configLacunas?.title?.trim() ||
    block.data.titulo?.trim() ||
    titleText(targetSlide)?.trim() ||
    targetSlide.category?.trim() ||
    undefined;
  const lembrado = lerPreferenciasAtividade();

  void (async () => {
    if (liveActivityStore.activeProgress?.activity.status === 'active') {
      await liveActivityStore.endCurrentActivity();
    }
    liveActivityStore.dismissMonitor();
    await codeActivityStore.startActivity({
      slideId: `${slideId}:${block.id}`,
      slideTitle,
      language: block.data.linguagem,
      sourceCode: block.data.codigo,
      mode,
      durationSeconds:
        configLacunas?.durationSeconds ?? block.data.atividades?.durationSeconds ?? lembrado.durationSeconds,
      maxStudents: configLacunas?.maxStudents ?? block.data.atividades?.maxStudents ?? lembrado.maxStudents,
      ...(configLacunas
        ? {
            gaps: configLacunas.gaps,
            instructions: configLacunas.instructions,
            allowRun: configLacunas.allowRun,
            allowRetry: configLacunas.allowRetry,
          }
        : {}),
    });
  })();

  return codeActivityStore;
}

/** Encerra a atividade ativa (se houver) e finaliza a sessão de websocket ao sair. */
export async function encerrarSessaoAtividadeCodigo(): Promise<void> {
  if (codeActivityStore.activeProgress?.activity.status === 'active') {
    await codeActivityStore.endCurrentActivity();
  }
  await codeActivityStore.notifySessionLifecycle('ended');
  socketStore.disconnect();
}
