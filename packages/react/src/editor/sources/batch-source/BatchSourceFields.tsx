import { useId, useRef, type ReactNode } from 'react';
import { freeOutputs } from '..';
import { dataTypeLabel, useDatasetVariables } from '../../../catalog';
import { Button, Checkbox, FieldMessage, Loading, Notice, Text, textClasses } from '../../../design-system';
import { variableNameCounts } from '../../definition';
import { REMOVED_COLUMN, useSourceColumns, type SourceColumn, type SourceColumns } from '../../dependencies/origin';
import { READ_ONLY_REASON, useDraftEditor, type WorkflowProblem } from '../../draft';
import {
  CommitTextField,
  NAME_PATTERN,
  NAME_RULE_MESSAGE,
  NAME_TOOLTIP,
  PathSelect,
  problemText,
  useFieldsState,
  useFocusOnSelection,
} from '../../properties';
import {
  BATCH_SOURCE_PATH,
  DATASET_PATH,
  DEPENDENCY_PATH,
  FILTERS_PATH,
  KEY_PATH,
  ORDER_PATH,
  analyzedOrderPath,
  analyzedOutputPath,
  isBatchSourceCode,
  isUnder,
  keyProblems as keyProblemsOf,
  orderProblems as orderProblemsOf,
  problemsUnder,
  updateBatchSource,
  withFilters,
  withKey,
  withNewOrder,
  withOrderChanged,
  withOrderMoved,
  withOutput,
  withOutputName,
  withoutOrder,
  withoutOutput,
  type BatchSource,
  type BatchSourceFilter,
  type BatchSourceOrder,
  type DataType,
  type SortDirection,
  type SourceOutput,
} from './batchSource';
import { BatchSourceOrigin } from './BatchSourceOrigin';
import { ArrowDownIcon, ArrowUpIcon, InfoIcon, PlusIcon, TrashIcon } from './icons';
import {
  NO_FILTERS,
  NO_ORDER,
  NO_OUTPUTS_FOR_KEY,
  NO_OUTPUTS_FOR_ORDER,
  NO_RESULT_FILTERS,
  NO_VARIABLES,
  ORDER_KEY_NOTE,
  OUT_OF_CATALOG,
  RESULT_COLUMNS_ERROR,
  RESULT_COLUMNS_LOADING,
  SORT_DIRECTION_LABELS,
  VARIABLES_ERROR_TITLE,
  datasetsErrorMessage,
} from './messages';
import './batch-source.css';

/** A variable the filters of the batch source can use: a variable brought, by its name in the workflow, with its type. */
export interface FilterVariable {
  name: string;
  type: DataType;
  scale: number | null;
}

/**
 * What the filters component (F64) gets to edit the filters of the batch source. The filters point to the variables
 * brought by their name in the workflow (`BatchSourceFilter.variable`).
 */
export interface BatchSourceFiltersProps {
  filters: readonly BatchSourceFilter[];
  /** The variables brought whose type the catalog gives, in the order of the outputs. */
  variables: readonly FilterVariable[];
  /** Replaces the filters (one undo step). */
  onChange: (filters: readonly BatchSourceFilter[]) => void;
  /** Where the filters are in the analysed definition (`root.batch_source.filters`): their problems start with it. */
  path: string;
  /** The problems at `path` or inside it. */
  problems: readonly WorkflowProblem[];
}

export interface BatchSourceFieldsProps {
  source: BatchSource;
  /**
   * The filters editor (the filters component of the source block, F64). Without it, the filters show as text, read only.
   */
  renderFilters?: (props: BatchSourceFiltersProps) => ReactNode;
}

const validateName = (text: string) => (NAME_PATTERN.test(text) ? null : NAME_RULE_MESSAGE);

const DIRECTION_OPTIONS = (['asc', 'desc'] as const).map((value) => ({ value, label: SORT_DIRECTION_LABELS[value] }));

