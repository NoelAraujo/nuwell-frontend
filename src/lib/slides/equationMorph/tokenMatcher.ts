/**
 * Token Correspondence Matcher
 *
 * Given two sequences of annotated equation tokens (Source frame A and
 * Target frame B), categorizes tokens into:
 *   - `matched`: identical logical atoms existing in both frames, animated
 *     via FLIP.
 *   - `exiting`: atoms present only in frame A, animated via exit fades or
 *     ghosts.
 *   - `entering`: atoms present only in frame B, animated via entry fades.
 *
 * Two-phase heuristic strategy:
 *   1. Positional matching: frameA[k] <-> frameB[k] if signatures match.
 *   2. Greedy signature matching for surviving unpaired tokens.
 *
 * Portado de `mockup/slides_transitions/src/morph/tokenMatcher.ts`.
 */

import { sameSignature, type Token } from './tokenAnnotator';

export interface MatchedPair {
  /** Source token from the departing equation frame. */
  fromToken: Token;
  /** Target token in the arriving equation frame. */
  toToken: Token;
}

export interface MatchResult {
  /** Tokens persisting across both frames. */
  matched: MatchedPair[];
  /** Tokens disappearing from the source frame. */
  exiting: Token[];
  /** Tokens appearing anew in the target frame. */
  entering: Token[];
}

function signatureOfNode(token: Token): { tag: string; text: string } {
  return { tag: token.kind, text: token.matchText ?? token.text };
}

/**
 * Matches tokens between source and target frames using positional +
 * signature heuristics.
 *
 * @param fromTokens - Tokens from the initial equation state.
 * @param toTokens - Tokens from the next equation state.
 * @returns Partitioned match result containing matched pairs, exiting, and
 *   entering tokens.
 */
export function matchTokens(fromTokens: Token[], toTokens: Token[]): MatchResult {
  const usedFrom = new Set<number>();
  const usedTo = new Set<number>();
  const matched: MatchedPair[] = [];

  const len = Math.min(fromTokens.length, toTokens.length);

  // Pass 1: Direct positional correspondence
  for (let i = 0; i < len; i++) {
    const a = fromTokens[i];
    const b = toTokens[i];
    const sigA = signatureOfNode(a);
    const sigB = signatureOfNode(b);
    if (sameSignature(sigA, sigB)) {
      matched.push({ fromToken: a, toToken: b });
      usedFrom.add(a.id);
      usedTo.add(b.id);
    }
  }

  // Pass 2: Greedy signature correspondence for remaining tokens
  for (let i = 0; i < toTokens.length; i++) {
    const b = toTokens[i];
    if (usedTo.has(b.id)) continue;
    const sigB = signatureOfNode(b);
    let foundIndex = -1;

    for (let j = 0; j < fromTokens.length; j++) {
      const a = fromTokens[j];
      if (usedFrom.has(a.id)) continue;
      if (sameSignature(signatureOfNode(a), sigB)) {
        foundIndex = j;
        break;
      }
    }

    if (foundIndex >= 0) {
      const matchedFrom = fromTokens[foundIndex];
      matched.push({ fromToken: matchedFrom, toToken: b });
      usedFrom.add(matchedFrom.id);
      usedTo.add(b.id);
    }
  }

  const exiting = fromTokens.filter((t) => !usedFrom.has(t.id));
  const entering = toTokens.filter((t) => !usedTo.has(t.id));

  return { matched, exiting, entering };
}
