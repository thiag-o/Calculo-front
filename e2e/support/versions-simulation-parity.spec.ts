// The simulated API answers like the backend (F255, the table of the second rehearsal of epic 12). Each test calls the routes of the
// simulation directly (no browser): it builds a request with the body and reads the answer. What each answer must look like comes
// from the traces kept by the rehearsal, not from a guess.
import type { Request } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { DATA_MONTH } from '../epic-6/support/campaign';
import { EXAMPLES, type Schemas } from './contract';
import { VERSIONS_WORKFLOW_ID, seedTestCases } from './versions-campaign';
import type { Caller, RouteResponse, StoredExecution, StoredWorkflow } from './versions-simulation-model';
import { VersionsSimulation } from './versions-simulation';

const CALLER: Caller = {
  permissions: new Set(['workflows.view', 'workflows.edit', 'test_cases.edit', 'simulations.run', 'executions.trigger', 'executions.view', 'traces.view']),
  user: { id: '7d0c1f6e-0000-4000-8000-0000000000a1', name: 'Administradora Demonstração' },
  tenantId: '7c5c0000-0000-4000-8000-000000000001',
};

/** A request as the routes read it: the JSON body, nothing else. */
const requestWith = (body: unknown): Request =>
  ({ headers: () => ({ 'content-type': 'application/json' }), postDataJSON: () => body, postDataBuffer: () => null }) as unknown as Request;

/** The simulation with its protected routes open, to call them without a browser. */
class Probe extends VersionsSimulation {
  constructor(now?: () => number) {
    super('http://localhost:5173', now);
  }

  /** A route of the simulation, without a browser. */
  call(route: string, id: string, body?: unknown, query = ''): RouteResponse {
    const routes = this as unknown as { handle(route: string, ids: string[], url: URL, request: Request, caller: Caller): RouteResponse };
    return routes.handle(route, [id], new URL(`http://localhost:8000/v1${query}`), requestWith(body), CALLER);
  }

  workflow(id: string): StoredWorkflow {
    const found = this.workflows.find((each) => each.id === id);
    if (!found) throw new Error(`Sem workflow ${id}.`);
    return found;
  }

  /** Componentizes the group of the campaign and gives the function the tests of the client, as `importFunctionTests` does. */
  functionWithTests(): StoredWorkflow {
    const campaign = this.workflow(VERSIONS_WORKFLOW_ID);
    const made = this.componentize(campaign, requestWith({ revision: campaign.draft.revision, group_id: 'grp_pontuacao', name: 'Pontuação da função' }), CALLER);
    expect(made.status).toBe(201);
    const created = this.workflows.find((each) => each.name === 'Pontuação da função')!;
    for (const test of seedTestCases().filter((each) => each.origin === 'client')) {
      expect(this.createTest(created, requestWith({ name: test.name, line: test.line }), CALLER).status).toBe(201);
    }
    return created;
  }

  testRun(workflow: StoredWorkflow): Schemas['TestRun'] {
    const answer = this.draftTestRun(workflow, requestWith({ revision: workflow.draft.revision }));
    expect(answer.status).toBe(200);
    return answer.body as Schemas['TestRun'];
  }

  simulateCampaign(): Schemas['Execution'] {
    const campaign = this.workflow(VERSIONS_WORKFLOW_ID);
    const answer: RouteResponse = this.simulateWithoutFile(campaign, requestWith({ revision: campaign.draft.revision, parameters: { periodo: DATA_MONTH } }), CALLER);
    expect(answer.status).toBe(202);
    return answer.body as Schemas['Execution'];
  }

  stored(id: string): StoredExecution {
    const found = this.executions.find((each) => each.body.id === id);
    if (!found) throw new Error(`Sem execução ${id}.`);
    return found;
  }

  analyse(definition: Schemas['WorkflowDefinition']): Schemas['Analysis'] {
    const answer = this.analysis(requestWith({ definition }));
    expect(answer.status).toBe(200);
    return answer.body as Schemas['Analysis'];
  }