const OPERATOR_TEXT: Readonly<Record<BatchSourceFilter['operator'], string>> = {
  '=': '=',
  '<>': '≠',
  '>': '>',
  '>=': '>=',
  '<': '<',
  '<=': '<=',
  between: 'entre',
  in: 'em',
  is_null: 'é nulo',
  is_not_null: 'não é nulo',
};

/**
 * The properties of the batch source (E5-17): the origin (a dataset of the catalog or the result of a workflow, E13-44), the variables it brings (with the
 * name in the workflow), the record key, the filters and the order. Each change goes to the draft through `change`
 * (ADR 0042), and each problem shows beside the field of its `path`; the others of the batch source show on top.
 */
export function BatchSourceFields({ source, renderFilters }: BatchSourceFieldsProps) {
  const { problems, analyzedDefinition } = useDraftEditor();
  const columns = useSourceColumns(source);
  // Only for the error of the dataset variables, with its own message (the same query as `useSourceColumns`).
  const variables = useDatasetVariables(columns.fromResult ? '' : (source.dataset_id ?? ''));
  const catalog = columns.columns;

  const outputPaths = source.outputs.map((output) => analyzedOutputPath(analyzedDefinition, output));
  const handled = [DATASET_PATH, DEPENDENCY_PATH, KEY_PATH, ORDER_PATH, FILTERS_PATH, ...outputPaths.filter((path): path is string => path !== null)];
  const loose = problemsUnder(problems, BATCH_SOURCE_PATH).filter(
    (problem) => !isBatchSourceCode(problem) && !handled.some((prefix) => isUnder(problem.path!, prefix)),
  );

  return (
    <div className="fc-batch-source">
      {loose.length > 0 ? (
        <ul className="fc-batch-source-problems" aria-label="Problemas da fonte do lote">
          {loose.map((problem, index) => (
            <li key={`${problem.code}-${problem.path ?? ''}-${index}`}>
              <FieldMessage type="error">{problem.message}</FieldMessage>
            </li>
          ))}
        </ul>
      ) : null}
      <BatchSourceOrigin source={source} />
      {/* Nothing to read (an alias not declared, or without version): the problem shows on the origin (F243). */}
      {columns.fromResult && columns.status === 'unavailable' ? null : (
        <VariablesPart source={source} columns={columns} datasetState={variables} outputPaths={outputPaths} />
      )}
      <KeyPart source={source} />
      <FiltersPart source={source} catalog={catalog} fromResult={columns.fromResult} renderFilters={renderFilters} />
      <OrderPart source={source} />
    </div>
  );
}

function change(editor: ReturnType<typeof useDraftEditor>, update: (source: BatchSource) => BatchSource, mergeKey?: string) {
  editor.change((current) => updateBatchSource(current, update), mergeKey ? { mergeKey } : undefined);
}

interface VariablesPartProps {
  source: BatchSource;
  columns: SourceColumns;
  /** The query of the dataset variables, for its error; unused over a result. */
  datasetState: ReturnType<typeof useDatasetVariables>;
  /** The analysed path of each output (`root.batch_source.outputs[k]`), in the order of `source.outputs`. */
  outputPaths: (string | null)[];
}

/**
 * "Variáveis trazidas": a box per variable of the dataset in the catalog, or per column of the result, in the groups "Chave
 * do registro" and "Saídas". A marked one is brought, with its name in the workflow (by default, the name in the origin). An
 * output whose variable left the origin stays listed, so it can be unmarked.
 */
