// Epic 10 simulated API: the versions (send for review, approve, return, publish), their diff and the list of the tenant.
import type { Request } from '@playwright/test';
import { EXAMPLES, type Schemas } from './contract';
import { diffOf } from './versions-campaign';
import { runTestsOn } from './versions-simulation-test-runs';
import { type TestCase, type Version, type TestChange, type StoredVersion, type StoredWorkflow, type Caller, type RouteResponse, versionTarget, draftTarget } from './versions-simulation-model';
import { json, problem, readJson, iso } from './versions-simulation-http';
import { SimulationTests } from './versions-simulation-tests';

export class SimulationVersions extends SimulationTests {
  protected submit(workflow: StoredWorkflow, request: Request, caller: Caller): RouteResponse {
    const body = readJson(request);
    if (typeof body?.revision !== 'number' || typeof body.message !== 'string' || body.message.trim() === '' || body.message.length > 200) return problem(EXAMPLES.InvalidData);
    if (body.revision !== workflow.draft.revision) return problem({ ...EXAMPLES.DraftConflict, current_revision: workflow.draft.revision });
    const open = this.open(workflow);
    if (open) {
      return problem({
        ...EXAMPLES.VersionOpen,
        detail: `A versão ${String(open.body.number)} ainda está em revisão (ou aprovada sem publicar). Decida-a antes de enviar outra.`,
        open_version: { number: open.body.number, status: open.body.status === 'approved' ? 'approved' : 'in_review' },
      });
    }
    if (workflow.draft.analysis.problems.length > 0) return problem(EXAMPLES.VersionDraftHasProblems);
    const run = runTestsOn(workflow.tests, workflow.draft.definition, draftTarget(workflow), iso(this.now()), true);
    if (run.summary.failed + run.summary.invalid > 0) {
      return problem({
        ...EXAMPLES.TestCasesFailing,
        test_run: { ...run.summary, failing_test_case_ids: run.results.filter((result) => result.outcome !== 'passed').map((result) => result.test_case_id) },
      });
    }
    const base = this.published(workflow)?.body ?? null;
    const at = iso(this.now());
    const number = Math.max(0, ...workflow.versions.map((stored) => stored.body.number)) + 1;
    const created: Version = {
      ...(structuredClone(EXAMPLES.WorkflowVersionInReview) as unknown as Version),
      workflow_id: workflow.id,
      workflow: { id: workflow.id, name: workflow.name },
      number,
      status: 'in_review',
      message: body.message.trim(),
      draft_revision: workflow.draft.revision,
      base_version: base?.number ?? null,
      submitted_by: caller.user,
      submitted_at: at,
      decision: null,
      published_by: null,
      published_at: null,
      superseded_by: null,
      superseded_at: null,
      test_run: { ran_at: at, ...run.summary },
      test_changes: this.testChangesSince(workflow, base),
    };
    workflow.versions.push({
      body: created,
      definition: structuredClone(workflow.draft.definition),
      tests: structuredClone(workflow.tests),
      run: { ...run, target: { kind: 'version', revision: workflow.draft.revision, version: number } },
    });
    this.alert(workflow, 'version_submitted', 'Versão para revisão', `Versão ${String(number)} de ${workflow.name} enviada para revisão por ${caller.user.name}.`, number);
    const changes = diffOf(base ? { definition: this.published(workflow)!.definition, target: versionTarget(base) } : null, { definition: workflow.draft.definition, target: draftTarget(workflow) }, []).changes.length;
    this.event(workflow, 'workflow_version_submitted', caller, null, {
      tests: { total: run.summary.total, passed: run.summary.passed },
      number,
      changes,
      message: created.message,
      base_version: created.base_version,
      draft_revision: created.draft_revision,
    });
    return json(201, created);
  }

  /** The changes to the tests since the version the new one is based on was published: what the reviewer must look at. */
  protected testChangesSince(workflow: StoredWorkflow, base: Version | null): NonNullable<Version['test_changes']> {
    const since = base?.published_at ?? '';
    const made = workflow.changes.filter((change) => change.at > since && change.kind !== 'imported');
    const client = made.filter((change) => change.expected_changed && this.originOf(workflow, change) === 'client').length;
    return { total: made.length, client_expected_changed: client };
  }

  protected originOf(workflow: StoredWorkflow, change: TestChange): TestCase['origin'] {
    return workflow.origins.get(change.id) ?? 'configurator';
  }

