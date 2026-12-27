// The versions of the two workflows of the epic 13 simulation (dependencies-simulation.ts): the v1 of each, published; the v2
// of the origin (published by "someone else", `publishOriginV2`), which B sees as newer; and the v2 of B, sent for review,
// approved and published by the person, with the definition that was sent.
import { EXAMPLES, type Schemas } from './contract';
import { CLOSING_ID, ORIGIN_ID } from './dependencies-simulation-runs';

const ANA = { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', name: 'Ana Souza' };
const AT = '2026-03-02T13:40:00Z';
const PUBLISHED_AT = '2026-03-01T13:00:00Z';

export interface VersionEntry {
  version: Schemas['WorkflowVersion'];
  definition: Schemas['WorkflowDefinition'];
}

export class DependencyVersions {
  private readonly entries = new Map<string, VersionEntry[]>();

  constructor(
    private readonly names: (id: string) => string,
    initial: Record<string, Schemas['WorkflowDefinition']>,
  ) {
    for (const [id, definition] of Object.entries(initial)) this.entries.set(id, [{ version: this.first(id), definition }]);
  }

  private base(id: string, number: number, message: string): Schemas['WorkflowVersion'] {
    return {
      workflow_id: id,
      workflow: { id, name: this.names(id) },
      number,
      status: 'published',
      message,
      draft_revision: 4,
      base_version: number === 1 ? null : number - 1,
      submitted_by: ANA,
      submitted_at: '2026-03-01T12:00:00Z',
      decision: { kind: 'approved', by: ANA, at: '2026-03-01T12:30:00Z', reason: null },
      published_by: ANA,
      published_at: PUBLISHED_AT,
      superseded_by: null,
      superseded_at: null,
      test_run: { ran_at: '2026-03-01T12:00:00Z', total: 0, passed: 0, failed: 0, invalid: 0 },
      test_changes: { total: 0, client_expected_changed: 0 },
    };
  }

  private first(id: string): Schemas['WorkflowVersion'] {
    return this.base(id, 1, 'Primeira versão');
  }

  list(id: string): VersionEntry[] {
    return this.entries.get(id) ?? [];
  }

  find(id: string, number: number): VersionEntry | undefined {
    return this.list(id).find((entry) => entry.version.number === number);
  }

  published(id: string): VersionEntry {
    return [...this.list(id)].reverse().find((entry) => entry.version.status === 'published') ?? this.list(id)[0]!;
  }

  open(id: string): VersionEntry | undefined {
    return this.list(id).find((entry) => entry.version.status === 'in_review' || entry.version.status === 'approved');
  }

  private supersede(id: string, by: number): void {
    for (const entry of this.list(id)) {
      if (entry.version.status === 'published') entry.version = { ...entry.version, status: 'superseded', superseded_by: by, superseded_at: AT };
    }
  }

  /** "Someone published the v2 of the origin": B keeps the v1 it pins. */
  publishOriginV2(definition: Schemas['WorkflowDefinition']): void {
    this.supersede(ORIGIN_ID, 2);
    this.entries.get(ORIGIN_ID)!.push({ version: { ...this.base(ORIGIN_ID, 2, 'Multiplicador de PE em 1,25'), published_at: AT }, definition });
  }

  submit(id: string, message: string, definition: Schemas['WorkflowDefinition'], revision: number): Schemas['WorkflowVersion'] {
    const number = this.list(id).length + 1;
    const version: Schemas['WorkflowVersion'] = {
      ...this.base(id, number, message),
      status: 'in_review',
      draft_revision: revision,
      base_version: this.published(id).version.number,
      decision: null,
      published_by: null,
      published_at: null,
    };
    this.entries.get(id)!.push({ version, definition: structuredClone(definition) });
    return version;
  }

  approve(id: string, number: number): Schemas['WorkflowVersion'] | undefined {
    const entry = this.find(id, number);
    if (!entry) return undefined;
    entry.version = { ...entry.version, status: 'approved', decision: { kind: 'approved', by: ANA, at: AT, reason: null } };
    return entry.version;
  }

  publish(id: string, number: number): Schemas['WorkflowVersion'] | undefined {
    const entry = this.find(id, number);
    if (!entry) return undefined;
    this.supersede(id, number);
    entry.version = { ...entry.version, status: 'published', published_by: ANA, published_at: AT };
    return entry.version;
  }

  /** The diff of the saved draft against the published version, for the dialog of "Enviar para revisão". */
  draftDiff(id: string, number: number, revision: number): Schemas['DescriptionDiff'] {
    const example = this.diff(id, number + 1);
    return { ...example, from: { kind: 'version', revision: 4, version: number }, to: { kind: 'draft', revision, version: null } };
  }

  /** The diff of the v2 of B against its v1: the sentence of the dependency (the contract's example). */
  diff(id: string, number: number): Schemas['DescriptionDiff'] {
    const example = EXAMPLES.DescriptionDiffDependencyVersion as Schemas['DescriptionDiff'];
    return id === CLOSING_ID
      ? { ...example, from: { kind: 'version', revision: 4, version: number - 1 }, to: { kind: 'version', revision: 6, version: number } }
      : { ...example, changes: [] };
  }
}
