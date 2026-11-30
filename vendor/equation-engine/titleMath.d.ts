export interface LatexSvg {
  width: number;
  height: number;
  verticalAlign: number;
  viewBox: string;
  innerSvg: string;
}

export function renderLatexSvg(latex: string): LatexSvg;
