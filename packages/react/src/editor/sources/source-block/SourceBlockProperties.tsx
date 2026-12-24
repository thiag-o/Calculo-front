import { useEffect, useRef, useState } from 'react';
import { useDatasetList } from '../../../catalog';
import { Button, Dialog, DialogClose, FieldMessage, Loading, Notice, type SelectOption } from '../../../design-system';
import { OriginField, useSourceColumns, REMOVED_COLUMN, type SourceColumns, type SourceOrigin } from '../../dependencies/origin';
import { useDraftEditor, type WorkflowDefinition } from '../../draft';
import { CommitTextField, PathSelect, PropertiesFrame, SegmentedControl, problemsAt, useFieldsState } from '../../properties';
import { SourceFilterList, type FilterVariable, type SourceFilterEntry } from '../filters/FilterList';
import { fieldPath, isUnder } from '../filters/paths';
import { DatasetChangeDialog } from './DatasetChangeDialog';
import { indexOfItem, itemKey, removeItem, replaceItem } from './identity';
import {
  ACCEPT_FIRST_MESSAGE,
  ACCEPT_FIRST_TITLE,
  CURRENT_RECORD_HELP,
  CURRENT_RECORD_LABELS,
  DATASET_TYPE_LABELS,
  DUPLICATE_VARIABLE_MESSAGE,
  EXISTS_LABELS,
  FILTER_NEEDS_LINK,
  LINEAR_NEEDS_VARIABLES,
  LIST_NAME_LABEL,
  MODE_CHANGE_MESSAGE,
  MODE_CHANGE_TITLE,
  MODE_LABELS,
  MULTIPLE_NEEDS_LINK,
  MULTIPLE_NEEDS_VARIABLES,
  MULTIPLE_ROWS_OPTIONS,
  NAME_RULE_MESSAGE,
  NO_ITEMS_OPTIONS,
  NO_ITEMS_POLICIES,
  NO_MATCH_OPTIONS,
  NO_MATCH_POLICIES,
  ROW_LIMIT_HELP,
  ROW_LIMIT_LABEL,
  ROW_LIMIT_MESSAGE,
  SOURCE_TITLE,
  rowTexts,
  sourceModes,
} from './labels';
import { SourceLinks } from './SourceLinks';
import { SourceOrdering } from './SourceOrdering';
import { SourceOutputs } from './SourceOutputs';
import {
  DESCRIPTION_MAX,
  NAME_PATTERN,
  NODE_NAME_MAX,
  findSourceNode,
  linkCandidates,
  locateNode,
  parseRowLimit,
  readersOfSource,
  sourceNameCounts,
  suggestListName,
  toFilterMode,
  toLinearMode,
  toMultipleMode,
  updateSourceNode,
  type SourceFilter,
  type SourceMode,
  type SourceNode,
} from './sourceNode';
import './source-block.css';

export interface SourceBlockPropertiesProps {
  /** The Source block, as it is in the definition being edited (also inside a group). */
  node: SourceNode;
}

const CURRENT_RECORD_OPTIONS = (['exclude', 'include'] as const).map((value) => ({ value, label: CURRENT_RECORD_LABELS[value] }));
const EXISTS_OPTIONS = [
  { value: 'exists', label: EXISTS_LABELS.exists },
  { value: 'missing', label: EXISTS_LABELS.missing },
] as const;

/** The fields of the block whose problems show beside them (the rest shows at the top of the panel). */
const FIELDS = ['name', 'description', 'dataset_id', 'dependency', 'mode', 'exists', 'no_match', 'multiple_rows', 'list_name', 'no_items', 'row_limit'] as const;
/** The lists of the block: each row, and the list itself, shows its own problems. */
const LISTS = ['links', 'filters', 'order_by', 'outputs'] as const;

