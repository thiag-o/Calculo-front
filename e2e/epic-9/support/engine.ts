// The engine of the epic 9 simulation (pnpm e2e), injected in the epic 7 simulation (D53): the epic 8 one with the Estado
// block (backend plan, Contratos, "Bloco de Estado e extrato"). The definition without the blocks runs in the epic 8 engine,
// which knows the reference campaign; the analysis adds the names of the state and its problems, the preview applies the state
// in memory over the records of the period, and "Calcular" adds the node of the state to the trace, both from the confirmed
// value of the state, or its initial one (E9-13). The batch is calculated without the blocks: the application, after the
// calculation, is the state store's (states.ts). Test support only: the front never evaluates.
//
// What the simulation decides where the contract does not say (only the simulated mode depends on it):
// - `state_from_other_workflow` is not checked (the engine does not know the workflow of the definition);
// - the problems of the formulas of the block are only `formula_empty` in the rule and `state_symbol_not_allowed`.
import { EvaluationFailure } from '../../epic-4/support/formula';
import { HISTORY_ENGINE } from '../../epic-8/support/engine';
import type { SimulationEngine } from '../../epic-7/support/simulation';
import type { ParameterValues } from '../../epic-7/support/engine';
import type { Schemas } from '../../support/contract';
import type { StateNode } from './campaign';
import { applyRule, keyText, knownValues, outputFieldsOf, recordStateKey, stateNodes, withoutStates, STATE_VALUES, type Scalar } from './rule';
import type { StateStore } from './states';

type Definition = Schemas['WorkflowDefinition'];
type Analysis = Schemas['Analysis'];
type Symbol = Schemas['Symbol'];
type Problem = Schemas['WorkflowProblem'];
type UnitRunTrace = Schemas['UnitRunTrace'];
type Value = Schemas['Value'];

const NOT_ALLOWED = 'Na regra de atualização, use estado. Nas saídas, use estado_antes e estado_depois.';

const problem = (code: Problem['code'], message: string, path: string, nodeId: string, start: number | null = null, end: number | null = null): Problem => ({
  code,
  message,
  path,
  node_id: nodeId,
  start,
  end,
  suggestion: null,
});

/** Where a name is written in a formula, in code points (outside text between quotes). */
function occurrences(source: string, names: ReadonlySet<string>): { name: string; start: number; end: number }[] {
  const bare = source.replace(/"(?:[^"\\]|\\.)*"/g, (text) => ' '.repeat(text.length));
  const found: { name: string; start: number; end: number }[] = [];
  for (const match of bare.matchAll(/[\p{L}_][\p{L}\p{N}_]*/gu)) {
    if (!names.has(match[0])) continue;
    const start = Array.from(bare.slice(0, match.index)).length;
    found.push({ name: match[0], start, end: start + Array.from(match[0]).length });
  }
  return found;
}

/** The names a formula reads (no text between quotes, no functions, no parameters). */
function namesRead(source: string): string[] {
  const bare = source.replace(/"(?:[^"\\]|\\.)*"/g, ' ').replace(/@[\p{L}\p{N}_.]+/gu, ' ');
  return [...bare.matchAll(/([\p{L}_][\p{L}\p{N}_]*)(\s*\()?/gu)].filter((match) => match[2] === undefined).map((match) => match[1]!);
}

/** The value a block's state starts with outside a batch, for the key of the record. */
type StartOf = (node: StateNode, key: Record<string, string> | null) => { value: Scalar; initial: boolean } | null;

/** What an application in memory keeps between records: the value of each state and key, the records applied, the blocks that used the initial value. */
interface Memory {
  running: Map<string, { value: Scalar; initial: boolean }>;
  counts: Map<string, number>;
  initial: Set<string>;
}

const newMemory = (): Memory => ({ running: new Map(), counts: new Map(), initial: new Set() });

