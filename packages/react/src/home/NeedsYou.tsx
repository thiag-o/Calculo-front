import type { ReactNode } from 'react';
import { Button, Card, EmptyState, Loading, Notice, Skeleton, Text } from '../design-system';
import { VersionStatusBadge, relativeTime, versionLabel, type WorkflowVersion } from '../workflows';
import { useVersionsAwaiting } from './queries';

const EMPTY_TITLE = 'Nada precisa de você agora';
const EMPTY_DESCRIPTION = 'Aprovações, execuções com erro e alertas aparecem aqui, do mais urgente.';

/** What the Home needs to know about the person to build "Precisa de você". */
export interface NeedsYouProps {
  canApprove: boolean;
  canPublish: boolean;
  /** Opens the screen of a version. Without it, the items are shown without the action. */
  onOpenVersion?: (workflowId: string, versionNumber: number) => void;
}

function EmptyNeeds() {
  return (
    <Card as="div">
      <EmptyState title={EMPTY_TITLE} description={EMPTY_DESCRIPTION} />
    </Card>
  );
}

/**
 * The content of "Precisa de você" (estilos.md §16, E10-33): one item per version in review for who has `versions.approve`
 * ("● Em revisão · Pontuação de exemplo v2 · enviada por Carla há 2 h · **Revisar versão**") and one per approved version
 * for who has `versions.publish` (**Publicar versão**). Nothing to do, or no permission: the empty state of the section.
 */
export function NeedsYou({ canApprove, canPublish, onOpenVersion }: NeedsYouProps) {
  const statuses = [...(canApprove ? (['in_review'] as const) : []), ...(canPublish ? (['approved'] as const) : [])];
  const versions = useVersionsAwaiting(statuses);

  if (statuses.length === 0) return <EmptyNeeds />;
  if (versions.isPending) {
    return (
      <Loading label="Carregando o que precisa de você">
        <Card as="div">
          <Skeleton width="60%" />
          <Skeleton width="40%" />
        </Card>
      </Loading>
    );
  }
  if (versions.data === undefined) {
    return (
      <Notice
        type="error"
        title="Não foi possível carregar as versões que esperam você"
        actions={
          <Button size="small" loading={versions.isFetching} onClick={() => void versions.refetch()}>
            Tentar de novo
          </Button>
        }
      >
        A lista não respondeu. Tente de novo.
      </Notice>
    );
  }

  // The API orders by sending, newest first; a state the person cannot act on (a race of permissions) is not an item.
  const items = versions.data.filter((version) => itemAction(version, canApprove, canPublish) !== null);
  if (items.length === 0) return <EmptyNeeds />;

  const now = new Date();
  return (
    <Card as="div" padding="none">
      <ul className="fc-home-needs">
        {items.map((version) => (
          <NeedsRow
            key={`${version.workflow_id}-${version.number}`}
            version={version}
            now={now}
            action={itemAction(version, canApprove, canPublish)!}
            onOpen={onOpenVersion}
          />
        ))}
      </ul>
    </Card>
  );
}

/** The action of a version for this person: **Revisar versão** (in review, approves), **Publicar versão** (approved, publishes). */
function itemAction(version: WorkflowVersion, canApprove: boolean, canPublish: boolean): string | null {
  if (version.status === 'in_review' && canApprove) return 'Revisar versão';
  if (version.status === 'approved' && canPublish) return 'Publicar versão';
  return null;
}

function approvedText(version: WorkflowVersion, now: Date): string {
  const { decision } = version;
  return decision ? `aprovada por ${decision.by.name} ${relativeTime(decision.at, now)}` : 'aprovada';
}

interface NeedsRowProps {
  version: WorkflowVersion;
  now: Date;
  action: string;
  onOpen: NeedsYouProps['onOpenVersion'];
}

function NeedsRow({ version, now, action, onOpen }: NeedsRowProps): ReactNode {
  const inReview = version.status === 'in_review';
  return (
    <li className="fc-home-needs-row">
      <div className="fc-home-needs-main">
        <VersionStatusBadge status={version.status} />
        <Text as="span" variant="heading-14">
          {version.workflow.name} <span className="fc-home-needs-number">{versionLabel(version.number)}</span>
        </Text>
        <Text as="span" variant="label-13" emphasis="secondary">
          {inReview
            ? `enviada por ${version.submitted_by.name} ${relativeTime(version.submitted_at, now)}`
            : approvedText(version, now)}
        </Text>
      </div>
      {onOpen ? (
        <Button size="small" variant="secondary" onClick={() => onOpen(version.workflow_id, version.number)}>
          {action}
        </Button>
      ) : null}
    </li>
  );
}
