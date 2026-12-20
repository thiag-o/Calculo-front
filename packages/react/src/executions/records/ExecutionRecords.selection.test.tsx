// The choice of records inside the table (E11-18, E11-21, F191, F193): where the focus goes when the boxes are turned on without
// a loaded record or when the bar goes away with the choice on, and the "N com erro" of the bar, which follows the list.
import { act, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { executionRecordListsKey } from '../api';
import { completed, json, renderScreen, simulateApi, type SimulatedApi } from '../api/executions.test-support';
import { ExecutionRecords, NO_RECORDS_FILTER } from '.';

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c61';
const RECORDS = `GET /v1/executions/${ID}/records`;

type RecordSummary = Schemas['ExecutionRecordSummary'];

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function record(index: number, partial: Partial<RecordSummary> = {}): RecordSummary {
  return {
    blocked_by: null,
    result_key: `rk_${index}`,
    record_key: { nf_id: String(index), item_seq: '1' },
    status: 'ok',
    error_node_id: null,
    error_code: null,
    error_path: null,
    ...partial,
  };
}

const failed = (index: number) => record(index, { status: 'error', error_node_id: 'fator', error_code: 'multiple_rows' });

const FINISHED = completed({ id: ID, status: 'completed_with_errors', workflow_version: 1 });

/** The table with the choice on; `setCanDismiss(false)` takes the permission away while the choice is on. */
let setCanDismiss: (value: boolean) => void = () => undefined;

function Table() {
  const [canDismiss, setCan] = useState(true);
  setCanDismiss = setCan;
  return <ExecutionRecords execution={FINISHED} filter={NO_RECORDS_FILTER} onFilterChange={vi.fn()} canDismiss={canDismiss} />;
}

describe('Seleção de registros: o foco', () => {
  it('ligar a seleção com a lista vazia leva o foco ao primeiro controle habilitado, não ao body', async () => {
    api.respond(RECORDS, json({ items: [], next_cursor: null }));
    const { user } = renderScreen(<Table />);

    await user.click(await screen.findByRole('button', { name: 'Selecionar registros' }));

    const bar = screen.getByRole('group', { name: 'Seleção de registros' });
    expect(within(bar).getByRole('checkbox', { name: 'Todos os carregados' })).toBeDisabled();
    expect(within(bar).getByRole('button', { name: 'Cancelar seleção' })).toHaveFocus();
  });

  it('ligar a seleção com a lista carregando leva o foco ao primeiro controle habilitado', async () => {
    api.respond(RECORDS, () => new Promise<Response>(() => undefined));
    const { user } = renderScreen(<Table />);

    await user.click(await screen.findByRole('button', { name: 'Selecionar registros' }));

    expect(screen.getByRole('button', { name: 'Cancelar seleção' })).toHaveFocus();
  });

  it('com registros carregados, o foco vai para Todos os carregados', async () => {
    api.respond(RECORDS, json({ items: [failed(1)], next_cursor: null }));
    const { user } = renderScreen(<Table />);
    await screen.findByRole('button', { name: /Abrir o trace de/ });

    await user.click(screen.getByRole('button', { name: 'Selecionar registros' }));

    expect(screen.getByRole('checkbox', { name: 'Todos os carregados' })).toHaveFocus();
  });

  it('a barra que sai com a seleção ligada (a permissão mudou) devolve o foco ao título da tabela', async () => {
    api.respond(RECORDS, json({ items: [failed(1)], next_cursor: null }));
    const { user } = renderScreen(<Table />);
    await screen.findByRole('button', { name: /Abrir o trace de/ });
    await user.click(screen.getByRole('button', { name: 'Selecionar registros' }));
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar nf_id 1 · item_seq 1' }));
    screen.getByRole('button', { name: 'Cancelar seleção' }).focus();

    act(() => setCanDismiss(false));

    await waitFor(() => expect(screen.queryByRole('group', { name: 'Seleção de registros' })).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'Registros' })).toHaveFocus();
  });
});

describe('Seleção de registros: "N com erro"', () => {
  it('é uma região de status só, com uma frase para os dois totais, para a leitura de tela anunciar a contagem', async () => {
    api.respond(RECORDS, json({ items: [failed(1), failed(2), record(3)], next_cursor: null }));
    const { user } = renderScreen(<Table />);
    await screen.findAllByRole('button', { name: /Abrir o trace de/ });
    await user.click(screen.getByRole('button', { name: 'Selecionar registros' }));
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar nf_id 1 · item_seq 1' }));
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar nf_id 2 · item_seq 1' }));

    const bar = screen.getByRole('group', { name: 'Seleção de registros' });
    expect(within(bar).getByRole('status')).toHaveTextContent(/^2 selecionados, 2 com erro$/);
  });

  it('é recalculado quando a lista muda: o registro que deixou de ter erro sai da conta e do botão', async () => {
    api.respond(RECORDS, json({ items: [failed(1), failed(2)], next_cursor: null }));
    const { user, queryClient } = renderScreen(<Table />);
    await screen.findAllByRole('button', { name: /Abrir o trace de/ });
    await user.click(screen.getByRole('button', { name: 'Selecionar registros' }));
    await user.click(screen.getByRole('checkbox', { name: 'Todos os carregados' }));
    const bar = screen.getByRole('group', { name: 'Seleção de registros' });
    expect(within(bar).getByText('2 com erro')).toBeInTheDocument();

    // Another person dismissed the record 2 meanwhile: the list read again says it is not an error any more.
    api.respond(RECORDS, json({ items: [failed(1), record(2, { status: 'dismissed' })], next_cursor: null }));
    await act(() => queryClient.invalidateQueries({ queryKey: executionRecordListsKey(ID) }));

    await waitFor(() => expect(within(bar).getByText('1 com erro')).toBeInTheDocument());
    expect(within(bar).getByText('2 selecionados')).toBeInTheDocument();
  });
});
