// The `409 reprocessing_outdated` caused by the origin (`outdated_origin`, E14-12): the band also opens the execution of A.
import { screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { Button } from '../../design-system';
import { useExecution } from '../api';
import { execution, json, problem, renderScreen, simulateApi, type SimulatedApi } from '../api/executions.test-support';
import { ExecutionPanel } from '../detail';
import { AwaitingConfirmation } from '.';

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c62';
const ORIGIN_RUN = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8e07';
const GET = `GET /v1/executions/${ID}`;
const CONFIRM = `POST /v1/executions/${ID}/confirmation`;
const CANCEL = `POST /v1/executions/${ID}/cancel`;
const NOTE = 'Não foi possível confirmar a entrega';
const TEXT = 'Campanha — origem entregou de novo este período depois do cálculo. Cancele e reprocesse de novo.';

const OUTDATED_ORIGIN = {
  workflow: { id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e31', name: 'Campanha — origem' },
  execution: { id: ORIGIN_RUN },
};

const REPROCESSOR = ['workflows.view', 'executions.view', 'executions.reprocess'];

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi(REPROCESSOR);
  api.respond(`GET /v1/executions/${ID}/records`, json({ items: [], next_cursor: null }));
  api.respond(`GET /v1/executions/${ID}/diff/records`, json({ items: [], next_cursor: null }));
  api.respond(
    `GET /v1/executions/${ID}/diff`,
    json({
      execution_id: ID,
      mode: 'reprocessing',
      status: 'awaiting_confirmation',
      against: { scope_hash: '9f2c', delivered_keys: 10 },
      counts: { changed: 1, equal: 9, new: 0, not_in_result: 0, failed: 0 },
      old_values: 'available',
      state_notice: null,
    }),
  );
  api.respond(GET, json(reprocessing()));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function reprocessing(partial: Partial<Schemas['Execution']> = {}): Schemas['Execution'] {
  return execution({
    id: ID,
    mode: 'reprocessing',
    status: 'awaiting_confirmation',
    workflow_version: 2,
    origin_execution: { id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c41', mode: 'batch', created_at: '2026-12-09T10:00:00Z' },
    confirmation: { expires_at: '2026-12-17T17:00:00Z', confirmed_by: null, confirmed_at: null },
    ...partial,
  });
}

function refuse(outdatedOrigin?: unknown) {
  api.respond(CONFIRM, problem(409, 'reprocessing_outdated', { detail: TEXT, ...(outdatedOrigin === undefined ? {} : { outdated_origin: outdatedOrigin }) }));
}

async function confirm(user: ReturnType<typeof renderScreen>['user']) {
  await user.click(await screen.findByRole('button', { name: 'Confirmar entrega' }));
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirmar entrega' }));
  const note = await screen.findByRole('group', { name: NOTE });
  expect(note).toHaveTextContent(TEXT);
  await waitFor(() => expect(note).toHaveFocus());
  return note;
}

function buttonsOf(note: HTMLElement): (string | null)[] {
  return within(note)
    .queryAllByRole('button')
    .map((button) => button.textContent);
}

/** The band alone, with a switch that takes the permission away after the refusal. */
function Band({ onOpenExecution }: { onOpenExecution: (id: string) => void }) {
  const [canConfirm, setCanConfirm] = useState(true);
  const query = useExecution(ID);
  if (!query.data) return null;
  return (
    <>
      <button type="button" onClick={() => setCanConfirm(false)}>
        perder a permissão
      </button>
      <AwaitingConfirmation
        execution={query.data}
        canConfirm={canConfirm}
        cancelAction={() => <Button>Cancelar</Button>}
        onReprocessAgain={() => undefined}
        onOpenExecution={onOpenExecution}
      />
    </>
  );
}

describe('reprocessing_outdated causado pela origem', () => {
  it('mostra o texto da API com Reprocessar, Abrir execução e Cancelar, e o link abre A', async () => {
    refuse(OUTDATED_ORIGIN);
    const onOpenExecution = vi.fn();
    const { user } = renderScreen(<ExecutionPanel executionId={ID} onOpenExecution={onOpenExecution} />);

    const note = await confirm(user);
    expect(buttonsOf(note)).toEqual(['Reprocessar', 'Abrir execução', 'Cancelar']);

    await user.click(within(note).getByRole('button', { name: 'Abrir execução' }));
    expect(onOpenExecution).toHaveBeenCalledWith(ORIGIN_RUN);

    await user.click(within(note).getByRole('button', { name: 'Cancelar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cancelar execução' });
    expect(api.callsTo(CANCEL)).toHaveLength(0);
    expect(dialog).toBeInTheDocument();
  });

  it('Reprocessar cancela este e abre o diálogo do reprocessamento', async () => {
    refuse(OUTDATED_ORIGIN);
    api.respond(CANCEL, json(reprocessing({ status: 'cancelled', finished_at: '2026-12-11T10:00:00Z' })));
    const { user } = renderScreen(<ExecutionPanel executionId={ID} onOpenExecution={vi.fn()} />);

    const note = await confirm(user);
    await user.click(within(note).getByRole('button', { name: 'Reprocessar' }));

    expect(await screen.findByRole('dialog', { name: /Reprocessar/ })).toBeInTheDocument();
    expect(api.callsTo(CANCEL)).toHaveLength(1);
  });

  it('sem onOpenExecution, fica sem Abrir execução', async () => {
    refuse(OUTDATED_ORIGIN);
    const { user } = renderScreen(<ExecutionPanel executionId={ID} />);

    expect(buttonsOf(await confirm(user))).toEqual(['Reprocessar', 'Cancelar']);
  });

  it('sem outdated_origin, a faixa é a de hoje', async () => {
    refuse();
    const { user } = renderScreen(<ExecutionPanel executionId={ID} onOpenExecution={vi.fn()} />);

    expect(buttonsOf(await confirm(user))).toEqual(['Reprocessar', 'Cancelar']);
  });

  it.each([
    ['nulo', null],
    ['um texto', 'origem'],
    ['sem a execução', { workflow: OUTDATED_ORIGIN.workflow }],
    ['com a execução sem id', { workflow: OUTDATED_ORIGIN.workflow, execution: {} }],
    ['com o id que não é texto', { workflow: OUTDATED_ORIGIN.workflow, execution: { id: 7 } }],
    ['com o id vazio', { workflow: OUTDATED_ORIGIN.workflow, execution: { id: '' } }],
    ['sem o workflow', { execution: OUTDATED_ORIGIN.execution }],
  ])('outdated_origin malformado (%s) cai no caso de hoje, sem o link', async (_, malformed) => {
    refuse(malformed);
    const { user } = renderScreen(<ExecutionPanel executionId={ID} onOpenExecution={vi.fn()} />);

    expect(buttonsOf(await confirm(user))).toEqual(['Reprocessar', 'Cancelar']);
  });

  it('quem não pode confirmar vê o texto e só Abrir execução', async () => {
    refuse(OUTDATED_ORIGIN);
    const onOpenExecution = vi.fn();
    const { user } = renderScreen(<Band onOpenExecution={onOpenExecution} />);

    const note = await confirm(user);
    await user.click(screen.getByRole('button', { name: 'perder a permissão' }));

    expect(note).toHaveTextContent(TEXT);
    expect(buttonsOf(note)).toEqual(['Abrir execução']);
    await user.click(within(note).getByRole('button', { name: 'Abrir execução' }));
    expect(onOpenExecution).toHaveBeenCalledWith(ORIGIN_RUN);
  });
});
