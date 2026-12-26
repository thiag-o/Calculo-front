// The origin of the batch source (E13-44): a dataset of the catalog or the result of a workflow, by the control of F243.
// Choosing a result suggests its "Chave do registro" columns as the record key; losing something set up asks first.
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { freeOutputs } from '..';
import { DATASET_TYPE_LABELS, useDatasetList, type Dataset } from '../../../catalog';
import { Badge, Button, Dialog, DialogClose, FieldMessage, Loading, Notice, Text, textClasses } from '../../../design-system';
import { variableNameCounts } from '../../definition';
import {
  COLUMN_GROUPS,
  noVersionText,
  OriginField,
  useSourceColumns,
  type SourceColumn,
  type SourceColumns,
  type SourceOrigin,
} from '../../dependencies/origin';
import { READ_ONLY_REASON, useDraftEditor, type WorkflowDefinition } from '../../draft';
import { problemText, useFieldsState, useFocusOnSelection } from '../../properties';
import {
  DATASET_PATH,
  DEPENDENCY_PATH,
  emptyBatchSource,
  hasSetup,
  isBatchSourceCode,
  problemsUnder,
  updateBatchSource,
  withBatchSource,
  withDataset,
  withResult,
  type BatchSource,
} from './batchSource';
import { DatasetSearch } from './DatasetSearch';
import {
  LOADING_DATASET,
  RESULT_COLUMNS_ERROR,
  RESULT_COLUMNS_LOADING,
  RESULT_COLUMNS_NOT_LOADED,
  UNKNOWN_DATASET,
  datasetChangeText,
  originChangeText,
  variablesCount,
} from './messages';

/** The key columns of a result as variables of the workflow, with names nothing else (outside the batch source) has. */
function suggestedKey(definition: WorkflowDefinition, columns: readonly SourceColumn[]) {
  const taken = variableNameCounts(definition);
  for (const { name } of definition.root.batch_source?.outputs ?? []) {
    const count = taken.get(name) ?? 0;
    if (count <= 1) taken.delete(name);
    else taken.set(name, count - 1);
  }
  return freeOutputs(
    columns.filter((column) => column.group === COLUMN_GROUPS.key),
    taken.keys(),
  );
}

export function BatchSourceOrigin({ source }: { source: BatchSource }) {
  const editor = useDraftEditor();
  const { definition } = editor;
  const [pending, setPending] = useState<SourceOrigin | null>(null);
  // A choice dropped over a result, by its alias: the field would go back to the dependency side, so it shows no origin until
  // the user leaves "Dataset" or the dependency changes (an undo).
  const [dropped, setDropped] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const datasets = useDatasetList();
  const alias = source.dependency ?? null;
  // Forgotten once the dependency is another one, so that going back to it (a redo) does not bring the empty field again.
  if (dropped !== null && dropped !== alias) setDropped(null);
  const filled = hasSetup(source);
  // Something would be lost: the dialog asks. Otherwise a result only waits for its columns.
  const confirming = pending !== null && filled;

  const focusOrigin = () =>
    root.current?.querySelector<HTMLElement>('[role="combobox"]') ?? root.current?.querySelector<HTMLElement>('.fc-batch-source-change button');

  function apply(target: SourceOrigin, columns: readonly SourceColumn[]) {
    setPending(null);
    editor.change((current) =>
      updateBatchSource(current, (now) => {
        if (target.dependency !== null) return withResult(now, target.dependency, suggestedKey(current, columns));
        return now.dependency ? emptyBatchSource(target.dataset_id) : withDataset(now, target.dataset_id);
      }),
    );
  }

  /** "Dataset" while a result still waits for its columns: the choice is off. A dialog is modal, so it is not this case. */
  function changeSide(overResult: boolean) {
    if (overResult) setDropped(null);
    else if (!confirming && pending !== null && pending.dependency !== null) {
      setPending(null);
      setDropped(alias);
    }
  }

  function choose(target: SourceOrigin) {
    setPending(null);
    setDropped(null);
    if (target.dataset_id === source.dataset_id && target.dependency === alias) return;
    // Another alias of the same workflow has the same column ids: nothing is erased (D365).
    const workflowOf = (name: string | null) => definition.dependencies.find((dependency) => dependency.alias === name)?.workflow_id;
    const workflow = workflowOf(alias);
    if (target.dependency !== null && workflow !== undefined && workflow === workflowOf(target.dependency)) {
      const dependency = target.dependency;
      editor.change((current) => updateBatchSource(current, (now) => ({ ...now, dependency })));
    } else if (target.dependency === null && !filled) apply(target, []);
    else setPending(target);
  }

  const targetName = pending?.dependency ?? datasets.data?.find((dataset) => dataset.id === pending?.dataset_id)?.name ?? '';

  return (
    <div ref={root} className="fc-batch-source-part">
      <OriginField
        // While an unfilled source waits for the columns, the field already shows the choice.
        source={dropped !== null && dropped === alias ? NO_ORIGIN : pending && !confirming ? pending : source}
        path={DEPENDENCY_PATH}
        problems={problemsUnder(editor.problems, DEPENDENCY_PATH)}
        onChange={choose}
        dataset={
          <DatasetSide onSide={changeSide}>
            <DatasetPart
              source={source}
              dataset={datasets.data?.find((dataset) => dataset.id === source.dataset_id)}
              known={datasets.isSuccess}
              onChoose={(dataset) => choose({ dataset_id: dataset.id, dependency: null })}
            />
          </DatasetSide>
        }
      />
      {pending !== null ? (
        <PendingOrigin
          target={pending}
          targetName={targetName}
          confirm={confirming}
          // From a dataset to another one it is still "Trocar dataset"; from or to a result, "Trocar origem".
          title={alias === null && pending.dependency === null ? 'Trocar dataset' : 'Trocar origem'}
          variables={variablesCount(source.outputs.length)}
          onApply={(columns) => apply(pending, columns)}
          onCancel={() => setPending(null)}
          focusOnClose={focusOrigin}
        />
      ) : null}
    </div>
  );
}

