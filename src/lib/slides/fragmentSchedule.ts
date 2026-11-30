import type { SlideFragment } from './slideFragments';

export interface ScheduledFragment extends SlideFragment {
  step: number;
}

export function scheduleFragments(fragments: SlideFragment[]): ScheduledFragment[] {
  return fragments.map((fragment, step) => ({ ...fragment, step }));
}

export function fragmentStepCount(fragments: ScheduledFragment[]): number {
  return fragments.reduce((count, fragment) => Math.max(count, fragment.step + 1), 0);
}
