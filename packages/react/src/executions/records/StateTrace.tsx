// The Estado blocks of a stored record, in the trace drawer (E9-26): the value before and after, the version the record left
// and, in a record that failed, that the state did not change. The values are the API's, only formatted (E4-24); executions
// never imports the editor (ADR 0062), so the drawer draws this itself and also hands the types to the trace component.
import type { Schemas } from '../../api';
import { Badge, Text } from '../../design-system';
import { countText, stateScalarText, stateScalarType, type ExecutionDefinition, type ExecutionRecord, type ExecutionRecordTrace } from '../api';

type TraceNode = ExecutionRecordTrace['nodes'][number];
type TraceStateNode = Extract<TraceNode, { type: 'state' }>;
type TraceState = NonNullable<TraceStateNode['state']>;

/** The words of the state in the drawer. */
export const STATE_TRACE_TEXT = {
  title: 'Estado',
  notApplied: 'não aplicado',
  failed: 'O registro deu erro, e o estado não mudou.',
  version: (version: number) => `versão ${countText(version)}`,
} as const;

type Definition = ExecutionDefinition['definition'];
type DefinitionNode = Definition['root']['nodes'][number];
type DeclaredType = { type: Schemas['DataType']; scale?: number | null };

/** The type of the state of a block, from its output that is exactly `estado_depois` (in any group); `null` without one. */
function declaredType(nodes: readonly DefinitionNode[], nodeId: string): DeclaredType | null {
  for (const node of nodes) {
    if (node.type === 'state' && node.id === nodeId) {
      const output = node.outputs.find((item) => item.expression.trim() === 'estado_depois');
      return output ? { type: output.type, scale: output.scale } : null;
    }
    if (node.type === 'group') {
      const found = declaredType(node.nodes, nodeId);
      if (found) return found;
    }
  }
  return null;
}

/** The Estado blocks that ran (with their state), in any group, in the order of the trace. */
export function stateNodes(nodes: readonly TraceNode[], found: TraceStateNode[] = []): TraceStateNode[] {
  for (const node of nodes) {
    if (node.type === 'state' && node.state !== null) found.push(node);
    else if (node.type === 'group') stateNodes(node.nodes, found);
  }
  return found;
}

/**
 * The symbols of the state values of the trace (`origin: state_value`), for the trace component to show them in the Brazilian
 * pattern like "Calcular" does. The type is the one of the block's output that is just `estado_depois` in the frozen definition
 * (the "Saída padrão" of a new block); without it, it is read from the shape of the value.
 */
export function stateSymbols(trace: ExecutionRecordTrace, definition?: Definition): Schemas['Symbol'][] {
  const symbols: Schemas['Symbol'][] = [];
  for (const node of stateNodes(trace.nodes)) {
    const declared = definition ? declaredType(definition.root.nodes, node.node_id) : null;
    const value = node.state?.before ?? node.state?.after ?? null;
    if (declared === null && value === null) continue;
    const type = declared?.type ?? stateScalarType(value!);
    const scale = declared ? (declared.scale ?? null) : type === 'decimal' && typeof value === 'string' ? (value.split('.')[1]?.length ?? null) : null;
    symbols.push({
      name: 'estado_depois',
      type,
      scale,
      cardinality: 'linear',
      list: null,
      origin: 'state_value',
      node_id: node.node_id,
      group_id: null,
      scope: 'outputs',
    });
  }
  return symbols;
}

/** "(10, 2)" for the key of a state by key, in the order the API sent it. */
function keyText(key: NonNullable<TraceState['key']>): string {
  const values = Object.values(key);
  return values.length === 1 ? values[0]! : `(${values.join(', ')})`;
}

function valueText(value: TraceState['before'], type: Schemas['DataType'] | undefined): string {
  return value === null ? '—' : stateScalarText(value, type);
}

export interface StateTraceProps {
  trace: ExecutionRecordTrace;
  record: ExecutionRecord;
  /** The frozen definition, when it is known: it gives the type of each state. */
  definition?: Definition;
}

/** The "Estado" section of the drawer: one line per block, "29,95 → 0,00", "versão 27"; "não aplicado" in a record with error. */
export function StateTrace({ trace, record, definition }: StateTraceProps) {
  const nodes = stateNodes(trace.nodes);
  const types = new Map(stateSymbols(trace, definition).map((symbol) => [symbol.node_id, symbol.type ?? undefined]));
  if (nodes.length === 0) return null;
  return (
    <section className="fc-record-drawer-section" aria-label={STATE_TRACE_TEXT.title}>
      <Text as="h3" variant="heading-14">
        {STATE_TRACE_TEXT.title}
      </Text>
      <ul className="fc-record-drawer-states">
        {nodes.map((node) => {
          const state = node.state!;
          const failed = record.status === 'error' && !state.applied;
          return (
            <li key={node.node_id} className="fc-record-drawer-state">
              <div className="fc-record-drawer-state-line">
                <Text as="span" variant="label-14" medium>
                  {state.state_name}
                </Text>
                {state.key ? <span className="fc-record-drawer-mono">{keyText(state.key)}</span> : null}
                <span className="fc-record-drawer-mono">{`${valueText(state.before, types.get(node.node_id))} → ${valueText(state.after, types.get(node.node_id))}`}</span>
                {state.version !== null ? <span className="fc-record-drawer-mono">{STATE_TRACE_TEXT.version(state.version)}</span> : null}
                {failed ? <Badge>{STATE_TRACE_TEXT.notApplied}</Badge> : null}
              </div>
              {failed ? (
                <Text as="p" variant="label-13" emphasis="secondary">
                  {STATE_TRACE_TEXT.failed}
                </Text>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