const NO_ORIGIN = { dataset_id: null, dependency: null };

export interface NewBatchSourceOriginProps {
  onDataset: (dataset: Dataset) => void;
  onResult: () => void;
  onSide: (overResult: boolean) => void;
}

/**
 * What it wraps is on screen only on the side "Dataset" of the control: it tells which side that is, as its mark enters and
 * leaves the screen (the ref is called then). The mark is hidden and takes no room.
 */
function DatasetSide({ onSide, children }: { onSide: (overResult: boolean) => void; children: ReactNode }) {
  const report = useRef(onSide);
  report.current = onSide;
  // Stable, so that it is called only when the mark enters or leaves.
  const mark = useCallback((node: HTMLSpanElement | null) => report.current(node === null), []);
  return (
    <>
      <span hidden ref={mark} />
      {children}
    </>
  );
}

/**
 * The origin of a batch source that does not exist yet ("Fonte do lote" chosen in the workflow panel): the same control. A
 * dataset is told to `onDataset`; a result creates the batch source here, once its columns are here to suggest the key, in
 * one change (the declared inputs leave with it). `onResult` says that it was created, and `onSide` which side of the
 * control is on screen, for the note of the panel.
 */
export function NewBatchSourceOrigin({ onDataset, onResult, onSide }: NewBatchSourceOriginProps) {
  const { change } = useDraftEditor();
  const [pending, setPending] = useState<SourceOrigin | null>(null);
  // Only the first mount takes the focus: coming back from "Resultado de workflow" keeps it on the control.
  const focused = useRef(false);
  useEffect(() => {
    focused.current = true;
  }, []);

  function create(dependency: string, columns: readonly SourceColumn[]) {
    change((current) => {
      const base = withBatchSource(current, '');
      return updateBatchSource(base, (empty) => withResult(empty, dependency, suggestedKey(base, columns)));
    });
    onResult();
  }

  return (
    <div className="fc-batch-source-part">
      <OriginField
        source={pending ?? NO_ORIGIN}
        onChange={setPending}
        dataset={
          <DatasetSide
            onSide={(overResult) => {
              // "Dataset" while the columns are on their way: nothing is created when they come.
              if (!overResult) setPending(null);
              onSide(overResult);
            }}
          >
            <DatasetSearch value={null} path={null} autoFocus={!focused.current} onChoose={onDataset} />
          </DatasetSide>
        }
      />
      {pending !== null && pending.dependency !== null ? (
        <PendingOrigin
          target={pending}
          targetName={pending.dependency}
          confirm={false}
          title=""
          variables=""
          onApply={(columns) => create(pending.dependency, columns)}
          onCancel={() => setPending(null)}
          focusOnClose={() => null}
        />
      ) : null}
    </div>
  );
}

interface DatasetPartProps {
  source: BatchSource;
  /** The dataset of the batch source in the catalog; `undefined` while loading or when it is not there. */
  dataset: Dataset | undefined;
  /** The catalog list came: a dataset missing from it is out of the catalog. */
  known: boolean;
  onChoose: (dataset: Dataset) => void;
}

