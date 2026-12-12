// Epic 11 simulated API: **Ignorar** (dismiss failed records with a justification).
import type { Request } from '@playwright/test';
import type { BatchRecord } from '../epic-7/support/engine';
import { EXAMPLES, type Schemas } from './contract';
import type { StoredExecution, Caller, RouteResponse } from './versions-simulation-model';
import { json, problem, readJson, isObject, iso } from './versions-simulation-http';
import { SimulationFailureRetries } from './versions-simulation-failure-retries';

export class SimulationDismissals extends SimulationFailureRetries {
  /** **Ignorar** (E11-12): marks failed records as dismissed, with the justification; they leave the errors and the totals follow. */
  protected dismiss(stored: StoredExecution, request: Request, caller: Caller): RouteResponse {
    const { body } = stored;
    if (body.mode === 'simulation') return problem(EXAMPLES.ExecutionNotReprocessable);
    if (!this.isFinal(this.settled(stored).body)) return problem(EXAMPLES.ExecutionNotFinished);
    const input = readJson(request);
    const justification = typeof input?.justification === 'string' ? input.justification.trim() : '';
    if (justification === '') return problem({ ...EXAMPLES.InvalidData, fields: { justification: 'Escreva a justificativa.' } });
    const group = input?.error_group;
    let targets: BatchRecord[];
    if (Array.isArray(input?.result_keys)) {
      const keys = input.result_keys as string[];
      const found = keys.map((key) => stored.records.find((record) => record.resultKey === key));
      const unknown = keys.filter((_, index) => !found[index]);
      if (unknown.length > 0) return problem({ ...EXAMPLES.UnknownRecords, result_keys: unknown });
      const notFailed = found.filter((record) => record!.status !== 'error' || stored.dismissals.has(record!.resultKey!));
      if (notFailed.length > 0) return problem({ ...EXAMPLES.RecordNotFailed, result_keys: notFailed.map((record) => record!.resultKey!) });
      targets = found as BatchRecord[];
    } else if (isObject(group)) {
      targets = stored.records.filter((record) => record.status === 'error' && record.resultKey !== null && !stored.dismissals.has(record.resultKey) && record.errorCode === group.code && record.errorNodeId === (group.node_id ?? null));
    } else {
      return problem(EXAMPLES.InvalidData);
    }
    // A group with no record left to dismiss: `409 record_not_failed` with no key, and nothing is written, not even the event
    // (dismissals.py, `_keys_of_group`).
    if (isObject(group) && !Array.isArray(input?.result_keys) && targets.length === 0) return problem({ ...EXAMPLES.RecordNotFailed, result_keys: [] });
    const at = iso(this.now());
    for (const record of targets) {
      stored.dismissals.set(record.resultKey!, { result_key: record.resultKey!, record_key: Object.fromEntries(Object.entries(record.recordKey).map(([name, value]) => [name, value ?? ''])), justification, dismissed_by: caller.user, dismissed_at: at });
    }
    body.totals = { ...body.totals, error: body.totals.error - targets.length, dismissed: body.totals.dismissed + targets.length };
    body.error_groups = body.error_groups
      .map((each) => ({ ...each, count: each.count - targets.filter((record) => record.errorCode === each.code && record.errorNodeId === each.node_id).length }))
      .filter((each) => each.count > 0);
    if (body.totals.error === 0 && body.status === 'completed_with_errors') body.status = 'completed';
    this.executionEvent(stored, 'execution_records_dismissed', caller, { count: targets.length, justification, error_group: isObject(group) && !Array.isArray(input?.result_keys) ? { node_id: group.node_id ?? null, code: group.code } : null });
    return json(200, { dismissed: targets.length, totals: body.totals } satisfies Schemas['DismissalResult']);
  }
}
