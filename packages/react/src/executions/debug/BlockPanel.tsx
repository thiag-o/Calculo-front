// The side panel of the "Depurar" screen (E11-22): the error of the record (node, code and message) and, for the block
// selected on the canvas, its status, what it read and what it gave in this record, in the Brazilian pattern by the types of
// the execution. Executions never imports the editor: the panel is drawn here, from the trace and the analysis.
import { forwardRef, useMemo } from 'react';
import type { Schemas } from '../../api';
import { EmptyState, Notice, Status, Text, type StatusTone } from '../../design-system';
import { stateScalarText, type ExecutionDefinition, type ExecutionRecordTrace } from '../api';
import { BATCH_SOURCE_NAME, errorPathLabel } from '../records';
import { ComponentBlocks } from './ComponentBlocks';
import { PickIcon } from './icons';
import { NO_BLOCK_TEXT, NO_BLOCK_TITLE, NO_INPUTS_KNOWN } from './messages';
import { LIST_NOT_KEPT_NOTE, NO_VALUE, blockInputs, blockOutputs, definitionNodes, listNames, traceNodes, valueText, valueTypes, type NamedValue, type TraceNode } from './values';

type Definition = ExecutionDefinition['definition'];
type DefinitionNode = Definition['root']['nodes'][number];
type DataType = Schemas['DataType'];

/** The status of a node (estilos.md §7.5 and §8, "Debug"): dot + word. */
const NODE_STATUS: Readonly<Record<Schemas['NodeRunStatus'], { tone: StatusTone; word: string }>> = {
  ok: { tone: 'green', word: 'ok' },
  warning: { tone: 'amber', word: 'com avisos' },
  error: { tone: 'red', word: 'erro' },
  not_run: { tone: 'gray', word: 'não rodado' },
};

const SOURCE_KIND: Readonly<Record<string, string>> = { linear: 'Fonte Linear', multiple: 'Fonte Múltiplo', filter: 'Fonte Filtro' };

/** The kind of a block beside its name: "Cálculo", "Tabela de Decisão", "Fonte Linear", "Estado", "Grupo". */
function kindText(node: DefinitionNode): string {
  switch (node.type) {
    case 'calculation':
      return 'Cálculo';
    case 'decision_table':
      return 'Tabela de Decisão';
    case 'source':
      return SOURCE_KIND[node.mode] ?? 'Fonte';
    case 'state':
      return 'Estado';
    case 'component':
      return 'Componente';
    default:
      return 'Grupo';
  }
}

export interface BlockPanelProps {
  definition: Definition;
  trace: ExecutionRecordTrace;
  analysis: Schemas['Analysis'] | null;
  /** The types of the record (the frozen `variable_types` and the type of each state). */
  symbols: readonly Schemas['Symbol'][];
  /** The block selected on the canvas; `null`: none. */
  nodeId: string | null;
  /** The versions of the components the execution froze (`ExecutionDefinition.components`), by the path of the instance. */
  components: ExecutionDefinition['components'];
}

/** The panel; it takes the focus when Enter opens a block on the canvas (`ref`). */
export const BlockPanel = forwardRef<HTMLElement, BlockPanelProps>(function BlockPanel({ definition, trace, analysis, symbols, nodeId, components }, ref) {
  const names = useMemo(() => new Map(definitionNodes(definition.root.nodes).map((node) => [node.id, node])), [definition]);
  const types = useMemo(() => valueTypes(definition, symbols), [definition, symbols]);
  const traced = useMemo(() => traceNodes(trace.nodes), [trace]);
  const nameOf = (id: string | null) => (id === null ? BATCH_SOURCE_NAME : (names.get(id)?.name || id));
  const node = nodeId === null ? undefined : names.get(nodeId);
  // Inside a component the error names the instance and the blocks down to the one that failed: "Pontuação › calc_pontos".
  const errorPlace = trace.error ? (trace.error.path ? errorPathLabel(nameOf(trace.error.node_id), trace.error.path) : nameOf(trace.error.node_id)) : '';

  return (
    <aside ref={ref} tabIndex={-1} className="fc-debug-panel" aria-label="Bloco selecionado">
      {trace.error ? (
        <Notice type="error" title={`${errorPlace} · ${trace.error.code}`} className="fc-debug-error">
          {trace.error.message}
        </Notice>
      ) : null}
      {node && nodeId !== null ? (
        <BlockDetail
          node={node}
          run={traced.get(nodeId)}
          inputs={blockInputs(nodeId, trace, analysis)}
          inputLists={inputLists(node, definition, components)}
          types={types}
          components={components}
          failure={trace.error !== null && trace.error.node_id === nodeId ? trace.error : null}
          stateType={symbols.find((symbol) => symbol.origin === 'state_value' && symbol.node_id === nodeId)?.type ?? undefined}
        />
      ) : (
        <EmptyState icon={<PickIcon />} title={NO_BLOCK_TITLE} description={NO_BLOCK_TEXT} />
      )}
    </aside>
  );
});

