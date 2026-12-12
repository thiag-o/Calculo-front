import { useRef, type ReactNode } from 'react';
import { Button, Card, EmptyState, Loading, Notice, Skeleton, Status, Text } from '../design-system';
import {
  KIND_TONE,
  alertDestination,
  needsActionLabel,
  useMarkNotificationRead,
  useNeedsActionNotifications,
  type Notification,
} from '../notifications';
import { VersionStatusBadge, relativeTime, versionLabel, type WorkflowVersion } from '../workflows';
import { useNarrowModule } from './useNarrowModule';
import { useVersionsAwaiting } from './queries';

const EMPTY_TITLE = 'Nada precisa de você agora';
const EMPTY_DESCRIPTION = 'Aprovações, execuções com erro e alertas aparecem aqui, do mais urgente.';

/** How many pending alerts the Início shows (E11-25); the rest is in the bell (**Ver todos**). */
export const NEEDS_YOU_LIMIT = 10;

/** What the Home needs to know about the person to build "Precisa de você". */
export interface NeedsYouProps {
  /** `executions.view`: the pending alerts (`needs_action=true`), the same permission as the bell. */
  canSeeAlerts: boolean;
  /**
   * `workflows.view` and `versions.approve`, without `executions.view`: the versions in review come from the list of versions
   * (**Revisar versão**, E10-33), since the alerts cannot be read. With `executions.view` they come as `version_submitted`.
   */
  canApprove: boolean;
  /** `workflows.view` and `versions.publish`: the approved versions, with **Publicar versão**. */
  canPublish: boolean;
  /** Opens the screen of a version. Without it, the version items are shown without the action. */
  onOpenVersion?: (workflowId: string, versionNumber: number) => void;
  /** Opens the panel of an execution. Without it, the alerts about an execution are shown without the action. */
  onOpenExecution?: (executionId: string) => void;
  /** Opens the bell with every alert (**Ver todos**). Without it, the link is not shown. */
  onOpenAlerts?: () => void;
}

function EmptyNeeds() {
  return (
    <Card as="div">
      <EmptyState title={EMPTY_TITLE} description={EMPTY_DESCRIPTION} />
    </Card>
  );
}

function RetryButton({ loading, onRetry }: { loading: boolean; onRetry: () => void }) {
  return (
    <Button size="small" loading={loading} onClick={onRetry}>
      Tentar de novo
    </Button>
  );
}

/**
 * The content of "Precisa de você" (estilos.md §16, E11-25), from the most urgent:
 * - the alerts still waiting for the person (`GET /v1/notifications?needs_action=true`, with `executions.view`), up to 10,
 *   each with its action: **Decidir**, **Ver alerta**, **Revisar versão** (it replaces the list of versions in review of
 *   E10-33), **Confirmar entrega** and **Ver execução**; more than 10, **Ver todos** opens the bell;
 * - the versions in review, for who approves without `executions.view` (**Revisar versão**, E10-33): who approves never
 *   loses them, even in a custom role that cannot read the alerts;
 * - the approved versions, for who has `versions.publish` (**Publicar versão**, E10-33).
 * Opening an alert marks it read, as in the bell. Nothing to do, or no permission: the empty state of the section.
 */
