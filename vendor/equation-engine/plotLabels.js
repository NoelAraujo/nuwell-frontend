import { math } from './engineMath.js';

/** Format generated equation labels without changing the expression used for plotting. */
export function formatPlotLabel(label) {
  const text = String(label ?? '');
  const match = text.match(/^(.+?\s=\s)(.+)$/);
  if (!match) return text;
  try {
    return match[1] + math.parse(match[2]).toString({ parenthesis: 'auto' });
  } catch {
    return text;
  }
}
