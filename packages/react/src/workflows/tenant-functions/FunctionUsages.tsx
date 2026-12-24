import type { ReactNode } from 'react';
import { Badge, Button, EmptyState, Notice, Table, Text, type TableColumn } from '../../design-system';
import { versionLabel } from '../versions';
import { isNoPermission, loadErrorMessage, NO_USAGES_DESCRIPTION, NO_USAGES_TITLE, outdatedVersionText } from './messages';
import { useWorkflowUsages, type WorkflowUsage } from './queries';
import './tenant-functions.css';

export interface FunctionUsagesProps {
  /** The workflow função. */
  workflowId: string;
  /** Opens the Overview of the workflow that uses it. With it, the name is a link; without it, plain text. */
  onOpenWorkflow?: (id: string) => void;
  /**
   * The "Usado em" of the Overview of a batch workflow (C9): draws the section around the content, only when there is some
   * use (or the read failed). Nothing while loading or without uses. The "Bloco" column then says what the use is:
   * "Componente {nome}" or "Dependência {apelido}".
   */
  batchSection?: (content: ReactNode) => ReactNode;
}

/**
 * "Usado em" of a workflow função (E12-29): each workflow that uses it, with the link, the name of the block and the
 * version fixed in the draft and in the published version. A version below the latest one gets the amber badge
 * "v1 · há uma mais nova". Four states: loading, error (with "Tentar de novo"), empty and loaded. Needs `ApiProvider` and
 * `QueryClientProvider`.
 */
export function FunctionUsages({ workflowId, onOpenWorkflow, batchSection }: FunctionUsagesProps) {
  const query = useWorkflowUsages(workflowId);
  const latest = query.data?.latest_version ?? null;

  const frame = (content: ReactNode) => (batchSection ? batchSection(content) : content);
  // A batch workflow only has the section when it is used: it cannot be known before the answer arrives.
  if (batchSection && !query.isError && !query.data?.items.length) return null;

  if (query.isError) {
    return frame(
      <Notice
        type="error"
        title="Não foi possível carregar os usos"
        actions={
          isNoPermission(query.error) ? undefined : (
            <Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>
              Tentar de novo
            </Button>
          )
        }
      >
        {loadErrorMessage(query.error)}
      </Notice>,
    );
  }

  const columns: readonly TableColumn<WorkflowUsage>[] = [
    {
      key: 'workflow',
      title: 'Workflow',
      cell: (usage) =>
        onOpenWorkflow ? (
          <button type="button" className="fc-function-usages-link" onClick={() => onOpenWorkflow(usage.workflow.id)}>
            {usage.workflow.name}
          </button>
        ) : (
          <Text variant="label-14">{usage.workflow.name}</Text>
        ),
      skeletonWidth: 180,
    },
    {
      key: 'block',
      title: 'Bloco',
      cell: (usage) =>
        batchSection ? <UsageText usage={usage} /> : <Text variant="mono-13">{usage.node_name}</Text>,
      skeletonWidth: 100,
    },
    {
      key: 'draft',
      title: 'No rascunho',
      cell: (usage) => (isDraftWithoutVersion(usage) ? <Text variant="label-14">{NO_VERSION_CHOSEN_TEXT}</Text> : pinnedVersion(usage.draft_version, latest)),
      skeletonWidth: 120,
    },
    {
      key: 'published',
      title: 'Na versão publicada',
      cell: (usage) => pinnedVersion(usage.published_version, latest),
      skeletonWidth: 80,
    },
  ];

  return frame(
    <Table
      caption={batchSection ? 'Workflows que usam este workflow' : 'Workflows que usam o componente'}
      columns={columns}
      rows={query.data?.items}
      rowKey={(usage) => `${usage.workflow.id}:${usage.node_id}`}
      loading={query.isPending}
      empty={<EmptyState title={NO_USAGES_TITLE} description={NO_USAGES_DESCRIPTION} />}
    />,
  );
}

/** How the other workflow uses this one: as a component (by the block name) or as a dependency (by its alias). */
function UsageText({ usage }: { usage: WorkflowUsage }) {
  const isDependency = usage.relation === 'depends_on';
  return (
    <Text variant="label-14">
      {isDependency ? 'Dependência' : 'Componente'}{' '}
      <Text variant="mono-13">{isDependency ? (usage.alias ?? usage.node_name) : usage.node_name}</Text>
    </Text>
  );
}

/** What the draft column says for a use whose block has no version yet. */
const NO_VERSION_CHOSEN_TEXT = 'Sem versão escolhida';

/**
 * A use with no version in the draft and none in the published version is a draft with the component still without a version
 * (the instance was inserted and no version was picked): not a workflow that does not use the component there (D272).
 */
function isDraftWithoutVersion(usage: WorkflowUsage): boolean {
  return usage.draft_version === null && usage.published_version === null;
}

/** "v1", with the amber badge when the latest published version is higher. Nothing (the table shows "—") where the workflow does not pin it. */
function pinnedVersion(version: number | null, latest: number | null) {
  if (version === null) return null;
  if (latest !== null && version < latest) return <Badge tone="amber">{outdatedVersionText(version)}</Badge>;
  return <Text variant="mono-13">{versionLabel(version)}</Text>;
}
