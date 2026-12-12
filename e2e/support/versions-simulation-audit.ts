// Epic 10/11 simulated API: the alerts of the bell, the events of the configuration audit and `GET /v1/audit/configuration-events`.
import { randomUUID } from 'node:crypto';
import { EXAMPLES, type Schemas } from './contract';
import type { Notification, ConfigurationEvent, StoredWorkflow, StoredExecution, Caller, RouteResponse } from './versions-simulation-model';
import { json, iso } from './versions-simulation-http';
import { SimulationState } from './versions-simulation-state';

export class SimulationAudit extends SimulationState {
  protected alert(workflow: StoredWorkflow, kind: Notification['kind'], title: string, detail: string, versionNumber: number): void {
    // A new alert is always newer than the last one, even within the same millisecond.
    const last = this.alerts[0]?.created_at;
    this.alerts.unshift({
      id: randomUUID(),
      kind,
      title,
      detail,
      created_at: iso(Math.max(this.now(), last ? Date.parse(last) + 1 : 0)),
      read: false,
      workflow: { id: workflow.id, name: workflow.name },
      execution: null,
      schedule: null,
      version_number: versionNumber,
    });
  }

  /** An alert of an execution (epic 11): the reprocessing waiting for the confirmation, or the one that expired. */
  protected executionAlert(workflow: StoredWorkflow, executionId: string, kind: Notification['kind'], title: string, detail: string): void {
    const last = this.alerts[0]?.created_at;
    this.alerts.unshift({
      id: randomUUID(),
      kind,
      title,
      detail,
      created_at: iso(Math.max(this.now(), last ? Date.parse(last) + 1 : 0)),
      read: false,
      workflow: { id: workflow.id, name: workflow.name },
      execution: { id: executionId },
      schedule: null,
      version_number: null,
    });
  }

  protected event(workflow: StoredWorkflow, type: ConfigurationEvent['type'], caller: Caller, before: Record<string, unknown> | null, after: Record<string, unknown> | null): void {
    this.writeEvent({ type, entity: 'workflow', entity_id: workflow.id, entity_label: null }, caller, { before, after });
  }

  /** The event of an execution (E11-4, E11-7): entity `execution`, the id of the execution, only the `after` of the contract. */
  protected executionEvent(execution: StoredExecution, type: ConfigurationEvent['type'], caller: Caller, after: Record<string, unknown>): void {
    this.writeEvent({ type, entity: 'execution', entity_id: execution.body.id, entity_label: null }, caller, { before: null, after });
  }

  protected writeEvent(target: Pick<ConfigurationEvent, 'type' | 'entity' | 'entity_id' | 'entity_label'>, caller: Caller, detail: { before: Record<string, unknown> | null; after: Record<string, unknown> | null }): void {
    // Newest first, even within the same millisecond: the list of the audit is ordered by the instant.
    const last = this.events[0]?.occurred_at;
    this.events.unshift({
      id: randomUUID(),
      occurred_at: iso(Math.max(this.now(), last ? Date.parse(last) + 1 : 0)),
      ...target,
      user: caller.user,
      detail,
    } as ConfigurationEvent);
  }

  protected auditEvents(url: URL): RouteResponse {
    const types = url.searchParams.getAll('type');
    const entities = url.searchParams.getAll('entity');
    const entityId = url.searchParams.get('entity_id');
    const seeded = structuredClone(EXAMPLES.ConfigurationEventList.items) as unknown as ConfigurationEvent[];
    const items = [...this.events, ...seeded]
      .filter((event) => (types.length === 0 ? event.type !== 'workflow_draft_saved' : types.includes(event.type)))
      .filter((event) => entities.length === 0 || entities.includes(event.entity))
      .filter((event) => entityId === null || event.entity_id === entityId);
    return json(200, { items, next_cursor: null } satisfies Schemas['ConfigurationEventList']);
  }
}
