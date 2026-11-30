import type { Block } from '../../types';
import { equationLatex } from '../../math/equationLatex.ts';
import { parseMathText } from '../../math/mathText.ts';
import { parseAlignedLatex } from './alignedEquationParser.ts';
import { splitText } from '../textFragments.ts';

export type TextMorphSegment =
  { type: 'text'; key: string; text: string } | { type: 'equation'; key: string; latex: string; rows: string[] };

type TextMorphGroup =
  | { type: 'text'; key: string; segments: Extract<TextMorphSegment, { type: 'text' }>[] }
  | Extract<TextMorphSegment, { type: 'equation' }>;

/** Etapas de prosa adjacentes compartilham o mesmo parágrafo visual. */
export function groupTextMorphSegments(segments: TextMorphSegment[]): TextMorphGroup[] {
  const groups: TextMorphGroup[] = [];
  for (const segment of segments) {
    const previous = groups.at(-1);
    if (segment.type === 'text') {
      if (previous?.type === 'text') previous.segments.push(segment);
      else groups.push({ type: 'text', key: segment.key, segments: [segment] });
    } else groups.push(segment);
  }
  return groups;
}

/** Divide texto ao redor de equações alinhadas, que passam a ser etapas próprias. */
export function textMorphSegments(text: string, granularity: 'block' | 'sentence' | 'clause'): TextMorphSegment[] {
  const segments: TextMorphSegment[] = [];
  let prose = '';
  let textIndex = 0;
  let equationIndex = 0;
  let hasMorphEquation = false;

  const flushText = (trimEdges = false) => {
    const textPart = trimEdges ? prose.trim() : prose;
    if (!textPart) {
      prose = '';
      return;
    }
    const parts = granularity === 'block' ? [textPart] : splitText(textPart, granularity);
    for (const part of parts) segments.push({ type: 'text', key: `text:${textIndex++}`, text: part });
    prose = '';
  };

  for (const part of parseMathText(text)) {
    const rows = part.latex !== undefined && part.display ? parseAlignedLatex(part.latex).lines : [];
    if (rows.length > 1 && part.latex !== undefined) {
      flushText(true);
      segments.push({ type: 'equation', key: `text-equation:${equationIndex++}`, latex: part.latex, rows });
      hasMorphEquation = true;
    } else {
      prose += part.text;
    }
  }

  flushText(hasMorphEquation);
  return segments;
}

/** Só equações alinhadas com mais de uma linha viram etapas de morph. */
export function equationMorphRows(block: Extract<Block, { type: 'equacao' }>): string[] {
  if (block.data.latex === undefined) return [];
  const rows = parseAlignedLatex(equationLatex(block.data)).lines;
  return rows.length > 1 ? rows : [];
}