/** The dataset chosen, with its type, and "Trocar dataset"; over a result, only the search. */
function DatasetPart({ source, dataset, known, onChoose }: DatasetPartProps) {
  const editor = useDraftEditor();
  const { readOnly } = useFieldsState();
  const [searching, setSearching] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const datasetProblems = problemsUnder(editor.problems, DATASET_PATH).filter((problem) => !isBatchSourceCode(problem));
  const error = problemText(datasetProblems);
  const errorId = useId();
  const overResult = source.dependency !== undefined && source.dependency !== null;
  useFocusOnSelection(searching || overResult ? null : DATASET_PATH, () => toggle.current);

  // Another dataset was chosen: the search closes and the focus goes back to the button.
  const shown = useRef(source.dataset_id);
  useEffect(() => {
    if (shown.current === source.dataset_id) return;
    shown.current = source.dataset_id;
    if (!searching) return;
    setSearching(false);
    requestAnimationFrame(() => toggle.current?.focus());
  }, [source.dataset_id, searching]);

  if (overResult) return <DatasetSearch value={null} onChoose={onChoose} path={DATASET_PATH} error={error} />;
  if (searching) {
    return (
      <>
        <DatasetSearch value={source.dataset_id} onChoose={onChoose} path={DATASET_PATH} error={error} autoFocus />
        <div>
          <Button
            size="small"
            variant="ghost"
            onClick={() => {
              setSearching(false);
              requestAnimationFrame(() => toggle.current?.focus());
            }}
          >
            Manter dataset
          </Button>
        </div>
      </>
    );
  }
  return (
    <div className="fc-batch-source-dataset-chosen">
      <Text as="span" variant="label-13" emphasis="secondary">
        Dataset
      </Text>
      <div className="fc-batch-source-dataset-line">
        <span className={textClasses({ variant: 'label-14', medium: true })}>
          {dataset ? dataset.name : known ? UNKNOWN_DATASET : LOADING_DATASET}
        </span>
        {dataset ? (
          <>
            {' '}
            <Badge>{DATASET_TYPE_LABELS[dataset.type]}</Badge>
          </>
        ) : null}
      </div>
      {error ? (
        <FieldMessage id={errorId} type="error">
          {error}
        </FieldMessage>
      ) : null}
      <div className="fc-batch-source-change">
        <Button
          ref={toggle}
          size="small"
          aria-describedby={error ? errorId : undefined}
          disabledReason={readOnly ? READ_ONLY_REASON : undefined}
          onClick={() => setSearching(true)}
        >
          Trocar dataset
        </Button>
      </div>
    </div>
  );
}

interface PendingOriginProps {
  target: SourceOrigin;
  targetName: string;
  /** Something set up would be lost: a dialog asks. */
  confirm: boolean;
  title: string;
  /** "5 variáveis": how many are brought now. */
  variables: string;
  onApply: (columns: readonly SourceColumn[]) => void;
  onCancel: () => void;
  focusOnClose: () => HTMLElement | null | undefined;
}

/** An origin chosen and not yet applied: a result needs its columns first, to suggest the key. */
function PendingOrigin({ target, targetName, confirm, title, variables, onApply, onCancel, focusOnClose }: PendingOriginProps) {
  const columns = useSourceColumns(target);
  const fromResult = target.dependency !== null;
  // A version that is missing has nothing to read: the origin goes as it is, and the analysis says what is wrong.
  const settled = columns.status === 'ready' || columns.status === 'unavailable';
  // Applies once, when the columns settle: what it reads then is kept in the ref, out of the effect's dependencies.
  const apply = useRef(() => {});
  apply.current = () => onApply(columns.columns ?? []);
  useEffect(() => {
    if (!confirm && fromResult && settled) apply.current();
  }, [confirm, fromResult, settled]);

  if (!confirm) return fromResult ? <ColumnsState columns={columns} /> : null;

  const unavailable = fromResult && columns.status === 'unavailable';
  const reason = unavailable
    ? noVersionText(targetName)
    : fromResult && columns.status !== 'ready'
      ? columns.status === 'loading'
        ? RESULT_COLUMNS_LOADING
        : RESULT_COLUMNS_NOT_LOADED
      : undefined;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      focusOnClose={focusOnClose}
      title={title}
      description={
        title === 'Trocar dataset' ? datasetChangeText(variables) : originChangeText(variables)
      }
      actions={
        <>
          <DialogClose>
            <Button>Cancelar</Button>
          </DialogClose>
          <Button variant="danger" disabledReason={reason} onClick={() => onApply(columns.columns ?? [])}>
            {title}
          </Button>
        </>
      }
    >
      {unavailable ? <Notice type="warning">{noVersionText(targetName)}</Notice> : fromResult ? <ColumnsState columns={columns} /> : null}
    </Dialog>
  );
}

/** The columns of a result on their way, or why they did not come. */
function ColumnsState({ columns }: { columns: SourceColumns }) {
  if (columns.status === 'loading') return <Loading label={RESULT_COLUMNS_LOADING} rows={2} />;
  if (columns.status !== 'error') return null;
  return (
    <Notice type="error" actions={<Button onClick={columns.refetch}>Tentar de novo</Button>}>
      {RESULT_COLUMNS_ERROR}
    </Notice>
  );
}
