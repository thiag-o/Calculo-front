// D288: with the storage (S3) down, the comparison with the reference file answers `503 storage_unavailable` (D202): the list shows
// the text of the API and **Tentar de novo** asks for the same page again, with the same outcome filter.
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { completed, json, problem, renderScreen, simulateApi } from '../api/executions.test-support';
import { ExecutionPanel } from '../detail';

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
const GET = `GET /v1/executions/${ID}`;
const COMPARISON = `GET /v1/executions/${ID}/comparison/records`;
const RECORDS = `GET /v1/executions/${ID}/records`;
const DOWN = 'O armazenamento está fora do ar. Tente de novo em instantes.';

const ONE_DIFFERENT: Schemas['ComparisonSummary'] = {
  compared: 58,
  equal: 57,
  different: 1,
  status_differs: 0,
  missing_from_result: 0,
  missing_from_file: 0,
  not_compared: 0,
  equal_percent: '98.27',
};

const DIFFERENT: Schemas['ComparisonRecord'] = {
  result_key: 'nf_id=10|item_seq=1',
  record_key: { nf_id: '10', item_seq: '1' },
  outcome: 'different',
  expected_status: null,
  obtained_status: 'ok',
  fields: [{ name: 'pontos', expected: '1500.00', obtained: '1250.5' }],
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Comparação com o armazenamento fora do ar (503 storage_unavailable)', () => {
  it('a lista mostra o texto da API e Tentar de novo lê a mesma lista de novo, com o mesmo filtro', async () => {
    const api = simulateApi(['workflows.view', 'executions.view', 'simulations.run']);
    api.respond(RECORDS, json({ items: [], next_cursor: null }));
    api.respond(
      GET,
      json(
        completed({
          id: ID,
          mode: 'simulation',
          output: { available: false, expires_at: null, rows: null },
          reference_file: { id: '8c9d0e1f-2a3b-4c4d-8e5f-6a7b8c9d0e1f', name: 'esperado-fevereiro.csv' },
          comparison: ONE_DIFFERENT,
        }),
      ),
    );
    api.respond(COMPARISON, problem(503, 'storage_unavailable', { detail: DOWN }), json({ items: [DIFFERENT], next_cursor: null }));
    const { user } = renderScreen(<ExecutionPanel executionId={ID} />);

    const section = await screen.findByRole('region', { name: 'Comparação com o arquivo de referência' });
    const note = await within(section).findByRole('alert');
    expect(note).toHaveTextContent('Não foi possível carregar a comparação');
    expect(note).toHaveTextContent(DOWN);
    await user.click(within(section).getByRole('button', { name: 'Tentar de novo' }));

    expect(await within(section).findByRole('button', { name: 'Abrir o trace de nf_id 10 · item_seq 1' })).toBeInTheDocument();
    const calls = api.callsTo(COMPARISON);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.url).toBe(calls[0]!.url);
  });
});