function BlockDetail({
  node,
  run,
  inputs,
  inputLists,
  types,
  components,
  failure,
  stateType,
}: {
  node: DefinitionNode;
  run: TraceNode | undefined;
  inputs: NamedValue[] | null;
  /** The names that are lists in what the block reads (a null one says the items are not kept). */
  inputLists: ReadonlySet<string>;
  types: ReadonlyMap<string, DataType>;
  components: ExecutionDefinition['components'];
  /** The failure of the record when it happened in this block (inside it, for a component). */
  failure: Schemas['TraceMessage'] | null;
  stateType: DataType | undefined;
}) {
  const status = NODE_STATUS[run?.status ?? 'not_run'];
  const ran = run !== undefined && (run.status === 'ok' || run.status === 'warning');
  const outputs = blockOutputs(run);
  return (
    <div className="fc-debug-block">
      <div className="fc-debug-block-head">
        <Text as="h2" variant="heading-14" className="fc-debug-block-name">
          {node.name || node.id}
        </Text>
        <Text as="span" variant="label-12" emphasis="secondary">
          {kindText(node)}
        </Text>
        <Status tone={status.tone}>{status.word}</Status>
      </div>

      {run?.type === 'component' ? (
        <Text as="p" variant="mono-12" emphasis="secondary">
          {`${run.component.workflow_name} · v${run.component.version}`}
        </Text>
      ) : null}
      {run?.type === 'decision_table' && ran ? (
        <Text as="p" variant="label-13">
          {run.matched_rule === null ? 'Nenhuma regra casou' : `Regra ${run.matched_rule.toLocaleString('pt-BR')} casou`}
        </Text>
      ) : null}
      {run?.type === 'source' && ran ? (
        <Text as="p" variant="label-13" emphasis="secondary">
          {run.mode === 'multiple' && run.items_count !== null ? itemsText(run.items_count) : rowsText(run.rows_found)}
        </Text>
      ) : null}
      {run && run.type !== 'group' && run.type !== 'component' && run.error ? (
        <div className="fc-debug-block-error">
          <Text as="p" variant="mono-12" className="fc-debug-code">
            {run.error.code}
          </Text>
          <Text as="p" variant="label-13">
            {run.error.message}
          </Text>
        </div>
      ) : null}
      {run?.type === 'state' && run.state ? (
        <Text as="p" variant="mono-13" className="fc-debug-state">
          <span className="fc-visually-hidden">{`Estado de ${stateValue(run.state.before, stateType)} para ${stateValue(run.state.after, stateType)}`}</span>
          <span aria-hidden="true">{`${stateValue(run.state.before, stateType)} → ${stateValue(run.state.after, stateType)}`}</span>
        </Text>
      ) : null}

      <Values title="Entradas" values={inputs} types={types} lists={inputLists} empty={inputs === null ? NO_INPUTS_KNOWN : 'Este bloco não lê nenhuma variável.'} />
      <Values title="Saídas" values={outputs} types={types} empty={ran ? 'Este bloco não deu nenhuma saída.' : run?.status === 'error' ? 'Sem saídas: o bloco falhou neste registro.' : 'Sem saídas: o bloco não rodou neste registro.'} />

      {run?.type === 'component' ? <ComponentBlocks node={run} scope={[node.id]} components={components} failure={failure} /> : null}

      {run && run.type !== 'group' && run.type !== 'component' && run.warnings.length > 0 ? (
        <section className="fc-debug-section" aria-label="Avisos do bloco">
          <Text as="h3" variant="heading-14">
            Avisos
          </Text>
          <ul className="fc-debug-warnings">
            {run.warnings.map((warning, index) => (
              <li key={`${warning.code}:${index}`}>
                <Text variant="mono-12" className="fc-debug-code">
                  {warning.code}
                </Text>{' '}
                <Text variant="label-13">{warning.message}</Text>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

const NO_LISTS: ReadonlySet<string> = new Set();

/** The names that are lists in what a block reads: for an instance, the ones of the version of the function it froze; else the workflow's. */
function inputLists(node: DefinitionNode, definition: Definition, components: ExecutionDefinition['components']): ReadonlySet<string> {
  if (node.type !== 'component') return listNames(definition);
  const frozen = components[node.id];
  return frozen ? listNames(frozen.definition) : NO_LISTS;
}

function stateValue(value: Schemas['StateScalar'] | null, type: DataType | undefined): string {
  return value === null ? NO_VALUE : stateScalarText(value, type);
}

function rowsText(count: number): string {
  if (count === 0) return 'Nenhuma linha encontrada';
  return count === 1 ? '1 linha encontrada' : `${count.toLocaleString('pt-BR')} linhas encontradas`;
}

function itemsText(count: number): string {
  return count === 1 ? '1 item' : `${count.toLocaleString('pt-BR')} itens`;
}

/** A list of named values (mono), or the sentence that says why there is none. */
function Values({
  title,
  values,
  types,
  lists = NO_LISTS,
  empty,
}: {
  title: string;
  values: NamedValue[] | null;
  types: ReadonlyMap<string, DataType>;
  /** The names that are lists: with a null value, the sentence says the items are not kept (D285). */
  lists?: ReadonlySet<string>;
  empty: string;
}) {
  return (
    <section className="fc-debug-section" aria-label={title}>
      <Text as="h3" variant="heading-14">
        {title}
      </Text>
      {values && values.length > 0 ? (
        <dl className="fc-debug-values">
          {values.map(({ name, value }) => {
            const text = value === null && lists.has(name) ? LIST_NOT_KEPT_NOTE : valueText(value, types.get(name));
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
      ) : (
        <Text as="p" variant="label-13" emphasis="secondary">
          {empty}
        </Text>
      )}
    </section>
  );
}