export function NeedsYou({
  canSeeAlerts,
  canApprove,
  canPublish,
  onOpenVersion,
  onOpenExecution,
  onOpenAlerts,
}: NeedsYouProps) {
  const alerts = useNeedsActionNotifications(canSeeAlerts);
  const statuses = [...(canApprove ? (['in_review'] as const) : []), ...(canPublish ? (['approved'] as const) : [])];
  const canSeeVersions = statuses.length > 0;
  const versions = useVersionsAwaiting(statuses);
  const markRead = useMarkNotificationRead();

  if (!canSeeAlerts && !canSeeVersions) return <EmptyNeeds />;
  if ((canSeeAlerts && alerts.isPending) || (canSeeVersions && versions.isPending)) {
    return (
      <Loading label="Carregando o que precisa de você">
        <Card as="div">
          <Skeleton width="60%" />
          <Skeleton width="40%" />
        </Card>
      </Loading>
    );
  }

  const alertItems = alerts.data?.items ?? [];
  const shownAlerts = alertItems.slice(0, NEEDS_YOU_LIMIT);
  const hasMoreAlerts = alertItems.length > NEEDS_YOU_LIMIT || Boolean(alerts.data?.next_cursor);
  // The API orders by sending, newest first; a state the person cannot act on (a race of permissions) is not an item.
  const inReview = canApprove ? (versions.data ?? []).filter((version) => version.status === 'in_review') : [];
  const approved = canPublish ? (versions.data ?? []).filter((version) => version.status === 'approved') : [];

  const failures: ReactNode[] = [];
  if (canSeeAlerts && alerts.data === undefined) {
    failures.push(
      <Notice
        key="alerts"
        type="error"
        title="Não foi possível carregar os alertas que esperam você"
        actions={<RetryButton loading={alerts.isFetching} onRetry={() => void alerts.refetch()} />}
      >
        A lista não respondeu. Tente de novo.
      </Notice>,
    );
  }
  if (canSeeVersions && versions.data === undefined) {
    failures.push(
      <Notice
        key="versions"
        type="error"
        title="Não foi possível carregar as versões que esperam você"
        actions={<RetryButton loading={versions.isFetching} onRetry={() => void versions.refetch()} />}
      >
        A lista não respondeu. Tente de novo.
      </Notice>,
    );
  }

  if (shownAlerts.length === 0 && inReview.length === 0 && approved.length === 0) {
    return failures.length > 0 ? <div className="fc-home-needs-failures">{failures}</div> : <EmptyNeeds />;
  }

  function openAlert(notification: Notification) {
    if (!notification.read) markRead.mutate(notification.id);
    const { execution, version_number: versionNumber } = notification;
    if (alertDestination(notification) === 'execution' && execution) onOpenExecution?.(execution.id);
    else if (versionNumber !== null) onOpenVersion?.(notification.workflow.id, versionNumber);
  }

  const now = new Date();
  return (
    <>
      {failures.length > 0 ? <div className="fc-home-needs-failures">{failures}</div> : null}
      <NeedsList
        alerts={shownAlerts}
        versions={[...inReview, ...approved]}
        now={now}
        moreAlerts={hasMoreAlerts && onOpenAlerts !== undefined}
        onOpenAlerts={onOpenAlerts}
        onOpenAlert={openAlert}
        onOpenExecution={onOpenExecution}
        onOpenVersion={onOpenVersion}
      />
    </>
  );
}

interface NeedsListProps {
  alerts: readonly Notification[];
  versions: readonly WorkflowVersion[];
  now: Date;
  /** More alerts than the list shows, and a way to the bell: **Ver todos**. */
  moreAlerts: boolean;
  onOpenAlerts: NeedsYouProps['onOpenAlerts'];
  onOpenAlert: (notification: Notification) => void;
  onOpenExecution: NeedsYouProps['onOpenExecution'];
  onOpenVersion: NeedsYouProps['onOpenVersion'];
}

/**
 * The box of the rows. Below 1180px of module width (estilos.md §15) a row is only the item and the action: no detail, no
 * who and when. The width is measured here, where the box exists (the hook reads it once, when it mounts).
 */
function NeedsList({ alerts, versions, now, moreAlerts, onOpenAlerts, onOpenAlert, onOpenExecution, onOpenVersion }: NeedsListProps) {
  const box = useRef<HTMLDivElement>(null);
  const narrow = useNarrowModule(box);
  return (
    <div ref={box}>
      <Card as="div" padding="none">
        <ul className="fc-home-needs">
          {alerts.map((notification) => (
            <AlertRow
              key={notification.id}
              notification={notification}
              now={now}
              narrow={narrow}
              canOpen={canOpenAlert(notification, onOpenExecution, onOpenVersion)}
              onOpen={onOpenAlert}
            />
          ))}
          {versions.map((version) => (
            <VersionRow key={`${version.workflow_id}-${version.number}`} version={version} now={now} narrow={narrow} onOpen={onOpenVersion} />
          ))}
        </ul>
        {moreAlerts ? (
          <div className="fc-home-recent-all">
            <Button variant="ghost" size="small" onClick={onOpenAlerts}>
              Ver todos
            </Button>
          </div>
        ) : null}
      </Card>
    </div>
  );
}

