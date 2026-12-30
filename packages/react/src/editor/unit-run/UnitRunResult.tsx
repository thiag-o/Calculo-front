import { useMemo, useState } from 'react';
import type { Schemas } from '../../api';
import { Badge, Button, Status, Text, type StatusTone } from '../../design-system';
import { useVersionDefinition } from '../../workflows';
import type { DraftSymbol, WorkflowDefinition } from '../draft';
import { ChevronDownIcon, ChevronRightIcon, CopyIcon } from './icons';
import { stateValueType } from '../preview';
import {
  componentInfo,
  componentKey,
  componentTitle,
  pathLabel,
  qualifiedTypes,
  tracedNodeIds,
  type ComponentInfo,
  type ComponentTraceNode,
  type FrozenComponents,
} from './componentTrace';
import { COLLAPSE_COMPONENT, COMPONENT_INPUTS_LABEL, COMPONENT_OUTPUTS_LABEL, EXPAND_COMPONENT, INITIAL_VALUE_BADGE, STATE_NOTE } from './messages';
import { itemsCountText, itemsCutNote, RecordItemsTable } from './RecordItemsTable';
import type { UnitRun } from './queries';
import { keyText } from './recordKey';
import { NO_VALUE } from '../values';
import { allNodes, formatValue, variableTypes } from '../values';
import type { DataType, Value } from './values';
import './unit-run.css';

/** The record status (estilos.md §7.5): dot + word. */
export const recordStatus: Record<UnitRun['status'], { tone: StatusTone; word: string }> = {
  ok: { tone: 'green', word: 'ok' },
  ok_with_warnings: { tone: 'amber', word: 'com avisos' },
  error: { tone: 'red', word: 'erro' },
  ignored: { tone: 'gray', word: 'ignorado' },
  filtered: { tone: 'multi', word: 'filtrado' },
  // E13-48: the record that reads a failed record of an origin; the dot is the "decision" one (estilos.md §7.5).
  blocked: { tone: 'decision', word: 'bloqueado' },
};

/** The block status, as the record's; a block that did not run is gray (estilos.md §7.5 and §8, "Debug"). */
const nodeStatus: Record<Schemas['NodeRunStatus'], { tone: StatusTone; word: string }> = {
  ok: { tone: 'green', word: 'ok' },
  warning: { tone: 'amber', word: 'com avisos' },
  error: { tone: 'red', word: 'erro' },
  not_run: { tone: 'gray', word: 'não rodado' },
};

/** Why a record has no output fields, by its status. */
const NO_OUTPUTS: Record<UnitRun['status'], string> = {
  ok: 'O workflow não tem campos de saída.',
  ok_with_warnings: 'O workflow não tem campos de saída.',
  error: 'Sem saídas: o registro deu erro.',
  ignored: 'Sem saídas: o registro foi ignorado.',
  filtered: 'Sem saídas: o registro foi filtrado.',
  blocked: 'Sem saídas: um registro da origem falhou.',
};

/** Whether the block of the list (in any group) shows a failure of its own. */
function hasOwnError(nodes: UnitRun['nodes'], nodeId: string): boolean {
  return nodes.some((node) =>
    node.type === 'group' ? hasOwnError(node.nodes, nodeId) : node.node_id === nodeId && node.type !== 'component' && node.error !== null,
  );
}

/** The batch source in place of a block name (a message with `node_id` null). */
const BATCH_SOURCE_NAME = 'Fonte do lote';

type TraceNode = UnitRun['nodes'][number];
type TraceInput = Schemas['TraceInput'];
type TraceOrigin = Schemas['TraceOrigin'];
type TraceMessage = Schemas['TraceMessage'];

