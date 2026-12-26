// The rules of the definition's fields and lists that more than one form applies (ADR 0047): the types, the limits, the type
// with its decimal places and the changes of a list whose items keep their identity (ADR 0044).
import type { Schemas } from '../../api';
import type { DefinitionNode } from '../definition';
import { indexOfItem, replaced } from './itemIdentity';

/** The types of the contract used by the forms (generated, ADR 0005). */
export type DataType = Schemas['DataType'];
export type ErrorPolicy = Schemas['ErrorPolicy'];
export type RoundingMode = Schemas['RoundingMode'];
export type LinearInput = Schemas['LinearInput'];
export type MultipleInput = Schemas['MultipleInput'];
export type DeclaredInput = LinearInput | MultipleInput;
export type InputField = Schemas['InputField'];
export type CalculationNode = Schemas['CalculationNode'];
export type DecisionTableNode = Schemas['DecisionTableNode'];
export type WorkflowNode = CalculationNode | DecisionTableNode;
export type { DefinitionNode, GroupNode } from '../definition';
export type SourceBlockNode = Extract<DefinitionNode, { type: 'source' }>;
/** The Estado block (E9-22). */
export type StateBlockNode = Extract<DefinitionNode, { type: 'state' }>;
export type OutputField = Schemas['OutputField'];
export type NodeOutput = Schemas['NodeOutput'];

/** The variable name rule (Contratos, "Nomes de variável"; E3-10), checked as typed, like the API. */
export const NAME_PATTERN = /^[a-z][a-z0-9_]{0,62}$/;
/** Decimal places of a `decimal` in the engine (E4-4). */
export const SCALE_MIN = 0;
export const SCALE_MAX = 18;
/** Limits of the definition (E4-12). */
export const NODE_NAME_MAX = 200;
export const DESCRIPTION_MAX = 500;
/** Something with a type and, only in the `decimal`, decimal places. */
interface Typed {
  type: DataType;
  scale?: number | null;
}

/**
 * The type with the places it needs: `scale` is required in the `decimal` and only in it (E4-12). A `decimal` keeps the
 * places it had or gets `defaultScale` (the workflow's); any other type drops them.
 */
export function withType<T extends Typed>(item: T, type: DataType, defaultScale: number): T {
  const { scale, ...rest } = item;
  if (type !== 'decimal') return { ...rest, type } as T;
  return { ...rest, type, scale: typeof scale === 'number' ? scale : defaultScale } as T;
}

/** The list with the item at `index` swapped with its neighbour (`-1` up, `+1` down). Out of bounds: the same list. */
export function move<T>(items: readonly T[], index: number, offset: -1 | 1): T[] {
  const target = index + offset;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return [...items];
  const next = [...items];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}

/**
 * The list with `item` (found by object, ADR 0044) replaced by `update(item)`, which takes its key. The other items stay
 * the same objects. The same list when the item is gone or did not change.
 */
export function replaceItem<T extends object>(items: readonly T[], item: T, update: (current: T) => T): readonly T[] {
  const index = indexOfItem(items, item);
  if (index < 0) return items;
  const current = items[index]!;
  const next = update(current);
  if (next === current) return items;
  const list = [...items];
  list[index] = replaced(current, next);
  return list;
}

/** The list without `item` (found by object). */
export function removeItem<T extends object>(items: readonly T[], item: T): T[] {
  const index = indexOfItem(items, item);
  return items.filter((_, position) => position !== index);
}

/** The list with `item` (found by object) swapped with its neighbour. */
export function moveItem<T extends object>(items: readonly T[], item: T, offset: -1 | 1): T[] {
  return move(items, indexOfItem(items, item), offset);
}
