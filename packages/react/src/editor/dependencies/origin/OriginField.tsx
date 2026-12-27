import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Text, type SelectOption } from '../../../design-system';
import { READ_ONLY_REASON, useDraftEditor, type WorkflowProblem } from '../../draft';
import { PathSelect, PlusIcon, scopedName, SegmentedControl, useFieldsState } from '../../fields';
import { AddDependencyDialog } from '../AddDependencyDialog';
import { chosenName } from '../dependencyIdentity';
import { ADD_LABEL, DEPENDENCY_LABEL, NO_DEPENDENCY_TEXT, ORIGIN_LABEL, ORIGIN_LABELS } from './messages';
import type { SourceOriginValue } from './useSourceColumns';
import './origin.css';

/** The origin chosen: a dataset or the result of a dependency, never both (C1). */
export type SourceOrigin = { dataset_id: string; dependency: null } | { dataset_id: null; dependency: string };

export interface OriginFieldProps {
  /** The origin of the source, as it is now; both null while a new block has none. */
  source: SourceOriginValue;
  /** The dataset picker, shown under "Dataset". It tells its own choice. */
  dataset: ReactNode;
  /** A dependency was chosen. */
  onChange: (origin: SourceOrigin) => void;
  /** What the fields belong to (the block name), for their accessible names. */
  scope?: string;
  /** The `path` of `dependency` in the analysed definition, and its problems. */
  path?: string | null;
  problems?: readonly WorkflowProblem[];
}

type Side = keyof typeof ORIGIN_LABELS;

/**
 * "Dataset" | "Resultado de workflow" (E13-44). Changing sides changes nothing by itself: the source keeps its origin until
 * a dataset or a dependency is chosen. Without any dependency declared, "Adicionar dependência" opens the dialog of the
 * Dependências section and chooses the new one. A workflow função has no dependencies (E13-9): only the dataset.
 */
export function OriginField({ source, dataset, onChange, scope, path = null, problems = [] }: OriginFieldProps) {
  const { definition, workflowDependencies } = useDraftEditor();
  const { readOnly } = useFieldsState();
  const alias = source.dependency ?? null;
  const current: Side = alias === null ? 'dataset' : 'dependency';
  // The side on screen follows the source again whenever its origin changes (a choice, an undo).
  const origin = `${current}:${alias ?? source.dataset_id ?? ''}`;
  const [picked, setPicked] = useState<{ origin: string; side: Side }>({ origin, side: current });
  if (picked.origin !== origin) setPicked({ origin, side: current });
  const side = picked.origin === origin ? picked.side : current;
  const [adding, setAdding] = useState(false);
  const field = useRef<HTMLDivElement>(null);
  // The aliases declared when the dialog opened: the one that is new after it is the one to choose.
  const before = useRef<ReadonlySet<string> | null>(null);
  const choose = (chosen: string) => onChange({ dataset_id: null, dependency: chosen });
  const chooseNew = useRef(choose);
  chooseNew.current = choose;

  useEffect(() => {
    if (adding || before.current === null) return;
    const known = before.current;
    before.current = null;
    const added = definition.dependencies.find((dependency) => !known.has(dependency.alias));
    if (added) chooseNew.current(added.alias);
  }, [adding, definition.dependencies]);

  if (definition.kind === 'function' && alias === null) return <>{dataset}</>;

  const options: SelectOption[] = definition.dependencies.map((dependency) => {
    const name =
      workflowDependencies.find((usage) => usage.alias === dependency.alias && usage.workflow_id === dependency.workflow_id)?.workflow_name ??
      chosenName(dependency);
    const version = dependency.version === null ? 'sem versão' : `v${dependency.version}`;
    const label = [dependency.alias, name, version].filter((part) => part !== null).join(' · ');
    return { value: dependency.alias, label, title: label };
  });
  if (alias !== null && !options.some((option) => option.value === alias)) options.push({ value: alias, label: alias, title: alias });
  // The box cuts a long choice with an ellipsis: the whole text is the tooltip of the value and is in the name of the group around it.
  const chosenText = options.find((option) => option.value === alias)?.label;
  const chosenGroupName = chosenText === undefined ? undefined : `${scopedName(DEPENDENCY_LABEL, scope)}: ${chosenText}`;

  return (
    <div ref={field} className="fc-origin">
      <SegmentedControl
        label={ORIGIN_LABEL}
        scope={scope}
        options={[
          { value: 'dataset', label: ORIGIN_LABELS.dataset },
          { value: 'dependency', label: ORIGIN_LABELS.dependency },
        ]}
        value={side}
        onChange={(next) => setPicked({ origin, side: next })}
      />
      {side === 'dataset' ? (
        dataset
      ) : options.length === 0 ? (
        <>
          <Text as="p" variant="label-12" emphasis="secondary">
            {NO_DEPENDENCY_TEXT}
          </Text>
          <Button
            size="small"
            className="fc-properties-add"
            icon={<PlusIcon size={14} />}
            disabledReason={readOnly ? READ_ONLY_REASON : undefined}
            onClick={() => {
              before.current = new Set(definition.dependencies.map((dependency) => dependency.alias));
              setAdding(true);
            }}
          >
            {ADD_LABEL}
          </Button>
        </>
      ) : (
        <div
          className="fc-origin-dependency"
          role={chosenGroupName === undefined ? undefined : 'group'}
          aria-label={chosenGroupName}
        >
          <PathSelect label={DEPENDENCY_LABEL} scope={scope} value={alias ?? ''} options={options} path={path} problems={problems} onChange={choose} />
        </div>
      )}
      {adding ? (
        <AddDependencyDialog
          onClose={() => setAdding(false)}
          focusOnClose={() => field.current?.querySelector<HTMLElement>('[role="combobox"]')}
        />
      ) : null}
    </div>
  );
}