export interface UnitRunResultProps {
  run: UnitRun;
  /** The definition that ran (to name the blocks and to know each value's type). */
  definition: WorkflowDefinition;
  /** The symbols of the analysis when it ran: the types of the variables read from the catalog. */
  symbols?: readonly DraftSymbol[];
  /** The definition being edited: a block removed since the run can no longer be selected. Without it (outside the editor), no block can be selected. */
  currentDefinition?: WorkflowDefinition;
  /** Selects the block in the canvas. Without it (outside the editor), the block names are plain text. */
  onSelectNode?: (nodeId: string) => void;
  /**
   * The trace is a stored one (the drawer of an execution): the Estado line and the note "O Calcular não altera o estado." are
   * left out, because the drawer shows the state itself, with the version. "Calcular" does not set it.
   */
  hideState?: boolean;
  /**
   * The versions of the components the execution froze, by the path of the instance (`ExecutionDefinition.components`): they
   * name the blocks inside a component and type the values read there (`grp_pontuacao.fator`). Without it, the names of the
   * blocks come from the version the instance pins (read from the API) and the values read inside go as the API wrote them.
   */
  components?: FrozenComponents;
}

/** A hash shortened on screen (`sha256:77b0db21bf50…`); the whole one is copied. */
export function shortHash(hash: string): string {
  const separator = hash.indexOf(':');
  const algorithm = separator >= 0 ? hash.slice(0, separator + 1) : '';
  const digest = separator >= 0 ? hash.slice(separator + 1) : hash;
  return `${algorithm}${digest.length > 12 ? `${digest.slice(0, 12)}…` : digest}`;
}

/** Where a value came from: `ERP › Itens NF › vl_itm` (no connection in an Excel dataset). */
export function originPath(origin: TraceOrigin): string {
  return [origin.connection, origin.dataset, origin.column].filter((part): part is string => Boolean(part)).join(' › ');
}

type CopyState = { label: string; ok: boolean } | null;
type Copy = (text: string, label: string) => Promise<void>;

/**
 * The trace of "Calcular" (E4-14, E5-12): the record status (and its key, with a batch source), each input with its value
 * and origin, the blocks in the run order (nested by group) with values, "Regra N", rows found, warnings and error, and the
 * output fields with the hashes. Numbers in the Brazilian pattern; inputs and hashes can be copied.
 */
