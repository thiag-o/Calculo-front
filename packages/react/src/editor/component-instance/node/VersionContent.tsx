// What an expanded instance shows inside its box (E12-25): the nodes of the pinned version of the function, read only, with
// the lock and the note "Para mudar, abra o componente.". Nothing here is selected, edited or dragged into: the nodes are plain
// text, and only another component inside the version has a button of its own (Expandir), which opens it in place the same way,
// one level at a time. The four states of the read: carregando, erro, vazio and the nodes.
import { useState, type ReactNode } from 'react';
import { Badge, Button, Loading, Notice, Skeleton, textClasses } from '../../../design-system';
import { ApiError } from '../../../api';
import { useVersionDefinition, useWorkflow } from '../../../workflows';
import type { ComponentNode, DefinitionNode } from '../../definition';
import { ChevronDownIcon, ChevronRightIcon, ComponentIcon, LockIcon } from './icons';
import {
  COLLAPSE_ACTION,
  EMPTY_VERSION_TEXT,
  EXPAND_ACTION,
  LOAD_ERROR_FALLBACK,
  LOAD_ERROR_TITLE,
  NO_VERSION_TEXT,
  READ_ONLY_NOTE,
  RETRY_LABEL,
  innerCategory,
  innerKindLabel,
  innerNodesLabel,
  referenceText,
} from './messages';

/**
 * What a run drew inside the instance (the "Calcular" or the "Depurar" screen), given by the canvas, which owns the drawing:
 * `render` is what goes under a node of the version (its status and values) and `failed` says a component inside holds the
 * failure, so it opens by itself. `scope` is the ids of the instances from the root down to the one that holds the node.
 */
export interface InnerRun {
  render: (scope: readonly string[], nodeId: string, name: string) => ReactNode;
  failed: (scope: readonly string[], nodeId: string) => boolean;
}

/** "pontuacao@v1" in mono, or "sem versão" in amber (E12-25). */
export function ComponentReference({ workflowId, version }: { workflowId: string; version: number | null }) {
  if (version === null) return <Badge tone="amber">{NO_VERSION_TEXT}</Badge>;
  return <PinnedReference workflowId={workflowId} version={version} />;
}

function PinnedReference({ workflowId, version }: { workflowId: string; version: number }) {
  // The name of the function comes from the workflow itself; until it arrives (or when it cannot be read), only the version.
  const workflow = useWorkflow(workflowId);
  const text = referenceText(workflow.data?.name ?? null, version);
  return (
    <span className={`fc-component-ref ${textClasses({ variant: 'mono-12', emphasis: 'secondary' })}`} title={text}>
      {text}
    </span>
  );
}

function InnerNodeList({ nodes, label, scope, run }: { nodes: readonly DefinitionNode[]; label: string; scope: readonly string[]; run: InnerRun | undefined }) {
  return (
    <ul className="fc-component-inner" aria-label={label}>
      {nodes.map((node) => (
        <InnerNode key={node.id} node={node} scope={scope} run={run} />
      ))}
    </ul>
  );
}

function InnerNode({ node, scope, run }: { node: DefinitionNode; scope: readonly string[]; run: InnerRun | undefined }) {
  if (node.type === 'component') return <NestedComponent node={node} scope={scope} run={run} />;
  const name = node.name || node.id;
  return (
    <li className="fc-component-inner-node" data-kind={innerCategory(node)}>
      <div className="fc-component-inner-head">
        <span className="fc-component-category" data-kind={innerCategory(node)} aria-hidden="true" />
        <span className={`fc-component-inner-name ${textClasses({ variant: 'mono-12', medium: true })}`}>{name}</span>
        <span className="fc-component-kind">{innerKindLabel(node)}</span>
      </div>
      {run?.render(scope, node.id, name)}
      {node.type === 'group' ? <InnerNodeList nodes={node.nodes} label={innerNodesLabel(name)} scope={scope} run={run} /> : null}
    </li>
  );
}

