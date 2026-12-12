// The `?needs_action=true` of `GET /v1/notifications` in the simulated API (the "Precisa de você" of the Início, E11-25). The
// contract computes it when reading: `awaiting_decision` while the execution waits for the decision; `pre_validation_alert`
// while unread; `version_submitted` while the version is in review, only for who has `versions.approve`;
// `reprocessing_awaiting_confirmation` while the execution waits for the confirmation; `execution_delivery_stalled` while
// the delivery has not finished. The other kinds never enter. The simulations do not keep the state of the executions of
// their examples: those alerts count as still pending; the versions simulation tells whether its reprocessing still waits.
import type { Schemas } from './contract';

type Notification = Schemas['Notification'];
type NotificationList = Schemas['NotificationList'];

const PENDING_KINDS: ReadonlySet<Notification['kind']> = new Set([
  'awaiting_decision',
  'pre_validation_alert',
  'version_submitted',
  'reprocessing_awaiting_confirmation',
  'execution_delivery_stalled',
]);

/** What only the simulation knows: whether the version of a `version_submitted` is still in review for this person. */
export interface NeedsActionState {
  /** `false` (the default): no version is in review here, or the person does not approve. */
  versionInReview?: (notification: Notification) => boolean;
  /**
   * Whether the execution of a `reprocessing_awaiting_confirmation` still waits for the confirmation (`true`, the default: a
   * simulation that does not keep its executions counts the alert as pending).
   */
  executionAwaiting?: (notification: Notification) => boolean;
}

/** Whether the alert still waits for the person, by the contract's rule. */
export function isPending(notification: Notification, state: NeedsActionState = {}): boolean {
  if (!PENDING_KINDS.has(notification.kind)) return false;
  if (notification.kind === 'pre_validation_alert') return !notification.read;
  if (notification.kind === 'version_submitted') return state.versionInReview?.(notification) ?? false;
  if (notification.kind === 'reprocessing_awaiting_confirmation') return state.executionAwaiting?.(notification) ?? true;
  return true;
}

/**
 * The page the simulation answers: the whole list, or, with `needs_action=true`, only the pending alerts (one page, so no
 * cursor). `unread_count` stays the one of the bell, as in the contract.
 */
export function notificationPage(list: NotificationList, url: URL, state: NeedsActionState = {}): NotificationList {
  if (url.searchParams.get('needs_action') !== 'true') return list;
  return { ...list, items: list.items.filter((notification) => isPending(notification, state)), next_cursor: null };
}
