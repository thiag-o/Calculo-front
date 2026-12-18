// What the simulated API of the epic 11 needs besides the batch of the versions simulation (versions-simulation.ts): the
// deliveries kept per key (revision and values), the diff of a new run against them, the pages of that diff and the
// dismissals. Pure functions over the records the epic 7 engine calculates; the routes that use them are in
// versions-simulation.ts. The rules are the contract's (../backend/contracts/openapi.yaml): a key is `changed` or `equal` to
// what was delivered, `new` when nothing was delivered for it, `failed` when the new run failed (nothing is delivered for it)
// and `not_in_result` when it was delivered and the new run did not bring it back.
import type { BatchRecord } from '../epic-7/support/engine';
import type { Schemas } from './contract';

type Value = Schemas['Value'];
type DiffClass = Schemas['DiffClass'];
type DiffRecord = Schemas['DiffRecord'];
type DiffCounts = Schemas['DiffCounts'];
type Dismissal = Schemas['Dismissal'];

/** The records a diff page carries (the contract's page of the diff list). */
export const DIFF_PAGE = 50;

/** The days a reprocessing waits for the confirmation (the contract: 7 days). */
export const CONFIRMATION_DAYS = 7;

/** What was last delivered for a key (`workflow_id:result_key`): the revision of the CSV and the values of that run. */
export interface Delivery {
  revision: number;
  status: Schemas['UnitRunStatus'];
  outputs: Record<string, Value>;
  recordKey: Record<string, string | null>;
  executionId: string;
  workflowVersion: number | null;
  warnings: string;
}

/** The deliveries of the simulation, by `workflow_id:result_key`. */
export type Deliveries = Map<string, Delivery>;

/** The diff of a run, made once when the run ended: its rows, its counts and the revisions it was made against. */
export interface StoredDiff {
  rows: DiffRecord[];
  counts: DiffCounts;
  /** `result_key` → the revision delivered when the diff was made (the base of `409 reprocessing_outdated`). */
  seen: Map<string, number>;
  deliveredKeys: number;
  scopeHash: string;
}

export const deliveryId = (workflowId: string, resultKey: string): string => `${workflowId}:${resultKey}`;

/** The key of a record as the contract has it: a value that is null counts as empty. */
const keyOf = (record: Readonly<Record<string, string | null>>): Record<string, string> => Object.fromEntries(Object.entries(record).map(([name, value]) => [name, value ?? '']));

const isDelivered = (record: BatchRecord): boolean => record.resultKey !== null && (record.status === 'ok' || record.status === 'ok_with_warnings');

/** The outputs a record carries (what a delivery keeps). */
export function outputsOf(record: BatchRecord): Record<string, Value> {
  return { ...(record.trace?.outputs ?? {}) } as Record<string, Value>;
}

/** The names of the outputs whose value differs between two runs, in the order of the new one. */
function changedFields(before: Record<string, Value>, after: Record<string, Value>): string[] {
  const names = [...new Set([...Object.keys(after), ...Object.keys(before)])];
  return names.filter((name) => JSON.stringify(before[name] ?? null) !== JSON.stringify(after[name] ?? null));
}

function newSide(record: BatchRecord): NonNullable<DiffRecord['new']> {
  const error = record.status === 'error' ? (record.trace?.error ?? null) : null;
  return {
    outputs: outputsOf(record),
    status: record.status,
    warnings: record.trace?.warnings ?? [],
    error: error ? { node_id: error.node_id, path: error.path, code: error.code, message: error.message, values: error.values } : null,
  };
}

/**
 * The diff of `records` (the new run, in the order of the batch) against the deliveries of the workflow, over the keys of the
 * scope (`scope`: the `result_key`s the reprocessing was asked for, or the keys of the origin execution).
 */
