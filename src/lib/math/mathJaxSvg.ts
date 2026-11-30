import { mathLiveLatex, stripMathDelimiters } from './equationLatex.ts';

export interface MathJaxSvg {
  width: number;
  height: number;
  verticalAlign: number;
  viewBox: string;
  innerSvg: string;
}

export async function converterLaTeXParaSvg(latex: string): Promise<MathJaxSvg> {
  const normalizada = mathLiveLatex(stripMathDelimiters(latex));
  if (!normalizada.trim()) throw new Error('A fórmula está vazia.');
  const { renderLatexSvg } = await import('../../../vendor/equation-engine/titleMath.js');
  const svg = renderLatexSvg(normalizada);
  if (!svg.innerSvg || /data-mml-node=["']merror["']/.test(svg.innerSvg)) {
    throw new Error('A fórmula LaTeX é inválida.');
  }
  return svg;
}