  publishedDefinition(id: string): Schemas['WorkflowDefinition'] {
    return this.published(this.workflow(id))!.definition;
  }

  /** The plan of the origins through the routing of the simulation, as the dialogs ask for it. */
  plan(body: Schemas['ExecutionPlanRequest']): RouteResponse {
    const routes = this as unknown as { handle(route: string, ids: string[], url: URL, request: Request, caller: Caller): RouteResponse };
    const url = new URL(`http://localhost:8000/v1/workflows/${VERSIONS_WORKFLOW_ID}/execution-plan`);
    return routes.handle('POST /v1/workflows/{id}/execution-plan', [VERSIONS_WORKFLOW_ID], url, requestWith(body), CALLER);
  }

  campaignDefinition(): Schemas['WorkflowDefinition'] {
    return structuredClone(this.workflow(VERSIONS_WORKFLOW_ID).draft.definition);
  }
}

test.describe('o teste de uma função', () => {
  test('traz só os blocos da função no trace, não os da campanha inteira', () => {
    const probe = new Probe();
    const run = probe.testRun(probe.functionWithTests());
    expect(run.results.length).toBeGreaterThan(0);
    for (const result of run.results) {
      const ids = result.trace?.nodes.map((node) => node.node_id);
      expect(ids, result.name).toEqual(['fator', 'td_multiplicador', 'calc_pontos_base', 'calc_pontos']);
      expect(result.trace?.inputs.map((input) => input.variable)).toEqual(['categoria', 'quantidade', 'teto_pontos_item', 'uf', 'valor_item', 'fator']);
    }
  });
});

test.describe('o diff da simulação por versão', () => {
  test('conta como falha só o registro com erro, não os ignorados nem os filtrados', () => {
    const probe = new Probe();
    const execution = probe.simulateCampaign();
    const stored = probe.stored(execution.id);
    const count = (status: string) => stored.records.filter((record) => record.status === status).length;
    expect(count('ignored') + count('filtered')).toBeGreaterThan(0);
    // The answer of the request is the run still `pending`; the summary is in the finished execution.
    expect(stored.body.diff_summary?.failed).toBe(count('error'));
    expect(stored.diff?.rows.filter((row) => row.class === 'failed')).toHaveLength(count('error'));
  });
});

test.describe('a análise do rascunho', () => {
  test('um Cálculo com saída de texto dá o problema output_type_mismatch, como o back', () => {
    const probe = new Probe();
    const definition = probe.campaignDefinition();
    definition.root.nodes.push({
      id: 'calc_rotulo',
      type: 'calculation',
      name: 'Rótulo',
      description: null,
      position: { x: 320, y: 0 },
      expression: '"A"',
      output: { name: 'rotulo', type: 'text', scale: null },
      rounding_mode: null,
      error_policy: null,
      default_value: null,
    });
    const index = definition.root.nodes.length - 1;
    const problems = probe.analyse(definition).problems.filter((each) => each.node_id === 'calc_rotulo');
    expect(problems.map(({ code, message, path, start, end }) => ({ code, message, path, start, end }))).toEqual([
      { code: 'output_type_mismatch', message: 'O Cálculo precisa dar um número, mas "A" é um texto.', path: `root.nodes[${String(index)}].expression`, start: 0, end: 3 },
      { code: 'output_type_mismatch', message: 'O Cálculo só dá número: a saída rotulo precisa ser inteiro ou decimal.', path: `root.nodes[${String(index)}].output.type`, start: null, end: null },
    ]);
  });
});