export function executionDiffOf(workflowId: string, records: readonly BatchRecord[], scope: readonly BatchRecord[], deliveries: Deliveries, scopeHash: string): StoredDiff {
  const rows: DiffRecord[] = [];
  const seen = new Map<string, number>();
  const inResult = new Set<string>();
  for (const record of records) {
    if (record.resultKey === null) continue;
    inResult.add(record.resultKey);
    const delivered = deliveries.get(deliveryId(workflowId, record.resultKey));
    const old: DiffRecord['old'] = delivered ? { outputs: delivered.outputs, status: delivered.status } : null;
    if (delivered) seen.set(record.resultKey, delivered.revision);
    if (!isDelivered(record)) {
      rows.push({ result_key: record.resultKey, record_key: keyOf(record.recordKey), class: 'failed', delivered_revision: delivered?.revision ?? null, old, new: newSide(record), changed_fields: [], old_unavailable: null });
      continue;
    }
    const fields = delivered ? changedFields(delivered.outputs, outputsOf(record)) : [];
    const klass: DiffClass = !delivered ? 'new' : fields.length > 0 ? 'changed' : 'equal';
    rows.push({ result_key: record.resultKey, record_key: keyOf(record.recordKey), class: klass, delivered_revision: delivered?.revision ?? null, old, new: newSide(record), changed_fields: fields, old_unavailable: null });
  }
  for (const record of scope) {
    if (record.resultKey === null || inResult.has(record.resultKey)) continue;
    const delivered = deliveries.get(deliveryId(workflowId, record.resultKey));
    if (!delivered) continue;
    seen.set(record.resultKey, delivered.revision);
    rows.push({ result_key: record.resultKey, record_key: keyOf(delivered.recordKey), class: 'not_in_result', delivered_revision: delivered.revision, old: { outputs: delivered.outputs, status: delivered.status }, new: null, changed_fields: [], old_unavailable: null });
  }
  const counts: DiffCounts = { changed: 0, equal: 0, new: 0, not_in_result: 0, failed: 0 };
  for (const row of rows) counts[row.class] += 1;
  const deliveredKeys = scope.filter((record) => record.resultKey !== null && deliveries.has(deliveryId(workflowId, record.resultKey))).length;
  return { rows, counts, seen, deliveredKeys, scopeHash };
}

/** One page of the diff list, of the `classes` asked (none: all), from the cursor; `null` for a cursor not made here. */
export function diffPage(diff: StoredDiff, classes: readonly string[], cursor: string | null): Schemas['DiffRecordList'] | null {
  const offset = readOffset(cursor);
  if (offset === null) return null;
  const matching = diff.rows.filter((row) => classes.length === 0 || classes.includes(row.class));
  const next = offset + DIFF_PAGE < matching.length ? writeOffset(offset + DIFF_PAGE) : null;
  return { items: matching.slice(offset, offset + DIFF_PAGE), next_cursor: next };
}

/** Whether `value` is one of the classes of the contract. */
export const isDiffClass = (value: string): value is DiffClass => ['changed', 'equal', 'new', 'not_in_result', 'failed'].includes(value);

function writeOffset(offset: number): string {
  return Buffer.from(`d:${offset}`, 'utf8').toString('base64url');
}

function readOffset(cursor: string | null): number | null {
  if (cursor === null) return 0;
  const match = /^d:(\d+)$/.exec(Buffer.from(cursor, 'base64url').toString('utf8'));
  return match ? Number(match[1]) : null;
}

/** The dismissals of an execution, in the order they were made. */
export type Dismissals = Map<string, Dismissal>;

/** The parts of a `multipart/form-data` body that are files `files[<dataset_id>]`: the dataset id and the file name. */
export function readCorrectedFiles(contentType: string, body: Buffer | null): { datasetId: string; fileName: string; bytes: number; content: string }[] {
  const boundary = /boundary=(?:"([^"]+)"|([^;\s]+))/.exec(contentType);
  const mark = boundary?.[1] ?? boundary?.[2];
  if (!mark || !body) return [];
  const files: { datasetId: string; fileName: string; bytes: number; content: string }[] = [];
  for (const part of body.toString('latin1').split(`--${mark}`)) {
    const split = part.indexOf('\r\n\r\n');
    if (split < 0) continue;
    const headers = part.slice(0, split);
    const datasetId = /name="files\[([^\]]+)\]"/.exec(headers)?.[1];
    if (!datasetId) continue;
    // The part ends with the CRLF before the next boundary; the body was read as latin1, so each character is one byte.
    const content = Buffer.from(part.slice(split + 4, Math.max(split + 4, part.length - 2)), 'latin1').toString('utf8');
    files.push({ datasetId, fileName: /filename="([^"]*)"/.exec(headers)?.[1] ?? '', bytes: Math.max(0, part.length - split - 6), content });
  }
  return files;
}

/**
 * What the simulation reads of a corrected sheet (text with the header in the first line, comma separated; the real backend reads
 * an .xlsx): it refuses one that lacks a column the workflow asks for (`missing`), and it is `corrected` when no key repeats in
 * the `key` column, which is what makes the category of the retry find one row.
 */
export function readCorrectedSheet(content: string, required: readonly string[], key: string): { missing: string[] } | { corrected: boolean } {
  const [header = '', ...lines] = content.split(/\r?\n/).filter((line) => line.trim() !== '');
  const columns = header.split(',').map((name) => name.trim().toLowerCase());
  const missing = required.filter((name) => !columns.includes(name));
  if (missing.length > 0) return { missing };
  const at = columns.indexOf(key);
  const keys = lines.map((line) => (line.split(',')[at] ?? '').trim());
  return { corrected: new Set(keys).size === keys.length };
}
