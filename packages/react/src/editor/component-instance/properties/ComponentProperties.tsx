import { Button, Loading, Notice, Select, Skeleton, Text, textClasses, type SelectOption } from '../../../design-system';
import { ApiError } from '../../../api';
import { useWorkflow } from '../../../workflows';
import type { ComponentNode } from '../../definition';
import { useDraftEditor, type WorkflowProblem } from '../../draft';
import { updateNode } from '../../groups';
import { CommitTextField, PropertiesFrame, useFieldsState } from '../../properties/fields';
import { analyzedNodePath, isUnder, problemText, problemsAt } from '../../properties/problemPaths';
import { ComponentizedNotice } from '../componentize';
import { NewerVersionNotice } from '../version-notice';
import { openComponent, useComponentNavigation } from '../node/navigation';
import { ComponentInputs } from './ComponentInputs';
import { ComponentOutputs } from './ComponentOutputs';
import { withVersion } from './linking';
import {
  COMPONENT_SECTION,
  COMPONENT_TITLE,
  DESCRIPTION_LABEL,
  LOAD_VERSIONS_TITLE,
  NAME_LABEL,
  NAME_REQUIRED,
  NO_PUBLISHED_VERSION,
  RETRY_LABEL,
  VERSION_LABEL,
  VERSION_PLACEHOLDER,
  versionOptionLabel,
} from './messages';
import { useComponentVersions, type ComponentVersion } from './queries';
import './component-properties.css';

/** The longest name and description of a node (the same as the other blocks). */
const NAME_MAX = 200;
const DESCRIPTION_MAX = 500;

export interface ComponentPropertiesProps {
  /** The instance, as it is in the definition being edited. */
  node: ComponentNode;
}

/**
 * The properties of a component instance (E12-26): **Componente** (the function workflow with the link that opens it, the
 * pinned version, the name and the description of the block), **Entradas** (each input of the interface linked to a variable
 * or an `@parameter`) and **Saídas** (which outputs the workflow uses and under what name). The problems the analysis found
 * show beside their field, with the text of the API; the instance a group has just become also shows the notice that says to publish
 * (`ComponentizedNotice`, F215).
 */
export function ComponentProperties({ node }: ComponentPropertiesProps) {
  const { analyzedDefinition, problems, change } = useDraftEditor();
  const at = analyzedNodePath(analyzedDefinition, node.id);
  const path = (field: string) => (at === null ? null : `${at}.${field}`);
  const fieldProblems = (field: string) => problemsAt(problems, path(field));

  // The ones that belong to the instance itself: on its fields (the rows say theirs), or on no field (shown at the top).
  const inRows = (problem: WorkflowProblem) =>
    at !== null && problem.path !== null && (isUnder(problem.path, `${at}.inputs`) || isUnder(problem.path, `${at}.outputs`));
  const own = problems.filter((problem) => {
    if (problem.path === null) return problem.node_id === node.id;
    if (at === null || !isUnder(problem.path, at) || inRows(problem)) return false;
    return ![path('name'), path('description'), path('ref.version')].includes(problem.path);
  });

  const rename = (field: 'name' | 'description', value: string | null) =>
    change(
      (current) => updateNode(current, node.id, (item) => (item.type === 'component' ? { ...item, [field]: value } : item)),
      { mergeKey: `component:${node.id}.${field}` },
    );

  return (
    <PropertiesFrame title={COMPONENT_TITLE} subtitle={<span className="fc-properties-id">{node.id}</span>} problems={own}>
      <ComponentizedNotice node={node} />
      <NewerVersionNotice node={node} />
      <section className="fc-component-properties-part" aria-labelledby={`fc-component-section-${node.id}`}>
        <Text as="h3" variant="label-13" emphasis="secondary" id={`fc-component-section-${node.id}`} className="fc-component-properties-title">
          {COMPONENT_SECTION}
        </Text>
        <WorkflowLink node={node} />
        <VersionField node={node} error={problemText(fieldProblems('ref.version'))} />
        <CommitTextField
          label={NAME_LABEL}
          scope={node.name}
          value={node.name}
          maxLength={NAME_MAX}
          path={path('name')}
          problems={fieldProblems('name')}
          validate={(text) => (text.trim() === '' ? NAME_REQUIRED : null)}
          onCommit={(name) => rename('name', name)}
        />
        <CommitTextField
          label={DESCRIPTION_LABEL}
          scope={node.name}
          value={node.description ?? ''}
          maxLength={DESCRIPTION_MAX}
          path={path('description')}
          problems={fieldProblems('description')}
          onCommit={(text) => rename('description', text === '' ? null : text)}
        />
      </section>
      <ComponentInputs node={node} at={at} />
      <ComponentOutputs node={node} at={at} />
    </PropertiesFrame>
  );
}

