import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PublishVersionDialog } from './PublishVersionDialog';
import { BASE, PUBLISHER, V2_APPROVED, WORKFLOW_V2_OPEN, json, problem, renderScreen, simulateApi } from './versions.test-support';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SLOW = { timeout: 4000 };

describe('Publicar versão: o texto da confirmação', () => {
  it('com o workflow lido, diz qual versão deixa de rodar', async () => {
    const api = simulateApi(PUBLISHER);
    api.respond(`GET ${BASE}`, json(WORKFLOW_V2_OPEN));
    renderScreen(<PublishVersionDialog version={V2_APPROVED} onClose={vi.fn()} onPublished={vi.fn()} />);

    expect(await screen.findByText('A v1 deixa de rodar. A v2 passa a ser a versão dos lotes e dos agendamentos.', undefined, SLOW)).toBeInTheDocument();
  });

  it('quando o workflow não pôde ser lido, não afirma qual versão deixa de rodar (nem pela base da versão)', async () => {
    const api = simulateApi(PUBLISHER);
    api.respond(`GET ${BASE}`, problem(500, 'internal_error'));
    renderScreen(<PublishVersionDialog version={V2_APPROVED} onClose={vi.fn()} onPublished={vi.fn()} />);

    expect(await screen.findByText('A v2 passa a ser a versão dos lotes e dos agendamentos.', undefined, SLOW)).toBeInTheDocument();
    expect(screen.queryByText(/deixa de rodar/)).not.toBeInTheDocument();
  });
});
