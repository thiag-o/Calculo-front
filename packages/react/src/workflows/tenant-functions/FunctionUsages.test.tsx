import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FunctionUsages } from '.';
import { FUNCTION_ID, USAGES, json, pendingResponse, problem, renderScreen, simulateApi, type SimulatedApi } from './tenant-functions.test-support';

const ROUTE = `GET /v1/workflows/${FUNCTION_ID}/usages`;
let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Usado em', () => {
  it('mostra a cópia na v1 com o badge da versão antiga quando a última é a 2', async () => {
    api.respond(ROUTE, json(USAGES));
    renderScreen(<FunctionUsages workflowId={FUNCTION_ID} />);

    await screen.findByText('Campanha de referência — componente');
    const row = screen.getAllByRole('row')[1]!;
    expect(within(row).getByText('Campanha de referência — componente')).toBeInTheDocument();
    expect(within(row).getByText('Pontuação')).toBeInTheDocument();
    // Draft and published version both pinned in v1, below the latest.
    expect(within(row).getAllByText('v1 · há uma mais nova')).toHaveLength(2);
  });

  it('não marca a versão que já é a última e deixa vazio onde o workflow não fixa', async () => {
    api.respond(
      ROUTE,
      json({ latest_version: 2, items: [{ ...USAGES.items[0]!, draft_version: 2, published_version: null }] }),
    );
    renderScreen(<FunctionUsages workflowId={FUNCTION_ID} />);

    await screen.findByText('Pontuação');
    const row = screen.getAllByRole('row')[1]!;
    expect(within(row).getByText('v2')).toBeInTheDocument();
    expect(within(row).queryByText(/há uma mais nova/)).not.toBeInTheDocument();
    expect(within(row).getByText('—')).toBeInTheDocument();
  });

  it('um uso sem versão no rascunho e na publicada é um rascunho com o componente ainda sem versão: "Sem versão escolhida"', async () => {
    api.respond(ROUTE, json({ latest_version: 2, items: [{ ...USAGES.items[0]!, draft_version: null, published_version: null }] }));
    renderScreen(<FunctionUsages workflowId={FUNCTION_ID} />);

    await screen.findByText('Pontuação');
    const row = screen.getAllByRole('row')[1]!;
    const cells = within(row).getAllByRole('cell');
    expect(within(cells[2]!).getByText('Sem versão escolhida')).toBeInTheDocument();
    expect(within(cells[3]!).queryByText('Sem versão escolhida')).not.toBeInTheDocument();
    expect(within(cells[3]!).getByText('—')).toBeInTheDocument();
  });

  it('quem não usa mais o componente no rascunho, mas tem versão publicada, mostra o traço e não "Sem versão escolhida"', async () => {
    api.respond(ROUTE, json({ latest_version: 2, items: [{ ...USAGES.items[0]!, draft_version: null, published_version: 1 }] }));
    renderScreen(<FunctionUsages workflowId={FUNCTION_ID} />);

    await screen.findByText('Pontuação');
    const row = screen.getAllByRole('row')[1]!;
    const cells = within(row).getAllByRole('cell');
    expect(within(cells[2]!).getByText('—')).toBeInTheDocument();
    expect(screen.queryByText('Sem versão escolhida')).not.toBeInTheDocument();
  });

  it('o nome do workflow é um link que abre a Visão geral dele', async () => {
    api.respond(ROUTE, json(USAGES));
    const onOpenWorkflow = vi.fn();
    const { user } = renderScreen(<FunctionUsages workflowId={FUNCTION_ID} onOpenWorkflow={onOpenWorkflow} />);

    await user.click(await screen.findByRole('button', { name: 'Campanha de referência — componente' }));
    expect(onOpenWorkflow).toHaveBeenCalledWith(USAGES.items[0]!.workflow.id);
  });

  it('sem o callback, o nome é texto, sem ação', async () => {
    api.respond(ROUTE, json(USAGES));
    renderScreen(<FunctionUsages workflowId={FUNCTION_ID} />);

    expect(await screen.findByText('Campanha de referência — componente')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Campanha de referência — componente' })).not.toBeInTheDocument();
  });

  it('vazio: "Nenhum workflow usa este componente ainda."', async () => {
    api.respond(ROUTE, json({ latest_version: 1, items: [] }));
    renderScreen(<FunctionUsages workflowId={FUNCTION_ID} />);

    expect(await screen.findByText('Nenhum workflow usa este componente ainda.')).toBeInTheDocument();
  });

  it('carregando: tabela ocupada até a resposta chegar', async () => {
    const pending = pendingResponse(() => json(USAGES));
    api.respond(ROUTE, pending.promise);
    renderScreen(<FunctionUsages workflowId={FUNCTION_ID} />);

    expect(await screen.findByRole('table', { name: 'Workflows que usam o componente' })).toHaveAttribute('aria-busy', 'true');
    pending.release();
    expect(await screen.findByText('Pontuação')).toBeInTheDocument();
  });

  it('erro: mostra o texto da API e "Tentar de novo" lê de novo', async () => {
    api.respond(ROUTE, problem(500, 'internal_error'), json(USAGES));
    const { user } = renderScreen(<FunctionUsages workflowId={FUNCTION_ID} />);

    expect(await screen.findByText('Não foi possível carregar os usos')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Pontuação')).toBeInTheDocument();
  });
  it('409 workflow_busy: mostra a mensagem da API e "Tentar de novo" lê de novo', async () => {
    const busy = 'Outra operação está mexendo no workflow. Tente de novo em instantes.';
    api.respond(ROUTE, problem(409, 'workflow_busy', { detail: busy }), json(USAGES));
    const { user } = renderScreen(<FunctionUsages workflowId={FUNCTION_ID} />);

    const note = await screen.findByRole('alert');
    expect(note).toHaveTextContent('Não foi possível carregar os usos');
    expect(note).toHaveTextContent(busy);
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByText('Pontuação')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(api.callsTo(ROUTE)).toHaveLength(2);
  });
});
