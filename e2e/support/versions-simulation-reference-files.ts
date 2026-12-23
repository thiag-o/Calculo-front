// Epic 10 simulated API: the reference files of a workflow and "Simular" with one, on the draft or on a version.
import { createHash, randomUUID } from 'node:crypto';
import type { Request } from '@playwright/test';
import { readReferenceFile, resolveRun } from '../epic-7/support/engine';
import { EXAMPLES, type Schemas } from './contract';
import type { Definition, StoredReferenceFile, StoredWorkflow, Caller, RouteResponse } from './versions-simulation-model';
import { json, problem, readJson, readMultipartFile, iso } from './versions-simulation-http';
import { SimulationExecutions } from './versions-simulation-executions';

export class SimulationReferenceFiles extends SimulationExecutions {
  protected filesOf(workflow: StoredWorkflow): Schemas['ReferenceFile'][] {
    return [...workflow.files]
      .sort((a, b) => b.body.uploaded_at.localeCompare(a.body.uploaded_at))
      .map((file) => {
        const last = this.executions
          .filter((each) => each.body.reference_file?.id === file.body.id)
          .sort((a, b) => b.body.created_at.localeCompare(a.body.created_at))[0];
        return {
          ...file.body,
          last_comparison: last
            ? { execution_id: last.body.id, status: last.body.status, equal_percent: last.body.comparison?.equal_percent ?? null, finished_at: last.body.finished_at }
            : null,
        };
      });
  }

  protected upload(workflow: StoredWorkflow, request: Request, caller: Caller): RouteResponse {
    const part = readMultipartFile(request);
    if (!part || part.name === '' || part.name.length > 255) return problem({ ...EXAMPLES.InvalidData, fields: { file: 'Envie o arquivo no campo file, com um nome de até 255 caracteres.' } });
    const { definition, analysis } = workflow.draft;
    if (!definition.root.batch_source) return problem(EXAMPLES.ReferenceFileNoBatchSource);
    const read = readReferenceFile(part.content.toString('utf8'), definition, analysis);
    if ('errors' in read) return problem({ ...EXAMPLES.InvalidReferenceFile, fields: read.errors });
    const file: StoredReferenceFile = {
      read,
      body: {
        id: randomUUID(),
        workflow_id: workflow.id,
        name: part.name,
        size_bytes: part.content.length,
        sha256: createHash('sha256').update(part.content).digest('hex'),
        records: read.lines.length,
        key_columns: read.keyColumns,
        field_columns: read.fieldColumns,
        has_status: read.hasStatus,
        uploaded_by: caller.user,
        uploaded_at: iso(this.now()),
      },
    };
    workflow.files.push(file);
    return json(201, this.filesOf(workflow).find((each) => each.id === file.body.id));
  }

  protected deleteFile(workflow: StoredWorkflow, fileId: string): RouteResponse {
    const file = workflow.files.find((each) => each.body.id === fileId);
    if (!file) return problem(EXAMPLES.NotFound);
    workflow.files.splice(workflow.files.indexOf(file), 1);
    return { status: 204, contentType: 'application/json', body: undefined };
  }

  /** "Simular" with a reference file (E7-11), on the saved draft (`revision`) or on a version (`version`, E10-30). */
  protected simulate(workflow: StoredWorkflow, fileId: string, request: Request, caller: Caller): RouteResponse {
    const file = workflow.files.find((each) => each.body.id === fileId);
    if (!file) return problem(EXAMPLES.NotFound);
    const body = readJson(request);
    let definition: Definition;
    let revision: number;
    let versionNumber: number | null = null;
    if (typeof body?.version === 'number') {
      const stored = workflow.versions.find((each) => each.body.number === body.version);
      if (!stored) return problem(EXAMPLES.VersionNotFound);
      definition = stored.definition;
      revision = stored.body.draft_revision;
      versionNumber = stored.body.number;
    } else {
      if (typeof body?.revision !== 'number') return problem(EXAMPLES.InvalidData);
      if (body.revision !== workflow.draft.revision) return problem({ ...EXAMPLES.DraftConflict, current_revision: workflow.draft.revision });
      if (workflow.draft.analysis.problems.length > 0) return problem({ ...EXAMPLES.ExecutionDraftHasProblems, problems: workflow.draft.analysis.problems });
      definition = workflow.draft.definition;
      revision = workflow.draft.revision;
    }
    if (!definition.root.batch_source) return problem(EXAMPLES.ExecutionNoBatchSource);
    const resolved = resolveRun(definition.parameters ?? [], body?.parameters, new Date(this.now()));
    if (!resolved.ok) return problem(resolved.problem);
    const execution = this.run(workflow, definition, resolved.values, caller, { mode: 'simulation', revision, version: versionNumber, file });
    return json(202, this.born(execution));
  }
}