function VariablesPart({ source, columns, datasetState, outputPaths }: VariablesPartProps) {
  const { fromResult } = columns;
  let content: ReactNode;
  if (columns.status === 'loading') {
    content = <Loading label={fromResult ? RESULT_COLUMNS_LOADING : 'Carregando variáveis do dataset'} rows={3} />;
  } else if (!columns.columns) {
    content = (
      <Notice
        type="error"
        title={fromResult ? undefined : VARIABLES_ERROR_TITLE}
        actions={
          <Button size="small" loading={!fromResult && datasetState.isFetching} onClick={columns.refetch}>
            Tentar de novo
          </Button>
        }
      >
        {fromResult ? RESULT_COLUMNS_ERROR : datasetsErrorMessage(datasetState.error)}
      </Notice>
    );
  } else {
    const catalog = columns.columns;
    const known = new Set(catalog.map((variable) => variable.id));
    const orphans = source.outputs.filter((output) => !known.has(output.variable_id));
    const row = (variable: SourceColumn) => {
      const index = source.outputs.findIndex((output) => output.variable_id === variable.id);
      return (
        <VariableRow
          key={variable.id}
          variable={variable}
          fromResult={fromResult}
          output={index < 0 ? undefined : source.outputs[index]}
          path={index < 0 ? null : (outputPaths[index] ?? null)}
        />
      );
    };
    content =
      catalog.length === 0 && orphans.length === 0 ? (
        <Text as="p" variant="label-13" emphasis="secondary" className="fc-batch-source-empty">
          {NO_VARIABLES}
        </Text>
      ) : (
        <ul className="fc-batch-source-list">
          {groupsOf(catalog).map(({ group, items }) =>
            group === undefined ? (
              items.map(row)
            ) : (
              <li key={group}>
                <div role="group" aria-label={group} className="fc-batch-source-part">
                  <Text as="p" variant="label-12" emphasis="secondary" className="fc-batch-source-empty">
                    {group}
                  </Text>
                  <ul className="fc-batch-source-list">{items.map(row)}</ul>
                </div>
              </li>
            ),
          )}
          {orphans.map((output) => (
            <VariableRow
              key={output.variable_id}
              output={output}
              fromResult={fromResult}
              path={outputPaths[source.outputs.indexOf(output)] ?? null}
            />
          ))}
        </ul>
      );
  }
  return (
    <fieldset className="fc-batch-source-part">
      <legend className="fc-batch-source-legend fc-batch-source-title">Variáveis trazidas</legend>
      {content}
    </fieldset>
  );
}

/** The columns by their group, in order: one group without a name for the variables of a dataset. */
function groupsOf(columns: readonly SourceColumn[]): { group: string | undefined; items: SourceColumn[] }[] {
  const groups = [...new Set(columns.map((column) => column.group))];
  return groups.map((group) => ({ group, items: columns.filter((column) => column.group === group) }));
}

interface VariableRowProps {
  /** The column of the origin; missing when the output's variable left it. */
  variable?: SourceColumn;
  fromResult: boolean;
  /** The output that brings it, when marked. */
  output?: SourceOutput;
  /** The output's path in the analysed definition, or `null`. */
  path: string | null;
}

