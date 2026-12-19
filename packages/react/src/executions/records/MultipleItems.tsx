// The Multiple Fonte blocks of a stored record, in the trace drawer (E8-24): how many items the list had and its hash. The
// table of the items comes with the trace itself (`renderRecordTrace`), and only in the full level; in the others the
// API keeps just the count and the hash, and the note says so. The drawer never imports the editor (ADR 0062).
import type { Schemas } from '../../api';
import { Text } from '../../design-system';
import type { ExecutionDefinition, ExecutionRecordTrace } from '../api';

type TraceNode = ExecutionRecordTrace['nodes'][number];
type TraceSourceNode = Schemas['TraceSourceNode'];
type DefinitionNode = ExecutionDefinition['definition']['root']['nodes'][number];

/** The note of the levels that do not keep the items (the standard one). The only copy: the "Depurar" screen reads it from the `records` index. */
export const ITEMS_ONLY_IN_FULL_NOTE = 'Os itens só ficam guardados no nível de trace completo.';

/** "1 item", "2 itens", "Nenhum item". */
export function storedItemsText(count: number): string {
  if (count === 0) return 'Nenhum item';
  return count === 1 ? '1 item' : `${count.toLocaleString('pt-BR')} itens`;
}

/** The Multiple Fonte blocks that ran, in any group, in the order of the trace. */
function multipleSources(nodes: readonly TraceNode[], found: TraceSourceNode[] = []): TraceSourceNode[] {
  for (const node of nodes) {
    if (node.type === 'source' && node.mode === 'multiple' && node.status !== 'not_run' && node.items_count !== null) found.push(node);
    else if (node.type === 'group') multipleSources(node.nodes, found);
  }
  return found;
}

/** The names of the blocks of the frozen definition, by id. */
export function blockNames(nodes: readonly DefinitionNode[], names = new Map<string, string>()): Map<string, string> {
  for (const node of nodes) {
    names.set(node.id, node.name);
    if (node.type === 'group') blockNames(node.nodes, names);
  }
  return names;
}

export interface MultipleItemsProps {
  trace: ExecutionRecordTrace;
  /** The names of the blocks (frozen definition); without a name, the id of the block. */
  names?: ReadonlyMap<string, string>;
}

/** Hidden when the record has no Multiple block that ran. */
export function MultipleItems({ trace, names }: MultipleItemsProps) {
  const sources = multipleSources(trace.nodes);
  if (sources.length === 0) return null;
  return (
    <section className="fc-record-drawer-section" aria-label="Itens dos blocos Múltiplo">
      <Text as="h3" variant="heading-14">
        Itens dos blocos Múltiplo
      </Text>
      <ul className="fc-record-drawer-multiple">
        {sources.map((source) => {
          const name = names?.get(source.node_id) ?? source.node_id;
          return (
            <li key={source.node_id} className="fc-record-drawer-multiple-item">
              <Text as="p" variant="label-14" medium>
                {name}
              </Text>
              <dl className="fc-record-drawer-values" aria-label={`Itens de ${name}`}>
                <div className="fc-record-drawer-value">
                  <dt>Itens</dt>
                  <dd className="fc-record-drawer-mono">{storedItemsText(source.items_count ?? 0)}</dd>
                </div>
                <div className="fc-record-drawer-value">
                  <dt>Hash dos itens</dt>
                  <dd className="fc-record-drawer-mono fc-record-drawer-hash">{source.items_hash ?? '—'}</dd>
                </div>
              </dl>
              {source.items === null ? (
                <Text as="p" variant="label-13" emphasis="secondary">
                  {ITEMS_ONLY_IN_FULL_NOTE}
                </Text>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
