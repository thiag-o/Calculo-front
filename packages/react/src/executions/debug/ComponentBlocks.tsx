// The blocks inside a component instance, in the side panel of the "Depurar" screen (E12-30): the nodes the version ran, read
// only, as a tree. A component inside opens on its own; the one on the path of the failure starts open and the block that
// failed starts selected, with the error and the values it read. The names and types come from the versions the execution froze
// (`components`), by the path of the instance. The canvas draws only the instance: what is inside is of the function, so it is
// chosen here, not on the canvas.
import { useMemo, useState } from 'react';
import type { Schemas } from '../../api';
import { Button, Status, Text, type StatusTone } from '../../design-system';
import type { ExecutionDefinition } from '../api';
import { ChevronDownIcon, ChevronRightIcon } from './icons';
import { COLLAPSE_LABEL, EXPAND_LABEL, componentBlocksLabel } from './messages';
import { componentTypes, definitionNodes, valueText, type FrozenComponent } from './values';

type ComponentTrace = Schemas['TraceComponentNode'];
type InnerNode = ComponentTrace['nodes'][number];
type DataType = Schemas['DataType'];
type TraceMessage = Schemas['TraceMessage'];

const NODE_STATUS: Readonly<Record<Schemas['NodeRunStatus'], { tone: StatusTone; word: string }>> = {
  ok: { tone: 'green', word: 'ok' },
  warning: { tone: 'amber', word: 'com avisos' },
  error: { tone: 'red', word: 'erro' },
  not_run: { tone: 'gray', word: 'não rodado' },
};

const SOURCE_KIND: Readonly<Record<string, string>> = { linear: 'Fonte Linear', multiple: 'Fonte Múltiplo', filter: 'Fonte Filtro' };

/** The kind of an inner node beside its name, from the trace (the definition of the version may be missing). */
function kindText(node: InnerNode): string {
  switch (node.type) {
    case 'calculation':
      return 'Cálculo';
    case 'decision_table':
      return 'Tabela de Decisão';
    case 'source':
      return SOURCE_KIND[node.mode] ?? 'Fonte';
    case 'group':
      return 'Grupo';
    case 'component':
      return 'Componente';
  }
}

/** The key of an inner node: the ids from the root, separated by `/` (the same one the execution uses for `components`). */
const keyOf = (scope: readonly string[], id: string) => [...scope, id].join('/');

export interface ComponentBlocksProps {
  /** The instance of the component in the trace. */
  node: ComponentTrace;
  /** The id of the instance, from the root: the first step of the path of the failure. */
  scope: readonly string[];
  /** The versions the execution froze, by the path of the instance. */
  components: ExecutionDefinition['components'];
  /** The failure of the record, whose `path` says which inner block failed; `null` when the record has none. */
  failure: TraceMessage | null;
}

/** The blocks of the component, with the failed one selected and the components on its path open. */
export function ComponentBlocks({ node, scope, components, failure }: ComponentBlocksProps) {
  const failedKey = failure?.path ? failure.path.join('/') : null;
  const [selected, setSelected] = useState<string | null>(failedKey);
  return (
    <section className="fc-debug-section" aria-label={componentBlocksLabel(node.component.workflow_name)}>
      <Text as="h3" variant="heading-14">
        Blocos do componente
      </Text>
      <InnerList nodes={node.nodes} scope={scope} components={components} failure={failure} failedKey={failedKey} selected={selected} onSelect={setSelected} label={componentBlocksLabel(node.component.workflow_name)} />
    </section>
  );
}

interface InnerListProps {
  nodes: readonly InnerNode[];
  /** The ids of the instances around these nodes, from the root. */
  scope: readonly string[];
  components: ExecutionDefinition['components'];
  failure: TraceMessage | null;
  failedKey: string | null;
  selected: string | null;
  onSelect: (key: string) => void;
  label: string;
}

function InnerList({ nodes, scope, components, failure, failedKey, selected, onSelect, label }: InnerListProps) {
  const frozen: FrozenComponent | undefined = components[scope.join('/')];
  const names = useMemo(() => new Map(frozen ? definitionNodes(frozen.definition.root.nodes).map((definition) => [definition.id, definition.name]) : []), [frozen]);
  const types = useMemo(() => (frozen ? componentTypes(frozen) : new Map<string, DataType>()), [frozen]);
  return (
    <ul className="fc-debug-inner" aria-label={label}>
      {nodes.map((node) => (
        <InnerItem
          key={node.node_id}
          node={node}
          name={names.get(node.node_id) || node.node_id}
          scope={scope}
          types={types}
          components={components}
          failure={failure}
          failedKey={failedKey}
          selected={selected}
          onSelect={onSelect}
        />
      ))}
    </ul>
  );
}