export function UnitRunResult({ run, definition, symbols, currentDefinition, onSelectNode, hideState, components }: UnitRunResultProps) {
  const types = useMemo(() => new Map([...variableTypes(definition, symbols), ...qualifiedTypes(components)]), [definition, symbols, components]);
  const outputTypes = useMemo(
    () => new Map(definition.root.output.fields.map((field) => [field.name, types.get(field.variable)])),
    [definition, types],
  );
  const names = useMemo(() => new Map(allNodes(definition).map((node) => [node.id, node.name])), [definition]);
  // Outside the editor there is no canvas: no block is selectable.
  const current = useMemo(() => new Set(currentDefinition && onSelectNode ? allNodes(currentDefinition).map((node) => node.id) : []), [currentDefinition, onSelectNode]);
  const traced = useMemo(() => tracedNodeIds(run.nodes), [run.nodes]);
  const status = recordStatus[run.status];
  const [copied, setCopied] = useState<CopyState>(null);

  const copy: Copy = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied({ label, ok: true });
    } catch {
      setCopied({ label, ok: false });
    }
  };

  // The record's error and warnings that no block of the list shows (the batch source, or a block not in the trace). An error
  // inside a component always shows with its path (E12-30): the block of the component that failed is not in this list.
  // A blocked record (E13-48) always says why, even when the trace gives its source block no error of its own.
  const recordError =
    run.error &&
    (run.error.node_id === null ||
      !traced.has(run.error.node_id) ||
      run.error.path !== null ||
      (run.status === 'blocked' && !hasOwnError(run.nodes, run.error.node_id)))
      ? run.error
      : null;
  const recordWarnings = run.warnings.filter((warning) => warning.node_id === null || !traced.has(warning.node_id));
  const nameOf = (nodeId: string | null) => (nodeId === null ? BATCH_SOURCE_NAME : (names.get(nodeId) ?? nodeId));
  const labelOf = (message: TraceMessage) => {
    const instance = message.path?.[0];
    return message.path && instance !== undefined ? pathLabel(message.path, nameOf(instance)) : nameOf(message.node_id);
  };
  const context: NodeContext = { names, current, types, symbols: symbols ?? [], onSelectNode, hideState: hideState ?? false, components, path: [] };

  return (
    <div className="fc-unit-run-result">
      <div className="fc-unit-run-result-head">
        <h3 className="fc-unit-run-title">Resultado</h3>
        <Status tone={status.tone}>{status.word}</Status>
        {run.record_key ? (
          <Text as="span" variant="label-13" emphasis="secondary" className="fc-unit-run-record">
            <span className="fc-visually-hidden">Registro </span>
            <span className="fc-unit-run-name">{keyText(run.record_key)}</span>
          </Text>
        ) : null}
      </div>

      {recordError ? <TraceMessageLine message={recordError} name={labelOf(recordError)} type="error" /> : null}
      {recordWarnings.length > 0 ? (
        <ul className="fc-unit-run-messages" aria-label="Avisos do registro">
          {recordWarnings.map((warning, index) => (
            <TraceMessageLine key={`${warning.code}:${index}`} as="li" message={warning} name={labelOf(warning)} type="warning" />
          ))}
        </ul>
      ) : null}

      {run.inputs.length > 0 ? (
        <section className="fc-unit-run-section" aria-label="Entradas">
          <h4 className="fc-unit-run-subtitle">Entradas</h4>
          <ul className="fc-unit-run-trace-inputs">
            {run.inputs.map((input, index) => (
              <InputLine key={`${input.variable}:${index}`} input={input} type={types.get(input.variable)} onCopy={copy} />
            ))}
          </ul>
        </section>
      ) : null}

      <section className="fc-unit-run-section" aria-label="Blocos">
        <h4 className="fc-unit-run-subtitle">Blocos</h4>
        {run.nodes.length > 0 ? (
          <NodeList nodes={run.nodes} context={context} />
        ) : (
          <Text as="p" variant="label-13" emphasis="secondary" className="fc-unit-run-none">
            {run.status === 'error' || run.status === 'blocked' ? 'Nenhum bloco rodou.' : 'O workflow não tem blocos.'}
          </Text>
        )}
      </section>

      <section className="fc-unit-run-section" aria-label="Saídas">
        <h4 className="fc-unit-run-subtitle">Saídas</h4>
        {Object.keys(run.outputs).length > 0 ? (
          <ValueList values={run.outputs} typeOf={(name) => outputTypes.get(name)} />
        ) : (
          <Text as="p" variant="label-13" emphasis="secondary" className="fc-unit-run-none">
            {NO_OUTPUTS[run.status]}
          </Text>
        )}
        <dl className="fc-unit-run-hashes" aria-label="Hashes">
          <HashLine label="Hash das entradas" hash={run.input_hash} onCopy={copy} />
          <HashLine label="Hash da saída" hash={run.output_hash} onCopy={copy} />
        </dl>
      </section>

      {/* Not a `role=status`: the tab already has one, with the result of the run. */}
      <span className="fc-visually-hidden" aria-live="polite" aria-atomic="true">
        {copied ? (copied.ok ? `${copied.label} copiado` : `Não foi possível copiar ${copied.label}. Selecione o texto e copie com Ctrl C.`) : ''}
      </span>
    </div>
  );
}

/** An input as copied: `valor_item = 1.500,00 · ERP › Itens NF › vl_itm · nf_id 10 · item_seq 1`. */
export function inputCopyText(variable: string, value: string, origin: string, rowKey: string | null): string {
  return `${variable} = ${value} · ${origin}${rowKey ? ` · ${rowKey}` : ''}`;
}

/** The origin of a declared input: the value was typed in "Calcular". */
const TYPED_ORIGIN = 'Digitado';

