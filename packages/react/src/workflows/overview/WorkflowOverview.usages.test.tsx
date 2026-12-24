import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkflowOverview } from '.';
import type { Schemas } from '../../api';
import { SCORING, json, pendingResponse, problem, renderScreen, simulateApi, type SimulatedApi } from './overview.test-support';

const DETAIL = `GET /v1/workflows/${SCORING.id}`;
const USAGES_ROUTE = `GET /v1/workflows/${SCORING.id}/usages`;
const ORIGIN = { ...SCORING, name: 'Campanha de referência — origem' };
const CLOSING_ID = '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e32';

/** Contract example `WorkflowUsagesDependsOn`, with a newer version published (v2) than the one the closing pins (v1). */
const DEPENDENTS: Schemas['WorkflowUsages'] = {
  latest_version: 2,
  items: [
    {
      workflow: { id: CLOSING_ID, name: 'Campanha de referência — fechamento por nota', kind: 'batch' },
      relation: 'depends_on',
      alias: 'campanha',
      node_id: 'dep:campanha',
      node_name: 'campanha',
      draft_version: 1,
      published_version: 1,
    },
  ],
};

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
  api.respond(DETAIL, json(ORIGIN));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function usedIn() {
  return screen.findByRole('region', { name: 'Usado em' });
}

/** The name or alias in mono, inside the sentence in label (estilos.md §3). */
function expectUsage(name: HTMLElement, sentence: string) {
  expect(name).toHaveClass('fc-mono-13');
  expect(name.parentElement).toHaveClass('fc-label-14');
  expect(name.parentElement).toHaveTextContent(sentence);
}

describe('Visão geral do workflow de lote: Usado em', () => {
  it('mostra quem depende do workflow, com o apelido, o link e o badge da versão antiga', async () => {
    api.respond(USAGES_ROUTE, json(DEPENDENTS));
    const onOpenWorkflow = vi.fn();
    const { user } = renderScreen(
      <WorkflowOverview workflowId={SCORING.id} onOpenEditor={vi.fn()} onOpenWorkflow={onOpenWorkflow} />,
    );

    const section = await usedIn();
    expect(within(section).getByRole('table', { name: 'Workflows que usam este workflow' })).toBeInTheDocument();
    expectUsage(within(section).getByText('campanha'), 'Dependência campanha');
    expect(within(section).getAllByText('v1 · há uma mais nova')).toHaveLength(2);
    await user.click(within(section).getByRole('button', { name: 'Campanha de referência — fechamento por nota' }));
    expect(onOpenWorkflow).toHaveBeenCalledWith(CLOSING_ID);
  });

  it('um uso como componente diz "Componente {nome}"', async () => {
    const usage = { ...DEPENDENTS.items[0]!, relation: 'contains' as const, alias: null, node_id: 'grp', node_name: 'Pontuação' };
    api.respond(USAGES_ROUTE, json({ latest_version: 1, items: [usage] }));
    renderScreen(<WorkflowOverview workflowId={SCORING.id} onOpenEditor={vi.fn()} />);

    expectUsage(within(await usedIn()).getByText('Pontuação'), 'Componente Pontuação');
  });

  it('não aparece enquanto carrega nem quando ninguém usa o workflow', async () => {
    const pending = pendingResponse(() => json({ latest_version: 1, items: [] }));
    api.respond(USAGES_ROUTE, pending.promise);
    renderScreen(<WorkflowOverview workflowId={SCORING.id} onOpenEditor={vi.fn()} />);

    expect(await screen.findByRole('region', { name: 'Rascunho' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Usado em' })).not.toBeInTheDocument();
    pending.release();
    await vi.waitFor(() => expect(api.callsTo(USAGES_ROUTE)).toHaveLength(1));
    expect(screen.queryByRole('region', { name: 'Usado em' })).not.toBeInTheDocument();
  });

  it('erro ao ler os usos: a seção mostra o texto da API e "Tentar de novo"', async () => {
    api.respond(USAGES_ROUTE, problem(500, 'internal_error'), json(DEPENDENTS));
    const { user } = renderScreen(<WorkflowOverview workflowId={SCORING.id} onOpenEditor={vi.fn()} />);

    const section = await usedIn();
    expect(within(section).getByText('Não foi possível carregar os usos')).toBeInTheDocument();
    await user.click(within(section).getByRole('button', { name: 'Tentar de novo' }));
    expectUsage(await screen.findByText('campanha'), 'Dependência campanha');
  });
});
