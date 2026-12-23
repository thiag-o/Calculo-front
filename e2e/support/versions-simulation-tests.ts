// Epic 10 simulated API: the tests of a workflow (create, update, delete, history, import, proposal) and the runs of the tests.
import { createHash, randomUUID } from 'node:crypto';
import type { Request } from '@playwright/test';
import { resolveRun } from '../epic-7/support/engine';
import { EXAMPLES, type Schemas } from './contract';
import { expectedOf } from './versions-campaign';
import { runTestsOn } from './versions-simulation-test-runs';
import { type TestCase, type TestRun, type ConfigurationEvent, type TestChange, type StoredVersion, type StoredWorkflow, type Caller, type RouteResponse, versionTarget, draftTarget } from './versions-simulation-model';
import { json, problem, readJson, readMultipartFile, isObject, iso } from './versions-simulation-http';
import { analysisOf, unitRunOf } from './versions-simulation-engine';
import { SimulationWorkflows } from './versions-simulation-workflows';

/** The input types of the campaign a test line may give (for the problems of a line of the import file). */
const INPUT_TYPES: Readonly<Record<string, 'number' | 'text'>> = {
  valor_item: 'number',
  quantidade: 'number',
  fator: 'number',
  teto_pontos_item: 'number',
  uf: 'text',
  categoria: 'text',
  cod_produto: 'text',
};

export class SimulationTests extends SimulationWorkflows {
  protected draftTestRun(workflow: StoredWorkflow, request: Request): RouteResponse {
    const revision = readJson(request)?.revision;
    if (typeof revision !== 'number') return problem(EXAMPLES.InvalidData);
    if (revision !== workflow.draft.revision) return problem({ ...EXAMPLES.DraftConflict, current_revision: workflow.draft.revision });
    // The back refuses to run the tests over a draft with problems: `409 draft_has_problems`, with the problems.
    const { problems } = analysisOf(workflow.draft.definition, this.world());
    if (problems.length > 0) return problem({ ...EXAMPLES.SourceRemovedFromCatalog, detail: 'Corrija os problemas do rascunho e tente de novo.', problems });
    return json(200, runTestsOn(workflow.tests, workflow.draft.definition, draftTarget(workflow), iso(this.now()), true));
  }

  protected versionRun(stored: StoredVersion, withTrace: boolean): TestRun {
    return runTestsOn(stored.tests, stored.definition, versionTarget(stored.body), iso(this.now()), withTrace);
  }

  protected mayEdit(test: TestCase, caller: Caller): RouteResponse | null {
    const permission = test.origin === 'client' ? 'client_test_cases.edit' : 'test_cases.edit';
    if (caller.permissions.has(permission)) return null;
    return problem(test.origin === 'client' ? EXAMPLES.NoPermissionClientTestCase : EXAMPLES.NoPermission);
  }

  protected newTest(workflow: StoredWorkflow, name: string, line: string, origin: TestCase['origin'], sourceFile: TestCase['source_file'], caller: Caller): TestCase {
    const at = iso(this.now());
    return {
      id: randomUUID(),
      workflow_id: workflow.id,
      name,
      origin,
      line,
      source_file: sourceFile,
      revision: 1,
      created_by: caller.user,
      created_at: at,
      updated_by: caller.user,
      updated_at: at,
    };
  }