/** A component inside the version: it opens on its own, in this view only (the state is local, nothing is saved). */
function NestedComponent({ node, scope, run }: { node: ComponentNode; scope: readonly string[]; run: InnerRun | undefined }) {
  // The component that holds the failure of a run opens by itself, when it is mounted and also when another record changes
  // which node failed with the canvas already open (D255); the others stay as they are. It opens once per failure: whoever
  // closed it by hand does not see it open again while the failure stays here, only on a new one (after a record without it).
  const failedHere = run?.failed(scope, node.id) ?? false;
  const [expanded, setExpanded] = useState(failedHere);
  const [wasFailedHere, setWasFailedHere] = useState(failedHere);
  if (failedHere !== wasFailedHere) {
    setWasFailedHere(failedHere);
    if (failedHere) setExpanded(true);
  }
  const name = node.name || node.id;
  const version = node.ref.version;
  return (
    <li className="fc-component-inner-node" data-kind="component">
      <div className="fc-component-inner-head">
        <span className="fc-component-category" data-kind="component" aria-hidden="true" />
        <ComponentIcon size={12} />
        <span className={`fc-component-inner-name ${textClasses({ variant: 'mono-12', medium: true })}`}>{name}</span>
        <ComponentReference workflowId={node.ref.workflow_id} version={version} />
        <Button
          variant="ghost"
          size="small"
          iconOnly
          label={`${expanded ? COLLAPSE_ACTION : EXPAND_ACTION} ${name}`}
          icon={expanded ? <ChevronDownIcon size={14} /> : <ChevronRightIcon size={14} />}
          aria-expanded={expanded}
          className="nodrag"
          onClick={(event) => {
            event.stopPropagation();
            setExpanded((current) => !current);
          }}
          disabledReason={version === null ? 'Este componente ainda não tem versão.' : undefined}
        />
      </div>
      {run?.render(scope, node.id, name)}
      {expanded && version !== null ? <VersionContent workflowId={node.ref.workflow_id} version={version} name={name} scope={[...scope, node.id]} run={run} /> : null}
    </li>
  );
}

export interface VersionContentProps {
  workflowId: string;
  version: number;
  /** The name of the instance, for the labels. */
  name: string;
  /** The ids of the instances from the root down to this one (the path the values of a run are kept by). */
  scope?: readonly string[];
  /** What a run drew inside, when the canvas shows one. */
  run?: InnerRun;
}

/** The nodes of version `version` of the function `workflowId`, in the four states of the read. */
export function VersionContent({ workflowId, version, name, scope = [], run }: VersionContentProps) {
  const query = useVersionDefinition(workflowId, version);
  if (query.isPending) {
    return (
      <Loading label={`Carregando os blocos de ${name}`} className="fc-component-state">
        <Skeleton width="70%" />
        <Skeleton width="100%" />
        <Skeleton width="85%" />
      </Loading>
    );
  }
  if (!query.data) {
    return (
      <Notice
        type="error"
        title={LOAD_ERROR_TITLE}
        className="fc-component-state"
        actions={
          <Button size="small" className="nodrag" loading={query.isFetching} onClick={() => void query.refetch()}>
            {RETRY_LABEL}
          </Button>
        }
      >
        {query.error instanceof ApiError ? query.error.message : LOAD_ERROR_FALLBACK}
      </Notice>
    );
  }
  const nodes = query.data.root.nodes;
  return (
    <div className="fc-component-content nodrag nowheel">
      <p className={`fc-component-lock ${textClasses({ variant: 'label-12', emphasis: 'secondary' })}`}>
        <LockIcon size={12} />
        <span>{READ_ONLY_NOTE}</span>
      </p>
      {nodes.length === 0 ? (
        <p className={`fc-component-empty ${textClasses({ variant: 'label-12', emphasis: 'secondary' })}`}>{EMPTY_VERSION_TEXT}</p>
      ) : (
        <InnerNodeList nodes={nodes} label={innerNodesLabel(name)} scope={scope} run={run} />
      )}
    </div>
  );
}
