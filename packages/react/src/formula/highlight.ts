// The highlight of the plain formula field (no Monaco): the run parameters (`@nome`), the reserved words (with `onde` and `e`,
// E8-21) and the stretches of the problems, as Monaco marks them. Only pieces of the text; the problems come from the API.
import { codePointToUtf16 } from './positions';
import type { WorkflowProblem } from './queries';
import { formulaTokens } from './tokens';

export type SegmentKind = 'parameter' | 'keyword' | null;

/** A piece of the formula with one look: a parameter, a reserved word or plain text, underlined or not. */
export interface HighlightSegment {
  text: string;
  kind: SegmentKind;
  /** Inside the stretch of a problem (`start` to `end`, code points in the API). */
  problem: boolean;
}

/**
 * The formula in pieces for the plain field. `keywords` are the reserved words (without case); `problems` are those computed on
 * this very text (their positions belong to it). Texts between quotes stay plain.
 */
export function highlightSegments(text: string, keywords: readonly string[], problems: readonly WorkflowProblem[]): HighlightSegment[] {
  const reserved = new Set(keywords.map((keyword) => keyword.toLowerCase()));
  const kinds: SegmentKind[] = new Array<SegmentKind>(text.length).fill(null);
  const marked: boolean[] = new Array<boolean>(text.length).fill(false);
  for (const token of formulaTokens(text)) {
    const kind = token.type === 'parameter' ? 'parameter' : token.type === 'name' && reserved.has(token.text.toLowerCase()) ? 'keyword' : null;
    if (kind) kinds.fill(kind, token.start, token.end);
  }
  for (const problem of problems) {
    if (problem.start === null) continue;
    marked.fill(true, codePointToUtf16(text, problem.start), codePointToUtf16(text, problem.end ?? problem.start));
  }
  const segments: HighlightSegment[] = [];
  for (let index = 0; index < text.length; index++) {
    const previous = segments[segments.length - 1];
    if (previous && previous.kind === kinds[index] && previous.problem === marked[index]) previous.text += text[index];
    else segments.push({ text: text[index]!, kind: kinds[index]!, problem: marked[index]! });
  }
  return segments;
}
