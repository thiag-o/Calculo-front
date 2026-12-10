// Support for the cascade tests (not a test and not shipped in the package): the contract examples of the cascade
// (e2e/support/contract.ts, epic 9: StateApplicationList, CascadeSimulationSecond, CascadeSimulationFirst,
// CascadeSimulationPending, CascadeNeedsTrace and CascadeRecordPage).
import type { Schemas } from '../../api';
import { BUDGET_ID, FIRST_EXECUTION_ID } from '../api/states.test-support';

type CascadeSimulation = Schemas['CascadeSimulation'];
type CascadeStep = Schemas['CascadeStep'];
type StateApplication = Schemas['StateApplication'];
type CascadeRecord = Schemas['CascadeRecord'];

/** The second batch of February (after the adjustment to 500,00): versions 51 to 98. */
export const SECOND_EXECUTION_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c22';
export const SECOND_SIMULATION_ID = '9f0a1b2c-3d4e-4f5a-9b6c-7d8e9f0a1b01';
export const FIRST_SIMULATION_ID = '9f0a1b2c-3d4e-4f5a-9b6c-7d8e9f0a1b02';

const BRUNO = { id: '8a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', name: 'Bruno Lima' };
const FEBRUARY = { periodo: { start: '2026-02-01', end: '2026-02-28' } };

/** The two executions that applied the budget (contract `StateApplicationList`), newest first. */
export function budgetApplications(): StateApplication[] {
  return [
    {
      execution_id: SECOND_EXECUTION_ID,
      workflow_name: 'Campanha de referência — orçamento',
      mode: 'batch',
      created_at: '2026-11-27T15:00:00Z',
      applied_at: '2026-11-27T15:00:12Z',
      parameters: FEBRUARY,
      records_applied: 48,
      keys_touched: null,
      before: '500.00',
      after: '0.00',
      first_version: 51,
      last_version: 98,
    },
    {
      execution_id: FIRST_EXECUTION_ID,
      workflow_name: 'Campanha de referência — orçamento',
      mode: 'batch',
      created_at: '2026-11-27T14:05:00Z',
      applied_at: '2026-11-27T14:05:12Z',
      parameters: FEBRUARY,
      records_applied: 48,
      keys_touched: null,
      before: '1000.00',
      after: '0.00',
      first_version: 1,
      last_version: 49,
    },
  ];
}

function executionStep(index: number, id: string, createdAt: string, partial: Partial<CascadeStep>): CascadeStep {
  return {
    index,
    kind: 'execution',
    execution: { id, workflow_name: 'Campanha de referência — orçamento', created_at: createdAt, parameters: FEBRUARY },
    adjustment: null,
    original: { before: '500.00', after: '0.00' },
    simulated: null,
    records: null,
    ...partial,
  };
}

/** The cascade from the second execution with 2.500,00 before it (contract `CascadeSimulationSecond`): 1 step, +585,60. */
export function secondSimulation(partial: Partial<CascadeSimulation> = {}): CascadeSimulation {
  return {
    id: SECOND_SIMULATION_ID,
    state_id: BUDGET_ID,
    state_name: 'Orçamento da campanha',
    key: null,
    from_execution: { id: SECOND_EXECUTION_ID, created_at: '2026-11-27T15:00:00Z' },
    before_value: '2500.00',
    status: 'completed',
    progress: { steps_done: 1, steps_total: 1 },
    created_by: BRUNO,
    created_at: '2026-11-27T16:00:00Z',
    finished_at: '2026-11-27T16:00:09Z',
    base: { value: '0.00', version: 98 },
    steps: [
      executionStep(1, SECOND_EXECUTION_ID, '2026-11-27T15:00:00Z', {
        simulated: { before: '2500.00', after: '585.60' },
        records: { applied: 48, changed: 48, equal: 0, failed: 0 },
      }),
    ],
    simulated_final: '585.60',
    proposed_adjustment: { value: '585.60', delta: '585.60' },
    stale: false,
    failure: null,
    origin: { kind: 'manual', execution_id: null },
    ...partial,
  };
}

