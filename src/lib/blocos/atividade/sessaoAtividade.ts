import type { Block, Slide } from '../../types';
import { titleText } from '../../data/slides';
import { codeActivityStore } from '../../backend/codeActivityStore.svelte';
import { liveActivityStore, type LiveActivityStore } from '../../backend/liveActivityStore.svelte';
import { encerrarSessaoAtividadeCodigo } from '../codigo/atividades/sessaoAtividadeCodigo';
import { montarPedidoAtividade } from './enunciado';
import { capturarMidiaDoDom } from './midiaDoEnunciado';

export type BlocoAtividadeDoDeck = Extract<Block, { type: 'atividade' }>;

/** Inicia a atividade ao vivo de um bloco `atividade`, no palco ou na apresentação. Erros aparecem no monitor (`store.error`). */
export async function iniciarAtividadeInterativa({
  slideId,
  slides,
  fallbackSlide,
  block,
}: {
  slideId: number;
  slides: readonly Slide[];
  fallbackSlide: Slide;
  block: BlocoAtividadeDoDeck;
}): Promise<LiveActivityStore> {
  const slide = slides.find((item) => item.id === slideId) ?? fallbackSlide;
  liveActivityStore.avisos = [];
  if (codeActivityStore.activeProgress?.activity.status === 'active') {
    await codeActivityStore.endCurrentActivity();
  }
  codeActivityStore.dismissMonitor();
  try {
    const pedido = await montarPedidoAtividade({
      slide,
      bloco: block,
      tituloDoSlide: titleText(slide),
      capturarMidia: capturarMidiaDoDom,
      aoAvisar: (aviso) => liveActivityStore.avisar(aviso),
    });
    await liveActivityStore.startActivity(pedido);
  } catch (erro) {
    liveActivityStore.reportarErro(erro instanceof Error ? erro.message : 'Não foi possível preparar a atividade.');
  }
  return liveActivityStore;
}

/** O bloco `atividade` está com sessão ao vivo ativa? */
export function atividadeAoVivo(slideId: number, blockId: string): boolean {
  const progresso = liveActivityStore.activeProgress;
  return progresso?.activity.status === 'active' && progresso.activity.slideId === `${slideId}:${blockId}`;
}

/** Encerra a atividade ativa (se houver) e fecha o monitor; a sessão de código segue o seu próprio ciclo. */
export async function encerrarAtividadeInterativa(): Promise<void> {
  if (liveActivityStore.activeProgress?.activity.status === 'active') await liveActivityStore.endCurrentActivity();
  liveActivityStore.dismissMonitor();
}

/** Sai da apresentação: encerra a atividade interativa e, junto, a de código e a sessão (compartilhada). */
export async function encerrarSessaoAtividades(): Promise<void> {
  await encerrarAtividadeInterativa();
  await encerrarSessaoAtividadeCodigo();
}
