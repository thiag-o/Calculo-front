// The Estado block of the epic 9 simulation (pnpm e2e), as the backend describes it (backend plan, Contratos, "Bloco de Estado
// e extrato"): the rule over the value before the record (`estado`), the outputs over the values before and after
// (`estado_antes`, `estado_depois`), the key of the record in a state by key, and the definition without the blocks, which the
// engines of epics 5 to 8 calculate as before. Shared by the engine (preview and "Calcular"), by the application of the batch
// and by the cascade simulation (states.ts). Test support only: the front never evaluates.
import { EvaluationFailure, evaluate, formatDecimal, parseDecimal, parseFormula, roundTo, type Decimal, type RuntimeValue, type Scope } from '../../epic-4/support/formula';
import type { Schemas } from '../../support/contract';
import type { StateNode } from './campaign';

type Definition = Schemas['WorkflowDefinition'];
type UnitRunTrace = Schemas['UnitRunTrace'];
type TraceNode = UnitRunTrace['nodes'][number];
type Value = Schemas['Value'];
export type Scalar = Schemas['StateScalar'];

/** The names of the value of the state inside the block: `estado` in the rule, `estado_antes` and `estado_depois` in the outputs. */
export const STATE_VALUES = new Set(['estado', 'estado_antes', 'estado_depois']);

/** The Estado blocks of the root (the block lives only there, E9-3), in their order. */
export function stateNodes(definition: Definition): StateNode[] {
  return definition.root.nodes.filter((node): node is StateNode => node.type === 'state');
}

/** The definition without the Estado blocks and without the output fields that read what they produce. */
export function withoutStates(definition: Definition): Definition {
  const blocks = stateNodes(definition);
  if (blocks.length === 0) return definition;
  const produced = new Set(blocks.flatMap((block) => block.outputs.map((output) => output.name)));
  return {
    ...definition,
    root: {
      ...definition.root,
      nodes: definition.root.nodes.filter((node) => node.type !== 'state'),
      output: { fields: definition.root.output.fields.filter((field) => !produced.has(field.variable)) },
    },
  };
}

/** Every value the trace of a record knows: the inputs and the values of every block (and the Output of each group). */
export function knownValues(trace: UnitRunTrace): Map<string, Value> {
  const values = new Map<string, Value>(trace.inputs.map((input) => [input.variable, input.value]));
  const walk = (nodes: readonly TraceNode[]) => {
    for (const node of nodes) {
      if (node.type === 'group') {
        for (const [name, value] of Object.entries(node.outputs)) values.set(name, value);
        walk(node.nodes);
      } else if (node.type !== 'component') for (const [name, value] of Object.entries(node.values)) values.set(name, value);
    }
  };
  walk(trace.nodes);
  return values;
}

/** The canonical text of a key ("" in the global state), to keep the values by key. */
export function keyText(key: Readonly<Record<string, string>> | null): string {
  if (key === null) return '';
  const parts = Object.values(key);
  return parts.length === 1 ? (parts[0] ?? '') : `(${parts.join(', ')})`;
}

/**
 * The key of the record in the state of the block: the value of each part's variable, as text (E4-14). `null` in a global
 * state; the failure `null_state_key` when a part is empty.
 */
export function recordStateKey(node: StateNode, values: ReadonlyMap<string, Value>, stateName: string): Record<string, string> | null {
  if (node.key.length === 0) return null;
  const key: Record<string, string> = {};
  for (const link of node.key) {
    const value = values.get(link.variable);
    if (value === null || value === undefined) {
      throw new EvaluationFailure('null_state_key', `A chave do estado ${stateName} ficou vazia neste registro (${node.key.map((each) => each.part).join(', ')}).`);
    }
    key[link.part] = typeof value === 'string' ? value : String(value);
  }
  return key;
}

const NUMBER = /^-?\d+(\.\d+)?$/;

/** A value of the trace as the formula reads it: numbers (text with a point) become exact decimals. */
function runtimeOf(value: Value | undefined): RuntimeValue {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string' && NUMBER.test(value)) return parseDecimal(value);
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  return null;
}

const isDecimal = (value: RuntimeValue): value is Decimal => value !== null && typeof value === 'object' && 'units' in value;