  protected approve(workflow: StoredWorkflow, stored: StoredVersion, caller: Caller): RouteResponse {
    if (stored.body.status !== 'in_review') return problem(EXAMPLES.VersionNotInReview);
    const run = this.versionRun(stored, true);
    if (run.summary.failed + run.summary.invalid > 0) return problem(EXAMPLES.TestCasesFailingApproval);
    const at = iso(this.now());
    stored.run = run;
    stored.body = { ...stored.body, status: 'approved', decision: { kind: 'approved', by: caller.user, at, reason: null }, test_run: { ran_at: at, ...run.summary } };
    this.event(workflow, 'workflow_version_approved', caller, { number: stored.body.number, status: 'in_review' }, {
      number: stored.body.number,
      status: 'approved',
      tests: { total: run.summary.total, passed: run.summary.passed },
    });
    return json(200, stored.body);
  }

  protected giveBack(workflow: StoredWorkflow, stored: StoredVersion, request: Request, caller: Caller): RouteResponse {
    const reason = readJson(request)?.reason;
    if (typeof reason !== 'string' || reason.trim() === '' || reason.length > 500) return problem(EXAMPLES.InvalidData);
    if (stored.body.status !== 'in_review') return problem(EXAMPLES.VersionNotInReview);
    stored.body = { ...stored.body, status: 'returned', decision: { kind: 'returned', by: caller.user, at: iso(this.now()), reason: reason.trim() } };
    this.alert(workflow, 'version_returned', 'Versão devolvida', `A versão ${String(stored.body.number)} de ${workflow.name} foi devolvida: ${reason.trim()}`, stored.body.number);
    this.event(workflow, 'workflow_version_returned', caller, { number: stored.body.number, status: 'in_review' }, { number: stored.body.number, status: 'returned', reason: reason.trim() });
    return json(200, stored.body);
  }

  protected publish(workflow: StoredWorkflow, stored: StoredVersion, caller: Caller): RouteResponse {
    if (stored.body.status !== 'approved') return problem(EXAMPLES.VersionNotApproved);
    const at = iso(this.now());
    const previous = this.published(workflow);
    if (previous) previous.body = { ...previous.body, status: 'superseded', superseded_by: stored.body.number, superseded_at: at };
    stored.body = { ...stored.body, status: 'published', published_by: caller.user, published_at: at };
    this.event(workflow, 'workflow_version_published', caller, { published: previous?.body.number ?? null }, { published: stored.body.number });
    return json(200, stored.body);
  }

  protected versionDiff(workflow: StoredWorkflow, stored: StoredVersion): Schemas['DescriptionDiff'] {
    const base = stored.body.base_version === null ? undefined : workflow.versions.find((each) => each.body.number === stored.body.base_version);
    return diffOf(
      base ? { definition: base.definition, target: versionTarget(base.body) } : null,
      { definition: stored.definition, target: versionTarget(stored.body) },
      this.testDiff(workflow, base?.body.published_at ?? '', stored.body.submitted_at),
    );
  }

  protected draftDiff(workflow: StoredWorkflow): Schemas['DescriptionDiff'] {
    const base = this.published(workflow);
    return diffOf(
      base ? { definition: base.definition, target: versionTarget(base.body) } : null,
      { definition: workflow.draft.definition, target: draftTarget(workflow) },
      this.testDiff(workflow, base?.body.published_at ?? '', iso(this.now())),
    );
  }

  /** The tests that changed after `since` (the publication of the base) up to `until`, the client ones with a new expected output highlighted. */
  protected testDiff(workflow: StoredWorkflow, since: string, until: string): Schemas['DescriptionDiff']['tests'] {
    return workflow.changes
      .filter((change) => change.at > since && change.at <= until && change.kind !== 'imported')
      .map((change) => {
        const origin = this.originOf(workflow, change);
        const test = change.after ?? change.before;
        const kind: Schemas['DiffTestChange']['change'] =
          change.kind === 'deleted' ? 'removed' : change.kind === 'updated' ? (change.expected_changed ? 'expected_changed' : change.before?.name !== change.after?.name ? 'renamed' : 'inputs_changed') : 'added';
        return {
          test_case_id: change.test_case_id,
          name: test?.name ?? '',
          origin,
          change: kind,
          highlighted: origin === 'client' && change.expected_changed,
          justification: change.justification,
          by: change.by,
          at: change.at,
        };
      });
  }

  protected tenantVersions(url: URL): RouteResponse {
    const wanted = url.searchParams.getAll('status');
    const items = this.workflows
      .flatMap((workflow) => this.versionsOf(workflow))
      .filter((each) => wanted.length === 0 || wanted.includes(each.status))
      .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));
    return json(200, { items, next_cursor: null } satisfies Schemas['WorkflowVersionList']);
  }
}