function VariableRow({ variable, fromResult, output, path }: VariableRowProps) {
  const editor = useDraftEditor();
  const { readOnly, reasonId } = useFieldsState();
  const box = useRef<HTMLButtonElement>(null);
  const namePath = path === null ? null : `${path}.name`;
  const rowProblems = problemsUnder(editor.problems, path).filter((problem) => problem.path !== namePath && !isBatchSourceCode(problem));
  useFocusOnSelection(rowProblems[0]?.path ?? null, () => box.current);
  const label = variable?.name ?? output!.name;
  const type = variable ? dataTypeLabel(variable.type, variable.scale) : fromResult
      ? REMOVED_COLUMN
      : OUT_OF_CATALOG;

  return (
    <li className="fc-batch-source-row">
      <Checkbox
        ref={box}
        label={
          <>
            <span className="fc-batch-source-code">{label}</span>{' '}
            <span className={textClasses({ variant: 'label-12', emphasis: 'secondary' })}>{type}</span>
          </>
        }
        checked={output !== undefined}
        disabled={readOnly}
        aria-describedby={reasonId}
        error={problemText(rowProblems)}
        onCheckedChange={(checked) => {
          if (checked === true && variable) {
            editor.change((current) =>
              updateBatchSource(current, (now) => {
                // A result repeats names between the key and the outputs: the second one gets a free name.
                const name = fromResult ? freeOutputs([variable], variableNameCounts(current).keys())[0]!.name : variable.name;
                return withOutput(now, { id: variable.id, name });
              }),
            );
          } else if (checked !== true && output) {
            change(editor, (current) => {
              const now = current.outputs.find((candidate) => candidate.variable_id === output.variable_id);
              return now ? withoutOutput(current, now) : current;
            });
          }
        }}
      />
      {output ? (
        <CommitTextField
          label="Nome no workflow"
          scope={label}
          value={output.name}
          mono
          maxLength={63}
          tooltip={NAME_TOOLTIP}
          path={namePath}
          problems={problemsUnder(editor.problems, namePath).filter((problem) => problem.path === namePath)}
          validate={validateName}
          className="fc-batch-source-name"
          onCommit={(name) =>
            change(
              editor,
              (current) => {
                const now = current.outputs.find((candidate) => candidate.variable_id === output.variable_id);
                return now ? withOutputName(current, now, name) : current;
              },
              `batch-source:${output.variable_id}.name`,
            )
          }
        />
      ) : null}
    </li>
  );
}

/** "Chave do registro": one or more of the variables brought, by the name in the workflow. */
function KeyPart({ source }: { source: BatchSource }) {
  const editor = useDraftEditor();
  const { readOnly, reasonId } = useFieldsState();
  const first = useRef<HTMLButtonElement>(null);
  const errorId = useId();
  const keyProblems = keyProblemsOf(editor.problems);
  const error = problemText(keyProblems);
  // The path, when the problem has one, only says which field the Problems tab brings into view.
  useFocusOnSelection(keyProblems.find((problem) => problem.path !== null)?.path ?? KEY_PATH, () => first.current);
  const names = [...new Set(source.outputs.map((output) => output.name))];
  // A key name that is no longer brought (a stale definition) stays listed, so it can be unmarked.
  for (const name of source.key) if (!names.includes(name)) names.push(name);

  return (
    <fieldset className="fc-batch-source-part" aria-describedby={error ? errorId : undefined} aria-invalid={error ? true : undefined}>
      <legend className="fc-batch-source-legend fc-batch-source-title">Chave do registro</legend>
      {names.length === 0 ? (
        <Text as="p" variant="label-13" emphasis="secondary" className="fc-batch-source-empty">
          {NO_OUTPUTS_FOR_KEY}
        </Text>
      ) : (
        <ul className="fc-batch-source-list fc-batch-source-keys">
          {names.map((name, index) => (
            <li key={name}>
              <Checkbox
                ref={index === 0 ? first : undefined}
                label={
                  <span className="fc-batch-source-key-label">
                    <span className="fc-batch-source-code">{name}</span>
                  </span>
                }
                checked={source.key.includes(name)}
                disabled={readOnly}
                aria-describedby={reasonId}
                onCheckedChange={(checked) => change(editor, (current) => withKey(current, name, checked === true))}
              />
            </li>
          ))}
        </ul>
      )}
      {error ? (
        <FieldMessage id={errorId} type="error">
          {error}
        </FieldMessage>
      ) : null}
    </fieldset>
  );
}

interface FiltersPartProps {
  source: BatchSource;
  catalog: SourceColumn[] | undefined;
  fromResult: boolean;
  renderFilters?: (props: BatchSourceFiltersProps) => ReactNode;
}