/**
 * The properties of a Source block (E5-18, E8-18; design §6 and §7): name, description, the dataset of the catalog, the
 * mode (Linear | Múltiplo | Filtro), the links, the filters and, in the Linear, the ordering, "Sem correspondência", "Mais
 * de uma linha" (accepting the first row asks for confirmation) and the output. The Múltiplo has the list name, the links,
 * the filters, the ordering, "Sem itens", the item limit, "Registro atual" (only over the batch source's dataset) and the
 * fields of the list. The Filtro only has the dataset, the links, the filters and EXISTE / NÃO EXISTE. Changing the mode
 * while other blocks read the outputs asks for confirmation. Each problem shows beside its field, by `path`; read-only
 * disables everything.
 */
export function SourceBlockProperties({ node }: SourceBlockPropertiesProps) {
  const { definition, analyzedDefinition, problems, symbols, dependencies, problemsOutdated, analysisFailed, change } = useDraftEditor();
  const datasets = useDatasetList();
  const source = useSourceColumns(node);
  const [pendingOrigin, setPendingOrigin] = useState<{ target: SourceOrigin; name: string } | null>(null);
  const [confirmingAccept, setConfirmingAccept] = useState(false);
  const [modeRefusal, setModeRefusal] = useState<{ message: string; node: SourceNode } | null>(null);
  const [pendingMode, setPendingMode] = useState<SourceMode | null>(null);
  // The mode asked for while the analysis of the latest edit is still on the way (see `chooseMode`).
  const [awaitingMode, setAwaitingMode] = useState<SourceMode | null>(null);
  const datasetField = useRef<HTMLDivElement>(null);
  const modeField = useRef<HTMLDivElement>(null);
  const multipleRowsField = useRef<HTMLDivElement>(null);

  const place = locateNode(definition, node.id);
  const at = locateNode(analyzedDefinition, node.id)?.path ?? null;
  const analyzedNode = findSourceNode(analyzedDefinition, node.id);
  const path = (field: string) => fieldPath(at, field);
  const fieldProblems = (field: string) => problemsAt(problems, path(field));

  function update(apply: (current: SourceNode, definition: WorkflowDefinition) => SourceNode, mergeKey?: string) {
    change((current) => updateSourceNode(current, node.id, (item) => apply(item, current)), mergeKey ? { mergeKey } : undefined);
  }

  const columns = source.columns;
  const filterVariables: FilterVariable[] = (columns ?? []).map((column) => ({
    key: column.id,
    name: column.name,
    type: column.type,
    scale: column.scale,
    group: column.group,
  }));
  const texts = rowTexts(source.fromResult);

  /** Another origin: erasing anything asks first (E13-44); another dataset always does (D22). */
  function chooseOrigin(target: SourceOrigin, name: string) {
    const sameOrigin = target.dataset_id === node.dataset_id && (target.dependency ?? null) === (node.dependency ?? null);
    if (sameOrigin) return;
    // Another alias of the same workflow has the same column ids: nothing is erased, as in a version change (D365).
    const workflowOf = (alias: string | null | undefined) => definition.dependencies.find((dependency) => dependency.alias === alias)?.workflow_id;
    const workflow = workflowOf(node.dependency);
    if (target.dependency !== null && workflow !== undefined && workflow === workflowOf(target.dependency)) {
      update((current) => ({ ...current, ...target }));
      return;
    }
    const toResult = target.dependency !== null || (node.dependency ?? null) !== null;
    const filled =
      node.links.length > 0 || node.filters.length > 0 || (node.mode !== 'filter' && (node.order_by.length > 0 || node.outputs.length > 0));
    if (toResult && !filled) update((current) => ({ ...current, ...target }));
    else setPendingOrigin({ target, name });
  }

  /** The block in `mode`, or why it cannot be. */
  function inMode(mode: SourceMode, current: SourceNode, within: WorkflowDefinition): SourceNode | string {
    if (mode === 'filter') return current.links.length === 0 ? FILTER_NEEDS_LINK : toFilterMode(current);
    if (!columns) return source.fromResult ? 'As colunas do resultado ainda não foram carregadas.' : 'As variáveis do dataset ainda não foram carregadas.';
    const taken = sourceNameCounts(within).keys();
    if (mode === 'linear') return toLinearMode(current, columns, taken) ?? LINEAR_NEEDS_VARIABLES;
    if (current.links.length === 0) return MULTIPLE_NEEDS_LINK;
    return toMultipleMode(current, columns, suggestListName(within, current.id), taken) ?? MULTIPLE_NEEDS_VARIABLES;
  }

  function applyMode(mode: SourceMode) {
    update((current, within) => {
      const next = inMode(mode, current, within);
      return typeof next === 'string' ? current : next;
    });
  }

  function decideMode(mode: SourceMode) {
    const next = inMode(mode, node, definition);
    if (typeof next === 'string') return setModeRefusal({ message: next, node });
    setModeRefusal(null);
    // Other blocks read what this one produces: the change breaks their formulas until they are adjusted (E8-18).
    if (readersOfSource(node, symbols, dependencies) > 0) return setPendingMode(mode);
    applyMode(mode);
  }

  // The readers come from the latest analysis. After an edit it is on the way and its `dependencies` are of the
  // definition before the edit: the choice waits for the answer (or for the failure, which keeps the older ones).
  const settled = !problemsOutdated || analysisFailed;
  const decide = useRef(decideMode);
  decide.current = decideMode;
  useEffect(() => {
    if (awaitingMode === null || !settled) return;
    setAwaitingMode(null);
    decide.current(awaitingMode);
  }, [awaitingMode, settled]);

  function chooseMode(mode: SourceMode) {
    if (settled) decideMode(mode);
    else setAwaitingMode(mode);
  }

  // Linear | Múltiplo | Filtro, in this order (estilos §7.2; E8-18); a workflow função has no Filtro (E12-24).
  const modeOptions = sourceModes(definition.kind, node.mode).map((value) => ({ value, label: MODE_LABELS[value] }));
  const names = sourceNameCounts(definition);
  // "Registro atual" only does something over the batch source's own origin (Contratos, `CurrentRecordPolicy`): the same
  // dataset or the same dependency (two results have both datasets null).
  const batch = definition.root.batch_source;
  const overBatchSource = !!batch && batch.dataset_id === node.dataset_id && (batch.dependency ?? null) === (node.dependency ?? null);

  const datasetOptions: SelectOption[] = (datasets.data ?? []).map((dataset) => ({
    value: dataset.id,
    label: `${dataset.name} · ${DATASET_TYPE_LABELS[dataset.type]}`,
  }));
  if (node.dataset_id !== null && datasets.data && !datasets.data.some((dataset) => dataset.id === node.dataset_id)) {
    datasetOptions.push({ value: node.dataset_id, label: 'Dataset fora do catálogo' });
  }

  // The problems of the block that match no field on screen show at the top of the panel, so none is hidden.
  const fields: readonly string[] = overBatchSource ? [...FIELDS, 'current_record'] : FIELDS;
  const shown = (problemPath: string) =>
    at !== null && (fields.some((field) => problemPath === `${at}.${field}`) || LISTS.some((list) => isUnder(problemPath, `${at}.${list}`)));
  const others = problems.filter((problem) =>
    problem.path === null ? problem.node_id === node.id : at !== null && isUnder(problem.path, at) && !shown(problem.path),
  );

  const candidates = linkCandidates(symbols, node.id, place?.groups ?? []);

  return (
    <PropertiesFrame title={SOURCE_TITLE} category="source" subtitle={<span className="fc-properties-id">{node.id}</span>} problems={others}>
      <CommitTextField
        label="Nome do bloco"
        scope={node.name}
        value={node.name}
        maxLength={NODE_NAME_MAX}
        path={path('name')}
        problems={fieldProblems('name')}
        validate={(text) => (text.trim() === '' ? 'Informe o nome do bloco.' : null)}
        onCommit={(name) => update((current) => ({ ...current, name }), `source:${node.id}.name`)}
      />
      <CommitTextField
        label="Descrição curta"
        scope={node.name}
        value={node.description ?? ''}
        maxLength={DESCRIPTION_MAX}
        path={path('description')}
        problems={fieldProblems('description')}
        onCommit={(text) => update((current) => ({ ...current, description: text === '' ? null : text }), `source:${node.id}.description`)}
      />

      <div ref={datasetField} className="fc-source-dataset">
        <OriginField
          source={node}
          scope={node.name}
          path={path('dependency')}
          problems={fieldProblems('dependency')}
          onChange={(target) => chooseOrigin(target, target.dependency ?? '')}
          dataset={
            datasets.isPending ? (
              <Loading label="Carregando os datasets do catálogo" rows={1} />
            ) : datasets.isError ? (
              <Notice type="error" actions={<Button onClick={() => void datasets.refetch()}>Tentar de novo</Button>}>
                Não foi possível carregar os datasets do catálogo.
              </Notice>
            ) : (
              <PathSelect
                label="Dataset"
                scope={node.name}
                value={node.dataset_id ?? ''}
                options={datasetOptions}
                path={path('dataset_id')}
                problems={fieldProblems('dataset_id')}
                onChange={(id) =>
                  chooseOrigin({ dataset_id: id, dependency: null }, datasets.data?.find((dataset) => dataset.id === id)?.name ?? '')
                }
              />
            )
          }
        />
      </div>

      <div ref={modeField} className="fc-field">
        <SegmentedControl
          label="Modo"
          scope={node.name}
          options={modeOptions}
          value={node.mode}
          path={path('mode')}
          problems={fieldProblems('mode')}
          onChange={chooseMode}
        />
        {modeRefusal && modeRefusal.node === node ? (
          <FieldMessage type="error" role="alert">
            {modeRefusal.message}
          </FieldMessage>
        ) : null}
      </div>

      {node.mode === 'multiple' ? (
        <CommitTextField
          label={LIST_NAME_LABEL}
          scope={node.name}
          value={node.list_name}
          mono
          maxLength={63}
          tooltip={
            <>
              Na fórmula: <span className="fc-properties-code">{node.list_name}[]</span>
            </>
          }
          path={path('list_name')}
          problems={fieldProblems('list_name')}
          validate={(text) => (NAME_PATTERN.test(text) ? null : NAME_RULE_MESSAGE)}
          warn={(text) => ((names.get(text) ?? 0) > (text === node.list_name ? 1 : 0) ? DUPLICATE_VARIABLE_MESSAGE : null)}
          onCommit={(listName) =>
            update((current) => (current.mode === 'multiple' ? { ...current, list_name: listName } : current), `source:${node.id}.list_name`)
          }
        />
      ) : null}

      <DatasetSections
        node={node}
        analyzedNode={analyzedNode}
        at={at}
        source={source}
        filterVariables={filterVariables}
        candidates={candidates}
        update={update}
      />

      {node.mode === 'linear' ? (
        <>
          <PathSelect
            label="Sem correspondência"
            scope={node.name}
            value={node.no_match}
            options={NO_MATCH_OPTIONS}
            tooltip={texts.noRow}
            path={path('no_match')}
            problems={fieldProblems('no_match')}
            onChange={(value) => {
              const policy = NO_MATCH_POLICIES.find((candidate) => candidate === value);
              if (policy) update((current) => (current.mode === 'linear' ? { ...current, no_match: policy } : current));
            }}
          />
          <div ref={multipleRowsField}>
            <PathSelect
              label="Mais de uma linha"
              scope={node.name}
              value={node.multiple_rows}
              options={MULTIPLE_ROWS_OPTIONS}
              tooltip={texts.manyRows}
              path={path('multiple_rows')}
              problems={fieldProblems('multiple_rows')}
              onChange={(value) => {
                if (value === 'accept_first') setConfirmingAccept(true);
                else update((current) => (current.mode === 'linear' ? { ...current, multiple_rows: 'error' } : current));
              }}
            />
          </div>
        </>
      ) : node.mode === 'multiple' ? (
        <>
          <PathSelect
            label="Sem itens"
            scope={node.name}
            value={node.no_items}
            options={NO_ITEMS_OPTIONS}
            tooltip={texts.noRow}
            path={path('no_items')}
            problems={fieldProblems('no_items')}
            onChange={(value) => {
              const policy = NO_ITEMS_POLICIES.find((candidate) => candidate === value);
              if (policy) update((current) => (current.mode === 'multiple' ? { ...current, no_items: policy } : current));
            }}
          />
          <CommitTextField
            label={ROW_LIMIT_LABEL}
            scope={node.name}
            value={String(node.row_limit)}
            inputMode="numeric"
            maxLength={6}
            tooltip={ROW_LIMIT_HELP}
            path={path('row_limit')}
            problems={fieldProblems('row_limit')}
            validate={(text) => (parseRowLimit(text) === null ? ROW_LIMIT_MESSAGE : null)}
            onCommit={(text) => {
              const limit = parseRowLimit(text);
              if (limit !== null) update((current) => (current.mode === 'multiple' ? { ...current, row_limit: limit } : current), `source:${node.id}.row_limit`);
            }}
          />
          {overBatchSource ? (
            <PathSelect
              label="Registro atual"
              scope={node.name}
              value={node.current_record}
              options={CURRENT_RECORD_OPTIONS}
              tooltip={CURRENT_RECORD_HELP}
              path={path('current_record')}
              problems={fieldProblems('current_record')}
              onChange={(value) => {
                const policy = CURRENT_RECORD_OPTIONS.find((option) => option.value === value)?.value;
                if (policy) update((current) => (current.mode === 'multiple' ? { ...current, current_record: policy } : current));
              }}
            />
          ) : null}
        </>
      ) : node.mode === 'filter' ? (
        <SegmentedControl
          label="Condição"
          scope={node.name}
          options={EXISTS_OPTIONS}
          value={node.exists === false ? 'missing' : 'exists'}
          path={path('exists')}
          problems={fieldProblems('exists')}
          onChange={(value) => update((current) => (current.mode === 'filter' ? { ...current, exists: value === 'exists' } : current))}
        />
      ) : null}

      {node.mode !== 'filter' && columns ? (
        <SourceOutputs
          node={node}
          analyzedNode={analyzedNode}
          at={at}
          variables={columns}
          missingLabel={source.fromResult ? REMOVED_COLUMN : undefined}
          update={update}
        />
      ) : null}

      {pendingOrigin !== null ? (
        <DatasetChangeDialog
          node={node}
          target={pendingOrigin.target}
          targetName={pendingOrigin.name}
          before={columns ?? []}
          focusOnClose={() => datasetField.current?.querySelector<HTMLElement>('[role="combobox"]')}
          onCancel={() => setPendingOrigin(null)}
          onConfirm={(next) => {
            setPendingOrigin(null);
            update(() => next);
          }}
        />
      ) : null}

      <Dialog
        open={pendingMode !== null}
        onOpenChange={(open) => {
          if (!open) setPendingMode(null);
        }}
        focusOnClose={() => modeField.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')}
        title={MODE_CHANGE_TITLE}
        description={MODE_CHANGE_MESSAGE}
        actions={
          <>
            <DialogClose>
              <Button>Cancelar</Button>
            </DialogClose>
            <Button
              variant="primary"
              onClick={() => {
                const mode = pendingMode;
                setPendingMode(null);
                if (mode) applyMode(mode);
              }}
            >
              {pendingMode ? `Trocar para ${MODE_LABELS[pendingMode]}` : MODE_CHANGE_TITLE}
            </Button>
          </>
        }
      />

      <Dialog
        open={confirmingAccept}
        onOpenChange={(open) => {
          if (!open) setConfirmingAccept(false);
        }}
        focusOnClose={() => multipleRowsField.current?.querySelector<HTMLElement>('[role="combobox"]')}
        title={ACCEPT_FIRST_TITLE}
        description={ACCEPT_FIRST_MESSAGE}
        actions={
          <>
            <DialogClose>
              <Button>Cancelar</Button>
            </DialogClose>
            <Button
              variant="primary"
              onClick={() => {
                setConfirmingAccept(false);
                update((current) => ({ ...current, multiple_rows: 'accept_first' }));
              }}
            >
              Aceitar a primeira linha
            </Button>
          </>
        }
      />
    </PropertiesFrame>
  );
}

interface DatasetSectionsProps {
  node: SourceNode;
  analyzedNode: SourceNode | null;
  at: string | null;
  source: SourceColumns;
  filterVariables: readonly FilterVariable[];
  candidates: ReturnType<typeof linkCandidates>;
  update: (apply: (current: SourceNode) => SourceNode, mergeKey?: string) => void;
}

/** The parts that need the columns before the policies: links, filters and, in the Linear, the ordering. */
function DatasetSections({ node, analyzedNode, at, source, filterVariables, candidates, update }: DatasetSectionsProps) {
  const { problems } = useDraftEditor();
  const { readOnly } = useFieldsState();
  const { fromResult } = source;
  // Nothing to read (an alias that is not declared, or without version): the problem shows on the origin.
  if (source.status === 'unavailable') return null;
  if (source.status === 'loading') return <Loading label={fromResult ? 'Carregando as colunas do resultado' : 'Carregando as variáveis do dataset'} rows={4} />;
  if (!source.columns) {
    return (
      <Notice type="error" actions={<Button onClick={source.refetch}>Tentar de novo</Button>}>
        Não foi possível carregar {fromResult ? 'as colunas do resultado' : 'as variáveis do dataset'}. As ligações, os filtros e a saída aparecem quando elas carregarem.
      </Notice>
    );
  }
  const columns = source.columns;
  const missingLabel = fromResult ? REMOVED_COLUMN : undefined;
  const filters = node.filters;
  const entries: SourceFilterEntry[] = filters.map((filter) => ({ variable: filter.variable_id, operator: filter.operator, values: filter.values, anchor: filter.anchor }));
  const filterPaths = filters.map((filter) => {
    const index = indexOfItem(analyzedNode?.filters, filter);
    return at === null || index < 0 ? null : `${at}.filters[${index}]`;
  });

  function setFilter(filter: SourceFilter, entry: SourceFilterEntry) {
    return (current: SourceNode): SourceNode => ({
      ...current,
      filters: replaceItem(current.filters, filter, (item) => ({ ...item, variable_id: entry.variable, operator: entry.operator, values: [...entry.values], anchor: entry.anchor })),
    });
  }

  return (
    <>
      {columns.length === 0 && !readOnly ? (
        <Notice type="warning">O dataset não tem variáveis. Crie as variáveis no catálogo para ligar, filtrar e trazer colunas.</Notice>
      ) : null}
      <SourceLinks
        node={node}
        analyzedNode={analyzedNode}
        at={at}
        variables={columns}
        candidates={candidates}
        fromResult={fromResult}
        update={update}
      />
      <SourceFilterList
        filters={entries}
        keys={filters.map((filter) => itemKey(filter))}
        paths={filterPaths}
        variableField="variable_id"
        variables={filterVariables}
        recordVariables={candidates}
        missingLabel={missingLabel}
        emptyText={rowTexts(fromResult).noFilters}
        problems={problems}
        mergeKeyPrefix={`source:${node.id}`}
        onAdd={(entry) =>
          update((current) => ({ ...current, filters: [...current.filters, { variable_id: entry.variable, operator: entry.operator, values: [...entry.values], anchor: entry.anchor }] }))
        }
        onChange={(index, entry, mergeKey) => {
          const filter = filters[index];
          if (filter) update(setFilter(filter, entry), mergeKey);
        }}
        onRemove={(index) => {
          const filter = filters[index];
          if (filter) update((current) => ({ ...current, filters: removeItem(current.filters, filter) }));
        }}
      />
      {node.mode !== 'filter' ? (
        <SourceOrdering node={node} analyzedNode={analyzedNode} at={at} variables={columns} missingLabel={missingLabel} update={update} />
      ) : null}
    </>
  );
}
