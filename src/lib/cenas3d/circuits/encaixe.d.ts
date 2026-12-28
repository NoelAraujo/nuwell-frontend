export interface Hole {
  point: number[];
  strip: string;
}
export function fit(
  points: number[][],
  holes: Hole[],
  options?: { reach?: number; taken?: (hole: Hole) => boolean; free?: (hole: Hole) => boolean },
): number[] | null;
