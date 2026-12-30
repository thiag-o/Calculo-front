// Checks the checker of the simulated answers (contract-schema.ts): the contract's examples pass, and a trace or a preview
// out of the contract is refused, as the fixture does for every answer of `unit-runs` and `previews` (F112) and of the
// execution routes (F105).
// Without the backend next to it (the front CI), it is skipped, as contract-examples.spec.ts.
import { expect, test } from '@playwright/test';
import { EXAMPLES } from './contract';
import { contractResponses } from './contract-schema';

const UNIT_RUNS = '/v1/workflows/7b1e4c2a-0d3f-4a5b-8c6d-1e2f3a4b5c99/draft/unit-runs';
const PREVIEWS = '/v1/workflows/7b1e4c2a-0d3f-4a5b-8c6d-1e2f3a4b5c99/draft/previews';
const DRAFT = '/v1/workflows/7b1e4c2a-0d3f-4a5b-8c6d-1e2f3a4b5c99/draft';
const JSON_TYPE = 'application/json';

const contract = contractResponses();
const clone = <T>(value: T): T => structuredClone(value);

test.describe('respostas da API simulada conferidas contra o esquema do contrato', () => {
  test.skip(!contract.checked, 'contrato do backend não encontrado (defina FLUXO_BACKEND_DIR)');

  test('os exemplos do trace e da prévia do contrato passam', () => {
    for (const trace of [EXAMPLES.UnitRunOk, EXAMPLES.UnitRunTrace, EXAMPLES.UnitRunFiltered, EXAMPLES.UnitRunIgnored, EXAMPLES.UnitRunSchemaDrift]) {
      expect(contract.violations('POST', UNIT_RUNS, 200, JSON_TYPE, trace)).toEqual([]);
    }
    expect(contract.violations('POST', PREVIEWS, 200, `${JSON_TYPE}; charset=utf-8`, EXAMPLES.Preview)).toEqual([]);
    expect(contract.violations('POST', UNIT_RUNS, 404, 'application/problem+json', EXAMPLES.NotFound)).toEqual([]);
  });

  test('os exemplos do épico 10 (workflow com versões, versões, testes e auditoria) passam; sem as versões, o workflow é recusado', () => {
    const workflows = '/v1/workflows';
    const workflow = `${workflows}/7b1e4c2a-0d3f-4a5b-8c6d-1e2f3a4b5c99`;
    expect(contract.violations('GET', workflows, 200, JSON_TYPE, EXAMPLES.WorkflowList)).toEqual([]);
    expect(contract.violations('GET', workflow, 200, JSON_TYPE, EXAMPLES.Workflow)).toEqual([]);
    expect(contract.violations('GET', `${workflow}/versions`, 200, JSON_TYPE, EXAMPLES.WorkflowVersionList)).toEqual([]);
    expect(contract.violations('GET', `${workflow}/test-cases`, 200, JSON_TYPE, EXAMPLES.TestCaseList)).toEqual([]);
    expect(contract.violations('GET', '/v1/audit/configuration-events', 200, JSON_TYPE, EXAMPLES.ConfigurationEventList)).toEqual([]);
    const withoutVersions = clone(EXAMPLES.Workflow) as Record<string, unknown>;
    delete withoutVersions.published_version;
    expect(contract.violations('GET', workflow, 200, JSON_TYPE, withoutVersions)).not.toEqual([]);
  });

  test('os exemplos do épico 12 (componentizar, componentes, interface e usos) passam; um uso sem o nome do bloco é recusado', () => {
    const workflow = '/v1/workflows/7b1e4c2a-0d3f-4a5b-8c6d-1e2f3a4b5c99';
    expect(contract.violations('POST', `${workflow}/draft/componentizations`, 201, JSON_TYPE, EXAMPLES.ComponentizationResult)).toEqual([]);
    expect(contract.violations('GET', '/v1/components', 200, JSON_TYPE, EXAMPLES.ComponentSummaryList)).toEqual([]);
    expect(contract.violations('GET', `${workflow}/versions/1/interface`, 200, JSON_TYPE, EXAMPLES.ComponentInterface)).toEqual([]);
    expect(contract.violations('GET', `${workflow}/usages`, 200, JSON_TYPE, EXAMPLES.WorkflowUsages)).toEqual([]);
    const usages = clone(EXAMPLES.WorkflowUsages) as { items: Record<string, unknown>[] };
    delete usages.items[0]!.node_name;
    expect(contract.violations('GET', `${workflow}/usages`, 200, JSON_TYPE, usages)).not.toEqual([]);
  });

  test('os exemplos do épico 14 (dependentes, propagação e as recusas) passam; uma execução sem propagated_from é recusada', () => {
    const execution = '/v1/executions/7b1e4c2a-0d3f-4a5b-8c6d-1e2f3a4b5c99';
    for (const list of [
      EXAMPLES.ExecutionDependents,
      EXAMPLES.ExecutionDependentsAfterConfirmation,
      EXAMPLES.ExecutionDependentsPending,
      EXAMPLES.ExecutionDependentsBlocked,
      EXAMPLES.ExecutionDependentsResultNotAvailable,
      EXAMPLES.ExecutionDependentsStaysBehind,
    ]) {
      expect(contract.violations('GET', `${execution}/dependents`, 200, JSON_TYPE, list)).toEqual([]);
    }
    for (const result of [EXAMPLES.ExecutionPropagation, EXAMPLES.ExecutionPropagationAllRefused]) {
      expect(contract.violations('POST', `${execution}/propagations`, 202, JSON_TYPE, result)).toEqual([]);
    }
    for (const problem of [EXAMPLES.NotPropagatable, EXAMPLES.NotPropagatableNoDelivery]) {
      expect(contract.violations('GET', `${execution}/dependents`, 409, 'application/problem+json', problem)).toEqual([]);
    }
    expect(contract.violations('GET', execution, 200, JSON_TYPE, EXAMPLES.ExecutionPropagated)).toEqual([]);
    const withoutOrigin = clone(EXAMPLES.ExecutionPropagated) as Record<string, unknown>;
    delete withoutOrigin.propagated_from;
    expect(contract.violations('GET', execution, 200, JSON_TYPE, withoutOrigin)).not.toEqual([]);
  });

  test('a chave da linha vazia ({}) no lugar de null é recusada', () => {
    const trace = clone(EXAMPLES.UnitRunTrace) as { inputs: { origin: { row_key: unknown } | null }[] };
    trace.inputs[0]!.origin!.row_key = {};
    expect(contract.violations('POST', UNIT_RUNS, 200, JSON_TYPE, trace)).not.toEqual([]);
    trace.inputs[0]!.origin!.row_key = null;
    expect(contract.violations('POST', UNIT_RUNS, 200, JSON_TYPE, trace)).toEqual([]);
  });

  test('um grupo sem inputs, outputs ou nodes é recusado', () => {
    const trace = clone(EXAMPLES.UnitRunTrace) as { nodes: Record<string, unknown>[] };
    const group = trace.nodes.find((node) => node.type === 'group')!;
    delete group.outputs;
    expect(contract.violations('POST', UNIT_RUNS, 200, JSON_TYPE, trace)).not.toEqual([]);
  });

  test('uma prévia fora do esquema, um status e um tipo não declarados são recusados', () => {
    const preview = clone(EXAMPLES.Preview) as Record<string, unknown>;
    delete preview.groups;
    expect(contract.violations('POST', PREVIEWS, 200, JSON_TYPE, preview)).not.toEqual([]);
    expect(contract.violations('POST', PREVIEWS, 418, JSON_TYPE, {})).toHaveLength(1);
    expect(contract.violations('POST', UNIT_RUNS, 200, 'text/plain', 'ok')).toHaveLength(1);
  });

  test('o rascunho do GET e do PUT em versão 8 passa; uma definição fora da versão 8 é recusada', () => {
    for (const method of ['GET', 'PUT']) {
      for (const draft of [EXAMPLES.DraftEmpty, EXAMPLES.Draft, EXAMPLES.DraftWithSources]) {
        expect(contract.violations(method, DRAFT, 200, JSON_TYPE, draft), `${method} ${draft.revision}`).toEqual([]);
      }
      const old = clone(EXAMPLES.DraftEmpty) as { definition: { schema_version: number; parameters?: unknown; settings: Record<string, unknown> } };
      for (const version of [2, 3, 4, 5, 6, 7]) {
        old.definition.schema_version = version;
        expect(contract.violations(method, DRAFT, 200, JSON_TYPE, old), `versão ${version}`).not.toEqual([]);
      }
      old.definition.schema_version = 8;
      delete old.definition.parameters;
      expect(contract.violations(method, DRAFT, 200, JSON_TYPE, old)).not.toEqual([]);
      old.definition.parameters = [];
      // A setting that is not text is refused; an absent one is the legacy form the real API still serves (D44).
      old.definition.settings.trace_level = 3;
      expect(contract.violations(method, DRAFT, 200, JSON_TYPE, old)).not.toEqual([]);
      delete old.definition.settings.trace_level;
      expect(contract.violations(method, DRAFT, 200, JSON_TYPE, old)).toEqual([]);
    }
  });

  test('o rascunho de uma função pode vir sem parameters, sem batch_source e sem os settings dos defaults; o de um lote não', () => {
    const draft = clone(EXAMPLES.DraftEmpty) as {
      definition: { kind: string; parameters?: unknown; settings: Record<string, unknown>; root: { batch_source?: unknown } };
    };
    delete draft.definition.parameters;
    expect(contract.violations('GET', DRAFT, 200, JSON_TYPE, draft), 'lote sem parameters').not.toEqual([]);
    draft.definition.kind = 'function';
    delete draft.definition.root.batch_source;
    for (const key of ['error_limit_percent', 'trace_level', 'pre_validation_alert_percent']) delete draft.definition.settings[key];
    expect(contract.violations('GET', DRAFT, 200, JSON_TYPE, draft), 'função sem parameters').toEqual([]);
  });

  test('os exemplos das execuções passam; uma execução ou um registro fora do esquema são recusados', () => {
    const execution = '/v1/executions/6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c01';
    const executions = [
      EXAMPLES.ExecutionPending,
      EXAMPLES.ExecutionCalculating,
      EXAMPLES.ExecutionAwaitingSource,
      EXAMPLES.ExecutionCompleted,
      EXAMPLES.ExecutionCompletedWithErrors,
      EXAMPLES.ExecutionAborted,
      EXAMPLES.ExecutionCancelled,
    ];
    for (const example of executions) expect(contract.violations('GET', execution, 200, JSON_TYPE, example), example.status).toEqual([]);
    expect(contract.violations('POST', '/v1/workflows/4d0e2f3a-8b9c-4d5e-8f1a-2b3c4d5e6f70/executions', 202, JSON_TYPE, EXAMPLES.ExecutionPending)).toEqual([]);
    expect(contract.violations('POST', `${execution}/cancel`, 202, JSON_TYPE, EXAMPLES.ExecutionCancelRequested)).toEqual([]);
    expect(contract.violations('GET', '/v1/executions', 200, JSON_TYPE, EXAMPLES.ExecutionList)).toEqual([]);
    expect(contract.violations('GET', `${execution}/definition`, 200, JSON_TYPE, EXAMPLES.ExecutionDefinition)).toEqual([]);
    expect(contract.violations('GET', `${execution}/records`, 200, JSON_TYPE, EXAMPLES.ExecutionRecordList)).toEqual([]);
    expect(contract.violations('GET', `${execution}/records/${'a'.repeat(64)}`, 200, JSON_TYPE, EXAMPLES.ExecutionRecordStandard)).toEqual([]);
    expect(contract.violations('GET', `${execution}/output`, 200, 'text/csv', EXAMPLES.ExecutionOutputCsv)).toEqual([]);
    expect(contract.violations('GET', `${execution}/output`, 404, 'application/problem+json', EXAMPLES.OutputNotAvailable)).toEqual([]);

    const partial = clone(EXAMPLES.ExecutionCompleted) as Record<string, unknown>;
    delete partial.error_groups;
    expect(contract.violations('GET', execution, 200, JSON_TYPE, partial)).not.toEqual([]);
    const record = clone(EXAMPLES.ExecutionRecordList) as { items: Record<string, unknown>[] };
    record.items[0]!.result_key = 'não é um hash';
    expect(contract.violations('GET', `${execution}/records`, 200, JSON_TYPE, record)).not.toEqual([]);
  });

  test('os exemplos do épico 11 (reprocessamento, diff e ignorados) passam; uma execução sem o resumo do diff é recusada', () => {
    const execution = '/v1/executions/6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c01';
    for (const example of [
      EXAMPLES.ExecutionReprocessingPending,
      EXAMPLES.ExecutionReprocessingAwaitingConfirmation,
      EXAMPLES.ExecutionReprocessingCompleted,
      EXAMPLES.ExecutionBatchWithDerived,
      EXAMPLES.ExecutionFailureRetryCompleted,
    ]) {
      expect(contract.violations('GET', execution, 200, JSON_TYPE, example)).toEqual([]);
    }
    expect(contract.violations('GET', `${execution}/diff`, 200, JSON_TYPE, EXAMPLES.ExecutionDiff)).toEqual([]);
    expect(contract.violations('GET', `${execution}/diff/records`, 200, JSON_TYPE, EXAMPLES.DiffRecordList)).toEqual([]);
    expect(contract.violations('GET', `${execution}/dismissals`, 200, JSON_TYPE, EXAMPLES.DismissalList)).toEqual([]);

    const withoutDiff = clone(EXAMPLES.ExecutionReprocessingAwaitingConfirmation) as Record<string, unknown>;
    delete withoutDiff.diff_summary;
    expect(contract.violations('GET', execution, 200, JSON_TYPE, withoutDiff)).not.toEqual([]);
  });

  test('outras rotas não são conferidas', () => {
    expect(contract.covers('GET', '/v1/connections')).toBe(false);
    expect(contract.violations('GET', '/v1/connections', 200, JSON_TYPE, {})).toBeNull();
  });

  test('o mesmo caminho é validado com o schema do método: GET e POST de dismissals (F228)', () => {
    const dismissals = '/v1/executions/7b1e4c2a-0d3f-4a5b-8c6d-1e2f3a4b5c99/dismissals';
    const list = { items: [], next_cursor: null };
    const result = { dismissed: 1, totals: { read: 1, ok: 0, ok_with_warnings: 0, error: 0, ignored: 0, filtered: 0, dismissed: 1, blocked: 0 } };
    // POST first: the schema compiled for it must not be reused by the GET.
    expect(contract.violations('POST', dismissals, 200, JSON_TYPE, result)).toEqual([]);
    expect(contract.violations('GET', dismissals, 200, JSON_TYPE, list)).toEqual([]);
    expect(contract.violations('GET', dismissals, 200, JSON_TYPE, result)).not.toEqual([]);
    expect(contract.violations('POST', dismissals, 200, JSON_TYPE, list)).not.toEqual([]);
  });
});