  protected nameTaken(workflow: StoredWorkflow, name: string): boolean {
    return workflow.tests.some((test) => test.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'));
  }

  protected createTest(workflow: StoredWorkflow, request: Request, caller: Caller): RouteResponse {
    const body = readJson(request);
    if (typeof body?.name !== 'string' || body.name.trim() === '' || typeof body.line !== 'string' || !body.line.includes('=>')) return problem(EXAMPLES.InvalidData);
    const name = body.name.trim();
    if (this.nameTaken(workflow, name)) return problem(EXAMPLES.TestCaseNameTaken);
    const created = this.newTest(workflow, name, body.line, 'configurator', null, caller);
    workflow.tests.push(created);
    workflow.tests.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    this.track(workflow, created, 'created', null, caller, false, null, 'workflow_test_case_created');
    return json(201, created);
  }

  protected updateTest(workflow: StoredWorkflow, testId: string, request: Request, caller: Caller): RouteResponse {
    const test = workflow.tests.find((each) => each.id === testId);
    if (!test) return problem(EXAMPLES.TestCaseNotFound);
    const refused = this.mayEdit(test, caller);
    if (refused) return refused;
    const body = readJson(request);
    if (typeof body?.expected_revision !== 'number' || typeof body.name !== 'string' || typeof body.line !== 'string' || !body.line.includes('=>')) return problem(EXAMPLES.InvalidData);
    if (body.expected_revision !== test.revision) return problem(EXAMPLES.TestCaseConflict);
    const before = structuredClone(test);
    const changed = !sameOutputs(before.line, body.line);
    const justification = typeof body.justification === 'string' && body.justification.trim() !== '' ? body.justification.trim() : null;
    if (changed && justification === null) return problem(EXAMPLES.JustificationRequired);
    test.name = body.name.trim();
    test.line = body.line;
    test.revision += 1;
    test.updated_by = caller.user;
    test.updated_at = iso(this.now());
    this.track(workflow, test, 'updated', before, caller, changed, changed ? justification : null, 'workflow_test_case_updated');
    return json(200, test);
  }

  protected deleteTest(workflow: StoredWorkflow, testId: string, request: Request, caller: Caller): RouteResponse {
    const test = workflow.tests.find((each) => each.id === testId);
    if (!test) return problem(EXAMPLES.TestCaseNotFound);
    const refused = this.mayEdit(test, caller);
    if (refused) return refused;
    const justification = readJson(request)?.justification;
    if (typeof justification !== 'string' || justification.trim() === '') return problem(EXAMPLES.JustificationRequired);
    workflow.tests = workflow.tests.filter((each) => each.id !== testId);
    this.track(workflow, test, 'deleted', test, caller, false, justification.trim(), 'workflow_test_case_deleted');
    return { status: 204, contentType: 'application/json', body: undefined };
  }

  /**
   * `POST …/test-cases/imports` (E10-9): one test per line (`teste "nome" <entradas> => <saídas>`, the empty lines and the ones
   * starting with `#` ignored), all or nothing. Every line with a problem is listed (`422 invalid_test_file`) and nothing is
   * saved; otherwise every test is born `client`, with the name and the SHA-256 of the file.
   */
  protected importTests(workflow: StoredWorkflow, request: Request, caller: Caller): RouteResponse {
    const part = readMultipartFile(request);
    if (!part || part.name === '') return problem({ ...EXAMPLES.InvalidData, fields: { file: 'Envie o arquivo no campo file.' } });
    const text = part.content.toString('utf8').replace(/^﻿/, '');
    const errors: Schemas['TestFileError'][] = [];
    const parsed: { name: string; line: string }[] = [];
    text.split(/\r?\n/).forEach((raw, index) => {
      const number = index + 1;
      const content = raw.trim();
      if (content === '' || content.startsWith('#')) return;
      const match = /^teste\s+"([^"]+)"\s+(.+)$/.exec(content);
      if (!match || !match[2]!.includes('=>')) {
        errors.push({ line: number, problems: null, message: 'A linha não está no formato teste "nome" entradas => saídas.' });
        return;
      }
      const name = match[1]!.trim();
      const line = match[2]!.trim();
      const repeated = parsed.find((each) => each.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'));
      if (repeated) {
        errors.push({ line: number, problems: null, message: `O nome ${name} já aparece em outra linha do arquivo.` });
        return;
      }
      if (this.nameTaken(workflow, name)) {
        errors.push({ line: number, problems: null, message: `Já existe um teste com o nome ${name}.` });
        return;
      }
      const problems = lineProblems(line);
      if (problems.length > 0) {
        errors.push({ line: number, problems, message: null });
        return;
      }
      parsed.push({ name, line });
    });
    if (errors.length > 0) return problem({ ...EXAMPLES.InvalidTestFile, errors: errors.slice(0, 100) });
    const sourceFile = { name: part.name, sha256: createHash('sha256').update(part.content).digest('hex') };
    const items = parsed.map(({ name, line }) => this.newTest(workflow, name, line, 'client', sourceFile, caller));
    for (const test of items) {
      workflow.tests.push(test);
      this.track(workflow, test, 'imported', null, caller, false, null, null);
    }
    workflow.tests.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    this.event(workflow, 'workflow_test_cases_imported', caller, null, { count: items.length, file_name: sourceFile.name, sha256: sourceFile.sha256 });
    return json(201, { items, source_file: sourceFile } satisfies Schemas['TestCaseImport']);
  }

