import type { z } from 'zod';
import {
  LiveActivityKindSchema,
  LiveActivityProgressSchema,
  OpenResponseActivityProgressSchema,
  OpenResponseImageSchema,
  PoolActivityProgressSchema,
  QuizActivityProgressSchema,
  ReportOpenResponseSchema,
  ReportPoolAnswerSchema,
  ReportQuizAnswerSchema,
  StartOpenResponseActivitySchema,
  StartPoolActivitySchema,
  StartQuizActivitySchema,
} from './contratos/liveActivity.contract.ts';

export type LiveActivityKind = z.infer<typeof LiveActivityKindSchema>;
export type QuizActivityProgress = z.infer<typeof QuizActivityProgressSchema>;
export type PoolActivityProgress = z.infer<typeof PoolActivityProgressSchema>;
export type OpenResponseActivityProgress = z.infer<typeof OpenResponseActivityProgressSchema>;
export type OpenResponseImage = z.infer<typeof OpenResponseImageSchema>;
export type LiveActivityProgress = z.infer<typeof LiveActivityProgressSchema>;
/** Atividades que não são de código: as que este módulo inicia, relata e encerra. */
export type InteractiveActivityProgress = QuizActivityProgress | PoolActivityProgress | OpenResponseActivityProgress;

export type StartQuizActivityRequest = z.input<typeof StartQuizActivitySchema>;
export type StartPoolActivityRequest = z.input<typeof StartPoolActivitySchema>;
export type StartOpenResponseActivityRequest = z.input<typeof StartOpenResponseActivitySchema>;
export type StartInteractiveActivityRequest =
  StartQuizActivityRequest | StartPoolActivityRequest | StartOpenResponseActivityRequest;
export type ReportQuizAnswerRequest = z.input<typeof ReportQuizAnswerSchema>;
export type ReportPoolAnswerRequest = z.input<typeof ReportPoolAnswerSchema>;
export type ReportOpenResponseRequest = z.input<typeof ReportOpenResponseSchema>;
export type ReportInteractiveRequest = ReportQuizAnswerRequest | ReportPoolAnswerRequest | ReportOpenResponseRequest;

export const LIVE_ACTIVITY_KINDS = {
  QUIZ: 'quiz.multiple-choice',
  POLL: 'poll.multiple-choice',
  OPEN_RESPONSE: 'open-response.text',
} as const;

type Progresso = LiveActivityProgress | null | undefined;

export const isQuizProgress = (progress: Progresso): progress is QuizActivityProgress =>
  progress?.activity.kind === LIVE_ACTIVITY_KINDS.QUIZ;
export const isPoolProgress = (progress: Progresso): progress is PoolActivityProgress =>
  progress?.activity.kind === LIVE_ACTIVITY_KINDS.POLL;
export const isOpenResponseProgress = (progress: Progresso): progress is OpenResponseActivityProgress =>
  progress?.activity.kind === LIVE_ACTIVITY_KINDS.OPEN_RESPONSE;
export const isInteractiveProgress = (progress: Progresso): progress is InteractiveActivityProgress =>
  isQuizProgress(progress) || isPoolProgress(progress) || isOpenResponseProgress(progress);