/** An input of the record: the variable, the value and where it came from, with a button that copies the line. */
function InputLine({ input, type, onCopy }: { input: TraceInput; type: DataType | undefined; onCopy: Copy }) {
  const value = formatValue(input.value, type);
  const origin = input.origin ? originPath(input.origin) : TYPED_ORIGIN;
  // `row_key` is null in a table with no link (a parameters table): the origin has no line key.
  const rowKey = input.origin?.row_key ? keyText(input.origin.row_key) : null;
  return (
    <li className="fc-unit-run-trace-input">
      <div className="fc-unit-run-value">
        <span className="fc-unit-run-name fc-unit-run-trace-input-name">{input.variable}</span>
        <span className="fc-unit-run-trace-input-value">{value}</span>
      </div>
      <Text as="span" variant="label-12" emphasis="secondary" className="fc-unit-run-origin">
        <span className="fc-visually-hidden">Origem: </span>
        {origin}
        {rowKey ? (
          <>
            {' · '}
            <span className="fc-visually-hidden">chave da linha </span>
            <span className="fc-unit-run-name fc-unit-run-row-key">{rowKey}</span>
          </>
        ) : null}
      </Text>
      <Button
        iconOnly
        variant="ghost"
        size="small"
        icon={<CopyIcon size={14} />}
        label={`Copiar ${input.variable}`}
        className="fc-unit-run-copy"
        onClick={() => void onCopy(inputCopyText(input.variable, value, origin, rowKey), input.variable)}
      />
    </li>
  );
}

/** A hash, shortened, with a button that copies the whole of it. Null (no output): "—". */
function HashLine({ label, hash, onCopy }: { label: string; hash: string | null; onCopy: Copy }) {
  const lower = label.toLowerCase();
  return (
    <div className="fc-unit-run-value fc-unit-run-hash">
      <dt>{label}</dt>
      <dd>
        {hash ? (
          <>
            <span title={hash}>{shortHash(hash)}</span>
            <Button
              iconOnly
              variant="ghost"
              size="small"
              icon={<CopyIcon size={14} />}
              label={`Copiar ${lower}`}
              className="fc-unit-run-copy"
              onClick={() => void onCopy(hash, lower)}
            />
          </>
        ) : (
          NO_VALUE
        )}
      </dd>
    </div>
  );
}

interface ValueListProps {
  values: Readonly<Record<string, Value>>;
  typeOf: (name: string) => DataType | undefined;
  className?: string;
  label?: string;
  /** The total of items of each list the API cut in `values`, by name (`inputs_truncated`, E14-29). */
  cut?: Readonly<Record<string, number>>;
}

/** How many items a cut list still has: its size, or that of the JSON text of a list field (`pontos_item[]`). */
function shownItems(value: Value): number | undefined {
  if (Array.isArray(value)) return value.length;
  if (typeof value !== 'string') return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.length : undefined;
  } catch {
    // Not a failure of the screen: the note then gives only the total.
    return undefined;
  }
}

/** The note under a value the API cut: "Mostrando 100 de 1.250 itens.". */
function cutNoteText(value: Value, total: number): string {
  const shown = shownItems(value);
  return shown === undefined ? `Lista cortada. O total é de ${total.toLocaleString('pt-BR')} itens.` : itemsCutNote(shown, total);
}