  /**
   * `POST …/test-cases/proposals` (E10-11): the line of a test from a real record, nothing saved. From the "Calcular" of the
   * draft (`draft_record`) or from the stored trace of an execution (`execution_record`): the inputs the record read and,
   * after the `=>`, every output as it came out.
   */
  protected propose(workflow: StoredWorkflow, request: Request, can: (...permissions: string[]) => boolean): RouteResponse {
    const source = readJson(request)?.source;
    if (!isObject(source)) return problem(EXAMPLES.InvalidData);
    let trace: Schemas['UnitRunTrace'] | null = null;
    if (source.kind === 'draft_record') {
      if (!can('workflows.edit', 'simulations.run')) return problem(EXAMPLES.NoPermission);
      if (source.revision !== workflow.draft.revision) return problem({ ...EXAMPLES.DraftConflict, current_revision: workflow.draft.revision });
      if (!isObject(source.record_key)) return problem(EXAMPLES.InvalidData);
      const { definition } = workflow.draft;
      const resolved = resolveRun(definition.parameters ?? [], source.parameters, new Date(this.now()));
      if (!resolved.ok) return problem(resolved.problem);
      trace = unitRunOf(definition, resolved.values, source.record_key);
      if (!trace) return problem(EXAMPLES.RecordNotFound);
    } else if (source.kind === 'execution_record') {
      if (!can('traces.view')) return problem(EXAMPLES.NoPermission);
      const execution = this.executions.find((each) => each.body.id === source.execution_id && each.body.workflow_id === workflow.id);
      if (!execution) return problem(EXAMPLES.NotFound);
      trace = execution.records.find((record) => record.resultKey === source.result_key)?.trace ?? null;
      if (!trace) return problem(EXAMPLES.ExecutionRecordNotFound);
    } else {
      return problem(EXAMPLES.InvalidData);
    }
    if (trace.status !== 'ok' && trace.status !== 'ok_with_warnings') return problem(EXAMPLES.RecordNotOk);
    return json(200, proposalOf(trace));
  }

  /** Writes the change to the history of the test and, unless it is part of an import, the event to the configuration audit. */
  protected track(
    workflow: StoredWorkflow,
    test: TestCase,
    kind: TestChange['kind'],
    before: TestCase | null,
    caller: Caller,
    expectedChanged: boolean,
    justification: string | null,
    type: ConfigurationEvent['type'] | null,
  ): void {
    const at = iso(this.now());
    const snapshot = (value: TestCase) => ({ test_case_id: value.id, name: value.name, origin: value.origin, line: value.line });
    const change: TestChange = {
      id: randomUUID(),
      test_case_id: test.id,
      kind,
      before: before ? snapshot(before) : null,
      after: kind === 'deleted' ? null : snapshot(test),
      expected_changed: expectedChanged,
      justification,
      by: caller.user,
      at,
    };
    workflow.changes.push(change);
    workflow.origins.set(change.id, test.origin);
    if (type === null) return;
    this.events.unshift({
      id: randomUUID(),
      occurred_at: at,
      type,
      entity: 'workflow',
      entity_id: workflow.id,
      entity_label: test.name,
      user: caller.user,
      detail: { before: change.before, after: change.after ? { ...change.after, expected_changed: expectedChanged, justification } : null },
    } as ConfigurationEvent);
  }
}

/** Whether two lines expect the same: the outputs after the `=>`, in any order. */
function sameOutputs(before: string, after: string): boolean {
  const a = expectedOf(before);
  const b = expectedOf(after);
  return a.size === b.size && [...a].every(([name, value]) => b.get(name) === value);
}

/** The problems of the inputs of a line of the import file: a value of the wrong type for an input of the campaign. */
function lineProblems(line: string): Schemas['TestLineProblem'][] {
  const inputs = line.split('=>')[0] ?? '';
  const problems: Schemas['TestLineProblem'][] = [];
  let offset = 0;
  for (const part of inputs.split(';')) {
    const [rawName = '', ...rest] = part.split('=');
    const name = rawName.trim();
    const value = rest.join('=').trim();
    const start = offset + part.indexOf(value);
    offset += part.length + 1;
    const type = INPUT_TYPES[name];
    if (!type || value === '' || value === 'nulo') continue;
    const isText = value.startsWith('"');
    if (type === 'text' && !isText) {
      problems.push({ code: 'test_value_type_mismatch', message: `${name} é texto; o valor é um número.`, start, end: start + value.length, suggestion: null });
    } else if (type === 'number' && isText) {
      problems.push({ code: 'test_value_type_mismatch', message: `${name} é decimal; o valor é um texto.`, start, end: start + value.length, suggestion: null });
    }
  }
  return problems;
}

/** The line of a test from the trace of a record (E10-11): the inputs it read, then every output, as the language writes them. */
function proposalOf(trace: Schemas['UnitRunTrace']): Schemas['TestCaseProposal'] {
  const literal = (value: Schemas['Value']): string => {
    if (value === null) return 'nulo';
    if (typeof value === 'boolean') return value ? 'verdadeiro' : 'falso';
    if (typeof value === 'string') return /^-?\d+(\.\d+)?$/.test(value) ? value : `"${value}"`;
    return JSON.stringify(value);
  };
  const key = trace.record_key ?? {};
  const inputs = trace.inputs.map((input) => `${input.variable} = ${literal(input.value as Schemas['Value'])}`);
  const outputs = Object.entries(trace.outputs).map(([name, value]) => `${name} = ${literal(value)}`);
  const name = `Registro ${Object.entries(key).map(([part, value]) => `${part} ${String(value)}`).join(', ')}`;
  return { name, line: `${inputs.join('; ')} => ${outputs.join('; ')}`, warnings: [] };
}
