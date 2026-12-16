// The section **Ignorados** on its own (E11-21): a dismissal whose trace left the retention has no readable key (D190).
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { json, renderScreen, simulateApi, type SimulatedApi } from '../api/executions.test-support';
import { DismissedSection } from './DismissedSection';

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c42';
const DISMISSALS = `GET /v1/executions/${ID}/dismissals`;
const ANA = { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', name: 'Ana Souza' };

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function dismissal(resultKey: string, recordKey: Schemas['Dismissal']['record_key']): Schemas['Dismissal'] {
  return { result_key: resultKey, record_key: recordKey, justification: 'Item sem pontuação.', dismissed_by: ANA, dismissed_at: '2026-12-10T10:30:00Z' };
}

describe('Ignorados: a chave que sumiu', () => {
  it('sem record_key (trace vencido), cada linha mostra "Chave indisponível" e os 8 primeiros caracteres do result_key', async () => {
    api.respond(
      DISMISSALS,
      json({
        items: [dismissal('9f2c4e6a8b0d1f3e5a7c', null), dismissal('5c7e9a1b3d5f7a9c1e3b', null), dismissal('a1b2c3d4e5f6a7b8c9d0', { nota_id: '10', item_seq: '1' })],
        next_cursor: null,
      }),
    );
    renderScreen(<DismissedSection executionId={ID} total={3} />);

    const section = await screen.findByRole('region', { name: 'Ignorados' });
    expect(await within(section).findByText('Chave indisponível · 9f2c4e6a')).toBeInTheDocument();
    expect(within(section).getByText('Chave indisponível · 5c7e9a1b')).toBeInTheDocument();
    // A key that is still there is written as always.
    expect(within(section).getByText('nota_id 10 · item_seq 1')).toBeInTheDocument();
  });
});