/** "Filtros": the filters component (F64) when given; otherwise the filters as text. */
function FiltersPart({ source, catalog, fromResult, renderFilters }: FiltersPartProps) {
  const editor = useDraftEditor();
  const filterProblems = problemsUnder(editor.problems, FILTERS_PATH);
  const variables: FilterVariable[] = [];
  for (const output of source.outputs) {
    const variable = catalog?.find((candidate) => candidate.id === output.variable_id);
    if (variable) variables.push({ name: output.name, type: variable.type, scale: variable.scale });
  }

  // The filters component brings its own "Filtros" fieldset: wrapping it in another one would nest two with the same name.
  if (renderFilters) {
    return (
      <div className="fc-batch-source-part">
        {renderFilters({
          filters: source.filters,
          variables,
          path: FILTERS_PATH,
          problems: filterProblems,
          onChange: (filters) => change(editor, (current) => withFilters(current, filters)),
        })}
      </div>
    );
  }

  return (
    <fieldset className="fc-batch-source-part">
      <legend className="fc-batch-source-legend fc-batch-source-title">Filtros</legend>
      {source.filters.length === 0 ? (
        <Text as="p" variant="label-13" emphasis="secondary" className="fc-batch-source-empty">
          {fromResult ? NO_RESULT_FILTERS : NO_FILTERS}
        </Text>
      ) : (
        <ul className="fc-batch-source-list" aria-label="Filtros da fonte do lote">
          {source.filters.map((filter, index) => (
            <li key={index} className="fc-batch-source-code">
              {[filter.variable, OPERATOR_TEXT[filter.operator], ...filter.values].join(' ')}
            </li>
          ))}
        </ul>
      )}
      {filterProblems.map((problem, index) => (
        <FieldMessage key={`${problem.code}-${index}`} type="error">
          {problem.message}
        </FieldMessage>
      ))}
    </fieldset>
  );
}

/**
 * "Ordenação": the criteria (variable and direction), moved with the arrows, and the note that the key comes in as the
 * last criterion (design §6: the order never ties).
 */
function OrderPart({ source }: { source: BatchSource }) {
  const editor = useDraftEditor();
  const { readOnly } = useFieldsState();
  const list = useRef<HTMLOListElement>(null);
  const errorId = useId();
  const noteId = useId();
  const sectionProblems = orderProblemsOf(editor.problems);
  const error = problemText(sectionProblems);
  const add = useRef<HTMLButtonElement>(null);
  useFocusOnSelection(sectionProblems.find((problem) => problem.path !== null)?.path ?? null, () => add.current);
  const addReason = readOnly ? READ_ONLY_REASON : source.outputs.length === 0 ? NO_OUTPUTS_FOR_ORDER : undefined;
  // By variable (and occurrence), not by position: a moved criterion keeps its row, and the focus stays on its arrow.
  const seen = new Map<string, number>();
  const orderKeys = source.order_by.map((order) => {
    const count = (seen.get(order.variable) ?? 0) + 1;
    seen.set(order.variable, count);
    return `${order.variable}#${count}`;
  });

  return (
    <fieldset className="fc-batch-source-part" aria-describedby={[error ? errorId : null, noteId].filter(Boolean).join(' ')}>
      <legend className="fc-batch-source-legend fc-batch-source-title">Ordenação</legend>
      {source.order_by.length === 0 ? (
        <Text as="p" variant="label-13" emphasis="secondary" className="fc-batch-source-empty">
          {NO_ORDER}
        </Text>
      ) : (
        <ol ref={list} className="fc-batch-source-list" aria-label="Critérios de ordenação">
          {source.order_by.map((order, index) => (
            <OrderRow
              key={orderKeys[index]}
              source={source}
              order={order}
              position={index + 1}
              first={index === 0}
              last={index === source.order_by.length - 1}
            />
          ))}
        </ol>
      )}
      <p id={noteId} className={`fc-batch-source-note ${textClasses({ variant: 'label-12', emphasis: 'secondary' })}`}>
        <InfoIcon size={12} />
        <span>{ORDER_KEY_NOTE}</span>
      </p>
      {error ? (
        <FieldMessage id={errorId} type="error">
          {error}
        </FieldMessage>
      ) : null}
      <div>
        <Button
          ref={add}
          size="small"
          icon={<PlusIcon size={14} />}
          disabledReason={addReason}
          onClick={() => {
            change(editor, withNewOrder);
            requestAnimationFrame(() => list.current?.querySelector<HTMLButtonElement>(':scope > li:last-child button')?.focus());
          }}
        >
          Incluir critério
        </Button>
      </div>
    </fieldset>
  );
}

