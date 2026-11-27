// The "Fontes" section of the panel (E7-21): the counts of each Fonte block in the calculation, with dot + word, as in the
// Prévia tab of the editor (F66). The dot is the status those records get, by the policy of the block in the frozen
// definition; without the definition (no permission to read it, or it failed), a count that is not zero is a warning.
import { useMemo } from 'react';
import type { Schemas } from '../../api';
import { Status, Text, type StatusTone } from '../../design-system';
import { useExecutionDefinition, type Execution, type ExecutionDefinition } from '../api';
import { countText } from './format';

type SourceCount = Schemas['SourceCount'];
type LinearSourceNode = Schemas['LinearSourceNode'];
type DefinitionNode = ExecutionDefinition['definition']['root']['nodes'][number];

const MODE_LABELS: Readonly<Record<Schemas['SourceMode'], string>> = { linear: 'Linear', filter: 'Filtro', multiple: 'Múltiplo' };

function counted(count: number, one: string, many: string): string {
  return `${countText(count)} ${count === 1 ? one : many}`;
}

/** The words of each count, as in the Prévia. */
export const SOURCE_COUNT_TEXT = {
  found: (count: number) => counted(count, 'encontrado', 'encontrados'),
  noMatch: (count: number) => `${countText(count)} sem correspondência`,
  multipleRows: (count: number) => `${countText(count)} com mais de uma linha`,
  kept: (count: number) => counted(count, 'passou no filtro', 'passaram no filtro'),
  filtered: (count: number) => counted(count, 'filtrado', 'filtrados'),
  withItems: (count: number) => `${countText(count)} com itens`,
  withoutItems: (count: number) => `${countText(count)} sem itens`,
  overLimit: (count: number) => `${countText(count)} acima do limite`,
  /** The average comes from the API as text with a point (`"0.98"`); null (no record reached the block) is a dash. */
  averageItems: (average: string | null) => `média de ${average === null ? '—' : average.replace('.', ',')} item por registro`,
  maxItems: (max: number | null) => `máximo de ${max === null ? '—' : countText(max)}`,
};

/** The Fonte blocks in Linear mode of the frozen definition, in any group, by id. */
function linearSources(nodes: readonly DefinitionNode[], found = new Map<string, LinearSourceNode>()): Map<string, LinearSourceNode> {
  for (const node of nodes) {
    if (node.type === 'source' && node.mode === 'linear') found.set(node.id, node);
    else if (node.type === 'group') linearSources(node.nodes, found);
  }
  return found;
}

/**
 * No line with "Gerar erro" is an error, with "Manter vazio" a warning, with "Descartar" ignored. Without the policy (the
 * person cannot read the frozen definition), the dot still follows the value: a count above zero is a warning (D111).
 */
function noMatchTone(count: number, policy: Schemas['NoMatchPolicy'] | undefined): StatusTone {
  if (count === 0) return 'gray';
  if (policy === undefined) return 'amber';
  if (policy === 'discard') return 'gray';
  return policy === 'keep_null' ? 'amber' : 'red';
}

/** More than one line with "Gerar erro" is an error and with "Aceitar a primeira linha" a warning; without the policy, a warning. */
function multipleRowsTone(count: number, policy: Schemas['MultipleRowsPolicy'] | undefined): StatusTone {
  if (count === 0) return 'gray';
  if (policy === undefined) return 'amber';
  return policy === 'accept_first' ? 'amber' : 'red';
}

export interface SourceCountsProps {
  execution: Execution;
  /** Whether the person may read the frozen definition (`traces.view`, or `simulations.run` in a simulation). */
  canReadDefinition: boolean;
}

/** Hidden while there is no count (before the first chunk, or a workflow without a Fonte block). */
export function SourceCounts({ execution, canReadDefinition }: SourceCountsProps) {
  const counts = execution.source_counts;
  const definition = useExecutionDefinition(execution.id, canReadDefinition && counts.length > 0);
  const policies = useMemo(
    () => (definition.data ? linearSources(definition.data.definition.root.nodes) : new Map<string, LinearSourceNode>()),
    [definition.data],
  );
  if (counts.length === 0) return null;
  return (
    <section className="fc-execution-box" aria-label="Fontes">
      <Text as="h2" variant="heading-16">
        Fontes
      </Text>
      <ul className="fc-execution-sources">
        {counts.map((source) => (
          <SourceItem key={source.node_id} source={source} node={policies.get(source.node_id)} />
        ))}
      </ul>
    </section>
  );
}

function SourceItem({ source, node }: { source: SourceCount; node: LinearSourceNode | undefined }) {
  return (
    <li className="fc-execution-source">
      <span className="fc-execution-source-head">
        <span className="fc-execution-group-name">{source.node_name}</span>
        <Text as="span" variant="label-12" emphasis="secondary">
          {MODE_LABELS[source.mode]}
        </Text>
      </span>
      <ul className="fc-execution-source-counts" aria-label={`Contagens de ${source.node_name}`}>
        {source.mode === 'linear' ? (
          <>
            <li>
              <Status tone={(source.found ?? 0) > 0 ? 'green' : 'gray'}>{SOURCE_COUNT_TEXT.found(source.found ?? 0)}</Status>
            </li>
            <li>
              <Status tone={noMatchTone(source.no_match ?? 0, node?.no_match)}>{SOURCE_COUNT_TEXT.noMatch(source.no_match ?? 0)}</Status>
            </li>
            <li>
              <Status tone={multipleRowsTone(source.multiple_rows ?? 0, node?.multiple_rows)}>
                {SOURCE_COUNT_TEXT.multipleRows(source.multiple_rows ?? 0)}
              </Status>
            </li>
          </>
        ) : source.mode === 'multiple' ? (
          <>
            <li>
              <Status tone={(source.found ?? 0) > 0 ? 'green' : 'gray'}>{SOURCE_COUNT_TEXT.withItems(source.found ?? 0)}</Status>
            </li>
            <li>
              <Status tone={(source.no_items ?? 0) > 0 ? 'amber' : 'gray'}>{SOURCE_COUNT_TEXT.withoutItems(source.no_items ?? 0)}</Status>
            </li>
            <li>
              <Status tone={(source.item_limit_exceeded ?? 0) > 0 ? 'amber' : 'gray'}>{SOURCE_COUNT_TEXT.overLimit(source.item_limit_exceeded ?? 0)}</Status>
            </li>
            <li>
              <Text as="span" variant="label-13">
                {SOURCE_COUNT_TEXT.averageItems(source.avg_items)}
              </Text>
            </li>
            <li>
              <Text as="span" variant="label-13">
                {SOURCE_COUNT_TEXT.maxItems(source.max_items)}
              </Text>
            </li>
          </>
        ) : (
          <>
            <li>
              <Status tone={(source.kept ?? 0) > 0 ? 'green' : 'gray'}>{SOURCE_COUNT_TEXT.kept(source.kept ?? 0)}</Status>
            </li>
            <li>
              <Status tone={(source.filtered ?? 0) > 0 ? 'multi' : 'gray'}>{SOURCE_COUNT_TEXT.filtered(source.filtered ?? 0)}</Status>
            </li>
          </>
        )}
      </ul>
    </li>
  );
}
