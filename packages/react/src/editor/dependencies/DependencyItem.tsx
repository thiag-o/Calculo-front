import { useRef } from 'react';
import { AliasField } from './AliasField';
import { ApiError } from '../../api';
import { Badge, Button, FieldMessage, Loading, Notice, textClasses, type SelectOption } from '../../design-system';
import { ALIAS_PATTERN, renameDependencyInSources, type DependencyDeclaration } from '../definition';
import { READ_ONLY_REASON, useDraftEditor, type DependencyUsage, type WorkflowProblem } from '../draft';
import { PathSelect, TrashIcon, isUnder, scopedName, useFieldsState, useFocusOnSelection } from '../fields';
import { chosenName, indexOfDependency, updateDependency } from './dependencyIdentity';
import type { DependencyProblems } from './dependencyProblems';
import { DependencyParameters, linkMergeKey, useAutoLink, useRetryLink } from './parameters';
import {
  ALIAS_RULE_MESSAGE,
  ALIAS_TAKEN_MESSAGE,
  FALLBACK_ERROR,
  LOAD_INTERFACE_TITLE,
  LOAD_VERSIONS_TITLE,
  NO_PUBLISHED_VERSION,
  REMOVE_LABEL,
  RETRY_LABEL,
  VERSION_LABEL,
  VERSION_PLACEHOLDER,
  WORKFLOW_UNKNOWN,
  interfaceCounts,
  versionOptionLabel,
} from './messages';
import { useOriginVersions, useResultInterface, type OriginVersion } from './queries';
import { DependencyVersionNotice } from './version-notice';

export interface DependencyItemProps {
  dependency: DependencyDeclaration;
  /** Where it was in the analysed definition (`dependencies[0]`), or `null` if it was not analysed yet. */
  at: string | null;
  /** What the analysis says about it (`workflow_dependencies`), or `null` before it comes. */
  usage: DependencyUsage | null;
  /** Its problems, by field (found in the analysed definition). */
  problems: DependencyProblems;
  /** The aliases of all the dependencies: a repeated alias cannot go to the draft (a shape error). */
  aliases: readonly string[];
  onRemove: () => void;
}

function problemList(problems: readonly WorkflowProblem[]) {
  if (problems.length === 0) return null;
  return (
    <ul className="fc-properties-problems" aria-label="Problemas">
      {problems.map((problem, index) => (
        <li key={`${problem.code}-${problem.path ?? ''}-${index}`}>
          <FieldMessage type="error">{problem.message}</FieldMessage>
        </li>
      ))}
    </ul>
  );
}

/**
 * One dependency (E13-41): the alias, the workflow of origin with the pinned version, the version selector (only the published and
 * replaced ones), what its result has, and **Remover dependência**. Each problem shows beside its field, by `path`; the ones
 * without a field, at the top.
 */
export function DependencyItem({ dependency, at, usage, problems, aliases, onRemove }: DependencyItemProps) {
  const { change, selection } = useDraftEditor();
  const { readOnly } = useFieldsState();
  const path = (field: string) => (at === null ? null : `${at}.${field}`);
  const group = useRef<HTMLDivElement>(null);
  // The problems with no field of their own, and the ones of the parameters, take the focus to the item itself.
  const field = selection.field;
  const onItem = at !== null && field !== null && isUnder(field, at) && field !== path('alias') && field !== path('version');
  useFocusOnSelection(onItem ? field : null, () => group.current);

  const versions = useOriginVersions(dependency.workflow_id);
  const result = useResultInterface(dependency.workflow_id, dependency.version);
  const name = usage?.workflow_name ?? chosenName(dependency) ?? result.data?.workflow_name ?? (usage ? WORKFLOW_UNKNOWN : null);
  const autoLink = useAutoLink();
  const retryLink = useRetryLink();
  // While the parameters are not on screen, their problems show at the top of the item.
  const interfaceOfVersion = dependency.version === null ? undefined : result.data;

  function chooseVersion(version: number) {
    const mergeKey = linkMergeKey();
    change((current) => updateDependency(current, dependency, (item) => ({ ...item, version })), { mergeKey });
    autoLink(dependency, version, mergeKey);
  }

  const validateAlias = (text: string) => {
    if (!ALIAS_PATTERN.test(text)) return ALIAS_RULE_MESSAGE;
    const uses = aliases.filter((alias) => alias === text).length;
    return uses > (text === dependency.alias ? 1 : 0) ? ALIAS_TAKEN_MESSAGE : null;
  };

  function rename(alias: string) {
    // Without a merge key: each confirmation is one undo step, the declaration and every source together.
    change((current) => {
      const index = indexOfDependency(current.dependencies, dependency);
      if (index < 0) return current;
      const from = current.dependencies[index]!.alias;
      const renamed = updateDependency(current, dependency, (item) => ({ ...item, alias }));
      return renameDependencyInSources(renamed, from, alias);
    });
  }

  return (
    <li className="fc-properties-item">
      <div ref={group} role="group" tabIndex={-1} aria-label={`Dependência ${dependency.alias}`} className="fc-properties-item-group">
        {problemList(interfaceOfVersion ? problems.other : [...problems.other, ...problems.parameters])}
        <AliasField value={dependency.alias} validate={validateAlias} onCommit={rename} path={path('alias')} problems={problems.alias} />
        <div className="fc-dependencies-origin-head">
          {name === null ? null : <span className={textClasses({ variant: 'label-13', medium: true })}>{name}</span>}
          {dependency.version === null ? null : <Badge>{`v${dependency.version}`}</Badge>}
        </div>
        <DependencyVersionNotice
          workflowId={dependency.workflow_id}
          version={dependency.version}
          name={name ?? dependency.alias}
          versions={versions.data}
          readOnly={readOnly}
          onUpdate={chooseVersion}
        />
        <VersionField
          dependency={dependency}
          versions={versions}
          path={path('version')}
          problems={problems.version}
          onChoose={chooseVersion}
        />
        <ResultSummary dependency={dependency} result={result} name={name} onRetry={() => retryLink(dependency)} />
        {interfaceOfVersion ? (
          <DependencyParameters
            dependency={dependency}
            parameters={interfaceOfVersion.parameters}
            workflowName={name}
            at={at}
            problems={problems.parameters}
          />
        ) : null}
        <Button
          size="small"
          className="fc-properties-add"
          icon={<TrashIcon size={14} />}
          aria-label={`${REMOVE_LABEL} ${dependency.alias}`}
          disabledReason={readOnly ? READ_ONLY_REASON : undefined}
          onClick={onRemove}
        >
          {REMOVE_LABEL}
        </Button>
      </div>
    </li>
  );
}

