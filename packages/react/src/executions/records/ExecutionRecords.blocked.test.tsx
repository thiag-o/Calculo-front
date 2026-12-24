// The status filter when the blocked records are gone while "bloqueado" is chosen (E13-48).
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { completed, json, renderScreen, simulateApi } from '../api/executions.test-support';
import { ExecutionRecords } from './ExecutionRecords';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Registros: o filtro "bloqueado" escolhido', () => {
  it('continua entre as opções quando o total de bloqueados já zerou', async () => {
    const api = simulateApi(['executions.view', 'traces.view']);
    const execution = completed();
    api.respond(`GET /v1/executions/${execution.id}/records`, json({ items: [], next_cursor: null }));
    const { user } = renderScreen(<ExecutionRecords execution={execution} filter={{ status: 'blocked', group: null }} onFilterChange={vi.fn()} />);

    const status = screen.getByRole('combobox', { name: 'Status' });
    expect(status).toHaveTextContent('bloqueado');
    await user.click(status);
    expect(await screen.findByRole('option', { name: 'bloqueado' })).toBeInTheDocument();
  });
});
