import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../api';
import { Executions, FluxoCalculo } from '.';
import { API, json, sessionWith, simulateApi, simulateWidth } from './module.test-support';

// What the epic 14 adds to the module: the name of a dependent, in the panel of an execution, opens its workflow (with
// `workflows.view` and where the screen has that route).

const EXECUTION_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8e05';
const ORIGIN_ID = '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e31';
const WORKFLOW_ID = '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e32';
const WORKFLOW_NAME = 'Campanha de referência — fechamento por nota';
const SLOW = { timeout: 4000 };

const execution: Schemas['Execution'] = {
  id: EXECUTION_ID,
  workflow_id: ORIGIN_ID,
  workflow_name: 'Campanha de referência — origem',
  draft_revision: 4,
  workflow_version: 2,
  component_overrides: null,
  mode: 'batch',
  status: 'completed',
  abort_reason: null,
  cancel_requested_at: null,
  next_retry_at: null,
  parameters: {},
  now: '2026-03-02T13:50:00Z',
  trace_level: 'standard',
  error_limit_percent: '50',
  triggered_by: { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', name: 'Ana Souza' },
  schedule: null,
  created_at: '2026-03-02T13:50:00Z',
  started_at: '2026-03-02T13:50:01Z',
  data_read_at: '2026-03-02T13:50:02Z',
  finished_at: '2026-03-02T13:52:00Z',
  total_records: 20,
  progress: { chunks_done: 1, records_done: 20 },
  totals: { read: 20, ok: 20, ok_with_warnings: 0, error: 0, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 },
  error_groups: [],
  output: { available: false, expires_at: null, rows: null },
  pre_validation: null,
  source_counts: [],
  overlap_of: null,
  reference_file: null,
  comparison: null,
  state_application: null,
  origin_execution: null,
  confirmation: null,
  diff_summary: null,
  files_read: [],
  cancellation_reason: null,
  state_reprocessing: null,
  parent_execution: null,
  propagated_from: null,
  dependencies: [],
};

const dependents: Schemas['ExecutionDependentList'] = {
  execution: { id: EXECUTION_ID, workflow: { id: ORIGIN_ID, name: 'Campanha de referência — origem' }, version: 2 },
  result_expires_at: null,
  failed_records: 0,
  removed_records: 0,
  items: [
    {
      workflow: { id: WORKFLOW_ID, name: WORKFLOW_NAME },
      base_execution: { id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8e02', mode: 'batch', status: 'completed' },
      parameters: {},
      delivered_version: 1,
      version: 2,
      origin_version: 2,
      uses_state: false,
      status: 'ready',
      reason: null,
      message: null,
      related_execution: null,
      related_workflow: null,
      also_runs: [],
      stays_behind: [],
    },
  ],
  next_cursor: null,
};

function simulate(permissions: string[]) {
  return simulateApi({
    'GET /v1/session': json(sessionWith(permissions)),
    'GET /v1/notifications': json({ items: [], next_cursor: null }),
    'GET /v1/executions': json({ items: [execution], next_cursor: null }),
    'GET /v1/workflows': json({ items: [], next_cursor: null }),
    [`GET /v1/executions/${EXECUTION_ID}`]: json(execution),
    [`GET /v1/executions/${EXECUTION_ID}/dependents`]: json(dependents),
  });
}

const section = () => screen.findByRole('region', { name: 'Dependentes' }, SLOW);

beforeEach(() => {
  window.history.replaceState(null, '', `/executions/${EXECUTION_ID}`);
  simulateWidth(1440);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('o nome de um dependente no painel da execução', () => {
  it('abre o workflow pelo endereço', async () => {
    simulate(['workflows.view', 'executions.view']);
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    await user.click(await within(await section()).findByRole('button', { name: WORKFLOW_NAME }, SLOW));

    expect(window.location.pathname).toBe(`/workflows/${WORKFLOW_ID}`);
  });

  it('sem workflows.view é só texto', async () => {
    simulate(['executions.view']);
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    const list = within(await section());

    expect(await list.findByText(WORKFLOW_NAME, {}, SLOW)).toBeInTheDocument();
    expect(list.queryByRole('button', { name: WORKFLOW_NAME })).not.toBeInTheDocument();
  });

  it('no <Executions> avulso, sem a rota do workflow, é só texto', async () => {
    simulate(['workflows.view', 'executions.view']);
    const user = userEvent.setup({ delay: null });
    render(<Executions apiUrl={API} />);
    await user.click(await screen.findByRole('button', { name: new RegExp(execution.workflow_name) }, SLOW));

    const list = within(await section());

    expect(await list.findByText(WORKFLOW_NAME, {}, SLOW)).toBeInTheDocument();
    expect(list.queryByRole('button', { name: WORKFLOW_NAME })).not.toBeInTheDocument();
  });
});