test.describe('o plano das origens (POST …/execution-plan, D351)', () => {
  const dependency: Schemas['WorkflowDependency'] = { alias: 'origem', workflow_id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e31', version: 1, parameters: [] };

  test('sem dependência no workflow, responde a lista vazia', () => {
    const probe = new Probe();
    expect(probe.plan({ mode: 'batch', version: 1, parameters: {} })).toMatchObject({ status: 200, body: { items: [] } });
    expect(probe.plan({ mode: 'simulation', parameters: {} })).toMatchObject({ status: 200, body: { items: [] } });
  });

  test('com dependência, responde o exemplo do contrato do modo pedido', () => {
    const probe = new Probe();
    probe.workflow(VERSIONS_WORKFLOW_ID).draft.definition.dependencies = [dependency];
    expect(probe.plan({ mode: 'simulation', parameters: {} })).toMatchObject({ status: 200, body: EXAMPLES.ExecutionPlanRunOnly });
    // The batch runs the published version, which has no dependency: the draft does not count.
    expect(probe.plan({ mode: 'batch', version: 1, parameters: {} })).toMatchObject({ status: 200, body: { items: [] } });
    probe.publishedDefinition(VERSIONS_WORKFLOW_ID).dependencies = [dependency];
    expect(probe.plan({ mode: 'batch', version: 1, parameters: {} })).toMatchObject({ status: 200, body: EXAMPLES.ExecutionPlanRunAndDeliver });
  });
});

test.describe('a execução que ainda não terminou (D354)', () => {
  const stopped = Date.now();
  const batch = (probe: Probe) => {
    const answer = probe.call('POST /v1/workflows/{id}/executions', VERSIONS_WORKFLOW_ID, { version: 1, parameters: { periodo: DATA_MONTH }, confirm_overlap: true });
    expect(answer.status).toBe(202);
    return answer.body as Schemas['Execution'];
  };

  test('não tem registros, diff nem comparação para mostrar', () => {
    const probe = new Probe(() => stopped);
    const { id } = probe.simulateCampaign();
    expect(probe.call('GET /v1/executions/{id}/records', id)).toMatchObject({ status: 200, body: { items: [] } });
    expect(probe.call('GET /v1/executions/{id}/diff', id)).toMatchObject({ status: 409, body: { code: 'diff_not_ready' } });
    expect(probe.call('GET /v1/executions/{id}/diff/records', id)).toMatchObject({ status: 409, body: { code: 'diff_not_ready' } });
    expect(probe.call('GET /v1/executions/{id}/comparison/records', id)).toMatchObject({ status: 404, body: { code: 'comparison_not_available' } });
  });

  test('um lote pending é cancelado na hora; um calculating aceita o pedido e a leitura seguinte o mostra cancelado', () => {
    const probe = new Probe(() => stopped);
    const pending = batch(probe);
    expect(probe.call('POST /v1/executions/{id}/cancel', pending.id)).toMatchObject({ status: 202, body: { status: 'cancelled', output: { available: false } } });

    const running = batch(probe);
    // Each read is a phase: pending, loading, pre_validating; the next one is calculating.
    for (let read = 0; read < 3; read++) probe.call('GET /v1/executions/{id}', running.id);
    const asked = probe.call('POST /v1/executions/{id}/cancel', running.id);
    expect(asked).toMatchObject({ status: 202, body: { status: 'calculating', cancel_requested_at: expect.any(String) } });
    expect(probe.call('GET /v1/executions/{id}', running.id)).toMatchObject({ body: { status: 'cancelled' } });
    expect(probe.call('POST /v1/executions/{id}/cancel', running.id)).toMatchObject({ status: 409, body: { code: 'execution_finished' } });
  });

  test('a listagem filtra pela fase em que a execução está, sem avançar as que ficam de fora', () => {
    const probe = new Probe(() => stopped);
    const { id } = batch(probe);
    const list = (status: string) => (probe.call('GET /v1/executions', '', undefined, `/executions?status=${status}`).body as Schemas['ExecutionList']).items.map((each) => each.id);
    expect(list('completed')).toEqual([]);
    expect(list('completed_with_errors')).toEqual([]);
    expect(list('pending')).toEqual([id]);
  });
});