/** The cascade from the first execution with 2.000,00 before it (contract `CascadeSimulationFirst`): 3 steps, no difference. */
export function firstSimulation(partial: Partial<CascadeSimulation> = {}): CascadeSimulation {
  return {
    id: FIRST_SIMULATION_ID,
    state_id: BUDGET_ID,
    state_name: 'Orçamento da campanha',
    key: null,
    from_execution: { id: FIRST_EXECUTION_ID, created_at: '2026-11-27T14:05:00Z' },
    before_value: '2000.00',
    status: 'completed',
    progress: { steps_done: 3, steps_total: 3 },
    created_by: BRUNO,
    created_at: '2026-11-27T16:05:00Z',
    finished_at: '2026-11-27T16:05:20Z',
    base: { value: '0.00', version: 98 },
    steps: [
      executionStep(1, FIRST_EXECUTION_ID, '2026-11-27T14:05:00Z', {
        original: { before: '1000.00', after: '0.00' },
        simulated: { before: '2000.00', after: '85.60' },
        records: { applied: 48, changed: 48, equal: 0, failed: 0 },
      }),
      {
        index: 2,
        kind: 'adjustment',
        execution: null,
        adjustment: {
          statement_line_id: '7b8c9d0e-1f2a-4b3c-9d4e-5f6a7b8c9d50',
          version: 50,
          by: { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', name: 'Ana Souza' },
          at: '2026-11-27T14:30:00Z',
          reason: 'Aporte extra aprovado pela diretoria',
        },
        original: { before: '0.00', after: '500.00' },
        simulated: { before: '85.60', after: '585.60' },
        records: null,
      },
      executionStep(3, SECOND_EXECUTION_ID, '2026-11-27T15:00:00Z', {
        simulated: { before: '585.60', after: '0.00' },
        records: { applied: 48, changed: 14, equal: 34, failed: 0 },
      }),
    ],
    simulated_final: '0.00',
    proposed_adjustment: null,
    stale: false,
    failure: null,
    origin: { kind: 'manual', execution_id: null },
    ...partial,
  };
}

/** The first cascade while the worker redoes the second of the 3 steps (the first already redone). */
export function runningSimulation(): CascadeSimulation {
  const done = firstSimulation();
  return {
    ...done,
    status: 'running',
    progress: { steps_done: 1, steps_total: 3 },
    finished_at: null,
    steps: done.steps.map((step) => (step.index === 1 ? step : { ...step, simulated: null, records: null })),
    simulated_final: null,
    proposed_adjustment: null,
  };
}

/** The second cascade just accepted, still in the queue (contract `CascadeSimulationPending`). */
export function pendingSimulation(): CascadeSimulation {
  const done = secondSimulation();
  return {
    ...done,
    status: 'pending',
    progress: { steps_done: 0, steps_total: 1 },
    finished_at: null,
    steps: done.steps.map((step) => ({ ...step, simulated: null, records: null })),
    simulated_final: null,
    proposed_adjustment: null,
  };
}

/** A page of records of the second step of the first cascade (contract `CascadeRecordPage`): (5, 2), (6, 1) and (6, 3). */
export function recordPage(): CascadeRecord[] {
  const record = (
    resultKey: string,
    nota: string,
    item: string,
    original: [string, string, string, string],
    simulated: [string, string, string, string],
  ): CascadeRecord => ({
    result_key: resultKey,
    record_key: { nota_id: nota, item_seq: item },
    outcome: 'changed',
    original: {
      before: original[0],
      after: original[1],
      outputs: { pontos: original[2], elegivel: true, pontos_concedidos: original[3], orcamento_restante: original[1] },
    },
    simulated: {
      before: simulated[0],
      after: simulated[1],
      outputs: { pontos: simulated[2], elegivel: true, pontos_concedidos: simulated[3], orcamento_restante: simulated[1] },
    },
    error: null,
  });
  return [
    record('e6b9d35c', '5', '2', ['176.62', '59.92', '116.70', '116.70'], ['2176.62', '2059.92', '116.70', '116.70']),
    record('dcaf08c8', '6', '1', ['59.92', '0.00', '150.00', '59.92'], ['2059.92', '1909.92', '150.00', '150.00']),
    record('c62d7345', '6', '3', ['0.00', '0.00', '16.72', '0.00'], ['1909.92', '1893.20', '16.72', '16.72']),
  ];
}

/** The `409 cascade_needs_trace` of the contract (`CascadeNeedsTrace`). */
export const NEEDS_TRACE = {
  detail: 'As execuções 6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c22 guardaram o trace no nível mínimo, sem os valores que a simulação precisa.',
  executions: [{ id: SECOND_EXECUTION_ID, trace_level: 'minimal' }],
};
