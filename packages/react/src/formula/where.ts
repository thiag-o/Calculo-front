// The `onde` of the aggregations (E8-21; Contratos do back, "Fonte Múltipla e agregações"): `SOMA(valor_compra[] * taxa[] onde
// campanha_id = 1 e taxa > 0)`. What the autocomplete offers at each point of the condition. The keyword, the connector and
// the operators come from `GET /v1/formula-language` (the `where` block, E4-17); whether a comparison is valid (field of
// another list, type, operator) is decided by the API analysis, never here.
import { symbolCompletion, type SymbolCompletion } from './completions';
import { parameterCompletionAt, type ParameterCompletion } from './parameters';
import type { FormulaLanguage, FormulaSymbol, WorkflowParameter } from './queries';
import { bareName, formulaTokens, type FormulaToken } from './tokens';

/** Which piece of a comparison (`campo operador valor`) the cursor is on, or the connector after a whole comparison. */
export type WhereSlotKind = 'field' | 'operator' | 'value' | 'connector';

export interface WhereSlot {
  kind: WhereSlotKind;
  /** The list of the aggregation (the `list` of its fields), or `null` when the item expression names none yet. */
  list: string | null;
  /** Where (UTF-16 offset) the text the pick replaces starts: the name or operator being typed, or the cursor. */
  from: number;
}

export type WhereCompletion =
  | ({ type: 'symbol' } & Omit<SymbolCompletion, 'type'>)
  | ({ type: 'parameter' } & ParameterCompletion)
  | { type: 'operator' | 'connector'; label: string; insertText: string; description: string };

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * The reserved words of the language, with the keyword and the connector of the `onde` (E8-21: `onde` and `e` are keywords,
 * in `cat-decision`), from the API even when the list of reserved words does not repeat them.
 */
export function languageKeywords(language: FormulaLanguage): string[] {
  return [...new Set([...language.keywords, language.where.keyword, language.where.connector])];
}

/** Whether `name` (before a parenthesis) is an aggregation of the language, by its name or an alias, without case. */
function isAggregation(language: FormulaLanguage, name: string): boolean {
  return language.functions.some((fn) => fn.kind === 'aggregation' && [fn.name, ...fn.aliases].some((candidate) => same(candidate, name)));
}

/**
 * Where the cursor is in the condition of an `onde`, for the text before it, or `null` outside one (no aggregation around the
 * cursor, no `onde` in it yet, inside a text, or right after a number or a closed text, where nothing is offered).
 */
export function whereSlotAt(before: string, language: FormulaLanguage, symbols: readonly FormulaSymbol[]): WhereSlot | null {
  const all = formulaTokens(before);
  const last = all[all.length - 1];
  if (last?.type === 'string' && last.open) return null;
  // The name or operator glued to the cursor is the one being typed: the slot is the one before it.
  const typing = last && last.end === before.length && (last.type === 'name' || last.type === 'operator') ? last : null;
  if (last && last.end === before.length && !typing && last.type !== 'open' && last.type !== 'comma') return null;
  const tokens = typing ? all.slice(0, -1) : all;
  const from = typing ? typing.start : before.length;

  // The innermost open parenthesis of an aggregation around the cursor (an `em (…)` list inside the condition is skipped).
  const stack: { index: number; fn: string | null }[] = [];
  tokens.forEach((token, index) => {
    if (token.type === 'open') {
      const previous = tokens[index - 1];
      stack.push({ index, fn: previous?.type === 'name' && !previous.text.endsWith('[]') ? previous.text : null });
    } else if (token.type === 'close') stack.pop();
  });
  const aggregation = [...stack].reverse().find((entry) => entry.fn !== null && isAggregation(language, entry.fn));
  if (!aggregation) return null;

  const inside = tokens.slice(aggregation.index + 1);
  let depth = 0;
  let where = -1;
  for (const [index, token] of inside.entries()) {
    if (token.type === 'open') depth++;
    else if (token.type === 'close') depth--;
    else if (depth === 0 && token.type === 'name' && same(token.text, language.where.keyword)) {
      where = index;
      break;
    }
  }
  if (where < 0) return null;

  const kind = conditionSlot(inside.slice(where + 1), language);
  return kind ? { kind, list: aggregatedList(inside.slice(0, where), symbols), from } : null;
}

