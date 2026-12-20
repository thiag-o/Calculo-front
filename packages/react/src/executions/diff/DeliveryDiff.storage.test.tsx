// D288: with the storage (S3) down, the routes that read the traces answer `503 storage_unavailable` (D202). The diff against the
// deliveries shows the text of the API and **Tentar de novo** asks for the same thing again: the summary, the list of keys and
// the **Confirmar entrega**, which keeps its dialog open.
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { execution, json, problem, renderScreen, simulateApi, type SimulatedApi } from '../api/executions.test-support';
import { ExecutionPanel } from '../detail';

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c42';
const GET = `GET /v1/executions/${ID}`;
const DIFF = `GET /v1/executions/${ID}/diff`;
const DIFF_RECORDS = `GET /v1/executions/${ID}/diff/records`;
const CONFIRM = `POST /v1/executions/${ID}/confirmation`;
const RECORDS = `GET /v1/executions/${ID}/records`;
const DOWN = 'O armazenamento está fora do ar. Tente de novo em instantes.';
const COUNTS: Schemas['DiffCounts'] = { changed: 312, equal: 9688, new: 0, not_in_result: 0, failed: 0 };
const RESULT_KEY = 'a'.repeat(64);

const down = () => problem(503, 'storage_unavailable', { detail: DOWN });

const DIFF_SUMMARY: Schemas['ExecutionDiff'] = {
  execution_id: ID,
  mode: 'reprocessing',
  status: 'awaiting_confirmation',
  against: { scope_hash: '9f2c0b1a3d5e7f9a1c3e5b7d9f1a3c5e7b9d1f3a5c7e9b1d3f5a7c9e1b3d5f7a', delivered_keys: 10000 },
  counts: COUNTS,
  old_values: 'available',
  state_notice: null,
};

const CHANGED: Schemas['DiffRecord'] = {
  result_key: RESULT_KEY,
  record_key: { nota_id: '10', item_seq: '2' },
  class: 'changed',
  delivered_revision: 1,
  old: { outputs: { pontos: '16.50', elegivel: true }, status: 'ok' },
  new: { outputs: { pontos: '18.75', elegivel: true }, status: 'ok', warnings: [], error: null },
  changed_fields: ['pontos'],
  old_unavailable: null,
};

const DIFF_LIST = json({ items: [CHANGED], next_cursor: null });

