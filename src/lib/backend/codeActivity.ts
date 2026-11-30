import type { z } from 'zod';
import {
  ActivityProgressUnitSchema,
  CodeActivityModeSchema,
  CodeActivityProgressSchema,
  CodeActivitySchema,
  CodeActivityStatusSchema,
  CodeActivityStudentProgressSchema,
  CodeActivityStudentStatusSchema,
  ReportCodeActivityProgressSchema,
  StartCodeActivitySchema,
} from './contratos/liveActivity.contract';

export type CodeActivityMode = z.infer<typeof CodeActivityModeSchema>;
export type LiveActivityType = 'code' | 'quiz' | 'open-response' | (string & {});
export type CodeActivityStatus = z.infer<typeof CodeActivityStatusSchema>;
export type CodeActivityStudentStatus = z.infer<typeof CodeActivityStudentStatusSchema>;
export type ActivityProgressUnit = z.infer<typeof ActivityProgressUnitSchema>;

export type CodeActivity = z.infer<typeof CodeActivitySchema>;

export type CodeActivityStudentProgress = z.infer<typeof CodeActivityStudentProgressSchema>;

export type CodeActivityProgress = z.infer<typeof CodeActivityProgressSchema>;

export type StartCodeActivityRequest = z.input<typeof StartCodeActivitySchema>;

export type ReportCodeActivityProgressRequest = z.input<typeof ReportCodeActivityProgressSchema>;
