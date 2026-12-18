// The values of the last "Calcular" on the canvas (E5-21; design §12, "Tela de debug"): what each node of the trace gave,
// already as text for the screen. Pure: the canvas draws it (nodes.tsx and the group node).
import type { Schemas } from '../../../api';
import type { LastUnitRun, UnitRun } from '../../unit-run';
import { formatValue, variableTypes } from '../../values';
import { stateChangeLabel } from './messages';

type Value = Schemas['Value'];
type TraceNode = UnitRun['nodes'][number];
type DataType = NonNullable<Schemas['Symbol']['type']>;

export type NodeRunStatus = Schemas['NodeRunStatus'];
export type RecordRunStatus = UnitRun['status'];

/** A value a node gave, by name: `pontos` and `1.225,50`. */
export interface RunValue {
  name: string;
  text: string;
}

/** What a node of the canvas shows after the last run. */
export interface NodeRunView {
  /** The node of the trace: a Calculation, a Decision Table, a Fonte, an Estado block or a group. */
  kind: TraceNode['type'];
  status: NodeRunStatus;
  /** A block: its outputs. A group: its Output. */
  values: RunValue[];
  /** A Decision Table that ran: the rule that matched (from 1), or `null` when none did. Absent for other nodes. */
  matchedRule?: number | null;
  /** A Fonte Linear or Filtro that ran: how many lines it found. */
  rowsFound?: number;
  /** A Fonte Múltiplo that ran: how many items its list has, shown in place of the values (E8-19). */
  itemsCount?: number;
  /** An Estado block: the value of the state before and after the record, "1.000,00 → 976,66", in place of the values (E9-24). */
  stateChange?: string;
  /** The accessible name of `stateChange`: "Estado de 1.000,00 para 976,66". */
  stateLabel?: string;
  /** The failure of the block, in pt-BR (from the trace). */
  error: string | null;
}

/** The values of the last run, by node id, and the status of the record. */
export interface RunViews {
  record: RecordRunStatus;
  nodes: ReadonlyMap<string, NodeRunView>;
}

/** The views of every node of the trace, groups and what is inside them included. */
export function runViews(run: LastUnitRun): RunViews {
  const types = variableTypes(run.definition, run.symbols);
  const values = (entries: Record<string, Value>): RunValue[] =>
    Object.entries(entries).map(([name, value]) => ({ name, text: formatValue(value, types.get(name)) }));
  const stateTypes = new Map<string, DataType | null>();
  for (const symbol of run.symbols) if (symbol.origin === 'state_value' && symbol.node_id !== null && !stateTypes.has(symbol.node_id)) stateTypes.set(symbol.node_id, symbol.type);
  const nodes = new Map<string, NodeRunView>();
  const visit = (list: readonly TraceNode[]) => {
    for (const node of list) {
      if (node.type === 'group') {
        nodes.set(node.node_id, { kind: 'group', status: node.status, values: values(node.outputs), error: null });
        visit(node.nodes);
        continue;
      }
      // A `component` node of the trace is read as an unknown one until its own task (epic 12).
      if (node.type === 'component') continue;
      const ran = node.status === 'ok' || node.status === 'warning';
      const view: NodeRunView = { kind: node.type, status: node.status, values: values(node.values), error: node.error?.message ?? null };
      if (node.type === 'decision_table' && ran) view.matchedRule = node.matched_rule;
      if (node.type === 'source' && ran) {
        if (node.mode === 'multiple' && node.items_count !== null) view.itemsCount = node.items_count;
        else view.rowsFound = node.rows_found;
      }
      if (node.type === 'state') {
        // The rule of the values of an Estado block after a run: the outputs it gives to the workflow (the `values` of the
        // trace) are not listed, because the block shows the state itself, before → after, in their place. The numbers
        // come from the API, never recalculated (E4-24), with the type of the state the analysis gives.
        view.values = [];
        if (node.state !== null) {
          const type = stateTypes.get(node.node_id);
          const before = formatValue(node.state.before, type);
          const after = formatValue(node.state.after, type);
          view.stateChange = `${before} → ${after}`;
          view.stateLabel = stateChangeLabel(before, after);
        }
      }
      nodes.set(node.node_id, view);
    }
  };
  visit(run.trace.nodes);
  return { record: run.trace.status, nodes };
}