/** "Workflow": the name of the function and, when the module gave a way to open it, **Abrir componente**. */
function WorkflowLink({ node }: ComponentPropertiesProps) {
  const workflow = useWorkflow(node.ref.workflow_id);
  const navigation = useComponentNavigation();
  const name = workflow.data?.name;
  return (
    <div className="fc-component-properties-workflow">
      <span className={textClasses({ variant: 'label-13', emphasis: 'secondary' })}>Workflow</span>
      {name === undefined ? (
        workflow.isError ? (
          <span className={textClasses({ variant: 'mono-13' })}>—</span>
        ) : (
          <Skeleton width={120} />
        )
      ) : navigation ? (
        <Button variant="ghost" size="small" aria-label={`Abrir componente ${name}`} onClick={() => openComponent(navigation, node.ref)}>
          {name}
        </Button>
      ) : (
        <span className={textClasses({ variant: 'mono-13', medium: true })}>{name}</span>
      )}
    </div>
  );
}

interface VersionFieldProps {
  node: ComponentNode;
  error: string | undefined;
}

/** The pinned version, among the published and replaced ones ("v2 · publicada em 09/12"). */
function VersionField({ node, error }: VersionFieldProps) {
  const { change } = useDraftEditor();
  const { readOnly, reasonId } = useFieldsState();
  const versions = useComponentVersions(node.ref.workflow_id);
  if (versions.isPending) return <Loading label="Carregando as versões" rows={1} />;
  if (versions.isError) {
    return (
      <Notice
        type="error"
        title={LOAD_VERSIONS_TITLE}
        actions={
          <Button size="small" loading={versions.isFetching} onClick={() => void versions.refetch()}>
            {RETRY_LABEL}
          </Button>
        }
      >
        {versions.error instanceof ApiError ? versions.error.message : 'Tente de novo em instantes.'}
      </Notice>
    );
  }
  const options = versionOptions(versions.data, node.ref.version);
  return (
    <>
      {versions.data.length === 0 ? <Notice type="warning">{NO_PUBLISHED_VERSION}</Notice> : null}
      <Select
        label={VERSION_LABEL}
        options={options}
        value={node.ref.version === null ? '' : String(node.ref.version)}
        placeholder={VERSION_PLACEHOLDER}
        disabled={readOnly}
        aria-describedby={reasonId}
        error={error}
        onValueChange={(value) =>
          change((current) => updateNode(current, node.id, (item) => (item.type === 'component' ? withVersion(item, Number(value)) : item)))
        }
      />
    </>
  );
}

/** One option per published or replaced version, newest first; the pinned number that is not among them stays, as "indisponível". */
function versionOptions(versions: readonly ComponentVersion[], pinned: number | null): SelectOption[] {
  const options = versions.map((version) => ({ value: String(version.number), label: versionOptionLabel(version.number, version) }));
  if (pinned !== null && !versions.some((version) => version.number === pinned)) {
    options.unshift({ value: String(pinned), label: versionOptionLabel(pinned, null) });
  }
  return options;
}
