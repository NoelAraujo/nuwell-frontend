import type { CodeActivityMode, StartCodeActivityRequest } from '../../../backend/codeActivity.ts';
import { splitSourceLines } from './codeReconstructionEngine.ts';
import { createTypingSessionModel, stripCommentsForTyping } from './studentTypingEngine.ts';

export interface OpcoesInicioAtividadeCodigo {
  sessionId: string;
  slideId: string;
  slideTitle?: string;
  language?: string;
  sourceCode: string;
  mode: CodeActivityMode;
  durationSeconds?: number;
  maxStudents?: number;
}

/** Monta o payload canônico de início de atividade usando as regras dos motores puros. */
export function montarPedidoInicioAtividadeCodigo(opcoes: OpcoesInicioAtividadeCodigo): StartCodeActivityRequest {
  const linguagem = (opcoes.language ?? '').trim() || 'plaintext';
  const displayTextContent = opcoes.sourceCode;
  let typingTextContent = displayTextContent;
  let totalLines: number;

  if (opcoes.mode === 'typing') {
    typingTextContent = stripCommentsForTyping(displayTextContent, linguagem);
    totalLines = Math.max(
      1,
      createTypingSessionModel(displayTextContent, typingTextContent).executionPlan.filter((line) => line.canType)
        .length,
    );
  } else {
    // Reconstrução e edição livre contam as linhas da fonte diretamente; a
    // edição livre não passa pelo motor de digitação guiada.
    totalLines = Math.max(1, splitSourceLines(displayTextContent).length);
  }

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
