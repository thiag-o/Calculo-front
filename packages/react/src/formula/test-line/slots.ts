// Where the cursor is in a test line (E10-7; Contratos do back, "A linha"): `<entradas> => <saídas>`, pairs `nome = valor`
// separated by `;`, the list of a Múltiplo as `[{campo: valor; campo: valor}, {…}]`. Only the shape of the text, to know
// which names the autocomplete offers there; whether a name or value is valid is the API's (`problems` of the analysis).
import { formulaTokens, type FormulaToken } from '../tokens';

/**
 * A place of the line where a name is written, with `from`, the UTF-16 offset where the name being typed starts (what a
 * picked item replaces):
 * - `input`: a name of the entries (before `=>`): the inputs, the State blocks and the parameters (`@nome`);
 * - `parameter`: after an `@` of the entries: only the parameters;
 * - `field`: inside an item `{…}` of the list of a Múltiplo (`pontuacoes = [{`): the fields of `list`;
 * - `output`: a name after `=>`: the fields of the workflow output.
 */
export type LineSlot =
  | { kind: 'input'; from: number }
  | { kind: 'parameter'; from: number }
  | { kind: 'field'; from: number; list: string }
  | { kind: 'output'; from: number };

/** One level of brackets (or the line itself): what is expected there and the name of the pair being written. */
interface Level {
  open: 'line' | '[' | '{' | '(';
  /** A name (of a pair or item field) or a value. */
  expect: 'name' | 'value';
  /** The name of the pair (or field) whose value is being written; set when a name is read in a name position. */
  pair: string | null;
  /** For `[` and `{`: the name of the pair the bracket is the value of (`pontuacoes` in `pontuacoes = [`). */
  owner: string | null;
}

/** The name or `@` reference being typed at the end of `before`, if any: it is replaced by the picked item. */
function partialToken(tokens: readonly FormulaToken[], end: number): FormulaToken | null {
  const last = tokens[tokens.length - 1];
  if (!last || last.end !== end) return null;
  if (last.type === 'name' || last.type === 'parameter') return last;
  if (last.type === 'other' && last.text === '@') return last;
  return null;
}

/**
 * The slot at the end of `before` (the text before the cursor), or `null` where no name is written: in a value, inside a
 * text, after a name already written (before its `=`), in an item of a list that is not one of a pair.
 */
export function lineSlotAt(before: string): LineSlot | null {
  const tokens = formulaTokens(before);
  const last = tokens[tokens.length - 1];
  if (last?.type === 'string' && last.open) return null;
  const partial = partialToken(tokens, before.length);
  const from = partial ? partial.start : before.length;

  const levels: Level[] = [{ open: 'line', expect: 'name', pair: null, owner: null }];
  let afterArrow = false;
  for (const token of partial ? tokens.slice(0, -1) : tokens) {
    const level = levels[levels.length - 1]!;
    const text = token.text;
    if (token.type === 'operator' && text.startsWith('=>')) {
      if (level.open === 'line') {
        afterArrow = true;
        level.expect = 'name';
        level.pair = null;
      }
    } else if (token.type === 'operator' && text.startsWith('=')) {
      level.expect = 'value';
    } else if (token.type === 'other' && text === ':' && level.open === '{') {
      level.expect = 'value';
    } else if (token.type === 'other' && text === ';') {
      level.expect = level.open === '[' || level.open === '(' ? 'value' : 'name';
      level.pair = null;
    } else if (token.type === 'other' && (text === '[' || text === '{')) {
      levels.push({ open: text, expect: text === '{' ? 'name' : 'value', pair: null, owner: level.open === '[' ? level.owner : level.pair });
    } else if (token.type === 'open') {
      levels.push({ open: '(', expect: 'value', pair: null, owner: null });
    } else if ((token.type === 'other' && (text === ']' || text === '}')) || token.type === 'close') {
      if (levels.length > 1) levels.pop();
    } else if ((token.type === 'name' || token.type === 'parameter') && level.expect === 'name' && level.pair === null) {
      level.pair = text;
    }
  }

  const level = levels[levels.length - 1]!;
  if (level.expect !== 'name' || level.pair !== null) return null;
  const atReference = partial !== null && partial.text.startsWith('@');
  if (level.open === 'line') {
    if (atReference) return afterArrow ? null : { kind: 'parameter', from };
    return { kind: afterArrow ? 'output' : 'input', from };
  }
  // An item of the list of a Múltiplo: `{` right inside the `[` that is the value of the list's pair.
  const parent = levels[levels.length - 2];
  if (level.open === '{' && parent?.open === '[' && level.owner !== null && !atReference) {
    return { kind: 'field', from, list: level.owner };
  }
  return null;
}
