// The note of the Estado before the confirmation (E11-24): the reprocessing of an execution that applied Estado carries the
// `state_notice` of the diff, in amber above **Confirmar entrega**.
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { execution, json, renderScreen, simulateApi } from '../api/executions.test-support';
import { ExecutionPanel } from '../detail';

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c42';
const NOTICE = 'O estado não muda. Depois de confirmar, o Fluxo propõe um ajuste.';

afterEach(() => {
  vi.unstubAllGlobals();
});

function start(stateNotice: string | null) {
  const api = simulateApi(['workflows.view', 'executions.view', 'executions.reprocess', 'traces.view']);
  api.respond(
    `GET /v1/executions/${ID}`,
    json(
      execution({
        id: ID,
        mode: 'reprocessing',
        status: 'awaiting_confirmation',
        diff_summary: { changed: 312, equal: 9688, new: 0, not_in_result: 0, failed: 0 },
        confirmation: { expires_at: '2026-12-17T17:00:00Z', confirmed_by: null, confirmed_at: null },
        origin_execution: { id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c41', mode: 'batch', created_at: '2026-12-09T10:00:00Z' },
      }),
    ),
  );
  const diff: Schemas['ExecutionDiff'] = {
    execution_id: ID,
    mode: 'reprocessing',
    status: 'awaiting_confirmation',
    against: { scope_hash: '9f2c', delivered_keys: 10000 },
    counts: { changed: 312, equal: 9688, new: 0, not_in_result: 0, failed: 0 },
    old_values: 'available',
    state_notice: stateNotice,
  };
  api.respond(`GET /v1/executions/${ID}/diff`, json(diff));
  api.respond(`GET /v1/executions/${ID}/diff/records`, json({ items: [], next_cursor: null }));
  api.respond(`GET /v1/executions/${ID}/records`, json({ items: [], next_cursor: null }));
}

describe('Nota do Estado antes de confirmar a entrega', () => {
  it('mostra o state_notice do diff, em âmbar, antes do botão Confirmar entrega', async () => {
    start(NOTICE);
    renderScreen(<ExecutionPanel executionId={ID} />);

    const note = await screen.findByText(NOTICE);
    expect(note.closest('.fc-notice')).toHaveClass('fc-notice-warning');
    const button = screen.getByRole('button', { name: 'Confirmar entrega' });
    expect(note.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(note.closest('.fc-diff-band') as HTMLElement).getByText(/Aguardando confirmação/)).toBeInTheDocument();
  });

  it('se a leitura do diff falha, a faixa avisa do Estado em termos gerais antes de confirmar', async () => {
    start(null);
    const api = simulateApi(['workflows.view', 'executions.view', 'executions.reprocess', 'traces.view']);
    api.respond(
      `GET /v1/executions/${ID}`,
      json(
        execution({
          id: ID,
          mode: 'reprocessing',
          status: 'awaiting_confirmation',
          diff_summary: { changed: 1, equal: 0, new: 0, not_in_result: 0, failed: 0 },
          confirmation: { expires_at: '2026-12-17T17:00:00Z', confirmed_by: null, confirmed_at: null },
          origin_execution: { id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c41', mode: 'batch', created_at: '2026-12-09T10:00:00Z' },
        }),
      ),
    );
    api.respond(`GET /v1/executions/${ID}/diff`, json({ code: 'internal_error', title: 'x', status: 500 }, 500));
    api.respond(`GET /v1/executions/${ID}/records`, json({ items: [], next_cursor: null }));
    renderScreen(<ExecutionPanel executionId={ID} />);

    expect(await screen.findByText(/Não foi possível ler se esta entrega mexe no Estado/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar entrega' })).toBeInTheDocument();
  });

  it('sem state_notice não há nota', async () => {
    start(null);
    renderScreen(<ExecutionPanel executionId={ID} />);

    await screen.findByRole('button', { name: 'Confirmar entrega' });
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });
});
