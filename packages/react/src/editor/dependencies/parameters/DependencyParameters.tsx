import type { Schemas } from '../../../api';
import { Button, FieldMessage, textClasses } from '../../../design-system';
import { parameterTypeLabel } from '../../../formula';
import type { DependencyDeclaration } from '../../definition';
import { READ_ONLY_REASON, useDraftEditor, type WorkflowProblem } from '../../draft';
import { isUnder, useFieldsState } from '../../properties';
import { dependencyKey, indexOfDependency, updateDependency } from '../dependencyIdentity';
import { compatibleReferences, targetOf, type TargetParameter } from './compatibility';
import { OPTIONAL, PARAMETERS_TITLE, REMOVE, REQUIRED, defaultHint } from './messages';
import { ParameterValueField } from './ParameterValueField';
import './parameters.css';

export interface DependencyParametersProps {
  dependency: DependencyDeclaration;
  /** The parameters of the result of the pinned version. */
  parameters: readonly Schemas['ResultParameter'][];
  workflowName: string | null;
  /** Where the dependency was in the analysed definition, or `null`. */
  at: string | null;
  /** The problems of its parameters (`…parameters`, `…parameters[m].value`). */
  problems: readonly WorkflowProblem[];
}

/**
 * The parameters of the origin (E13-43): one row per parameter of the version, with its value, and one per stored value the
 * version does not have, with **Remover**. A problem of a stored value shows in its row; the others (a required one without
 * a value, which the API points at `…parameters`), above the rows.
 */
export function DependencyParameters({ dependency, parameters, workflowName, at, problems }: DependencyParametersProps) {
  const { definition, analyzedDefinition, change } = useDraftEditor();
  const { readOnly } = useFieldsState();
  const analyzedIndex = indexOfDependency(analyzedDefinition.dependencies, dependency);
  const analyzed = analyzedIndex < 0 ? [] : analyzedDefinition.dependencies[analyzedIndex]!.parameters;

  const targets = parameters.map(targetOf);
  const unknown = dependency.parameters.filter((stored) => !targets.some((target) => target.name === stored.name));
  // Each problem of a stored value by its name, as the analysis saw the list (ADR 0044).
  const byName = new Map<string, { index: number; problems: WorkflowProblem[] }>();
  const loose: WorkflowProblem[] = [];
  for (const problem of problems) {
    const index = analyzed.findIndex((_, m) => at !== null && problem.path !== null && isUnder(problem.path, `${at}.parameters[${m}]`));
    if (index < 0) {
      loose.push(problem);
      continue;
    }
    const name = analyzed[index]!.name;
    const row = byName.get(name) ?? { index, problems: [] };
    row.problems.push(problem);
    byName.set(name, row);
  }
  const pathOf = (name: string) => {
    const index = analyzed.findIndex((stored) => stored.name === name);
    return at === null || index < 0 ? null : `${at}.parameters[${index}].value`;
  };

  function commit(name: string, value: string) {
    change(
      (current) =>
        updateDependency(current, dependency, (item) => {
          const others = item.parameters.filter((stored) => stored.name !== name);
          if (value === '') return others.length === item.parameters.length ? item : { ...item, parameters: others };
          const next = others.length === item.parameters.length
            ? [...item.parameters, { name, value }]
            : item.parameters.map((stored) => (stored.name === name ? { name, value } : stored));
          return { ...item, parameters: next };
        }),
      { mergeKey: `dependency:${dependencyKey(dependency)}.parameter:${name}` },
    );
  }

  if (targets.length === 0 && unknown.length === 0 && loose.length === 0) return null;

  return (
    <div className="fc-dependency-parameters">
      <span className={textClasses({ variant: 'label-13', emphasis: 'secondary' })}>{PARAMETERS_TITLE}</span>
      {loose.map((problem, index) => (
        <FieldMessage key={`${problem.code}-${index}`} type="error">
          {problem.message}
        </FieldMessage>
      ))}
      <ul className="fc-dependency-parameters-list" aria-label={`${PARAMETERS_TITLE} de ${dependency.alias}`}>
        {targets.map((target, index) => {
          const value = dependency.parameters.find((stored) => stored.name === target.name)?.value ?? '';
          return (
            <li key={target.name}>
              <div role="group" aria-label={`Parâmetro ${target.name}`} className="fc-dependency-parameter">
                <Heading target={target} />
                <ParameterValueField
                  target={target}
                  scope={`${target.name}, ${dependency.alias}`}
                  value={value}
                  references={compatibleReferences(definition.parameters, target)}
                  onCommit={(next) => commit(target.name, next)}
                  path={pathOf(target.name)}
                  problems={byName.get(target.name)?.problems ?? []}
                />
                {!target.required && value === '' ? (
                  <p className={`fc-dependencies-summary ${textClasses({ variant: 'label-12', emphasis: 'secondary' })}`}>
                    {defaultHint(workflowName, parameters[index]!.has_default)}
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}
        {unknown.map((stored) => (
          <li key={stored.name}>
            <div role="group" aria-label={`Parâmetro ${stored.name}`} className="fc-dependency-parameter">
              <div className="fc-dependency-parameter-head">
                <span className={textClasses({ variant: 'mono-13', medium: true })}>{stored.name}</span>
                <span className={textClasses({ variant: 'mono-12', emphasis: 'secondary' })}>{stored.value}</span>
              </div>
              {(byName.get(stored.name)?.problems ?? []).map((problem, index) => (
                <FieldMessage key={`${problem.code}-${index}`} type="error">
                  {problem.message}
                </FieldMessage>
              ))}
              <Button
                size="small"
                className="fc-properties-add"
                aria-label={`${REMOVE} ${stored.name} (${dependency.alias})`}
                disabledReason={readOnly ? READ_ONLY_REASON : undefined}
                onClick={() => commit(stored.name, '')}
              >
                {REMOVE}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The name, the type and whether it is required. */
function Heading({ target }: { target: TargetParameter }) {
  const type = parameterTypeLabel(target);
  return (
    <div className="fc-dependency-parameter-head">
      <span className={textClasses({ variant: 'mono-13', medium: true })}>{target.name}</span>
      <span className={textClasses({ variant: 'label-12', emphasis: 'secondary' })}>
        {`${type} · ${target.required ? REQUIRED : OPTIONAL}`}
      </span>
    </div>
  );
}
