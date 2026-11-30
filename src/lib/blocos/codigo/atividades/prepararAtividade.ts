import type { StartCodeActivityRequest } from '../../../backend/codeActivity.ts';
import { splitSourceLines } from './codeReconstructionEngine.ts';
import { createTypingSessionModel, stripCommentsForTyping } from './studentTypingEngine.ts';

export interface OpcoesInicioAtividadeCodigo {
  sessionId: string;
  slideId: string;
  slideTitle?: string;
  language?: string;
  sourceCode: string;
  mode: 'typing' | 'reconstruction';
  durationSeconds?: number;
  maxStudents?: number;
}

/** Monta o payload canônico de início de atividade usando as regras dos motores puros. */
export function montarPedidoInicioAtividadeCodigo(opcoes: OpcoesInicioAtividadeCodigo): StartCodeActivityRequest {
  const linguagem = (opcoes.language ?? '').trim() || 'plaintext';
  const displayTextContent = opcoes.sourceCode;
  const typingTextContent =
    opcoes.mode === 'typing' ? stripCommentsForTyping(displayTextContent, linguagem) : displayTextContent;

  const totalLines =
    opcoes.mode === 'reconstruction'
      ? Math.max(1, splitSourceLines(displayTextContent).length)
      : Math.max(
          1,
          createTypingSessionModel(displayTextContent, typingTextContent).executionPlan.filter((line) => line.canType)
            .length,
        );

  return {
    sessionId: opcoes.sessionId,
    slideId: opcoes.slideId,
    slideTitle: (opcoes.slideTitle ?? '').trim() || `Código (${linguagem})`,
    language: linguagem,
    sourceCode: displayTextContent,
    displayTextContent,
    typingTextContent,
    totalLines,
    mode: opcoes.mode,
    durationSeconds: opcoes.durationSeconds,
    maxStudents: opcoes.maxStudents,
  };
}
