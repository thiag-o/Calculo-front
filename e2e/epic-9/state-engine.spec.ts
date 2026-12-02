// Epic 9 · the state store of the simulated API against the hand count (no browser): the batches of February 2026 of the budget
// and of the cap give, record by record, the values of the table of Contratos (expected.ts); the adjustment, the second run, the
// two runs in parallel and the two cascades give the numbers of the lines after it. The flows of this folder trust the simulated
// answers because of this test; in real mode it is skipped (the backend's acceptance, B232, does the same against its engine).
import { expect, test, type Request } from '@playwright/test';
import type { ApplierExecution } from '../epic-7/support/simulation';
import { EXAMPLES, type Schemas } from '../support/contract';
import { BUDGET_STATE_ID, BUDGET_WORKFLOW, CAP_STATE_ID, CAP_WORKFLOW, DATA_MONTH, budgetDefinition, capDefinition, fixedBudgetState } from './support/campaign';
import { stateEngine } from './support/engine';
import { ADJUSTMENT, BUDGET_FIRST_RUN, BUDGET_SECOND_RUN, CAP_RUN, CASCADES, PARALLEL, STATE_RECORDS } from './support/expected';
import { StateStore } from './support/states';

type Definition = Schemas['WorkflowDefinition'];

const VALUES = { periodo: { start: DATA_MONTH.start, end: DATA_MONTH.end } };
const WORKFLOWS = [
  { id: '4d0e2f3a-8b9c-4d5e-8f1a-2b3c4d5e6f81', name: BUDGET_WORKFLOW },
  { id: '4d0e2f3a-8b9c-4d5e-8f1a-2b3c4d5e6f82', name: CAP_WORKFLOW },
];
const ADMIN = { user: { id: '7d0c1f6e-0000-4000-8000-0000000000a1', name: 'Administradora Demonstração' }, tenantId: 'tenant', permissions: new Set(['states.view', 'states.adjust', 'workflows.edit', 'traces.view']) };

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.metadata?.mode === 'real', 'Confere o estoque de estados da API simulada: só no simulado.');
});

/** A request with a JSON body, as the routes of the store read it. */
const body = (value: unknown) => ({ postDataJSON: () => value }) as unknown as Request;
const url = new URL('http://simulado/');

function newStore(): StateStore {
  const store = new StateStore();
  store.attach(() => WORKFLOWS);
  return store;
}

let sequence = 0;

/** A batch of February calculated by the engine, as the epic 7 worker hands it to the store. */
function execution(store: StateStore, definition: Definition): ApplierExecution {
  sequence += 1;
  const records = stateEngine(store).runBatch(definition, VALUES, 'tenant', 'workflow').records;
  const run: Schemas['Execution'] = {
    ...(structuredClone(EXAMPLES.ExecutionBudgetCampaign) as unknown as Schemas['Execution']),
    id: `6a7b8c9d-0e1f-4a2b-8c3d-${String(sequence).padStart(12, '0')}`,
    status: 'calculating',
    created_at: new Date(Date.UTC(2026, 10, 27, 14, sequence)).toISOString(),
    state_application: null,
  };
  const view = { body: run, definition, records };
  run.state_application = store.start(view);
  return view;
}

/** Takes the lock (or not) and applies every chunk, as the worker does. */
function apply(store: StateStore, view: ApplierExecution): void {
  expect(store.acquire(view), 'a trava').toBe(true);
  while (!store.applyChunk(view, 25));
}

const output = (view: ApplierExecution, nota: string, item: string) =>
  view.records.find((record) => record.recordKey.nota_id === nota && record.recordKey.item_seq === item)?.trace?.outputs;

test('o lote simulado do orçamento e o do teto batem registro a registro com a conta à mão de Contratos', () => {
  const store = newStore();
  expect(stateEngine(store).analysisOf(budgetDefinition()).problems).toEqual([]);
  const budget = execution(store, budgetDefinition());
  apply(store, budget);
  const cap = execution(store, capDefinition());
  apply(store, cap);
  for (const expected of STATE_RECORDS) {
    const where = `(${expected.key.nota_id}, ${expected.key.item_seq})`;
    expect(output(budget, expected.key.nota_id, expected.key.item_seq), where).toMatchObject({ pontos: expected.pontos, pontos_concedidos: expected.pontos_concedidos, orcamento_restante: expected.orcamento_restante });
    expect(output(cap, expected.key.nota_id, expected.key.item_seq), where).toMatchObject({ pontos: expected.pontos, pontos_cliente: expected.pontos_cliente, teto_restante: expected.teto_restante });
  }
  expect(budget.body.state_application?.states[0]).toMatchObject({ before: BUDGET_FIRST_RUN.before, after: BUDGET_FIRST_RUN.after, version_after: BUDGET_FIRST_RUN.version, records_applied: BUDGET_FIRST_RUN.records });
  expect(cap.body.state_application?.states[0]).toMatchObject({ keys_touched: CAP_RUN.keys, records_applied: 48 });
  const values = store.handle('GET /v1/states/{id}/values', CAP_STATE_ID, '', url, body(null), ADMIN)?.body as Schemas['StateValueList'];
  expect(values.items.map((each) => [each.key?.cliente_id, each.value, each.version])).toEqual([
    ['1', '0.00', 10],
    ['2', '30.74', 7],
    ['3', '0.00', 8],
    ['4', '26.15', 6],
    ['5', '0.00', 5],
    ['6', '47.57', 7],
    ['7', '49.29', 6],
    ['8', '124.65', 7],
  ]);
});

