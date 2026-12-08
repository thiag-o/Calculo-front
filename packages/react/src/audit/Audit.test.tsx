import { cleanup, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Audit } from '.';
import {
  CONFIGURATION_ROUTE,
  PUBLISHED,
  WORKFLOW_ID,
  pageResponse,
  renderConfigurationEvents,
  simulateApi,
  type SimulatedApi,
} from './configuration/configuration-events.test-support';

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
  api.respond('GET /v1/audit/access-events', pageResponse([]));
  api.respond(CONFIGURATION_ROUTE, pageResponse([PUBLISHED]));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Auditoria: abas', () => {
  it('abre em Acessos e troca para Configuração, que só lê a configuração ao abrir', async () => {
    const { user } = renderConfigurationEvents(<Audit />);

    expect(screen.getByRole('heading', { level: 1, name: 'Auditoria' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Acessos', selected: true })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 2, name: 'Acessos' })).toBeInTheDocument();
    expect(api.fetchesOf(CONFIGURATION_ROUTE)).toHaveLength(0);

    await user.click(screen.getByRole('tab', { name: 'Configuração' }));

    expect(await screen.findByText('Versão publicada')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Configuração' })).toBeInTheDocument();
  });

  it('pelo teclado, as setas trocam de aba', async () => {
    const { user } = renderConfigurationEvents(<Audit />);
    await screen.findByRole('heading', { level: 2, name: 'Acessos' });

    screen.getByRole('tab', { name: 'Acessos' }).focus();
    await user.keyboard('{ArrowRight}');

    expect(await screen.findByRole('tab', { name: 'Configuração', selected: true })).toHaveFocus();
  });

  it('controlada: abre na aba da prop e avisa a troca sem trocar sozinha', async () => {
    const onTabChange = vi.fn();
    const { user } = renderConfigurationEvents(<Audit tab="configuration" onTabChange={onTabChange} />);

    expect(await screen.findByText('Versão publicada')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Acessos' }));

    expect(onTabChange).toHaveBeenCalledWith('access');
    expect(screen.getByRole('tab', { name: 'Configuração', selected: true })).toBeInTheDocument();
  });

  it('com o filtro por entidade vindo de fora, abre em Configuração já filtrada', async () => {
    renderConfigurationEvents(<Audit entityFilter={{ entity: 'workflow', id: WORKFLOW_ID }} />);

    await screen.findByText('Versão publicada');
    await waitFor(() => expect(api.fetchesOf(CONFIGURATION_ROUTE)[0]!.get('entity_id')).toBe(WORKFLOW_ID));
    expect(screen.getByRole('tab', { name: 'Configuração', selected: true })).toBeInTheDocument();
  });

  it('um filtro por entidade que chega depois, com a tela já aberta em Acessos, leva à Configuração filtrada', async () => {
    function Host() {
      const [filter, setFilter] = useState<{ entity: 'workflow'; id: string } | null>(null);
      return (
        <>
          <button type="button" onClick={() => setFilter({ entity: 'workflow', id: WORKFLOW_ID })}>
            Ver histórico
          </button>
          <Audit entityFilter={filter} />
        </>
      );
    }
    const { user } = renderConfigurationEvents(<Host />);
    await screen.findByRole('heading', { level: 2, name: 'Acessos' });

    await user.click(screen.getByRole('button', { name: 'Ver histórico' }));

    expect(await screen.findByRole('tab', { name: 'Configuração', selected: true })).toBeInTheDocument();
    await waitFor(() => expect(api.fetchesOf(CONFIGURATION_ROUTE).at(-1)!.get('entity_id')).toBe(WORKFLOW_ID));
  });
});