interface VersionFieldProps {
  dependency: DependencyDeclaration;
  versions: ReturnType<typeof useOriginVersions>;
  path: string | null;
  problems: readonly WorkflowProblem[];
  onChoose: (version: number) => void;
}

function retry(query: { isFetching: boolean; refetch: () => unknown }, onRetry?: () => void) {
  const again = () => {
    void query.refetch();
    // After the refetch, so that what follows reads the same request.
    onRetry?.();
  };
  return (
    <Button size="small" loading={query.isFetching} onClick={again}>
      {RETRY_LABEL}
    </Button>
  );
}

const errorText = (error: unknown) => (error instanceof ApiError ? error.message : FALLBACK_ERROR);

/** The pinned version, among the published and replaced ones ("v2 · publicada em 09/12"). */
function VersionField({ dependency, versions, path, problems, onChoose }: VersionFieldProps) {
  // The problems of the version stay on screen while the versions load or fail to.
  if (versions.isPending) {
    return (
      <>
        {problemList(problems)}
        <Loading label="Carregando as versões" rows={1} />
      </>
    );
  }
  if (versions.isError) {
    return (
      <>
        {problemList(problems)}
        <Notice type="error" title={LOAD_VERSIONS_TITLE} actions={retry(versions)}>
          {errorText(versions.error)}
        </Notice>
      </>
    );
  }
  const value = dependency.version === null ? '' : String(dependency.version);
  const options = versionOptions(versions.data, dependency.version);
  // The box cuts a long choice with an ellipsis: the whole text is the tooltip of the value and is in the name of the group around it.
  const chosenText = options.find((option) => option.value === value)?.label;
  const chosenGroupName = chosenText === undefined ? undefined : `${scopedName(VERSION_LABEL, dependency.alias)}: ${chosenText}`;
  return (
    <>
      {versions.data.length === 0 ? <Notice type="warning">{NO_PUBLISHED_VERSION}</Notice> : null}
      <div role={chosenGroupName === undefined ? undefined : 'group'} aria-label={chosenGroupName}>
        <PathSelect
          label={VERSION_LABEL}
          scope={dependency.alias}
          value={value}
          options={options}
          placeholder={VERSION_PLACEHOLDER}
          path={path}
          problems={problems}
          onChange={(next) => onChoose(Number(next))}
        />
      </div>
    </>
  );
}

/** One option per published or replaced version, newest first; the pinned number that is not among them stays, as "indisponível". */
function versionOptions(versions: readonly OriginVersion[], pinned: number | null): SelectOption[] {
  const option = (number: number, version: OriginVersion | null): SelectOption => {
    const label = versionOptionLabel(number, version);
    return { value: String(number), label, title: label };
  };
  const options = versions.map((version) => option(version.number, version));
  if (pinned !== null && !versions.some((version) => version.number === pinned)) options.unshift(option(pinned, null));
  return options;
}

interface ResultSummaryProps {
  dependency: DependencyDeclaration;
  result: ReturnType<typeof useResultInterface>;
  name: string | null;
  /** Called with **Tentar de novo**. */
  onRetry: () => void;
}

/** What the result of the pinned version has: how many parameters and columns. */
function ResultSummary({ dependency, result, name, onRetry }: ResultSummaryProps) {
  if (dependency.version === null) return null;
  if (result.isPending) return <Loading label="Carregando o resultado" rows={1} />;
  if (result.isError) {
    return (
      <Notice type="error" title={name === null ? LOAD_INTERFACE_TITLE : `${LOAD_INTERFACE_TITLE} de ${name}`} actions={retry(result, onRetry)}>
        {errorText(result.error)}
      </Notice>
    );
  }
  return (
    <p className={`fc-dependencies-summary ${textClasses({ variant: 'label-12', emphasis: 'secondary' })}`}>
      {interfaceCounts(result.data.parameters.length, result.data.columns.length)}
    </p>
  );
}
