// The highlight of the plain test line field (no Monaco), with the same classes as Monaco's: the `@nome` and the `=>` in the
// text colour with weight 500, numbers in `cat-calc`, the reserved words in `cat-decision`, the functions (`DATA`) in
// `cat-source`, and the stretches of the problems underlined. Only pieces of the text; the problems come from the API.
import { codePointToUtf16 } from '../positions';
import type { FormulaLanguage } from '../queries';
import { formulaTokens } from '../tokens';
import { languageKeywords } from '../where';
import type { TestLineProblem } from './queries';

export type LineSegmentKind = 'parameter' | 'arrow' | 'number' | 'keyword' | 'function' | null;

export interface LineSegment {
  text: string;
  kind: LineSegmentKind;
  /** Inside the stretch of a problem. */
  problem: boolean;
}

/**
 * The line in pieces. Without the language (it did not load), only the parameters, the `=>`, the numbers and the problems
 * are marked: the reserved words and the functions come from it.
 */
export function lineSegments(text: string, language: FormulaLanguage | undefined, problems: readonly TestLineProblem[]): LineSegment[] {
  const keywords = new Set((language ? languageKeywords(language) : []).map((word) => word.toLowerCase()));
  const functions = new Set((language?.functions ?? []).flatMap((fn) => [fn.name, ...fn.aliases]).map((name) => name.toLowerCase()));
  const kinds = new Array<LineSegmentKind>(text.length).fill(null);
  const marked = new Array<boolean>(text.length).fill(false);
  const tokens = formulaTokens(text);
  tokens.forEach((token, index) => {
    const lower = token.text.toLowerCase();
    let kind: LineSegmentKind = null;
    if (token.type === 'parameter') kind = 'parameter';
    else if (token.type === 'operator' && token.text.startsWith('=>')) kind = 'arrow';
    else if (token.type === 'number') kind = 'number';
    else if (token.type === 'name' && tokens[index + 1]?.type === 'open' && functions.has(lower)) kind = 'function';
    else if (token.type === 'name' && keywords.has(lower)) kind = 'keyword';
    // Only the two characters of the arrow, not a sign glued after it (`=>-`).
    if (kind) kinds.fill(kind, token.start, kind === 'arrow' ? token.start + 2 : token.end);
  });
  for (const problem of problems) {
    marked.fill(true, codePointToUtf16(text, problem.start), codePointToUtf16(text, problem.end));
  }
  const segments: LineSegment[] = [];
  for (let index = 0; index < text.length; index++) {
    const previous = segments[segments.length - 1];
    if (previous && previous.kind === kinds[index] && previous.problem === marked[index]) previous.text += text[index];
    else segments.push({ text: text[index]!, kind: kinds[index]!, problem: marked[index]! });
  }
  return segments;
}
