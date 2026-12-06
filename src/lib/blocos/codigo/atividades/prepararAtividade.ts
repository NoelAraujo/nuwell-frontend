import type { CodeActivityMode, StartCodeActivityRequest } from '../../../backend/codeActivity.ts';
import { splitSourceLines } from './codeReconstructionEngine.ts';
import type { IntervaloLacuna } from './lacunasCodigo.ts';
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
  gaps?: IntervaloLacuna[];
  instructions?: string;
  allowRun?: boolean;
  allowRetry?: boolean;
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
    // Reconstrução, edição livre e lacunas contam as linhas da fonte diretamente.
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
    ...(opcoes.mode === 'gaps'
      ? {
          gaps: opcoes.gaps,
          instructions: opcoes.instructions?.trim() || undefined,
          allowRun: opcoes.allowRun ?? true,
          allowRetry: opcoes.allowRetry ?? true,
        }
      : {}),
  };
}