/** Whether the module gave a way to the alert's destination: the panel of its execution or the screen of its version. */
function canOpenAlert(
  notification: Notification,
  onOpenExecution: NeedsYouProps['onOpenExecution'],
  onOpenVersion: NeedsYouProps['onOpenVersion'],
): boolean {
  const destination = alertDestination(notification);
  if (destination === 'execution') return onOpenExecution !== undefined;
  if (destination === 'version') return onOpenVersion !== undefined;
  return false;
}

interface AlertRowProps {
  notification: Notification;
  now: Date;
  /** The module is narrower than 1180px: only the title and the action. */
  narrow: boolean;
  canOpen: boolean;
  onOpen: (notification: Notification) => void;
}

/**
 * A pending alert: dot + title (from the API), the detail, when, and the action of its kind. Narrow, the detail and the time
 * give way to the workflow (and its version, when the alert has one): "Title · Workflow v2 · action". The name is cut with an
 * ellipsis, never the title or the action; the whole name stays in what the action is described by.
 */
function AlertRow({ notification, now, narrow, canOpen, onOpen }: AlertRowProps) {
  const titleId = `fc-home-needs-${notification.id}`;
  const workflowId = `${titleId}-workflow`;
  const { version_number: versionNumber } = notification;
  return (
    <li className="fc-home-needs-row">
      <div className={narrow ? 'fc-home-needs-alert fc-home-needs-alert-narrow' : 'fc-home-needs-alert'}>
        <Status tone={KIND_TONE[notification.kind]} id={titleId} className="fc-home-needs-title">
          {notification.title}
        </Status>
        {narrow ? (
          <Text as="span" variant="label-13" emphasis="secondary" id={workflowId} className="fc-home-needs-workflow">
            <span aria-hidden="true">·</span>
            <span className="fc-home-needs-workflow-name">{notification.workflow.name}</span>{' '}
            {versionNumber === null ? null : <span className="fc-home-needs-number">{versionLabel(versionNumber)}</span>}
          </Text>
        ) : (
          <Text as="span" variant="label-13" emphasis="secondary">
            {notification.detail}
          </Text>
        )}
      </div>
      {narrow ? null : (
        <Text as="span" variant="label-12" emphasis="secondary" className="fc-home-needs-when">
          <time dateTime={notification.created_at}>{relativeTime(notification.created_at, now)}</time>
        </Text>
      )}
      {canOpen ? (
        <Button size="small" variant="secondary" aria-describedby={narrow ? `${titleId} ${workflowId}` : titleId} onClick={() => onOpen(notification)}>
          {needsActionLabel(notification)}
        </Button>
      ) : null}
    </li>
  );
}

function versionText(version: WorkflowVersion, now: Date): string {
  if (version.status === 'in_review') {
    return `enviada por ${version.submitted_by.name} ${relativeTime(version.submitted_at, now)}`;
  }
  const { decision } = version;
  return decision ? `aprovada por ${decision.by.name} ${relativeTime(decision.at, now)}` : 'aprovada';
}

interface VersionRowProps {
  version: WorkflowVersion;
  now: Date;
  narrow: boolean;
  onOpen: NeedsYouProps['onOpenVersion'];
}

/**
 * A version waiting for the person: in review, for who approves without the alerts ("● Em revisão · Pontuação de exemplo v2 ·
 * enviada por Carla há 2 h · **Revisar versão**"), or approved, for who publishes ("● Aprovada · … · aprovada por Bruno há
 * 30 min · **Publicar versão**").
 */
function VersionRow({ version, now, narrow, onOpen }: VersionRowProps) {
  return (
    <li className="fc-home-needs-row">
      <div className="fc-home-needs-main">
        <VersionStatusBadge status={version.status} />
        <Text as="span" variant="heading-14">
          {version.workflow.name} <span className="fc-home-needs-number">{versionLabel(version.number)}</span>
        </Text>
        {narrow ? null : (
          <Text as="span" variant="label-13" emphasis="secondary">
            {versionText(version, now)}
          </Text>
        )}
      </div>
      {onOpen ? (
        <Button size="small" variant="secondary" onClick={() => onOpen(version.workflow_id, version.number)}>
          {version.status === 'in_review' ? 'Revisar versão' : 'Publicar versão'}
        </Button>
      ) : null}
    </li>
  );
}
