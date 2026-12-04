// The expected output of a test line: the pairs after the `=>` (E10-8). The screen compares them before saving, to ask for
// the justification only when they changed; the API is the judge (it compares the engine's canonical form and answers
// `422 justification_required` when one is missing), so this reading only has to separate the pairs, never to type them.

/** Where the `=>` of the line is, outside the texts; `-1` without it. */
function arrowIndex(line: string): number {
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') quoted = !quoted;
    else if (!quoted && char === '=' && line[index + 1] === '>') return index;
  }
  return -1;
}

/**
 * The pairs of one side of the line, each without the spaces outside the texts: split by the `;` that are outside texts,
 * lists (`[…]`), records (`{…}`) and calls (`DATA(…)`).
 */
function pairs(side: string): string[] {
  const result: string[] = [];
  let current = '';
  let depth = 0;
  let quoted = false;
  for (const char of side) {
    if (char === '"') quoted = !quoted;
    if (!quoted) {
      if (char === '[' || char === '{' || char === '(') depth += 1;
      else if ((char === ']' || char === '}' || char === ')') && depth > 0) depth -= 1;
      else if (char === ';' && depth === 0) {
        result.push(current);
        current = '';
        continue;
      }
      if (/\s/.test(char)) continue;
    }
    current += char;
  }
  result.push(current);
  return result.filter((pair) => pair !== '');
}

/** The expected output of the line: its pairs, sorted (the order does not matter), without spaces outside the texts. */
export function expectedPairs(line: string): string[] {
  const arrow = arrowIndex(line);
  return arrow < 0 ? [] : pairs(line.slice(arrow + 2)).sort();
}

/**
 * Whether the expected output changed from `before` to `after`: another set of pairs after the `=>`, whatever the order and
 * the spaces. Changing only the inputs or the name does not count (E10-8).
 */
export function expectedOutputChanged(before: string, after: string): boolean {
  const old = expectedPairs(before);
  const next = expectedPairs(after);
  return old.length !== next.length || old.some((pair, index) => pair !== next[index]);
}