/** The value of the state (`StateScalar`) as the formula reads it. */
function scalarRuntime(value: Scalar): RuntimeValue {
  return typeof value === 'string' && NUMBER.test(value) ? parseDecimal(value) : value;
}

/** A result in the type of the state or of an output: a number with its places, rounded by `mode`. */
function written(value: RuntimeValue, type: Schemas['DataType'], scale: number | null | undefined, mode: Schemas['RoundingMode']): Value {
  if (value === null) return null;
  if (isDecimal(value)) {
    const places = type === 'integer' ? 0 : (scale ?? 0);
    return formatDecimal(roundTo(value, places, mode), places);
  }
  return typeof value === 'string' || typeof value === 'boolean' ? value : null;
}

/** The state as the block needs it: its name, type and places. */
export interface StateShape {
  name: string;
  value_type: Schemas['DataType'];
  scale: number | null;
}

/** What one record does to the state of one block: the value after the rule and the outputs of the block. */
export interface RuleResult {
  after: Scalar;
  outputs: Record<string, Value>;
}

/**
 * The rule and the outputs of the block for one record: `estado` is `before`; the outputs read `estado_antes` and
 * `estado_depois`. A rule that gives nothing is `null_result` (the state is never null); a failure of the formula is an
 * `EvaluationFailure` (the record ends with the error and changes nothing).
 */
export function applyRule(node: StateNode, state: StateShape, before: Scalar, values: ReadonlyMap<string, Value>, workflowMode: Schemas['RoundingMode']): RuleResult {
  const mode = node.rounding_mode ?? workflowMode;
  const linear = new Map<string, RuntimeValue>([...values].map(([name, value]) => [name, runtimeOf(value)]));
  const scope = (extra: Record<string, RuntimeValue>): Scope => ({ linear: new Map([...linear, ...Object.entries(extra)]), lists: new Map(), fieldList: new Map() });
  if (node.update.trim() === '') throw new EvaluationFailure('null_result', 'A regra de atualização está vazia.');
  const updated = written(evaluate(parseFormula(node.update), scope({ estado: scalarRuntime(before) })), state.value_type, state.scale, mode);
  if (updated === null) throw new EvaluationFailure('null_result', `A regra do estado ${state.name} deu um valor vazio.`);
  const after = updated as Scalar;
  const outputs: Record<string, Value> = {};
  const named = scope({ estado_antes: scalarRuntime(before), estado_depois: scalarRuntime(after) });
  for (const output of node.outputs) {
    outputs[output.name] = written(evaluate(parseFormula(output.expression), named), output.type, output.scale ?? null, mode);
  }
  return { after, outputs };
}

/** `a - b` of two numbers of the API, exact, with the places of the longer one ("585.60" - "0.00" = "585.60"). */
export function difference(a: string, b: string): string {
  const places = Math.max(a.split('.')[1]?.length ?? 0, b.split('.')[1]?.length ?? 0);
  const left = parseDecimal(a);
  const right = parseDecimal(b);
  if (!left || !right) throw new Error(`Número inválido na simulação: ${a} ou ${b}.`);
  return formatDecimal({ units: left.units - right.units }, places);
}

/** `a + b` of two numbers of the API, exact, with the places of the longer one. */
export function sum(a: string, b: string): string {
  const places = Math.max(a.split('.')[1]?.length ?? 0, b.split('.')[1]?.length ?? 0);
  const left = parseDecimal(a);
  const right = parseDecimal(b);
  if (!left || !right) throw new Error(`Número inválido na simulação: ${a} ou ${b}.`);
  return formatDecimal({ units: left.units + right.units }, places);
}

/** Whether two values of the API are the same number (or the same value). */
export function sameScalar(a: Value | undefined, b: Value | undefined): boolean {
  if (typeof a === 'string' && typeof b === 'string' && NUMBER.test(a) && NUMBER.test(b)) return parseDecimal(a)?.units === parseDecimal(b)?.units;
  return a === b;
}

/** The output fields of the workflow that show the outputs of the block: field name → output name. */
export function outputFieldsOf(definition: Definition, node: StateNode): [field: string, output: string][] {
  const names = new Set(node.outputs.map((output) => output.name));
  return definition.root.output.fields.filter((field) => names.has(field.variable)).map((field) => [field.name, field.variable]);
}
