// Epic 10/11 simulated API: the CSV of the contract (RFC 4180) a batch or a confirmed reprocessing delivers.
import type { Schemas } from './contract';
import type { Delivery } from './reprocessing-simulation';
import type { Definition, Execution } from './versions-simulation-model';

function csvValue(value: Schemas['Value']): string {
  if (value === null) return '';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/** The CSV of the contract: RFC 4180, `\r\n`, with the `run_id` and the `workflow_version` of the execution in every line. */
export function csvOf(definition: Definition, run: Pick<Execution, 'id' | 'workflow_version'>, rows: readonly { resultKey: string; delivery: Delivery }[]): string {
  const keys = definition.root.batch_source?.key ?? [];
  const fields = definition.root.output.fields.map((field) => field.name);
  const lines = [['result_key', 'revision', 'run_id', 'workflow_version', 'status', ...keys, ...fields, '_warnings']];
  for (const { resultKey, delivery } of rows) {
    lines.push([
      resultKey,
      String(delivery.revision),
      run.id,
      String(run.workflow_version ?? ''),
      delivery.status,
      ...keys.map((name) => delivery.recordKey[name] ?? ''),
      ...fields.map((name) => csvValue(delivery.outputs[name] ?? null)),
      delivery.warnings,
    ]);
  }
  return lines.map((line) => line.map(csvField).join(',')).join('\r\n') + '\r\n';
}

function csvField(text: string): string {
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