function ValueList({ values, typeOf, className, label, cut }: ValueListProps) {
  return (
    <dl className={['fc-unit-run-values', className].filter(Boolean).join(' ')} aria-label={label}>
      {Object.entries(values).map(([name, value]) => (
        <div key={name} className="fc-unit-run-value">
          <dt className="fc-unit-run-name">{name}</dt>
          <dd>
            {formatValue(value, typeOf(name))}
            {cut && Object.hasOwn(cut, name) ? (
              // Inside the `dd`, so a screen reader reads it with the value.
              <Text as="span" variant="label-12" emphasis="secondary" className="fc-unit-run-cut-note">
                {cutNoteText(value, cut[name]!)}
              </Text>
            ) : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

interface TraceMessageLineProps {
  message: TraceMessage;
  name: string;
  type: 'error' | 'warning';
  as?: 'p' | 'li';
}

/** A failure or a warning of the record, with the block (or the batch source) it came from. */
function TraceMessageLine({ message, name, type, as: Tag = 'p' }: TraceMessageLineProps) {
  return (
    <Tag className={`fc-unit-run-message fc-unit-run-${type}`}>
      <span className="fc-unit-run-code">{message.code}</span>
      <span>{`${name}: ${message.message}`}</span>
    </Tag>
  );
}

interface NodeContext {
  names: ReadonlyMap<string, string>;
  current: ReadonlySet<string>;
  types: ReadonlyMap<string, DataType>;
  symbols: readonly DraftSymbol[];
  onSelectNode: ((nodeId: string) => void) | undefined;
  hideState: boolean;
  components: FrozenComponents | undefined;
  /** The ids of the component instances around the nodes of the list, from the root (empty at the root). */
  path: readonly string[];
}

function NodeList({ nodes, context, label }: { nodes: readonly TraceNode[]; context: NodeContext; label?: string }) {
  return (
    <ul className="fc-unit-run-nodes" aria-label={label}>
      {nodes.map((node) => (
        <NodeItem key={node.node_id} node={node} context={context} />
      ))}
    </ul>
  );
}

/** The types of the fields of the list a Multiple Source block brings, from the symbols of the analysis. */
function itemTypes(symbols: readonly DraftSymbol[], nodeId: string): Map<string, DataType | null> {
  const types = new Map<string, DataType | null>();
  for (const symbol of symbols) if (symbol.node_id === nodeId && symbol.cardinality === 'multiple' && symbol.list !== null) types.set(symbol.name, symbol.type);
  return types;
}

/** "1 linha encontrada", "3 linhas encontradas", "Nenhuma linha encontrada". */
export function rowsFoundText(count: number): string {
  if (count === 0) return 'Nenhuma linha encontrada';
  return count === 1 ? '1 linha encontrada' : `${count.toLocaleString('pt-BR')} linhas encontradas`;
}

/**
 * The state of an Estado block in the record (E9-25): "Antes 1.000,00 · depois 976,66", the chave in the state by key, the
 * neutral "valor inicial" when the state had no value yet and, when the block ran, the note that "Calcular" changes nothing. The name
 * of the state is not repeated: the block already carries it. The numbers are the
 * API's, only formatted; a missing one (an error of the record) is a dash.
 */
function StateLine({ state, type, showNote }: { state: NonNullable<Extract<TraceNode, { type: 'state' }>['state']>; type: DataType | undefined; showNote: boolean }) {
  return (
    <div className="fc-unit-run-state">
      <div className="fc-unit-run-state-line">
        {state.key ? <span className="fc-unit-run-name">{keyText(state.key)}</span> : null}
        <span>{`Antes ${formatValue(state.before, type)} · depois ${formatValue(state.after, type)}`}</span>
        {state.initial ? <Badge>{INITIAL_VALUE_BADGE}</Badge> : null}
      </div>
      {showNote ? (
        <Text as="p" variant="label-12" emphasis="secondary" className="fc-unit-run-none">
          {STATE_NOTE}
        </Text>
      ) : null}
    </div>
  );
}

/** A block of the trace: status, name (selects it in the canvas), what it gave and, in a group, the blocks inside. */
function NodeItem({ node, context }: { node: TraceNode; context: NodeContext }) {
  const { names, current, types, symbols, onSelectNode, hideState } = context;
  if (node.type === 'component') return <ComponentItem node={node} context={context} />;
  const name = names.get(node.node_id) ?? node.node_id;
  const { tone, word } = nodeStatus[node.status];
  const typeOf = (variable: string) => types.get(variable);
  const matchedRule = node.type === 'calculation' || node.type === 'decision_table' ? node.matched_rule : null;
  const warnings = node.type === 'group' ? [] : node.warnings;
  const failure = node.type === 'group' ? null : node.error;
  const classes = ['fc-unit-run-node', node.type === 'group' ? 'fc-unit-run-node-group' : null, node.status === 'not_run' ? 'fc-unit-run-node-not-run' : null]
    .filter(Boolean)
    .join(' ');

  return (
    <li className={classes}>
      <div className="fc-unit-run-node-head">
        <Status tone={tone} className="fc-unit-run-node-status">
          {word}
        </Status>
        {onSelectNode && current.has(node.node_id) ? (
          <button type="button" className="fc-unit-run-node-name" aria-label={`${name}: selecionar no canvas`} onClick={() => onSelectNode(node.node_id)}>
            {name}
          </button>
        ) : (
          <span className="fc-unit-run-node-name fc-unit-run-node-gone">{name}</span>
        )}
        {matchedRule !== null ? (
          <Text as="span" variant="label-12" emphasis="secondary">
            {`Regra ${matchedRule.toLocaleString('pt-BR')}`}
          </Text>
        ) : null}
        {node.type === 'source' && node.status !== 'not_run' ? (
          <Text as="span" variant="label-12" emphasis="secondary">
            {node.mode === 'multiple' ? (node.items_count === null || node.error?.code === 'item_limit_exceeded' ? null : itemsCountText(node.items_count)) : rowsFoundText(node.rows_found)}
          </Text>
        ) : null}
      </div>
      {node.type === 'group' ? (
        <>
          {Object.keys(node.inputs).length > 0 ? (
            <div className="fc-unit-run-group-values">
              <span className="fc-unit-run-group-label">Input</span>
              <ValueList values={node.inputs} cut={node.inputs_truncated} typeOf={typeOf} className="fc-unit-run-node-values" label={`Input de ${name}`} />
            </div>
          ) : null}
          {Object.keys(node.outputs).length > 0 ? (
            <div className="fc-unit-run-group-values">
              <span className="fc-unit-run-group-label">Output</span>
              <ValueList values={node.outputs} typeOf={typeOf} className="fc-unit-run-node-values" label={`Output de ${name}`} />
            </div>
          ) : null}
          {node.nodes.length > 0 ? <NodeList nodes={node.nodes} context={context} label={`Blocos de ${name}`} /> : null}
        </>
      ) : Object.keys(node.values).length > 0 ? (
        <ValueList values={node.values} typeOf={typeOf} className="fc-unit-run-node-values" />
      ) : null}
      {node.type === 'state' && node.state !== null && !hideState ? <StateLine state={node.state} type={stateValueType(symbols, node.node_id)} showNote={node.status === 'ok' || node.status === 'warning'} /> : null}
      {node.type === 'source' && node.mode === 'multiple' && node.items !== null && node.items.length > 0 ? (
        <RecordItemsTable
          items={node.items}
          total={node.items_truncated ? (node.items_count ?? undefined) : undefined}
          types={itemTypes(symbols, node.node_id)}
          label={`Itens de ${name}`}
        />
      ) : null}
      {warnings.length > 0 ? (
        <ul className="fc-unit-run-messages" aria-label={`Avisos de ${name}`}>
          {warnings.map((warning, index) => (
            <li key={`${warning.code}:${index}`} className="fc-unit-run-message fc-unit-run-warning">
              <span className="fc-unit-run-code">{warning.code}</span>
              <span>{warning.message}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {failure ? (
        <p className="fc-unit-run-message fc-unit-run-error">
          <span className="fc-unit-run-code">{failure.code}</span>
          <span>{failure.message}</span>
        </p>
      ) : null}
    </li>
  );
}

const NO_NAMES: ReadonlyMap<string, string> = new Map();
const NO_TYPES: ReadonlyMap<string, DataType> = new Map();
const NO_IDS: ReadonlySet<string> = new Set();

/** What the version a component ran says about its blocks: frozen with the execution when known, else the one the instance pins. */
function ComponentItem({ node, context }: { node: ComponentTraceNode; context: NodeContext }) {
  const frozen = context.components?.[componentKey([...context.path, node.node_id])];
  if (frozen) return <ComponentSection node={node} context={context} version={{ definition: frozen.definition, types: frozen.variable_types }} />;
  return <FetchedComponentSection node={node} context={context} />;
}

/** The version is read from the API (it never changes); without it (a refusal, while it loads) the blocks go by id. */
function FetchedComponentSection({ node, context }: { node: ComponentTraceNode; context: NodeContext }) {
  const query = useVersionDefinition(node.component.workflow_id, node.component.version);
  return <ComponentSection node={node} context={context} version={query.data ? { definition: query.data, types: null } : undefined} />;
}

/**
 * An instance of a component in the trace (E12-30), as a group is, but a section that opens and closes: the status, the name of
 * the instance, "Pontuação da campanha · v1", what it took in and gave by the names of the function, and the blocks inside it
 * (read only: they are of another workflow, so none is selected in the canvas). Starts open, so what happened inside is there.
 */
function ComponentSection({
  node,
  context,
  version,
}: {
  node: ComponentTraceNode;
  context: NodeContext;
  version: { definition: WorkflowDefinition; types: Schemas['VariableTypes'] | null } | undefined;
}) {
  const [open, setOpen] = useState(true);
  const info: ComponentInfo | undefined = useMemo(() => (version ? componentInfo(version.definition, version.types) : undefined), [version]);
  const { names, current, onSelectNode } = context;
  const name = names.get(node.node_id) ?? node.node_id;
  const { tone, word } = nodeStatus[node.status];
  const inner: NodeContext = {
    ...context,
    names: info?.names ?? NO_NAMES,
    current: NO_IDS,
    types: info?.types ?? NO_TYPES,
    symbols: [],
    onSelectNode: undefined,
    path: [...context.path, node.node_id],
  };
  const classes = ['fc-unit-run-node', 'fc-unit-run-node-group', 'fc-unit-run-node-component', node.status === 'not_run' ? 'fc-unit-run-node-not-run' : null].filter(Boolean).join(' ');
  const bodyId = `fc-unit-run-component-${node.node_id}-${context.path.join('-')}`;

  return (
    <li className={classes}>
      <div className="fc-unit-run-node-head">
        <Status tone={tone} className="fc-unit-run-node-status">
          {word}
        </Status>
        {onSelectNode && current.has(node.node_id) ? (
          <button type="button" className="fc-unit-run-node-name" aria-label={`${name}: selecionar no canvas`} onClick={() => onSelectNode(node.node_id)}>
            {name}
          </button>
        ) : (
          <span className="fc-unit-run-node-name fc-unit-run-node-gone">{name}</span>
        )}
        <Text as="span" variant="mono-12" emphasis="secondary" className="fc-unit-run-component-ref">
          {componentTitle(node.component)}
        </Text>
        <Button
          iconOnly
          variant="ghost"
          size="small"
          icon={open ? <ChevronDownIcon size={14} /> : <ChevronRightIcon size={14} />}
          label={`${open ? COLLAPSE_COMPONENT : EXPAND_COMPONENT} ${name}`}
          aria-expanded={open}
          aria-controls={bodyId}
          className="fc-unit-run-component-toggle"
          onClick={() => setOpen((current) => !current)}
        />
      </div>
      {open ? (
        <div id={bodyId} className="fc-unit-run-component-body">
          {Object.keys(node.inputs).length > 0 ? (
            <div className="fc-unit-run-group-values">
              <span className="fc-unit-run-group-label">{COMPONENT_INPUTS_LABEL}</span>
              <ValueList values={node.inputs} cut={node.inputs_truncated} typeOf={(field) => info?.types.get(field)} className="fc-unit-run-node-values" label={`${COMPONENT_INPUTS_LABEL} de ${name}`} />
            </div>
          ) : null}
          {Object.keys(node.outputs).length > 0 ? (
            <div className="fc-unit-run-group-values">
              <span className="fc-unit-run-group-label">{COMPONENT_OUTPUTS_LABEL}</span>
              <ValueList values={node.outputs} typeOf={(field) => info?.outputTypes.get(field)} className="fc-unit-run-node-values" label={`${COMPONENT_OUTPUTS_LABEL} de ${name}`} />
            </div>
          ) : null}
          {node.nodes.length > 0 ? <NodeList nodes={node.nodes} context={inner} label={`Blocos de ${name}`} /> : null}
        </div>
      ) : null}
    </li>
  );
}
