import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkflowOverview } from '.';
import { SCORING, json, renderScreen, simulateApi, type SimulatedApi } from './overview.test-support';
import { INTERFACE, USAGES } from '../tenant-functions/tenant-functions.test-support';

let api: SimulatedApi;

const FUNCTION_WORKFLOW = { ...SCORING, kind: 'function' as const, name: 'Pontuação por item', objective: null };
const DETAIL = `GET /v1/workflows/${SCORING.id}`;
const INTERFACE_ROUTE = `GET /v1/workflows/${SCORING.id}/versions/1/interface`;
const USAGES_ROUTE = `GET /v1/workflows/${SCORING.id}/usages`;

beforeEach(() => {
  api = simulateApi();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Visão geral da função: Interface e Usado em', () => {
  it('mostra a Interface da versão publicada e o Usado em, com o link para o outro workflow', async () => {
    api.respond(DETAIL, json(FUNCTION_WORKFLOW));
    api.respond(INTERFACE_ROUTE, json(INTERFACE));
    api.respond(USAGES_ROUTE, json(USAGES));
    const onOpenWorkflow = vi.fn();
    const { user } = renderScreen(<WorkflowOverview workflowId={SCORING.id} onOpenEditor={vi.fn()} onOpenWorkflow={onOpenWorkflow} />);

    const interfaceSection = await screen.findByRole('region', { name: 'Interface' });
    expect(await within(interfaceSection).findByText('categoria')).toBeInTheDocument();
    expect(within(interfaceSection).getByText('busca em fonte')).toBeInTheDocument();
    expect(within(interfaceSection).getByText('pontos')).toBeInTheDocument();

    const usedIn = screen.getByRole('region', { name: 'Usado em' });
    await user.click(await within(usedIn).findByRole('button', { name: 'Campanha de referência — componente' }));
    expect(onOpenWorkflow).toHaveBeenCalledWith(USAGES.items[0]!.workflow.id);
    // The function keeps the block name alone, without the "Componente" of the batch view.
    expect(within(usedIn).getByText('Pontuação')).toBeInTheDocument();
    expect(within(usedIn).queryByText(/^Componente/)).not.toBeInTheDocument();
  });

  it('sem versão publicada, a Interface pede a primeira publicação', async () => {
    api.respond(DETAIL, json({ ...FUNCTION_WORKFLOW, published_version: null }));
    api.respond(USAGES_ROUTE, json({ latest_version: null, items: [] }));
    renderScreen(<WorkflowOverview workflowId={SCORING.id} onOpenEditor={vi.fn()} />);

    const interfaceSection = await screen.findByRole('region', { name: 'Interface' });
    expect(within(interfaceSection).getByText('Publique a primeira versão para usar este componente.')).toBeInTheDocument();
    expect(api.callsTo(INTERFACE_ROUTE)).toHaveLength(0);
    expect(await screen.findByText('Nenhum workflow usa este componente ainda.')).toBeInTheDocument();
  });

  it('um workflow de lote sem uso não tem as seções nem consulta a interface', async () => {
    api.respond(DETAIL, json(SCORING));
    renderScreen(<WorkflowOverview workflowId={SCORING.id} onOpenEditor={vi.fn()} />);

    expect(await screen.findByRole('region', { name: 'Rascunho' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Interface' })).not.toBeInTheDocument();
    await vi.waitFor(() => expect(api.callsTo(USAGES_ROUTE)).toHaveLength(1));
    expect(screen.queryByRole('region', { name: 'Usado em' })).not.toBeInTheDocument();
    expect(api.callsTo(INTERFACE_ROUTE)).toHaveLength(0);
  });
});
