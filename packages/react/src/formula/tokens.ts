// The pieces of a formula, as the plain field's highlight and the `onde` autocomplete read them. Only the shape of the text
// (names, numbers, texts, parentheses): what a name means and whether the formula is valid is the API's (E4-17).
import { NAME_CHAR_CLASS, NAME_SOURCE, PARAMETER_PATTERN } from './parameters';

export type FormulaTokenType = 'name' | 'parameter' | 'number' | 'string' | 'open' | 'close' | 'comma' | 'operator' | 'other';

export interface FormulaToken {
  type: FormulaTokenType;
  text: string;
  /** UTF-16 offsets in the text, `end` exclusive. */
  start: number;
  end: number;
  /** A text whose closing quote has not been typed yet. */
  open?: boolean;
}

const NAME = new RegExp(`${NAME_SOURCE}(?:\\[\\])?`, 'y');
const PARAMETER = new RegExp(PARAMETER_PATTERN.source, 'iy');
const NUMBER = /\d+(?:\.\d+)?/y;
const OPERATOR = /[-+*/^<>=]+/y;
const WHITE = /\s+/y;
const NAME_CHAR = new RegExp(NAME_CHAR_CLASS);

function matchAt(pattern: RegExp, text: string, index: number): string | null {
  pattern.lastIndex = index;
  return pattern.exec(text)?.[0] ?? null;
}

/**
 * The tokens of `text`, without the spaces. A name keeps its `[]` (`valor_compra[]`); `@nome` with the part of a period is
 * one parameter, except when glued to a name or number before it (`a@b` is not a reference, as in Monaco's highlight).
 */
export function formulaTokens(text: string): FormulaToken[] {
  const tokens: FormulaToken[] = [];
  let index = 0;
  const push = (type: FormulaTokenType, length: number, open?: boolean) => {
    tokens.push({ type, text: text.slice(index, index + length), start: index, end: index + length, ...(open ? { open } : {}) });
    index += length;
  };
  while (index < text.length) {
    const char = text[index]!;
    const white = matchAt(WHITE, text, index);
    if (white) {
      index += white.length;
      continue;
    }
    if (char === '"') {
      // `""` inside a text is an escaped quote.
      let end = index + 1;
      let closed = false;
      while (end < text.length) {
        if (text[end] === '"') {
          if (text[end + 1] === '"') {
            end += 2;
            continue;
          }
          closed = true;
          end++;
          break;
        }
        end++;
      }
      push('string', end - index, !closed);
      continue;
    }
    if (char === '@') {
      const glued = index > 0 && NAME_CHAR.test(text[index - 1]!);
      const reference = glued ? null : matchAt(PARAMETER, text, index);
      push(reference ? 'parameter' : 'other', reference ? reference.length : 1);
      continue;
    }
    const number = matchAt(NUMBER, text, index);
    if (number) {
      push('number', number.length);
      continue;
    }
    const name = matchAt(NAME, text, index);
    if (name) {
      push('name', name.length);
      continue;
    }
    if (char === '(') push('open', 1);
    else if (char === ')') push('close', 1);
    else if (char === ',') push('comma', 1);
    else {
      const operator = matchAt(OPERATOR, text, index);
      push(operator ? 'operator' : 'other', operator ? operator.length : 1);
    }
  }
  return tokens;
}

/** The name of a name token without the `[]` of a list or field. */
export function bareName(token: FormulaToken): string {
  return token.text.endsWith('[]') ? token.text.slice(0, -2) : token.text;
}
