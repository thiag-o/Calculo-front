// Epic 10/11 simulated API: the types of what the simulation stores and answers, shared by its modules (see versions-simulation.ts).
import type { BatchRecord, Comparison, ReadReferenceFile } from '../epic-7/support/engine';
import type { Schemas } from './contract';
import type { Dismissals, StoredDiff } from './reprocessing-simulation';

export type Definition = Schemas['WorkflowDefinition'];
export type UserRef = Schemas['UserRef'];
export type Analysis = Schemas['Analysis'];
export type TestCase = Schemas['TestCase'];
export type TestRun = Schemas['TestRun'];
export type Version = Schemas['WorkflowVersion'];
export type Execution = Schemas['Execution'];
export type Notification = Schemas['Notification'];
export type ConfigurationEvent = Schemas['ConfigurationEvent'];
export type TestChange = Schemas['TestCaseChange'];

/** How long the CSV of an execution stays available, in days. */
export const OUTPUT_DAYS = 7;

export interface StoredVersion {
  body: Version;
  /** The definition frozen when it was sent (a copy of the draft), and the tests as they were then. */
  definition: Definition;
  tests: TestCase[];
  /** The run recorded by the last decision (the one the screen reads), with its trace. */
  run: TestRun;
}

export interface StoredReferenceFile {
  body: Omit<Schemas['ReferenceFile'], 'last_comparison'>;
  read: ReadReferenceFile;
}

export interface StoredWorkflow {
  id: string;
  /** `function` is a workflow function (epic 12); a seeded workflow leaves it out and is a batch one. */
  kind?: Schemas['WorkflowKind'];
  name: string;
  objective: string | null;
  createdAt: number;
  createdBy: UserRef;
  updatedAt: number;
  updatedBy: UserRef;
  draft: { revision: number; definition: Definition; analysis: Analysis; updatedAt: number; updatedBy: UserRef };
  versions: StoredVersion[];
  tests: TestCase[];
  changes: TestChange[];
  /** The origin of the test of each change (the snapshot of a change has only the name and the line). */
  origins: Map<string, TestCase['origin']>;
  files: StoredReferenceFile[];
}

export interface StoredExecution {
  body: Execution;
  definition: Definition;
  records: BatchRecord[];
  comparison: Comparison | null;
  csv: string | null;
  /** The diff against the deliveries (a simulation or a reprocessing), made when the run ended. */
  diff: StoredDiff | null;
  /** The keys a reprocessing was asked for (`result_keys`); null: every key of the origin. */
  scope: readonly BatchRecord[];
  /** A confirmed reprocessing that is still `delivering`: the next read settles it. */
  settling: boolean;
  /**
   * A batch or a simulation that has not reached its end yet: the instant it was born and how many times it was read. `body` holds
   * the finished execution from the start; what the routes answer meanwhile is the projection of the phase (lifecycle module).
   */
  phases: { since: number; reads: number } | null;
  /** Takes back the deliveries of the run, for a cancel while it is still in its phases. */
  undeliver?: () => void;
  dismissals: Dismissals;
}

export interface Caller {
  permissions: ReadonlySet<string>;
  user: UserRef;
  tenantId: string;
}

export interface RouteResponse {
  status: number;
  contentType: 'application/json' | 'application/problem+json' | 'text/markdown' | 'text/csv';
  body: unknown;
  headers?: Record<string, string>;
}

/** A request the shell sent to the routes of this simulation (method, path and body), for the tests to check what went. */
export interface ReceivedCall {
  method: string;
  path: string;
  body: unknown;
}

export function versionTarget(version: Version): Schemas['DefinitionTarget'] {
  return { kind: 'version', revision: version.draft_revision, version: version.number };
}

export function draftTarget(workflow: StoredWorkflow): Schemas['DefinitionTarget'] {
  return { kind: 'draft', revision: workflow.draft.revision, version: null };
}