/** The list the item expression aggregates: the `list` of the first field (or the list itself) it names. */
function aggregatedList(item: readonly FormulaToken[], symbols: readonly FormulaSymbol[]): string | null {
  for (const token of item) {
    if (token.type !== 'name') continue;
    const symbol = symbols.find((candidate) => candidate.cardinality === 'multiple' && same(candidate.name, bareName(token)));
    if (symbol) return symbol.list ?? symbol.name;
  }
  return null;
}

/**
 * The slot after the condition's tokens: a field, then an operator (one of the `where` block), then a value (a name, a
 * parameter, a literal or an `em (…)` list), then the connector, which opens the next field. A literal or parameter after the
 * connector is a value (the second bound of `entre a e b`), never a field. `null` when the text does not follow that shape.
 */
function conditionSlot(condition: readonly FormulaToken[], language: FormulaLanguage): WhereSlotKind | null {
  let slot: WhereSlotKind | 'list' = 'field';
  let depth = 0;
  for (const token of condition) {
    if (slot === 'list') {
      if (token.type === 'open') depth++;
      else if (token.type === 'close' && --depth === 0) slot = 'connector';
      continue;
    }
    const isValue = token.type === 'name' || token.type === 'parameter' || token.type === 'number' || token.type === 'string';
    if (slot === 'field') {
      if (token.type === 'name') slot = 'operator';
      else if (isValue) slot = 'connector';
      else return null;
    } else if (slot === 'operator') {
      if (token.type === 'operator' || (token.type === 'name' && language.where.operators.some((operator) => same(operator, token.text)))) slot = 'value';
      else return null;
    } else if (slot === 'value') {
      if (token.type === 'open') {
        slot = 'list';
        depth = 1;
      } else if (isValue) slot = 'connector';
      else return null;
    } else if (token.type === 'name' && same(token.text, language.where.connector)) slot = 'field';
    else return null;
  }
  // Inside an `em (…)` list, each item is a value.
  return slot === 'list' ? 'value' : slot;
}

/**
 * What the autocomplete offers in a slot of the condition:
 * - field: the fields of the aggregated list without `[]`, then the linear variables, then the parameters;
 * - value: the linear variables, then the parameters (a value is a literal, a linear variable or a `@parametro`);
 * - operator: the operators of the `where` block, in the API's order;
 * - connector: the connector of the `where` block.
 */
export function whereCompletions(
  slot: WhereSlot,
  symbols: readonly FormulaSymbol[],
  parameters: readonly WorkflowParameter[],
  language: FormulaLanguage,
): WhereCompletion[] {
  if (slot.kind === 'operator') {
    return language.where.operators.map((operator) => ({ type: 'operator', label: operator, insertText: operator, description: 'Operador' }));
  }
  if (slot.kind === 'connector') {
    const { connector } = language.where;
    return [{ type: 'connector', label: connector, insertText: connector, description: 'Liga outra comparação' }];
  }
  const fields: WhereCompletion[] =
    slot.kind === 'field' && slot.list !== null
      ? symbols
          .filter((symbol) => symbol.cardinality === 'multiple' && symbol.list !== null && same(symbol.list, slot.list!))
          .map((symbol) => ({ ...symbolCompletion(symbol), type: 'symbol', insertText: symbol.name }))
      : [];
  const linear: WhereCompletion[] = symbols
    .filter((symbol) => symbol.cardinality === 'linear')
    .map((symbol) => ({ ...symbolCompletion(symbol), type: 'symbol' }));
  const references: WhereCompletion[] = (parameterCompletionAt('@', parameters)?.items ?? []).map((item) => ({ ...item, type: 'parameter' }));
  return [...fields, ...linear, ...references];
}