test('o ajuste, a segunda execução e as duas cascatas dão os números de Contratos', () => {
  const store = newStore();
  const first = execution(store, budgetDefinition());
  apply(store, first);
  const adjusted = store.handle('POST /v1/states/{id}/adjustments', BUDGET_STATE_ID, '', url, body({ key: null, expected_version: BUDGET_FIRST_RUN.version, value: ADJUSTMENT.value, reason: ADJUSTMENT.reason, cascade_simulation_id: null }), ADMIN);
  expect(adjusted?.status).toBe(201);
  const second = execution(store, budgetDefinition());
  apply(store, second);
  expect(output(second, '6', '1')?.pontos_concedidos).toBe(BUDGET_SECOND_RUN.lastRecordGranted.granted);
  expect((store.handle('GET /v1/states/{id}', BUDGET_STATE_ID, '', url, body(null), ADMIN)?.body as Schemas['State']).current).toMatchObject({ value: '0.00', version: BUDGET_SECOND_RUN.version });

  const cascade = (from: string, before: string) => {
    const started = store.handle('POST /v1/states/{id}/cascade-simulations', BUDGET_STATE_ID, '', url, body({ from_execution_id: from, key: null, before_value: before }), ADMIN)?.body as Schemas['CascadeSimulation'];
    store.handle('GET /v1/cascade-simulations/{id}', started.id, '', url, body(null), ADMIN);
    return store.handle('GET /v1/cascade-simulations/{id}', started.id, '', url, body(null), ADMIN)?.body as Schemas['CascadeSimulation'];
  };
  const fromFirst = cascade(first.body.id, CASCADES.fromFirst.before);
  expect(fromFirst.steps.map((step) => [step.kind, step.simulated, step.records && [step.records.changed, step.records.equal]])).toEqual([
    ['execution', { before: '2000.00', after: '85.60' }, [48, 0]],
    ['adjustment', { before: '85.60', after: '585.60' }, null],
    ['execution', { before: '585.60', after: '0.00' }, [14, 34]],
  ]);
  expect([fromFirst.simulated_final, fromFirst.proposed_adjustment]).toEqual([CASCADES.fromFirst.final, null]);
  const fromSecond = cascade(second.body.id, CASCADES.fromSecond.before);
  expect(fromSecond.steps.map((step) => [step.original, step.simulated, step.records?.changed])).toEqual([[{ before: '500.00', after: '0.00' }, { before: '2500.00', after: '585.60' }, 48]]);
  expect(fromSecond.proposed_adjustment).toEqual({ value: CASCADES.fromSecond.final, delta: CASCADES.fromSecond.final });
});

test('duas execuções em paralelo: a segunda espera a trava e as duas concedem juntas o valor inicial', () => {
  const store = newStore();
  const created = store.handle('POST /v1/workflows/{id}/states', WORKFLOWS[0]!.id, '', url, body(fixedBudgetState('Orçamento em paralelo', PARALLEL.initial)), ADMIN)?.body as Schemas['State'];
  const definition = budgetDefinition(created.id);
  const first = execution(store, definition);
  const second = execution(store, definition);
  expect(store.acquire(first)).toBe(true);
  expect(store.acquire(second), 'a segunda espera').toBe(false);
  expect(second.body.state_application?.lock).toMatchObject({ status: 'waiting', waiting_for: { id: first.body.id } });
  while (!store.applyChunk(first, 25));
  apply(store, second);
  expect(first.body.state_application?.states[0]).toMatchObject({ before: PARALLEL.initial, after: PARALLEL.middle, version_after: 49 });
  expect(second.body.state_application?.states[0]).toMatchObject({ before: PARALLEL.middle, after: '0.00', version_after: PARALLEL.lines });
  expect(output(second, '6', '1')?.pontos_concedidos).toBe(PARALLEL.granted.value);
});