interface OrderRowProps {
  source: BatchSource;
  order: BatchSourceOrder;
  /** 1, 2…: names the row's controls ("Variável (critério 1)"). */
  position: number;
  first: boolean;
  last: boolean;
}

function OrderRow({ source, order, position, first, last }: OrderRowProps) {
  const editor = useDraftEditor();
  const { readOnly } = useFieldsState();
  const at = analyzedOrderPath(editor.analyzedDefinition, order);
  const path = (field: string) => (at === null ? null : `${at}.${field}`);
  const scope = `critério ${position}`;
  const names = [...new Set(source.outputs.map((output) => output.name))];
  if (!names.includes(order.variable)) names.push(order.variable);
  const reason = (fallback: string | undefined) => (readOnly ? READ_ONLY_REASON : fallback);
  const rowProblems = problemsUnder(editor.problems, at).filter(
    (problem) => problem.path !== path('variable') && problem.path !== path('direction') && !isBatchSourceCode(problem),
  );

  /** The criterion as it is now in the definition (the same position), so the edits never touch a neighbour. */
  function update(apply: (current: BatchSource, now: BatchSourceOrder) => BatchSource) {
    change(editor, (current) => {
      const now = current.order_by[position - 1];
      return now ? apply(current, now) : current;
    });
  }

  return (
    <li className="fc-batch-source-order">
      <div role="group" aria-label={`Critério ${position}`} className="fc-batch-source-order-group">
        <div className="fc-batch-source-order-fields">
          <PathSelect
            label="Variável"
            scope={scope}
            value={order.variable}
            options={names.map((name) => ({ value: name, label: name }))}
            path={path('variable')}
            problems={editor.problems.filter((problem) => problem.path === path('variable'))}
            className="fc-batch-source-mono"
            onChange={(variable) => update((current, now) => withOrderChanged(current, now, { ...now, variable }))}
          />
          <PathSelect
            label="Direção"
            scope={scope}
            value={order.direction}
            options={DIRECTION_OPTIONS}
            path={path('direction')}
            problems={editor.problems.filter((problem) => problem.path === path('direction'))}
            onChange={(direction) => update((current, now) => withOrderChanged(current, now, { ...now, direction: direction as SortDirection }))}
          />
        </div>
        {rowProblems.map((problem, index) => (
          <FieldMessage key={`${problem.code}-${index}`} type="error">
            {problem.message}
          </FieldMessage>
        ))}
        <div className="fc-batch-source-order-actions">
          <Button
            iconOnly
            variant="ghost"
            size="small"
            label={`Mover para cima (${scope})`}
            icon={<ArrowUpIcon size={14} />}
            disabledReason={reason(first ? 'Já é o primeiro critério' : undefined)}
            onClick={() => update((current, now) => withOrderMoved(current, now, -1))}
          />
          <Button
            iconOnly
            variant="ghost"
            size="small"
            label={`Mover para baixo (${scope})`}
            icon={<ArrowDownIcon size={14} />}
            disabledReason={reason(last ? 'Já é o último critério' : undefined)}
            onClick={() => update((current, now) => withOrderMoved(current, now, 1))}
          />
          <Button
            iconOnly
            variant="ghost"
            size="small"
            label={`Remover critério (${scope})`}
            icon={<TrashIcon size={14} />}
            disabledReason={reason(undefined)}
            onClick={() => update((current, now) => withoutOrder(current, now))}
          />
        </div>
      </div>
    </li>
  );
}