export function stateEngine(store: StateStore): SimulationEngine {
  const shapeOf = (node: StateNode) => store.definitionOf(node.state_id);
  const startOf: StartOf = (node, key) => store.startValue(node.state_id, key);

  /**
   * `POST …/draft/analysis`: the analysis of the definition without the blocks and, for each block, the symbols of the
   * contract (`estado` in the rule, `estado_antes` and `estado_depois` in the outputs, a `state` symbol per output), what it
   * reads and the problems of the block.
   */
  function analysisOf(definition: Definition): Analysis {
    const base = HISTORY_ENGINE.analysisOf(withoutStates(definition));
    const symbols: Symbol[] = [...base.symbols];
    const problems: Problem[] = [...base.problems];
    const dependencies = [...base.dependencies];
    const order = [...base.order];
    const known = new Set(symbols.map((symbol) => symbol.name));
    definition.root.nodes.forEach((node, index) => {
      if (node.type !== 'state') return;
      const at = `root.nodes[${index}]`;
      const state = shapeOf(node);
      if (!state) problems.push(problem('unknown_state', 'O estado deste bloco não existe neste workflow.', `${at}.state_id`, node.id));
      const type = state?.value_type ?? 'decimal';
      const scale = state?.scale ?? 2;
      const value = (name: string, scope: 'update' | 'outputs'): Symbol => ({ name, type, scale, cardinality: 'linear', list: null, origin: 'state_value', node_id: node.id, group_id: null, scope });
      symbols.push(value('estado', 'update'), value('estado_antes', 'outputs'), value('estado_depois', 'outputs'));
      for (const output of node.outputs) {
        symbols.push({ name: output.name, type: output.type, scale: output.scale ?? null, cardinality: 'linear', list: null, origin: 'state', node_id: node.id, group_id: null, scope: null });
      }
      if (node.update.trim() === '') problems.push(problem('formula_empty', 'A fórmula está vazia.', `${at}.update`, node.id, 0, 0));
      for (const found of occurrences(node.update, new Set(['estado_antes', 'estado_depois']))) {
        problems.push(problem('state_symbol_not_allowed', NOT_ALLOWED, `${at}.update`, node.id, found.start, found.end));
      }
      node.outputs.forEach((output, position) => {
        for (const found of occurrences(output.expression, new Set(['estado']))) {
          problems.push(problem('state_symbol_not_allowed', NOT_ALLOWED, `${at}.outputs[${position}].expression`, node.id, found.start, found.end));
        }
      });
      const reads = new Set<string>(node.key.map((link) => link.variable));
      for (const formula of [node.update, ...node.outputs.map((output) => output.expression)]) {
        for (const name of namesRead(formula)) if (!STATE_VALUES.has(name)) reads.add(name);
      }
      for (const output of node.outputs) reads.delete(output.name);
      dependencies.push({ node_id: node.id, reads: [...reads].filter((name) => known.has(name)).sort() });
      order.push(node.id);
    });
    return { ...base, problems, symbols, dependencies, order };
  }

  /**
   * One record over the blocks, in memory (the preview, "Calcular"): the state starts at `running` (by state and key), or at the
   * confirmed value, or at the initial one; nothing is written. Returns the trace with the nodes of the state and the outputs.
   */
  function runInMemory(definition: Definition, trace: UnitRunTrace, memory: Memory = newMemory()): UnitRunTrace {
    const { running, counts, initial } = memory;
    const values = knownValues(trace);
    const calculated = trace.status === 'ok' || trace.status === 'ok_with_warnings';
    for (const node of stateNodes(definition)) {
      const state = shapeOf(node);
      if (!state || !calculated) continue;
      const traced: Schemas['TraceStateNode'] = {
        type: 'state',
        node_id: node.id,
        status: 'ok',
        state: { state_id: state.id, state_name: state.name, key: null, before: null, after: null, version: null, initial: false, applied: false },
        values: {},
        warnings: [],
        error: null,
      };
      try {
        const key = recordStateKey(node, values, state.name);
        traced.state!.key = key;
        const id = `${node.state_id}|${keyText(key)}`;
        const now = running.get(id) ?? startOf(node, key);
        if (now === null) throw new EvaluationFailure('state_no_initial_value', `O estado ${state.name} não tem valor inicial para a chave deste registro.`);
        if (now.initial) initial.add(node.id);
        const result = applyRule(node, state, now.value, values, definition.settings.rounding.mode);
        traced.state = { ...traced.state!, before: now.value, after: result.after, initial: now.initial };
        traced.values = result.outputs;
        for (const [name, value] of Object.entries(result.outputs)) values.set(name, value);
        for (const [field, output] of outputFieldsOf(definition, node)) trace.outputs[field] = result.outputs[output] ?? null;
        running.set(id, { value: result.after, initial: false });
        counts.set(node.id, (counts.get(node.id) ?? 0) + 1);
      } catch (error) {
        const failure = error instanceof EvaluationFailure ? error : new EvaluationFailure('null_result', String(error));
        traced.status = 'error';
        traced.error = { code: failure.code, message: failure.message };
        trace.status = 'error';
      }
      trace.nodes.push(traced);
    }
    return trace;
  }

  /** The preview (E9-13): the blocks applied in memory, in order, over the records of the period, from the confirmed value. */
  function previewOf(definition: Definition, values: ParameterValues, size: number): Schemas['Preview'] {
    const nodes = stateNodes(definition);
    const stripped = withoutStates(definition);
    const base = HISTORY_ENGINE.previewOf(stripped, values, size);
    if (nodes.length === 0) return base;
    const memory = newMemory();
    const { running, counts } = memory;
    const firsts = new Map<string, { value: Scalar; initial: boolean } | null>();
    for (const node of nodes) firsts.set(node.id, node.key.length === 0 ? startOf(node, null) : null);
    const outputsByKey = new Map<string, Record<string, Value>>();
    for (const record of HISTORY_ENGINE.runBatch(stripped, values, 'preview', 'preview').records.slice(0, 500)) {
      if (!record.trace) continue;
      const trace = runInMemory(definition, structuredClone(record.trace), memory);
      outputsByKey.set(JSON.stringify(trace.record_key ?? {}), trace.outputs);
    }
    const groups = base.groups.map((group) =>
      group.node_id !== null ? group : { ...group, records: group.records.map((each) => ({ ...each, outputs: outputsByKey.get(JSON.stringify(each.record_key)) ?? each.outputs })) },
    );
    const state_blocks = nodes.map((node): Schemas['PreviewStateBlock'] => {
      const state = shapeOf(node);
      const keyed = (state?.key.length ?? 0) > 0;
      const first = firsts.get(node.id) ?? null;
      const keys = new Set([...running.keys()].filter((id) => id.startsWith(`${node.state_id}|`)));
      return {
        node_id: node.id,
        state_id: node.state_id,
        state_name: state?.name ?? node.name,
        keyed,
        start: keyed ? null : (first?.value ?? null),
        end: keyed ? null : (running.get(`${node.state_id}|`)?.value ?? first?.value ?? null),
        initial_used: memory.initial.has(node.id),
        keys: keyed ? keys.size : null,
        records_applied: counts.get(node.id) ?? 0,
      };
    });
    return { ...base, groups, state_blocks };
  }

  /** "Calcular" (E9-13): the trace of the record with the node of each block, from the confirmed value (or the initial one). */
  function unitRunOf(definition: Definition, values: ParameterValues, key: Readonly<Record<string, unknown>>): UnitRunTrace | null {
    const base = HISTORY_ENGINE.unitRunOf(withoutStates(definition), values, key);
    if (!base || stateNodes(definition).length === 0) return base;
    return runInMemory(definition, structuredClone(base));
  }

  return {
    ...HISTORY_ENGINE,
    analysisOf,
    previewOf,
    unitRunOf,
    runBatch: (definition, values, tenantId, workflowId) => HISTORY_ENGINE.runBatch(withoutStates(definition), values, tenantId, workflowId),
    sourceCounts: (definition, records) => HISTORY_ENGINE.sourceCounts(withoutStates(definition), records),
  };
}
