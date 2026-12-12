import { useEffect, useRef, type ReactNode } from 'react';
import { Button, Card, EmptyState, Loading, Notice, Skeleton, Status, Text, useNarrowModule } from '../design-system';
import {
  KIND_TONE,
  alertDestination,
  needsActionLabel,
  useMarkNotificationRead,
  useNeedsActionNotifications,
  useOlderNeedsAction,
  type Notification,
  type OlderSearchOutcome,
} from '../notifications';
import { VersionStatusBadge, relativeTime, versionLabel, type WorkflowVersion } from '../workflows';
import { useVersionsAwaiting } from './queries';

/** Below this module width, "Precisa de você" shows only the item and the action (estilos.md §15). */
const NARROW_BELOW = 1180;

const EMPTY_TITLE = 'Nada precisa de você agora';
/** The first read found nothing but the API still has older pages: it is not "nothing", it is "nothing recent". */
const EMPTY_RECENT_TITLE = 'Nada recente precisa de você.';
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

/** What the last **Procurar nos mais antigos** found, for the screen readers (the live region of the section). */
function searchAnnouncement(outcome: OlderSearchOutcome | null): string {
  if (outcome === null) return '';
  if (outcome.found === 1) return '1 alerta encontrado nos mais antigos.';
  if (outcome.found > 1) return `${outcome.found} alertas encontrados nos mais antigos.`;
  return outcome.more ? 'Nenhum alerta pendente nesta busca. Ainda há alertas mais antigos.' : 'Nenhum alerta mais antigo precisa de você.';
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
  const older = useOlderNeedsAction(canSeeAlerts ? alerts.data : undefined);
  const focusTarget = useRef<HTMLDivElement>(null);
  const statuses = [...(canApprove ? (['in_review'] as const) : []), ...(canPublish ? (['approved'] as const) : [])];
  const canSeeVersions = statuses.length > 0;
  const versions = useVersionsAwaiting(statuses);
  const markRead = useMarkNotificationRead();

  // The search button goes away when it finds something, fails or reaches the end: the focus it had goes to the box, unless the
  // person already moved it somewhere else.
  // Without the permission to see the alerts nothing of them stays on screen: not the first read the cache may still hold, and
  // not what the search found either.
  const { outcome: olderOutcome, error: olderError } = older;
  const outcome = canSeeAlerts ? olderOutcome : null;
  const searchError = canSeeAlerts ? olderError : null;
  useEffect(() => {
    const target = focusTarget.current;
    if (target === null || (outcome === null && searchError === null)) return;
    const active = target.ownerDocument.activeElement;
    if (active === null || active === target.ownerDocument.body) target.focus();
  }, [outcome, searchError]);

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

  const alertItems = canSeeAlerts ? [...(alerts.data?.items ?? []), ...older.items] : [];
  const shownAlerts = alertItems.slice(0, NEEDS_YOU_LIMIT);
  const hasMoreAlerts = alertItems.length > NEEDS_YOU_LIMIT || older.nextCursor !== null;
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

  const nothingToShow = shownAlerts.length === 0 && inReview.length === 0 && approved.length === 0;
  if (nothingToShow && failures.length > 0) return <div className="fc-home-needs-failures">{failures}</div>;
  if (searchError !== null) {
    failures.push(
      <Notice
        key="older"
        type="error"
        title="Não foi possível procurar nos alertas mais antigos"
        actions={<RetryButton loading={older.isSearching} onRetry={older.search} />}
      >
        A lista não respondeu. Tente de novo.
      </Notice>,
    );
  }

  function openAlert(notification: Notification) {
    if (!notification.read) markRead.mutate(notification.id);
    const { execution, version_number: versionNumber } = notification;
    if (alertDestination(notification) === 'execution' && execution) onOpenExecution?.(execution.id);
    else if (versionNumber !== null) onOpenVersion?.(notification.workflow.id, versionNumber);
  }

  let box: ReactNode;
  if (nothingToShow) {
    // The first read ended at the ceiling of the API (D170) with a cursor: older alerts may still be waiting. The button is
    // replaced by the "Tentar de novo" of the failure while the last search failed.
    const searchable = older.nextCursor !== null;
    box = searchable ? (
      <Card as="div">
        <EmptyState
          title={EMPTY_RECENT_TITLE}
          description={EMPTY_DESCRIPTION}
          action={
            searchError === null ? (
              <Button variant="secondary" size="small" loading={older.isSearching} onClick={older.search}>
                Procurar nos mais antigos
              </Button>
            ) : undefined
          }
        />
      </Card>
    ) : (
      <EmptyNeeds />
    );
  } else {
    box = (
      <NeedsList
        alerts={shownAlerts}
        versions={[...inReview, ...approved]}
        now={new Date()}
        moreAlerts={hasMoreAlerts && onOpenAlerts !== undefined}
        onOpenAlerts={onOpenAlerts}
        onOpenAlert={openAlert}
        onOpenExecution={onOpenExecution}
        onOpenVersion={onOpenVersion}
      />
    );
  }

  return (
    <>
      {failures.length > 0 ? <div className="fc-home-needs-failures">{failures}</div> : null}
      <div ref={focusTarget} tabIndex={-1} className="fc-home-needs-focus">
        {box}
      </div>
      <div role="status" aria-live="polite" className="fc-visually-hidden">
        {searchAnnouncement(outcome)}
      </div>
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
  const narrow = useNarrowModule(box, NARROW_BELOW);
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