interface InnerItemProps extends Omit<InnerListProps, 'nodes' | 'label'> {
  node: InnerNode;
  name: string;
  types: ReadonlyMap<string, DataType>;
}

function InnerItem({ node, name, scope, types, components, failure, failedKey, selected, onSelect }: InnerItemProps) {
  const key = keyOf(scope, node.node_id);
  const onPath = failedKey !== null && (failedKey === key || failedKey.startsWith(`${key}/`));
  const [open, setOpen] = useState(onPath);
  const status = NODE_STATUS[node.status];
  const isSelected = selected === key;
  const nested = node.type === 'component' || node.type === 'group';
  const toggle = (
    <Button
      iconOnly
      variant="ghost"
      size="small"
      icon={open ? <ChevronDownIcon /> : <ChevronRightIcon />}
      label={`${open ? COLLAPSE_LABEL : EXPAND_LABEL} ${name}`}
      aria-expanded={open}
      onClick={() => setOpen((current) => !current)}
    />
  );
  return (
    <li className="fc-debug-inner-item" data-status={node.status} data-selected={isSelected ? 'true' : undefined}>
      <div className="fc-debug-inner-head">
        {nested ? toggle : null}
        <Status tone={status.tone}>{status.word}</Status>
        <button type="button" className="fc-debug-inner-name" aria-pressed={isSelected} onClick={() => onSelect(key)}>
          {name}
        </button>
        <Text as="span" variant="label-12" emphasis="secondary">
          {kindText(node)}
        </Text>
      </div>
      {isSelected ? <InnerDetail node={node} types={types} failure={failedKey === key ? failure : null} /> : null}
      {open && node.type === 'component' ? (
        <InnerList nodes={node.nodes} scope={[...scope, node.node_id]} components={components} failure={failure} failedKey={failedKey} selected={selected} onSelect={onSelect} label={componentBlocksLabel(name)} />
      ) : null}
      {open && node.type === 'group' ? (
        <InnerList nodes={node.nodes} scope={scope} components={components} failure={failure} failedKey={failedKey} selected={selected} onSelect={onSelect} label={componentBlocksLabel(name)} />
      ) : null}
    </li>
  );
}

/** What the selected inner block gave and, when it is the one that failed, what it read and the error. */
function InnerDetail({ node, types, failure }: { node: InnerNode; types: ReadonlyMap<string, DataType>; failure: TraceMessage | null }) {
  const given = node.type === 'group' || node.type === 'component' ? node.outputs : node.values;
  const own = node.type === 'group' || node.type === 'component' ? null : node.error;
  const error = failure ?? (own ? { ...own, values: {} } : null);
  const rule = node.type === 'decision_table' && node.matched_rule !== null ? `Regra ${node.matched_rule.toLocaleString('pt-BR')} casou` : null;
  return (
    <div className="fc-debug-inner-detail">
      {rule ? (
        <Text as="p" variant="label-13">
          {rule}
        </Text>
      ) : null}
      {error ? (
        <div className="fc-debug-block-error">
          <Text as="p" variant="mono-12" className="fc-debug-code">
            {error.code}
          </Text>
          <Text as="p" variant="label-13">
            {error.message}
          </Text>
        </div>
      ) : null}
      {failure && Object.keys(failure.values).length > 0 ? <ValueRows title="Entradas" values={failure.values} types={types} /> : null}
      {Object.keys(given).length > 0 ? <ValueRows title="Saídas" values={given} types={types} /> : null}
    </div>
  );
}

function ValueRows({ title, values, types }: { title: string; values: Readonly<Record<string, Schemas['Value']>>; types: ReadonlyMap<string, DataType> }) {
  return (
    <dl className="fc-debug-values" aria-label={title}>
      {Object.entries(values).map(([name, value]) => {
        const text = valueText(value, types.get(name));
        return (
          <div key={name} className="fc-debug-value">
            <dt className="fc-debug-value-name">{name}</dt>
            <dd className="fc-debug-value-text" title={text}>
              {text}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
