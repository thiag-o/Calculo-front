// The line "Propagado de {A}, v{n}" of a reprocessing that came from a propagation (E14-14).
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { execution, json, renderScreen, simulateApi, type SimulatedApi } from '../api/executions.test-support';
import { shortDateTime } from '../list/format';
import { ExecutionPanel } from '.';

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c52';
const ORIGIN_RUN = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8e07';
const BASE_CREATED_AT = '2026-12-09T10:00:00Z';
const OPEN_ORIGIN = 'Abrir a execução de Campanha — origem que foi propagada';

type Propagated = NonNullable<Schemas['Execution']['propagated_from']>;

const PROPAGATED: Propagated = {
  execution: { id: ORIGIN_RUN },
  workflow: { id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e31', name: 'Campanha — origem' },
  version: 3,
} as Propagated;

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi(['workflows.view', 'executions.view']);
  api.respond(`GET /v1/executions/${ID}/records`, json({ items: [], next_cursor: null }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function show(propagatedFrom: Propagated | null, onOpenExecution?: (id: string) => void) {
  api.respond(
    `GET /v1/executions/${ID}`,
    json(
      execution({
        id: ID,
        mode: 'reprocessing',
        status: 'cancelled',
        origin_execution: { id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c41', mode: 'batch', created_at: BASE_CREATED_AT },
        propagated_from: propagatedFrom,
      }),
    ),
  );
  return renderScreen(<ExecutionPanel executionId={ID} onOpenExecution={onOpenExecution} />);
}

/** The paragraph that starts with the text. */
function line(start: string): Promise<HTMLElement> {
  return screen.findByText((_, element) => element?.tagName === 'P' && (element.textContent ?? '').startsWith(start));
}

describe('Propagado de', () => {
  it('fica abaixo da linha da origem e o link abre a execução de A', async () => {
    const onOpenExecution = vi.fn();
    const { user } = show(PROPAGATED, onOpenExecution);

    const propagated = await line('Propagado de ');
    expect(propagated).toHaveTextContent('Propagado de Campanha — origem, v3');
    const origin = await line('Reprocessamento de ');
    expect(origin).toHaveTextContent(`Reprocessamento de ${shortDateTime(BASE_CREATED_AT)}`);
    expect(origin.compareDocumentPosition(propagated) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.click(screen.getByRole('button', { name: OPEN_ORIGIN }));
    expect(onOpenExecution).toHaveBeenCalledWith(ORIGIN_RUN);
  });

  it('sem como abrir execuções, mostra o texto sem link', async () => {
    show(PROPAGATED);

    expect(await line('Propagado de ')).toHaveTextContent('Propagado de Campanha — origem, v3');
    expect(screen.queryByRole('button', { name: OPEN_ORIGIN })).not.toBeInTheDocument();
  });

  it('sem versão na origem, não mostra o número', async () => {
    show({ ...PROPAGATED, version: null });

    expect((await line('Propagado de ')).textContent).toBe('Propagado de Campanha — origem');
  });

  it('com propagated_from nulo, a linha não aparece', async () => {
    show(null, vi.fn());

    await line('Reprocessamento de ');
    expect(screen.queryByText(/Propagado de/)).not.toBeInTheDocument();
  });
});
