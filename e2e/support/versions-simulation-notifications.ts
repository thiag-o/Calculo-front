// Epic 10/11 simulated API: the bell (`GET /v1/notifications`), the alerts of the flow before the contract's example ones.
import { EXAMPLES, type Schemas } from './contract';
import { notificationPage } from './needs-action';
import type { Notification } from './versions-simulation-model';
import { iso } from './versions-simulation-http';
import { SimulationLifecycle } from './versions-simulation-lifecycle';

/** Distance between the contract's example alerts, counted back from the clock of the simulation. */
const EXAMPLE_ALERT_SPACING_MS = 45 * 60 * 1000;

export class SimulationNotifications extends SimulationLifecycle {
  /**
   * The bell: the alerts the flow made, then the contract's example ones (the version returned, the delivery that stalled…).
   * With `needs_action=true`, only the pending ones: a `version_submitted` while its version is in review here, for who approves.
   */
  protected notifications(url: URL, approves: boolean): Schemas['NotificationList'] {
    for (const stored of this.executions) this.expire(stored);
    const examples = structuredClone(EXAMPLES.NotificationListVersions) as unknown as Schemas['NotificationList'];
    // The contract's examples have dates written in the contract; their relative time ("há 3 h") would depend on the clock
    // of the test. They are placed at a fixed distance before the clock of the simulation, in the same order (F224).
    // To the minute: the sub-minute drift of a frozen clock does not change the "há N min" of the page.
    const exampleBase = Math.floor(this.now() / 60_000) * 60_000;
    const exampleItems = [...examples.items]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((item, index) => ({ ...item, created_at: iso(exampleBase - (index + 1) * EXAMPLE_ALERT_SPACING_MS) }));
    const items = [...this.alerts, ...exampleItems];
    const versionInReview = (alert: Notification) =>
      approves &&
      this.workflows.some(
        (workflow) =>
          workflow.id === alert.workflow.id &&
          workflow.versions.some((each) => each.body.number === alert.version_number && each.body.status === 'in_review'),
      );
    // A reprocessing of this simulation waits while it is `awaiting_confirmation`; one of the examples (not here) counts as waiting.
    const executionAwaiting = (alert: Notification) => {
      const found = this.executions.find((each) => each.body.id === alert.execution?.id);
      return found ? found.body.status === 'awaiting_confirmation' : true;
    };
    return notificationPage({ ...examples, items, unread_count: items.filter((item) => !item.read).length }, url, { versionInReview, executionAwaiting });
  }
}