/** A reprocessing that finished its diff, waiting for the confirmation. */
function reprocessing(partial: Partial<Schemas['Execution']> = {}): Schemas['Execution'] {
  return execution({
    id: ID,
    mode: 'reprocessing',
    status: 'awaiting_confirmation',
    workflow_version: 2,
    total_records: 10000,
    progress: { chunks_done: 4, records_done: 10000 },
    totals: { read: 10000, ok: 10000, ok_with_warnings: 0, error: 0, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 },
    started_at: '2026-12-11T09:00:02Z',
    data_read_at: '2026-12-11T09:00:03Z',
    diff_summary: COUNTS,
    confirmation: { expires_at: '2026-12-17T17:00:00Z', confirmed_by: null, confirmed_at: null },
    origin_execution: { id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c41', mode: 'batch', created_at: '2026-12-09T10:00:00Z' },
    ...partial,
  });
}

/** The panel of the reprocessing, with the routes that configure sets before the first request. */
function setUp(configure: (api: SimulatedApi) => void): { api: SimulatedApi } & ReturnType<typeof renderScreen> {
  const api = simulateApi(['workflows.view', 'executions.view', 'executions.reprocess', 'traces.view']);
  api.respond(GET, json(reprocessing()));
  api.respond(RECORDS, json({ items: [], next_cursor: null }));
  configure(api);
  return { api, ...renderScreen(<ExecutionPanel executionId={ID} />) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Diferenças com o armazenamento fora do ar (503 storage_unavailable)', () => {
  it('o resumo mostra o texto da API e Tentar de novo lê o mesmo resumo de novo', async () => {
    const { api, user } = setUp((routes) => {
      routes.respond(DIFF, down(), json(DIFF_SUMMARY));
      routes.respond(DIFF_RECORDS, json({ items: [], next_cursor: null }));
    });

    const alerts = await screen.findAllByRole('alert');
    const note = alerts.find((alert) => alert.textContent?.includes('Não foi possível carregar as diferenças'));
    expect(note).toHaveTextContent(DOWN);
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    await waitFor(() => expect(screen.queryByText('Não foi possível carregar as diferenças')).not.toBeInTheDocument());
    const calls = api.callsTo(DIFF);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.url).toBe(calls[0]!.url);
  });

  it('a lista de chaves mostra o texto da API e Tentar de novo lê a mesma lista de novo', async () => {
    const { api, user } = setUp((routes) => {
      routes.respond(DIFF, json(DIFF_SUMMARY));
      routes.respond(DIFF_RECORDS, down(), DIFF_LIST);
    });

    const note = await screen.findByRole('alert');
    expect(note).toHaveTextContent('Não foi possível carregar os registros');
    expect(note).toHaveTextContent(DOWN);
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    await waitFor(() => expect(screen.queryByText('Não foi possível carregar os registros')).not.toBeInTheDocument());
    const calls = api.callsTo(DIFF_RECORDS);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.url).toBe(calls[0]!.url);
  });

  it('Confirmar entrega mostra o texto da API no modal, que fica aberto, e Tentar de novo confirma de novo', async () => {
    const { api, user } = setUp((routes) => {
      routes.respond(DIFF, json(DIFF_SUMMARY));
      routes.respond(DIFF_RECORDS, json({ items: [], next_cursor: null }));
      routes.respond(CONFIRM, down(), json(reprocessing({ status: 'delivering' })));
    });

    await user.click(await screen.findByRole('button', { name: 'Confirmar entrega' }));
    const dialog = await screen.findByRole('dialog', { name: 'Entregar 312 registros com a revisão nova?' });
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar entrega' }));

    const note = await within(dialog).findByRole('alert');
    expect(note).toHaveTextContent('Não foi possível confirmar a entrega');
    expect(note).toHaveTextContent(DOWN);
    expect(api.callsTo(CONFIRM)).toHaveLength(1);

    await user.click(within(dialog).getByRole('button', { name: 'Tentar de novo' }));

    await waitFor(() => expect(api.callsTo(CONFIRM)).toHaveLength(2));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('no reenvio, Tentar de novo da confirmação continua na tela, ocupado e com o foco; se der certo, o foco vai para onde o diálogo o leva', async () => {
    let answer: (response: Response) => void = () => undefined;
    const slow = new Promise<Response>((resolve) => {
      answer = resolve;
    });
    const { api, user } = setUp((routes) => {
      routes.respond(DIFF, json(DIFF_SUMMARY));
      routes.respond(DIFF_RECORDS, json({ items: [], next_cursor: null }));
      routes.respond(CONFIRM, down(), slow);
    });
    await user.click(await screen.findByRole('button', { name: 'Confirmar entrega' }));
    const dialog = await screen.findByRole('dialog', { name: 'Entregar 312 registros com a revisão nova?' });
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar entrega' }));
    await within(dialog).findByRole('alert');

    const retry = within(dialog).getByRole('button', { name: 'Tentar de novo' });
    await user.click(retry);

    await waitFor(() => expect(api.callsTo(CONFIRM)).toHaveLength(2));
    expect(retry).toBeInTheDocument();
    expect(retry).toHaveAttribute('aria-busy', 'true');
    expect(retry).toHaveFocus();

    answer(json(reprocessing({ status: 'delivering' })));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    // The band went away with the status: the focus goes to the title of the panel, as in any confirmation that works.
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).parentElement).toHaveFocus());
  });

  it('Tentar de novo da confirmação só aparece no 503 storage_unavailable: noutro erro da API, não', async () => {
    const { user } = setUp((routes) => {
      routes.respond(DIFF, json(DIFF_SUMMARY));
      routes.respond(DIFF_RECORDS, json({ items: [], next_cursor: null }));
      routes.respond(CONFIRM, problem(500, 'internal_error', { detail: 'Falha no servidor.' }));
    });
    await user.click(await screen.findByRole('button', { name: 'Confirmar entrega' }));
    const dialog = await screen.findByRole('dialog', { name: 'Entregar 312 registros com a revisão nova?' });
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar entrega' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Não foi possível confirmar a entrega');
    expect(within(dialog).queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });
});
